// TV page: what this screen can do, how good the link to the phone is, and the players the phone sees.
import { DEV, VERSION } from './config.js';
import { CONFIGS, FrameMeter, decide, passed } from './check.js';
import { TvLink, joinUrl } from './net.js';
import { qrcode } from '../lib/qrcode/qrcode.js';
import { $, show, keepAwake, HELP } from './ui.js';
import { tone, crack, cue } from './sound.js';
import { draw } from './practice.js';

const WARM_UP = DEV.testSeconds ? 500 : 3000;
const TEST = (DEV.testSeconds || 12) * 1000;

const result = { webgl2: false, chip: 'unknown', browser: '', awake: false, runs: [], cost: null, sound: 'not tried', crashed: false };
const remote = { up: 0, down: 0, left: 0, right: 0, ok: 0, pointer: 0, click: 0 };
const dot = { x: 0.5, y: 0.5, down: false, at: -Infinity };
const seen = { view: null, now: null, before: null, at: 0, last: 0, shots: [], starts: [], fresh: false };
let picked = false; // the viewer chose a screen, so stop switching by itself
let audio, scene = null, meter = new FrameMeter(), testing = false, link;

export async function startTv(context) {
  audio = context;
  document.body.className = 'tv';
  show(`
    <div id="stage"></div>
    <canvas id="players" width="1280" height="720" hidden></canvas>
    <div class="safe">
      <section class="panel results">
        <h2>TV check <small>${VERSION}</small></h2>
        <dl>
          <dt>1 WebGL 2</dt><dd id="r-gl">…</dd>
          <dt>2 Chip</dt><dd id="r-chip">…</dd>
          <dt>3 Browser</dt><dd id="r-browser">…</dd>
          <dt>4 Speed</dt><dd id="r-speed">starting</dd>
          <dt>5 Link</dt><dd id="r-link">no phone yet</dd>
          <dt>6 Remote</dt><dd id="r-remote"><i data-k="up">▲</i><i data-k="down">▼</i><i data-k="left">◀</i><i data-k="right">▶</i><i data-k="ok">OK</i><i data-k="pointer">Pointer</i></dd>
          <dt>7 Sound</dt><dd id="r-sound">not tried</dd>
          <dt>8 Stay on</dt><dd id="r-awake">…</dd>
          <dt>9 Tracking</dt><dd id="r-track">no camera yet</dd>
        </dl>
      </section>
      <section class="panel pair">
        <div id="qr"><canvas></canvas><p>Scan with your phone's camera</p></div>
        <p id="letters" class="letters"></p>
        <p id="linked" class="linked" hidden></p>
        <p id="hint" class="hint">Getting a code…</p>
      </section>
      <section class="panel verdict">
        <div><h3 id="v-title">Testing the speed of this screen…</h3><p id="v-text">Please wait. This takes up to 45 seconds.</p></div>
        <p id="live" class="live"></p>
        <nav><button id="sound">Test sound</button><button id="heard" hidden>I heard it</button><button id="silent" hidden>No sound</button><button id="again" disabled>Run speed test again</button><button id="swap" hidden>Show players</button></nav>
      </section>
    </div>
    <div id="dot" class="dot" hidden></div>`);

  watchRemote();
  $('#sound').addEventListener('click', testSound);
  $('#heard').addEventListener('click', () => heard('heard'));
  $('#silent').addEventListener('click', () => heard('no sound'));
  $('#again').addEventListener('click', speedTest);
  $('#swap').addEventListener('click', () => { picked = true; practice(!document.body.classList.contains('practice')); });
  $('#sound').focus();

  connect();
  requestAnimationFrame(frame);
  result.awake = await keepAwake();
  result.browser = await browserName();
  readGraphics();
  paintResults();
  if (result.webgl2) speedTest();
  else finish();
}

// 1 to 3: what this browser is

function readGraphics() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) { result.chip = 'no 3D graphics'; return; }
  result.webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const angle = /^ANGLE \([^,]+, (.+?)(?: \(0x[\da-f]+\))?(?: Direct3D.*)?(?:, .*)?\)$/i.exec(raw);
  result.chip = (angle ? angle[1] : raw).slice(0, 60);
  const lose = gl.getExtension('WEBGL_lose_context');
  if (lose) lose.loseContext(); // give the memory back before the speed test
}

async function browserName() {
  const ua = navigator.userAgent;
  const find = (re) => (re.exec(ua) || [])[1];
  let version = find(/Chrome\/([\d.]+)/), system = find(/Android ([\d.]+)/), model = '';
  if (navigator.userAgentData) {
    try {
      const d = await navigator.userAgentData.getHighEntropyValues(['fullVersionList', 'platformVersion', 'model']);
      const chromium = (d.fullVersionList || []).find((b) => /Chrom|WebView/i.test(b.brand));
      if (chromium) version = chromium.version;
      if (d.platform === 'Android' && d.platformVersion) system = d.platformVersion.replace(/(\.0)+$/, '');
      model = d.model || '';
    } catch { /* the plain version is good enough */ }
  }
  const name = version ? `Chrome ${version.replace(/(\.0)+$/, '')}` : find(/((?:Firefox|Version)\/[\d.]+)/) || ua.slice(0, 40);
  return [name, system && `Android ${system}`, model].filter(Boolean).join(', ');
}

// 4: speed

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function speedTest() {
  if (testing) return;
  testing = true;
  $('#swap').hidden = true;
  $('#again').disabled = true;
  result.runs = [];
  $('#v-title').textContent = 'Testing the speed of this screen…';
  $('#v-text').textContent = 'Please wait. This takes up to 45 seconds.';
  result.crashed = false;
  for (const config of CONFIGS) {
    $('#r-speed').textContent = `testing ${config.name}…`;
    try { useScene((await import('./scene.js')).createScene, config); } catch (e) { result.crashed = true; console.error(e); break; }
    let good = false;
    while (!good) { // start again if the page was hidden, because frames stop then
      await wait(WARM_UP);
      meter = new FrameMeter();
      let hidden = document.hidden;
      const note = () => { hidden = true; };
      document.addEventListener('visibilitychange', note);
      await wait(TEST);
      document.removeEventListener('visibilitychange', note);
      good = !hidden;
    }
    if (result.crashed) break; // frames counted after a crash mean nothing
    const run = { name: config.name, lite: config.lite, smooth: config.smooth, fps: meter.fps, slowest: Number.isFinite(meter.slowest) ? meter.slowest : 0 };
    result.runs.push(run);
    result.cost = scene.cost;
    if (passed(run)) break;
  }
  testing = false;
  finish();
}

function useScene(createScene, config) {
  if (scene) scene.dispose();
  scene = null;
  const canvas = document.createElement('canvas');
  $('#stage').replaceChildren(canvas);
  scene = createScene(canvas, config);
  canvas.addEventListener('webglcontextlost', () => {
    if (!canvas.isConnected) return; // we closed this one ourselves
    result.crashed = true;
    scene = null;
    paintResults();
  });
}

let doneAt = Infinity;
function finish() {
  doneAt = performance.now();
  const v = decide(result.webgl2, result.runs);
  const win = result.runs.find(passed);
  try { if (win) localStorage.setItem('screen', JSON.stringify({ smooth: win.smooth })); } catch { /* private window */ } // the game starts with this
  $('#v-title').textContent = v.title;
  $('#v-text').textContent = v.text;
  document.body.dataset.verdict = v.mode;
  $('#again').disabled = !result.webgl2;
  meter = new FrameMeter();
  paintResults();
}

let shownSecond = -1;
function frame(t) {
  requestAnimationFrame(frame);
  const playing = document.body.classList.contains('practice');
  if (playing) drawPlayers();
  else if (scene) scene.render(t);
  if (document.hidden) return;
  meter.add(t);
  if (meter.bucket !== shownSecond) {
    shownSecond = meter.bucket;
    $('#live').textContent = scene && meter.bucket ? `Now ${meter.latest} FPS${testing ? '' : `, lowest ${meter.slowest}`}` : '';
  }
  const spot = $('#dot');
  const visible = t - dot.at < 1000;
  if (spot.hidden === visible) spot.hidden = !visible;
  if (visible) {
    spot.style.transform = `translate3d(${dot.x * innerWidth}px, ${dot.y * innerHeight}px, 0) scale(${dot.down ? 1 : 0.6})`;
  }
}
// The players, as the phone sees them

function practice(on) {
  document.body.classList.toggle('practice', on);
  $('#players').hidden = !on;
  $('#stage').hidden = on;
  $('#swap').textContent = on ? 'Show TV check' : 'Show players';
  $('#swap').focus();
  meter = new FrameMeter();
}

// Positions are a little old when they arrive, so carry each point on by up to 60 ms at its last speed.
function ahead() {
  const { now: a, before: b } = seen, age = Math.min(60, Math.max(0, performance.now() - seen.at)), dt = seen.at - seen.last;
  return a.map((p, i) => (!p || !b || !b[i] || dt <= 0 || dt > 120 ? p : p.map((q, k) => ({
    x: q.x + ((q.x - b[i][k].x) / dt) * age, y: q.y + ((q.y - b[i][k].y) / dt) * age, ok: q.ok,
  }))));
}

function drawPlayers() {
  const now = performance.now(), live = seen.now && now - seen.at < 500;
  draw($('#players').getContext('2d'), 1280, 720, { players: live ? ahead() : [], view: seen.view || { phase: 'play', message: 'Waiting for the camera' }, shots: seen.shots, starts: seen.starts, now });
  if (seen.fresh) { seen.fresh = false; link.drawn(seen.at); }
}

document.addEventListener('visibilitychange', () => { if (!testing) meter = new FrameMeter(); });

// 5: link

function connect() {
  link = new TvLink();
  link.on('code', (code) => {
    drawQr(joinUrl(code));
    $('#letters').textContent = code;
    if (link.state !== 'connected') $('#hint').textContent = hintFor(link.state);
  });
  link.on('state', (state) => {
    const on = state === 'connected';
    document.body.classList.toggle('linked', on);
    if (!on) { seen.view = null; $('#r-track').textContent = 'no camera yet'; }
    $('#qr').hidden = $('#letters').hidden = on || state === 'lost';
    $('#linked').hidden = !(on || state === 'lost');
    $('#linked').textContent = on ? 'Phone connected' : 'Phone lost';
    $('#hint').textContent = hintFor(state);
    if (!on) $('#r-link').textContent = state === 'lost' ? 'lost, waiting for the phone' : 'no phone yet';
    if (on) sendReport();
  });
  link.on('problem', (p) => { if (link.state !== 'connected') $('#hint').textContent = p ? HELP[p].join('. ') : hintFor(link.state); });
  link.on('hello', sendReport);
  link.on('dot', (p) => { dot.x = p.x; dot.y = p.y; dot.down = p.down; dot.at = performance.now(); });
  link.on('pose', (points, at) => {
    const players = points.map((p) => p && p.map((q) => ({ ...q }))); // the next packet reuses the same objects
    Object.assign(seen, { before: seen.now, last: seen.at, now: players, at, fresh: true });
    $('#swap').hidden = testing; // the speed test needs the 3D scene
    // Move on by itself once the checks are done, the result has been up for a while, and someone is in view
    if (!picked && !testing && result.sound !== 'not tried' && performance.now() - doneAt > 10000 && players.some(Boolean) && !document.body.classList.contains('practice')) practice(true);
  });
  link.on('view', (v) => {
    if (!v || typeof v.phase !== 'string') return;
    // The shot test needs the big screen, unless the viewer went back to the checks during it
    if (v.test && !testing && !document.body.classList.contains('practice') && (!picked || !(seen.view && seen.view.test))) practice(true);
    seen.view = v;
  });
  link.on('start', (e) => { seen.starts[e.player] = performance.now(); if (audio) crack(audio); });
  link.on('shot', (e) => { seen.shots[e.player] = { ...e, shown: performance.now() }; });
  link.on('cue', (c) => cue(audio, c.kind, c.words));
  link.on('stats', () => {
    $('#r-track').textContent = trackText();
    $('#r-link').textContent = linkText();
    const s = link.stats;
    const slow = s.path === 'relayed' || s.ping > 50 || s.slow;
    if (link.state === 'connected') $('#hint').textContent = slow ? 'Slow link. Use the same 5 GHz Wi-Fi for both, not a guest network, and set the TV picture to Game mode.' : hintFor('connected');
    sendReport();
  });
  link.start();
}

const hintFor = (state) => ({
  starting: 'Getting a code…',
  waiting: `Or open ${location.host} on the phone and enter the code.`,
  connected: 'Open Finger test on the phone. The glowing dot should follow your finger.',
  lost: 'Unlock the phone and tap Resume. A new QR code shows in 10 seconds.',
}[state]);

function linkText() {
  if (!link || link.state !== 'connected') return 'no phone yet';
  const s = link.stats;
  const old = link.phoneVersion && link.phoneVersion !== VERSION ? `, phone has ${link.phoneVersion}: reload it` : '';
  return `${s.path || 'checking'}, ${s.ping} ms (worst ${s.worst}), ${s.late.toFixed(1)}% late${s.slow ? ', slow link' : ''}${old}`;
}

function trackText() {
  const p = link.phonePerf;
  if (!p) return 'no camera yet';
  return `${p.fps} FPS, ${p.ms} ms a frame (${p.on})${link.stats.lag ? `, on screen after ${link.stats.lag} ms` : ''}`;
}

function drawQr(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount(), cell = 8, edge = 4;
  const canvas = $('#qr canvas');
  canvas.width = canvas.height = (n + edge * 2) * cell;
  canvas.dataset.url = url;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + edge) * cell, (r + edge) * cell, cell, cell);
}

// 6: remote. TV Bro turns the arrows into a pointer, so either way of working is fine.

function watchRemote() {
  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok' };
  const mark = (k) => {
    if (!k || remote[k]) return;
    remote[k] = 1;
    const light = $(`#r-remote [data-k="${k}"]`);
    if (light) light.className = 'on';
    sendReport();
  };
  addEventListener('keydown', (e) => mark(keys[e.key]), true);
  addEventListener('pointermove', () => mark('pointer'));
  addEventListener('click', (e) => { mark('ok'); if (e.detail) mark('click'); }, true);
}
const remoteText = () => {
  const arrows = remote.up && remote.down && remote.left && remote.right;
  return `arrows ${arrows ? 'yes' : 'no'}, OK ${remote.ok ? 'yes' : 'no'}, pointer ${remote.pointer ? 'yes' : 'no'}`;
};

// 7: sound. Three rising notes, then a racket crack.

async function testSound() {
  if (!audio) { heard('not supported'); return; }
  await Promise.race([audio.resume(), wait(1000)]);
  [523, 659, 784].forEach((f, i) => tone(audio, f, i * 0.16));
  crack(audio, 0.75);
  $('#r-sound').textContent = audio.state === 'running' ? 'did you hear it?' : 'blocked, press it again';
  $('#heard').hidden = $('#silent').hidden = false;
  $('#heard').focus();
}

function heard(answer) {
  const delay = audio ? Math.round(((audio.baseLatency || 0) + (audio.outputLatency || 0)) * 1000) : 0;
  result.sound = answer + (answer === 'heard' && delay ? `, ${delay} ms delay` : '');
  $('#heard').hidden = $('#silent').hidden = true;
  $('#sound').focus();
  paintResults();
}

// Results, on screen and as text on the phone

const speedText = () => {
  const runs = result.runs.map((r) => `${r.name}: ${Math.round(r.fps)} FPS (slowest ${r.slowest})`).join('; ');
  return (runs || (result.webgl2 ? 'not tested' : 'needs WebGL 2')) + (result.crashed ? ', graphics crashed' : '');
};

function paintResults() {
  $('#r-gl').textContent = result.webgl2 ? 'Yes' : 'No';
  $('#r-chip').textContent = result.chip;
  $('#r-browser').textContent = result.browser;
  if (!testing) $('#r-speed').textContent = speedText();
  $('#r-sound').textContent = result.sound;
  $('#r-awake').textContent = result.awake ? 'Yes' : 'No, the screen saver may start';
  sendReport();
}

let lastReport = '';
function sendReport() {
  if (!link || link.state !== 'connected') { lastReport = ''; return; }
  const cost = result.cost ? ` [${result.cost.calls} draw calls, ${result.cost.triangles} triangles]` : '';
  const text = [
    `TV check ${VERSION}: ${testing ? 'still testing' : $('#v-title').textContent}`,
    `1 WebGL 2: ${result.webgl2 ? 'yes' : 'no'}`,
    `2 Chip: ${result.chip}`,
    `3 Browser: ${result.browser}, ${navigator.hardwareConcurrency || '?'} cores, ${navigator.deviceMemory || '?'} GB, page ${innerWidth}x${innerHeight} at ${devicePixelRatio}`,
    `4 Speed: ${testing ? 'still testing' : speedText() + cost}`,
    `5 Link: ${linkText()}`,
    `6 Remote: ${remoteText()}`,
    `7 Sound: ${result.sound}`,
    `8 Stay on: ${result.awake ? 'yes' : 'no'}`,
    `9 Tracking: ${trackText()}`,
  ].join('\n');
  if (text === lastReport) return;
  lastReport = text;
  link.send({ t: 'report', text });
}
