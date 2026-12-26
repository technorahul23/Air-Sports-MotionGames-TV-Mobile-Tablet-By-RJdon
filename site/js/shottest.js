// The guided test. For each shot: watch an example, try it, then ten on the beeps. Last comes a spell of everyday movement that must trigger nothing.
// Every shot starts with the hand in a ring. The beep waits until the hand rests there, so bringing the arm back is never taken for the answer.
import { pathOf, watchTime } from './lesson.js';

// near: how far from the middle of the ring the hand may be, in torsos. From anywhere in it the swing must be read right:
// a clear that starts higher looks like a drive, and a drop that starts lower is too short to see.
export const STAGES = [
  { type: 'smash', title: 'Smash', like: 'Like throwing a ball hard at the floor', place: 'Hand up by your ear', how: 'Swing down hard', near: 0.3 },
  { type: 'clear', title: 'High clear', like: 'Like throwing a ball up high, underarm', place: 'Hand down by your thigh', how: 'Swing up over your head', near: 0.25 },
  { type: 'drive', title: 'Drive', like: 'Like swatting a fly off a wall, sideways', place: 'Hand out to the side', how: 'Swing flat across your chest', near: 0.35 },
  { type: 'drop', title: 'Drop', like: 'Like patting a shelf level with your ribs, and leaving your hand there', place: 'Hand by your shoulder', how: 'Tap quickly down to your ribs, then stop', near: 0.2 },
  { type: null, title: 'No swings', like: '', place: '', how: 'Stand, walk about, scratch your head' },
];
// The short lesson on the court, before the first match. Any swing serves, so the first part teaches what a swing is.
// once: one right swing is enough. lead: ms more before the example begins, because more is said. step: a step this way instead of a swing
const SERVE = { type: 'serve', any: true, once: true, lead: 2200, title: 'Serve', like: 'A swing is one quick move of your hand, from START to END. Then stop', place: 'Hand low, by your thigh', how: 'Swing up, across your body', near: 0.35 };
const [SMASH, CLEAR, DRIVE, DROP] = STAGES;
export const LESSON = [
  SERVE, SMASH, CLEAR,
  { type: null, step: 'right', title: 'Step', like: 'Your player steps when you step', place: '', how: 'Take one big step to your right' },
];
// All of it, behind "Learn the shots"
export const SHOTS = [
  SERVE, SMASH, CLEAR, DRIVE, DROP,
  LESSON[3],
  { type: null, step: 'forward', title: 'Step forward', like: 'For a soft shot that falls just over the net', place: '', how: 'Take one big step to the TV' },
  { type: null, step: 'back', title: 'Step back', like: 'For a high shot over your head', place: '', how: 'Take one big step back' },
];
for (const s of [...STAGES, ...SHOTS]) s.hint = s.place ? `${s.place}. ${s.how}` : s.how;
const NAMES = { smash: 'smash', clear: 'high clear', drive: 'drive', drop: 'drop' };
// What to change, by the shot that was asked for and the one that was read
const TIPS = {
  smash: { clear: 'Start high. Keep your hand by your ear', drive: 'Start higher, above your shoulder. Swing down', drop: 'Swing harder', missed: 'Swing faster' },
  clear: { smash: 'Start low, by your thigh', drive: 'Start lower, by your thigh. Go straight up', drop: 'Swing up, and harder', missed: 'Swing up faster' },
  drive: { smash: 'Start at chest height, not above', clear: 'Keep your hand at chest height', drop: 'Swing harder, right across', missed: 'Swing faster, right across' },
  drop: { smash: 'Much smaller and softer', clear: 'Go down, not up. Start at your shoulder', drive: 'Softer, and down, not sideways', missed: 'Tap quickly down to your ribs, then hold still' },
};
export const TRIES = 10;
const WATCH = 11500, TRY = 25000, NUDGE = 6000, LEARNED = 2, PRAISE = 1200; // practice ends after two right ones, or when the time is up
const READY = 5000, WINDOW = 2200, LATE = 250, SHOWN = 600, REST = 700, QUIET = 15000;
const STEADY = 500, UNEVEN = 1000; // the hand rests in the ring this long before a beep, and up to a second more, so the beep can't be guessed
const REMIND = 2500, PATIENCE = 8000; // no hand in the ring: say where it goes, and in the end beep anyway
const SETTLED = 250, FRESH = 1000, BACK = 3000; // a practice swing counts if the hand rested in the ring shortly before. Others soon after are the arm coming back
const AWAY = 1500; // paused for this long: the page was hidden, the phone was locked, or the player walked away
export const EARLY = 150; // a swing this long before its beep still counts

export class ShotTest {
  constructor(t, rnd = Math.random) {
    this.rnd = rnd;
    this.stage = 0;
    this.results = STAGES.map(() => []);
    this.extra = STAGES.map(() => 0);
    this.early = null;
    this.goAt = Infinity;
    this.last = t;
    this.show(t);
  }

  // A new shot begins with its example. The last part has none.
  show(t) {
    this.trial = [];
    this.from = t; // tells the screens to start the example from the beginning
    this.quiet = '';
    this.placed = false;
    this.since = Infinity; // in the ring since then
    this.rested = -Infinity; // last time the hand rested in the ring
    this.phase = STAGES[this.stage].type ? 'watch' : 'ready';
    this.until = t + (this.phase === 'watch' ? WATCH : READY);
  }

  get learned() { return this.trial.filter((g) => g === STAGES[this.stage].type).length >= LEARNED; }

  // Call often, with the playing hand's place: [x, y] in torsos from the middle of the shoulders, x outwards, or null when it isn't seen.
  // Not calling it for a while pauses the test: the page was hidden, or the player is out of view.
  // Returns 'stage', 'try', 'nudge', 'ready', 'place', 'go', 'back' or 'done' when something new begins.
  tick(t, hand) {
    const away = t - this.last;
    this.last = t;
    if (this.phase === 'done') return null;
    this.look(t, hand, away > AWAY);
    if (away > AWAY) { // start this part again, but keep what was scored. The try that was cut short is asked for again.
      this.early = null;
      if (this.phase === 'watch' || this.phase === 'try') { this.show(t); return 'stage'; }
      if (STAGES[this.stage].type ? this.results[this.stage].length >= TRIES : this.phase === 'rest') { this.phase = 'rest'; this.until = t + REST; return null; } // this part was finished
      this.phase = 'ready';
      this.until = t + READY;
      return 'back';
    }
    const { type } = STAGES[this.stage], got = this.results[this.stage];
    if (this.phase === 'try' && this.learned) this.until = Math.min(this.until, t + PRAISE);
    if (this.phase === 'go' && type && got.length === this.tries) this.until = Math.min(this.until, t + SHOWN); // answered: no need to wait
    if (this.phase === 'place') {
      const waited = t - this.asked;
      if (t - Math.max(this.since, this.asked) >= this.need || waited >= PATIENCE) return this.beep(t);
      if (this.placed || this.reminded || waited < REMIND) return null;
      this.reminded = true;
      return 'place';
    }
    if (t < this.until) {
      if (this.phase !== 'try' || this.learned || t - this.heard < NUDGE) return null;
      this.quiet = this.rested > this.heard ? 'missed' : 'unplaced'; // nothing for a while: say how to be seen, or where to start
      this.heard = t;
      return 'nudge';
    }
    if (this.phase === 'watch') { this.phase = 'try'; this.until = t + TRY; this.heard = t; return 'try'; }
    if (this.phase === 'try') { this.phase = 'ready'; this.until = t + READY; return 'ready'; }
    if (this.phase === 'go') {
      if (type && got.length < this.tries) got.push('missed');
      this.phase = 'rest';
      this.until = t + REST;
      return null;
    }
    if (type && got.length < TRIES) {
      this.phase = 'place';
      this.asked = t;
      this.need = STEADY + UNEVEN * this.rnd();
      this.reminded = false;
      return null;
    }
    if (this.phase === 'ready') return this.beep(t); // the last part
    this.dropEarly();
    if (++this.stage === STAGES.length) { this.phase = 'done'; return 'done'; }
    this.show(t);
    return 'stage';
  }

  // Is the hand in the ring? Shaky tracking at the edge mustn't make it flicker.
  look(t, hand, fresh) {
    const { type, near } = STAGES[this.stage], start = type && pathOf(type)[0];
    this.placed = !!hand && !!type && Math.hypot(hand[0] - start[0], hand[1] - start[1]) < near * (this.placed ? 1.2 : 1);
    this.since = !this.placed ? Infinity : fresh ? t : Math.min(this.since, t);
    if (t - this.since >= SETTLED) this.rested = t;
  }

  beep(t) {
    const { type } = STAGES[this.stage], got = this.results[this.stage];
    this.phase = 'go';
    this.goAt = t;
    this.tries = got.length + 1;
    this.until = t + (type ? WINDOW + LATE : QUIET);
    if (type && this.early && this.early.at >= t - EARLY) { got.push(this.early.type); this.early = null; }
    this.dropEarly();
    return 'go';
  }

  // at is when the player hit, so a message that arrives a little late still counts for the right beep.
  // Returns true when there is something to tell the player about a practice swing.
  shot(type, at) {
    if (this.phase === 'done' || this.phase === 'watch') return false;
    if (this.phase === 'try') {
      const started = at - this.rested < FRESH;
      if (this.learned || (!started && at - this.heard < BACK)) return false;
      this.heard = Math.max(this.heard, at);
      this.quiet = started ? '' : 'unplaced';
      if (started) this.trial.push(type);
      this.rested = -Infinity; // the next one has to start there again
      return true;
    }
    if (this.phase !== 'go') { this.dropEarly(); this.early = { type, at, rest: this.phase !== 'ready' }; return false; } // perhaps just before the beep
    const got = this.results[this.stage];
    if (!STAGES[this.stage].type) got.push(type);
    else if (got.length < this.tries && at >= this.goAt - EARLY && at <= this.goAt + WINDOW) got.push(type); // only the first swing after each beep counts
    else this.extra[this.stage]++;
    return false;
  }

  // A swing between beeps that wasn't early for the next one is an extra. While getting ready, people just move about.
  dropEarly() { if (this.early && this.early.rest) this.extra[this.stage]++; this.early = null; }

  get view() {
    const s = STAGES[Math.min(this.stage, STAGES.length - 1)];
    const trying = this.phase === 'try';
    const got = trying ? this.trial : this.results[Math.min(this.stage, STAGES.length - 1)];
    const last = (trying && this.quiet) || got[got.length - 1] || '', right = last === s.type, start = s.type && pathOf(s.type)[0];
    return {
      type: s.type, title: s.title, like: s.like, hint: s.hint, phase: this.phase, from: this.from,
      ring: start && ['try', 'ready', 'place', 'rest'].includes(this.phase) ? { x: start[0], y: start[1], r: s.near, in: this.placed } : null,
      tries: !s.type ? 0 : trying ? LEARNED : TRIES,
      marks: trying ? got.filter((g) => g === s.type).map(() => true) : got.map((g) => g === s.type),
      last, wait: this.phase === 'go' && got.length < this.tries,
      right, more: trying && right && !this.learned, read: NAMES[last] || '', tip: !s.type || !last || right ? '' : last === 'unplaced' ? s.place : TIPS[s.type][last],
    };
  }

  get summary() {
    return STAGES.map((s, i) => {
      const got = this.results[i];
      const wrong = {};
      for (const g of got) if (g !== s.type) wrong[g] = (wrong[g] || 0) + 1;
      const notes = Object.entries(wrong).map(([k, n]) => (k === 'missed' ? `${n} missed` : `${n} read as ${k}`));
      if (this.extra[i]) notes.push(`${this.extra[i]} other swing${this.extra[i] > 1 ? 's' : ''} between beeps`);
      const detail = notes.join(', ');
      const good = s.type ? got.filter((g) => g === s.type).length : 0;
      return { title: s.title, score: s.type ? `${good}/${TRIES}` : `${got.length} false`, ok: s.type ? good >= 9 : got.length === 0, detail };
    });
  }
}

// ms for the example step, metres that count as a step, ms to enjoy a right answer, the longest time for one part, ms until a hint, and ms in which the arm is still coming back
const WALK = 3200, STRIDE = 0.24, WON = 1500, ENOUGH = 13000, HURRY = 5500, RETURN = 2000;
const WAYS = { right: ['x', 1], left: ['x', -1], forward: ['z', 1], back: ['z', -1] };

// The short lesson: each swing once slowly and once at real speed, then the player does it and is told at once whether it was right.
// No beeps and no scores. Everybody gets through: after 13 seconds it goes on by itself.
export class QuickLesson {
  constructor(t, stages = LESSON) {
    Object.assign(this, { quick: true, stages, stage: 0, last: t, sure: true }); // sure: the camera is fast enough to say which swing it was
    this.show(t);
  }

  get now() { return this.stages[Math.min(this.stage, this.stages.length - 1)]; }
  get need() { return this.now.type && !this.now.once ? 2 : 1; }
  get learned() { return this.right >= this.need; }

  show(t) {
    const s = this.now;
    Object.assign(this, { phase: 'watch', from: t, right: 0, read: '', good: false, quiet: '', placed: false, since: Infinity, rested: -Infinity, wonAt: Infinity });
    this.until = t + (s.type ? (s.lead || 0) + watchTime(s.type) : WALK);
  }

  // Their turn
  begin(t) { this.phase = 'try'; this.from = this.heard = t; this.judged = t - RETURN / 2; this.base = null; }

  next(t) {
    if (++this.stage >= this.stages.length) { this.phase = 'done'; return 'done'; }
    this.show(t);
    return 'stage';
  }

  // Like ShotTest.tick(). state: how the body moves, see MotionReader. Returns 'stage', 'try', 'right', 'nudge' or 'done' when something new begins
  tick(t, hand, state = null) {
    const away = t - this.last > AWAY, s = this.now;
    this.last = t;
    if (this.phase === 'done') return null;
    if (away) { this.show(t); return 'stage'; }
    if (s.step && this.phase === 'watch' && WAYS[s.step][0] === 'z' && !Number.isFinite(state?.z)) return this.next(t); // this camera can't tell how far away they are
    if (s.type) {
      const [x, y] = pathOf(s.type)[0];
      this.placed = !!hand && Math.hypot(hand[0] - x, hand[1] - y) < s.near * (this.placed ? 1.2 : 1);
      this.since = this.placed ? Math.min(this.since, t) : Infinity;
      if (t - this.since >= SETTLED) this.rested = t;
    }
    if (this.learned) return t - this.wonAt > WON ? this.next(t) : null;
    if (this.phase === 'watch') { if (t < this.until) return null; this.begin(t); return 'try'; }
    if (s.step) {
      const [axis, way] = WAYS[s.step], at = state ? state[axis] : null;
      if (Number.isFinite(at)) {
        this.base ??= at;
        this.base = way > 0 ? Math.min(this.base, at) : Math.max(this.base, at); // a small step the other way first makes the real one count from there
        if ((at - this.base) * way > STRIDE) { this.right = 1; this.good = true; this.wonAt = this.heard = t; return 'right'; }
      }
    }
    if (t - this.from > ENOUGH) return this.next(t);
    if (t - this.heard < HURRY) return null;
    this.heard = t;
    this.quiet = 'missed';
    this.good = false;
    return 'nudge';
  }

  // Returns true when there is something to tell about this swing
  shot(type, at) {
    const s = this.now, good = s.any || !this.sure || type === s.type;
    if (this.phase === 'done' || !s.type || this.learned) return false;
    if (this.phase === 'watch') { if (s.any || !good) return false; this.begin(at); } // swinging along with the example: a right one counts
    else if (!good && at - this.rested >= FRESH && at - this.judged < RETURN) return false; // the arm coming back, or going to its place
    this.judged = at;
    this.heard = Math.max(this.heard, at);
    this.quiet = '';
    this.read = type;
    this.good = good;
    if (good && ++this.right >= this.need) this.wonAt = at;
    return true;
  }

  get view() {
    const s = this.now, trying = this.phase === 'try', start = s.type && pathOf(s.type)[0], read = NAMES[this.read] || '', last = this.quiet || this.read || (this.good ? 'step' : '');
    return {
      quick: true, index: this.stage + 1, of: this.stages.length, type: s.type, step: s.step || '', any: !!s.any, title: s.title, like: s.like, hint: s.hint, place: s.place, how: s.how,
      phase: this.phase, from: this.from, lead: s.lead || 0,
      ring: start && trying ? { x: start[0], y: start[1], r: s.near, in: this.placed } : null,
      tries: this.need, marks: Array(Math.min(this.right, this.need)).fill(true),
      last, wait: false, right: this.good && !!last, more: this.good && !this.learned, read: this.good && s.type && !s.any ? NAMES[s.type] : read,
      tip: this.good || !last ? '' : s.step ? s.how : this.quiet ? (s.any ? 'One quick swing, from START to END' : TIPS[s.type].missed) : TIPS[s.type][this.read],
    };
  }
}
