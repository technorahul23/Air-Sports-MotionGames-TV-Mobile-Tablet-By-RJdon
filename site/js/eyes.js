// Sees the players: camera, body tracking, calibration, swings, body movement, the shot test and recordings.
// The phone page uses it, and so does the game itself when the camera is on the same device.
import { VERSION } from './config.js';
import { Emitter } from './net.js';
import { Pipeline } from './pipeline.js';
import { ShotTest, STAGES, QuickLesson, LESSON, SHOTS } from './shottest.js';
import { Recorder } from './recorder.js';
import { SharpCamera, isComputer, openPicture } from './camera.js';
import { cameraLight, lightLight, placeLight } from './calibrate.js';

export const SLOW = 18; // pictures a second. With fewer, swings may be missed

// Emits: trouble(kind), camera({ width, height, fps, dim }), perf({ fps, ms, on, dim, camera, width, height, light, shutter }), start(swing, arrived), shot(swing, arrived), move(event),
// frame({ arrived, players, bodies, aspect }), view(view), cue(kind, words), changed() when the test or the recording starts or ends.
export class Eyes extends Emitter {
  // apart: track in the background, so that a 3D game on the same page never waits for it
  constructor(video, { apart = false } = {}) {
    super();
    Object.assign(this, { video, apart, stream: null, tracker: null, test: null, testDue: '', recorder: null, resting: false, run: 0, lastView: '', view: null, closed: false });
    // anyway: on this visit they have begun before with a slow camera or in a dark room, so they aren't made to wait for it again
    Object.assign(this, { bright: { whole: null, player: null }, probe: null, sharp: null, wantSharp: false, sharpDue: false, sharpening: null, anyway: false, heavy: 0, wide: isComputer() && !narrow() });
    this.leaving = () => this.sharp?.restore(true); // the browser or the page closes: the camera gets its own settings back
    addEventListener('pagehide', this.leaving);
    this.setup = { count: 1, hands: ['right', 'right'], facing: 'user' };
    try { Object.assign(this.setup, JSON.parse(localStorage.getItem('setup'))); } catch { /* first visit */ }
    this.setup.sport = 'badminton'; // not kept: the game always says which one it is, and after a cricket match the shot test would look for a bat
    this.pace = { seen: [], test: [] };
    this.renew();
  }

  save() { try { localStorage.setItem('setup', JSON.stringify(this.setup)); } catch { /* private window */ } }

  // The camera

  get filming() { return !!this.stream && this.stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted); }

  async openCamera() {
    if (!isSecureContext) return this.fail('https');
    if (!navigator.mediaDevices) return this.fail('noCamera');
    try {
      if (this.stream) { await this.sharp?.restore(); this.stream.getTracks().forEach((t) => t.stop()); }
      this.stream = await openPicture((wish) => navigator.mediaDevices.getUserMedia(wish), this.setup.facing, this.wide);
      if (this.closed) { this.stream.getTracks().forEach((t) => t.stop()); return false; } // they went back while the browser was still asking
    } catch (e) {
      this.stream = null;
      // Chrome words it this way when Windows or the phone, not the site's own switch, says no
      if (e.name === 'NotAllowedError' && /system/i.test(e.message)) return this.fail('systemCamera');
      return this.fail({ NotAllowedError: 'blocked', NotReadableError: 'busyCamera', AbortError: 'busyCamera' }[e.name] || 'noCamera');
    }
    const mine = this.stream; // another app or a lock can end the camera at any time
    mine.getVideoTracks()[0].addEventListener('ended', () => { if (this.stream === mine) this.fail('busyCamera'); });
    this.video.srcObject = mine;
    this.video.play().catch(() => {});
    this.pace.seen = [];
    this.sharp = isComputer() ? new SharpCamera(mine.getVideoTracks()[0], (ms) => this.look(ms)) : null;
    this.sharpDue = this.wantSharp;
    await this.sharp?.repair();
    this.watch();
    return true;
  }
  fail(kind) { this.emit('trouble', kind); return false; }

  close() {
    this.run++;
    this.closed = true;
    this.handlers = {};
    removeEventListener('pagehide', this.leaving);
    const { stream, sharp } = this, stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); };
    if (sharp) sharp.restore().finally(stop); else stop();
    if (this.tracker) this.tracker.close();
  }

  // Watches the picture for a while: how light the player is, and how many pictures come. For the "Sharp camera" setting
  async look(ms) {
    const probe = (this.probe = { frames: 0, sum: 0, n: 0 }), from = performance.now();
    await new Promise((ok) => setTimeout(ok, ms));
    if (this.probe === probe) this.probe = null;
    return { light: probe.n ? probe.sum / probe.n : 0, fps: (probe.frames * 1000) / (performance.now() - from) };
  }

  async flip() {
    this.stopTest(); // nobody is in place for the next beep
    this.setup.facing = this.setup.facing === 'user' ? 'environment' : 'user';
    this.save();
    if (await this.openCamera()) this.recalibrate();
  }

  // The players

  // The download takes a while, and the number of players may change meanwhile.
  async load(only) {
    const { count } = this.setup;
    try {
      const tracker = await (await import('./tracker.js')).createTracker(count, { only, apart: this.apart });
      if (this.setup.count !== count) await tracker.setCount(this.setup.count);
      this.tracker = tracker;
    } catch (e) {
      console.error(e);
      this.fail('tracker');
    }
  }

  // Some phones accept the graphics chip and then fail. Fall back to the processor once.
  async fallBack(error, tracker) {
    if (this.tracker !== tracker) return;
    this.tracker = null;
    console.error(error);
    if (tracker.delegate === 'CPU') { this.fail('tracker'); return; }
    tracker.close();
    await this.load('CPU');
  }

  renew() {
    const old = this.pipe;
    this.pipe = new Pipeline(this.setup);
    if (old) this.pipe.detectors.forEach((d, i) => { d.id = old.detectors[i].id; }); // swing numbers only ever go up
    this.stopTest();
  }
  recalibrate() { this.stopTest(); this.pipe.recalibrate(); this.sharpDue = this.wantSharp; }
  get ready() { return this.pipe.ready; }

  setHand(player, hand) {
    if (player === 0) this.stopTest();
    this.setup.hands[player] = hand;
    this.pipe.setHand(player, hand);
    this.save();
  }

  async setCount(count) {
    this.setup.count = count;
    this.save();
    this.renew();
    if (this.tracker) await this.tracker.setCount(count);
  }

  // What the game asks for: how many players, their hands, the sport, "stand in place again", a lesson or the shot test, the sharp camera,
  // and to begin although the camera is slow
  obey({ count, hands, sport, again, test, sharp, anyway }) {
    const { setup } = this, before = `${setup.count} ${setup.sport}`;
    if (Array.isArray(hands)) [0, 1].forEach((i) => { const hand = hands[i] === 'left' ? 'left' : 'right'; if (hand !== setup.hands[i]) this.setHand(i, hand); });
    if (sport) setup.sport = sport === 'cricket' ? 'cricket' : 'badminton';
    if (count && (count === 2 ? 2 : 1) !== setup.count) this.setCount(count === 2 ? 2 : 1);
    else if (before !== `${setup.count} ${setup.sport}`) this.renew();
    else if (again) this.recalibrate();
    if (sharp !== undefined && !!sharp !== this.wantSharp) { this.wantSharp = this.sharpDue = !!sharp; if (!sharp) this.sharp?.restore(); }
    if (anyway) this.pipe.calibration.anyway = this.anyway = true;
    if (['start', 'lesson', 'shots'].includes(test)) { this.stopTest(); this.testDue = test; } // begins once the player is in place
    else if (test) this.stopTest();
  }

  // Runs the tracker once for each new camera picture.
  watch() {
    const mine = ++this.run, { video } = this, counts = !!video.requestVideoFrameCallback;
    let last = 0, useCapture = null, presented = 0, light = null, lightAt = 0, lastTime = -1;
    let stats = { frames: 0, tracked: 0, ms: 0, from: performance.now() };
    const again = () => { if (mine === this.run) { if (counts) video.requestVideoFrameCallback(tick); else requestAnimationFrame(tick); } };

    const tick = (_, meta = {}) => {
      if (mine !== this.run) return;
      again();
      const arrived = performance.now(), { tracker } = this;
      if (!video.videoWidth || (!counts && video.currentTime === lastTime)) return;
      lastTime = video.currentTime;
      const came = presented && meta.presentedFrames > presented ? meta.presentedFrames - presented : 1; // also the pictures that went by while the tracker was busy
      stats.frames += came;
      presented = meta.presentedFrames || 0;
      const { probe } = this;
      if (probe) { probe.frames += came; const { whole, player } = brightness(video, this.box); probe.sum += player ?? whole; probe.n++; }
      if (tracker && !tracker.busy && !this.resting) {
        useCapture ??= meta.captureTime > 0;
        const t = Math.max(last + 1, useCapture && meta.captureTime ? meta.captureTime : arrived); // when the camera saw it
        last = t;
        if (!this.ready && arrived - lightAt > 500) { lightAt = arrived; this.bright = brightness(video, this.box); light = this.bright.whole; }
        const aspect = video.videoWidth / video.videoHeight, second = stats;
        tracker.detect(video, t).then((found) => {
          if (!found || mine !== this.run || this.resting) return;
          second.tracked++;
          second.ms += found.ms;
          this.see(t, arrived, found.landmarks, aspect, light);
        }, (e) => this.fallBack(e, tracker));
      }
      if (arrived - stats.from >= 1000) {
        this.measure(stats, (arrived - stats.from) / 1000, presented > 0, last);
        stats = { frames: 0, tracked: 0, ms: 0, from: arrived };
      }
    };
    again();
  }

  // How fast the last second was. In dim light a camera sends fewer pictures.
  measure(stats, seconds, counted, t) {
    const { videoWidth: width, videoHeight: height } = this.video, { recorder, tracker } = this;
    const fps = Math.round(stats.frames / seconds), dim = fps < 24 && (counted || stats.ms < 700 * seconds); // some browsers can't count the pictures that a busy tracker skipped
    this.emit('camera', { width, height, fps, dim });
    if (!tracker || !stats.tracked || seconds > 3) return; // a longer gap means the page was hidden, not slow
    const perf = { fps: Math.round(stats.tracked / seconds), ms: Math.round(stats.ms / stats.tracked), on: tracker.delegate, dim, camera: fps, width, height, light: Math.round(this.bright.player ?? this.bright.whole ?? 0), shutter: this.sharp?.text || '' };
    this.pace.seen.push(perf);
    if (this.pace.seen.length > 4) this.pace.seen.shift();
    if (this.testing) this.pace.test.push(perf);
    if (recorder) recorder.mark(t, 'perf', { camera: fps, fps: perf.fps, ms: perf.ms });
    this.emit('perf', perf);
    // A big picture that the tracker can't keep up with: from now on the small one, as before
    this.heavy = !this.ready && this.wide && width > 700 && perf.fps < 0.85 * fps && perf.fps < 25 ? this.heavy + 1 : 0;
    if (this.heavy > 3) { this.heavy = 0; this.wide = false; narrow(true); this.openCamera(); }
  }

  // Head and chest of the first player in the last picture, in shares of its width and height, or null
  get box() { return this.boxAt && performance.now() - this.boxAt < 1000 ? this.boxNow : null; }
  frameOf(p, aspect) {
    if (!p || !p[0].ok || !p[1].ok || !p[2].ok) return;
    const xs = [p[1].x, p[2].x, p[7].x, p[8].x];
    this.boxNow = [0.5 + Math.min(...xs) / aspect, 0.5 + p[0].y, 0.5 + Math.max(...xs) / aspect, 0.5 + Math.max(p[7].y, p[8].y)];
    this.boxAt = performance.now();
  }

  see(t, arrived, poses, aspect, light) {
    const { calibration } = this.pipe;
    if (!this.ready) Object.assign(calibration, { known: this.anyway, camera: this.sharpening ? { state: 'wait', text: 'Making the picture sharper…' } : cameraLight(this.pace.seen) });
    const r = this.pipe.frame(t, poses, aspect, light), gone = r.missing === 0;
    if (r.calibration) {
      this.anyway ||= calibration.anyway; // it began by itself after a long wait: the next time without one
      this.frameOf(r.players[0], aspect);
      if (this.sharpDue && this.sharp && r.players[0]) {
        this.sharpDue = false;
        const run = (this.sharpening = this.sharp.sharpen()); // switched off and on again there may be two for a moment, and the last one counts
        run.finally(() => { if (this.sharpening === run) { this.sharpening = null; this.pace.seen = []; } });
      }
    }
    for (const e of r.events) {
      this.emit(e.kind, e, arrived); // first, before anything slower
      if (e.kind !== 'shot') continue;
      if (this.test && !gone && e.player === 0 && this.test.shot(e.type, e.at)) this.emit('cue', 'tip', verdict(this.test.view));
      if (this.recorder) this.recorder.mark(e.at, 'shot', { player: e.player, type: e.type, speed: Math.round(e.speed * 10) / 10 });
    }
    for (const e of r.moves) this.emit('move', e);
    this.emit('frame', { arrived, players: r.players, bodies: r.bodies, aspect });
    if (this.recorder && !this.recorder.closed && !this.recorder.add(t, poses, aspect)) this.emit('changed');
    if (this.testDue && this.ready) { const kind = this.testDue; this.testDue = ''; if (kind === 'start') this.startTest(); else this.teach(kind); }
    // Out of view, the test stands still. When they come back it says "Carrying on"
    if (this.test && (!gone || this.test.phase === 'watch')) this.step(t, r.bodies[0]);
    this.view = this.describe(r);
    const text = JSON.stringify(this.view);
    if (text !== this.lastView) { this.lastView = text; this.emit('view', this.view); }
  }

  // What the screens show
  describe({ calibration: c, missing, near }) {
    const { test, setup: { count, hands } } = this, base = { count, hands };
    if (test && test.phase === 'done') return { ...base, phase: 'done', summary: test.summary, note: advice(this.pace.test) };
    base.slow = advice(this.pace.seen);
    if (c) {
      const note = c.ok && !c.knees ? 'Knees not in view: squats and lunges won\'t count' : '';
      const lights = [this.pipe.calibration.camera, lightLight(this.box ? this.bright.player : null, this.bright.whole), placeLight(this.pipe.calibration.bodies, c.place || '')].filter(Boolean);
      return { ...base, phase: 'calibrate', ok: c.ok, message: c.message, progress: Math.round(c.progress * 15) / 15, note, lights, stuck: !!c.stuck };
    }
    const who = count === 2 ? `Player ${missing + 1}, step` : 'Step';
    const message = missing < 0 || (test && missing > 0) ? '' : near ? `${who} back. Show your head and hips` : `${who} back into view`; // only Player 1 is tested
    return { ...base, phase: 'play', message, near: !!near && !!message, test: test ? test.view : null };
  }

  // Shot test. It records itself, with a note of what was asked for, so misses can be studied later.

  get testing() { return !!this.test && !this.test.quick && this.test.phase !== 'done'; }

  // The short lesson on the court, or all the shots. Nothing is recorded, and it ends by itself
  teach(kind) {
    this.test = new QuickLesson(performance.now(), kind === 'shots' ? SHOTS : LESSON);
    this.test.sure = !advice(this.pace.seen);
    this.emit('cue', 'tip', QUICK.stage(this.test));
  }

  startTest() {
    this.saveRecording(); // never throw away one that wasn't saved
    this.test = new ShotTest(performance.now());
    this.record('shot-test');
    this.pace.test = [];
    this.emit('cue', 'ready', WORDS.stage(STAGES[0]));
  }

  step(t, state) {
    const { test, recorder } = this, news = test.tick(t, this.pipe.detectors[0].spot, state);
    if (!news) return;
    if (test.quick) {
      this.emit('cue', news === 'try' || news === 'done' ? 'ready' : 'tip', QUICK[news](test));
      if (news === 'done') { this.test = null; this.emit('changed'); }
      return;
    }
    const stage = STAGES[test.stage];
    if (recorder) recorder.mark(t, news, { want: news === 'done' ? null : stage.type });
    if (news === 'go') this.emit('cue', 'go');
    else if (WORDS[news]) this.emit('cue', news === 'nudge' || news === 'place' ? 'tip' : 'ready', WORDS[news](stage, test));
    else {
      this.emit('cue', 'done', 'Test finished.');
      if (recorder) recorder.closed = true;
      this.emit('changed');
    }
  }

  stopTest() {
    this.testDue = '';
    if (!this.test) return;
    if (this.testing && this.recorder) { // even half a test is worth keeping
      if (this.recorder.data.marks.some((m) => m.kind === 'try' || m.kind === 'go')) this.saveRecording();
      else this.recorder = null;
    }
    this.test = null;
    this.emit('changed');
  }

  record(name) {
    const { count, hands, sport } = this.setup, { videoWidth, videoHeight } = this.video;
    this.recorder = new Recorder({ version: VERSION, sport, count, hands: [...hands], browser: navigator.userAgent, camera: `${videoWidth}x${videoHeight}`, shutter: this.sharp?.text || 'automatic', light: Math.round(this.bright.player ?? this.bright.whole ?? 0), tracker: this.tracker && this.tracker.delegate }, name);
    this.emit('changed');
  }

  saveRecording() {
    if (!this.recorder) return;
    this.recorder.save();
    this.recorder = null;
    this.emit('changed');
  }
}

// What to do when tracking has been too slow
export function advice(list) {
  if (list.length < 3) return '';
  const { fps } = [...list].sort((a, b) => a.fps - b.fps)[list.length >> 1];
  if (fps >= SLOW) return '';
  return list.filter((q) => q.dim).length * 2 > list.length ? `Only ${fps} pictures a second. Turn on more light` : `Tracking is slow, ${fps} a second. Plug in the charger and close other apps`;
}

// What to say about a practice swing, or about none
const verdict = (v) => (v.quick && v.right ? `Yes!${v.type && !v.any ? ` That's a ${v.read}.` : ''}${v.more ? ' Once more.' : ''}` : v.right ? (v.more ? 'Yes! Once more.' : 'Yes!') : `${v.read ? `That was a ${v.read}` : v.last === 'missed' ? 'No swing seen' : 'Start in the ring'}. ${v.tip}.`);
const WORDS = {
  stage: (s) => (s.type ? `${s.title}. ${s.like}. ${s.hint}.` : `${s.title}. ${s.hint}.`),
  try: () => 'Your turn. Put your hand in the ring, then swing.',
  nudge: (s, test) => verdict(test.view),
  ready: () => 'Now ten times. Hand in the ring, wait for the beep, then swing.',
  place: (s) => `${s.place}.`,
  back: (s) => (s.type ? `Carrying on. ${s.title}. Swing on each beep.` : `Carrying on. ${s.title}.`),
};

// The same for the lesson on the court: short, because the coach shows it meanwhile
const QUICK = {
  stage: (q) => (q.now.any ? `${q.now.like}. Watch the coach.` : `${q.now.title}. ${q.now.hint}.`),
  try: () => 'Your turn.',
  right: () => 'Yes!',
  nudge: (q) => `${q.view.tip}.`,
  done: () => 'Well done!',
};

// Whether this computer is better off with the small picture
function narrow(yes) { try { if (yes) localStorage.setItem('narrow', '1'); return localStorage.getItem('narrow') === '1'; } catch { return false; } }

// Average brightness, 0 to 255, of the whole picture and of the box round the player's head and chest
let tiny = null;
function brightness(video, box) {
  tiny ??= document.createElement('canvas');
  tiny.width = 32;
  tiny.height = 24;
  const g = tiny.getContext('2d', { willReadFrequently: true });
  g.drawImage(video, 0, 0, 32, 24);
  const d = g.getImageData(0, 0, 32, 24).data, [x1, y1, x2, y2] = box ? [box[0] * 32, box[1] * 24, box[2] * 32, box[3] * 24] : [0, 0, 0, 0];
  let sum = 0, mine = 0, n = 0;
  for (let y = 0, i = 0; y < 24; y++) {
    for (let x = 0; x < 32; x++, i += 4) {
      const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
      sum += v;
      if (x + 0.5 > x1 && x + 0.5 < x2 && y + 0.5 > y1 && y + 0.5 < y2) { mine += v; n++; }
    }
  }
  return { whole: sum / 768, player: n ? mine / n : null };
}
