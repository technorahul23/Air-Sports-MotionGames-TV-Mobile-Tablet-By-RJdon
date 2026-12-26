// Phone page. With a TV it is the camera and the remote. Alone it runs the shot test.
import { VERSION } from './config.js';
import { PhoneLink, myTv } from './net.js';
import { Eyes, SLOW, advice } from './eyes.js';
import { draw } from './practice.js';
import { cue, crack, say } from './sound.js';
import { remote } from './game/remote.js';
import { $, show, keepAwake, toFirst, HELP } from './ui.js';

const finger = { x: 0.5, y: 0.5, down: false, moved: false };
const fact = (sel, text) => { if (!finger.down) $(sel).textContent = text; }; // the facts wait while a finger is on the finger test: a longer or shorter one could move it
let link = null, eyes, audio = null, noEyes = ''; // noEyes: why the camera or the tracking doesn't work, a name in HELP
const shots = [], starts = [];

// patient: this phone knows the TV, so it waits for the game to open there
export async function startPhone(code, { patient = false } = {}) {
  document.body.className = code ? 'phone' : 'phone solo';
  show(`
    <header><b>Air Sports TV</b><span>${code ? `Code ${code}` : 'This device only'}</span></header>
    <p id="status" class="status">Starting the camera…</p>
    <p id="open" class="fine" hidden>Is it open already? Then choose "Use a phone as the camera" there, or scan the code on it again.</p>
    <button id="other" class="plain">Back</button>
    <div id="help" class="card help" hidden><h3></h3><p></p><button id="again" class="big blue">Try again</button><button id="skip" class="plain">Connect without the camera</button></div>
    <button id="resume" class="big orange resume" hidden>Tap to resume</button>
    <div id="remote" hidden></div>
    <div id="picture" class="picture"><video id="video" playsinline muted autoplay></video><canvas id="view"></canvas></div>
    <button id="test" class="big blue alone" disabled>Start the shot test</button>
    <p class="fine alone">For each shot: watch, try it, then ten on the beeps. About 6 minutes.</p>
    <div class="options alone">
      <label>Players<select id="count"><option value="1">One</option><option value="2">Two</option></select></label>
      <label>Player 1 plays with<select id="hand0"><option value="right">Right hand</option><option value="left">Left hand</option></select></label>
      <label id="second" hidden>Player 2 plays with<select id="hand1"><option value="right">Right hand</option><option value="left">Left hand</option></select></label>
    </div>
    <p id="advice" class="advice" hidden></p>
    <details id="more"><summary>More</summary>
      <div class="tools"><button id="dim">Dim screen</button><button id="flip">Switch camera</button><button id="place">Set up again</button><button id="record">Record</button></div>
      <details id="fingers" class="paired"><summary>Finger test</summary><div id="pad" class="pad"><span>Drag your finger here.<br>The dot on the TV should follow.</span><i></i></div></details>
      <dl class="facts">
        <div><dt>Camera</dt><dd id="camera">waiting</dd></div>
        <div><dt>Tracking</dt><dd id="tracking">loading</dd></div>
        <div class="paired"><dt>Ping</dt><dd id="ping">–</dd></div>
        <div class="paired"><dt>Link</dt><dd id="path">–</dd></div>
      </dl>
      <details id="report" hidden><summary>TV results</summary><pre></pre><button id="copy" class="plain">Copy the TV results</button></details>
      <p class="fine">Your camera video stays on this device. Recordings hold body points only. Version ${VERSION}</p>
    </details>
    <button id="dark" class="dark" hidden>Still tracking. Tap to brighten.</button>`);
  eyes = new Eyes($('#video'));
  listen();
  setUpButtons();
  eyes.load();

  if (code) {
    link = new PhoneLink(code, { patient });
    wayOut();
    link.on('state', onState).on('stats', onStats).on('slow', (slow) => fact('#path', slow ? 'slow link' : 'checking'))
      .on('problem', (p) => { if (link.state !== 'connected') status(p ? HELP[p].join('. ') : 'Connecting to the TV…'); })
      .on('report', (text) => { $('#report').hidden = false; $('#report pre').textContent = text; })
      .on('screen', showRemote)
      .on('ask', (wish) => { eyes.obey(wish); showChoices(); blind(); });
    $('#copy').addEventListener('click', copyReport);
    setUpPad();
    watchForLock();
  }
  $('#other').addEventListener('click', () => { if (link?.patient) myTv.code = null; toFirst(); });
  $('#skip').addEventListener('click', () => { hideHelp(); $('#camera').textContent = 'off'; pair(); });
  $('#again').addEventListener('click', () => { hideHelp(); begin(); });
  $('#resume').addEventListener('click', async () => {
    $('#resume').hidden = true;
    keepAwake();
    eyes.resting = false;
    link.resume();
    if (eyes.stream && !eyes.filming && await eyes.openCamera() && noEyes !== 'tracker') noEyes = '';
  });
  begin();
}

// A phone that knows its TV joins by itself, so it needs a way to forget it. Any other one can simply go back
function wayOut() {
  $('#other').hidden = link.state === 'connected';
  $('#other').textContent = link.patient ? 'Another TV, or play on this phone' : 'Back';
}

// The camera comes first: once it's allowed, Chrome shares the phone's real local address, which helps pairing.
async function begin() {
  if (!eyes.filming) {
    status('Starting the camera…');
    if (!(await eyes.openCamera())) return;
    if (noEyes !== 'tracker') noEyes = '';
  }
  pair();
}

let started = false;
function pair() {
  keepAwake();
  if (!link) { status(''); return; }
  if (['connected', 'waiting'].includes(link.state)) { onState(link.state); return; }
  status(link.patient ? `Joining your TV ${link.code}…` : 'Connecting to the TV…');
  if (started) link.resume();
  else { started = true; link.start(); }
}

// The dimmed screen and the big picture must never hide a message or button
const uncover = () => { $('#dark').hidden = true; $('#picture').classList.remove('big'); };

function help(kind, canSkip) {
  uncover();
  status('');
  $('#help h3').textContent = HELP[kind][0];
  $('#help p').textContent = HELP[kind][1];
  $('#skip').hidden = !canSkip || !link;
  $('#help').hidden = false;
}
const hideHelp = () => { $('#help').hidden = true; };
const status = (text, good) => { $('#status').textContent = text; $('#status').classList.toggle('good', !!good); };

// The TV's menu as big buttons. It decides who plays and how, so the choices for the shot test go away.
function showRemote(screen) {
  document.body.classList.add('playing');
  $('#remote').hidden = false;
  remote($('#remote'), screen, (id, value) => link.send({ t: 'press', id, value }));
}

// What the camera sees

const paired = () => !!link && link.state === 'connected';

// The players look at the TV, so it must say when nobody is watching them
function blind() {
  if (noEyes && paired()) link.send({ t: 'view', view: { phase: 'calibrate', ok: false, progress: 0, message: noEyes === 'tracker' ? 'Reload the page on the phone' : 'Camera off. Look at your phone', count: eyes.setup.count, hands: eyes.setup.hands } });
}

function listen() {
  eyes.on('trouble', (kind) => {
    noEyes = kind;
    if (kind === 'tracker') { $('#tracking').textContent = HELP.tracker[1]; if (paired()) status(HELP.tracker.join('. ')); } else help(kind, !paired());
    blind();
  });
  eyes.on('start', (e, arrived) => {
    if (link) link.sendSwing(e);
    starts[e.player] = arrived;
    if (!paired() && audio) crack(audio);
  });
  eyes.on('shot', (e, arrived) => {
    if (link) link.sendSwing(e);
    shots[e.player] = { ...e, shown: arrived };
  });
  eyes.on('move', (e) => { if (link) link.send({ t: 'move', ...e }); });
  eyes.on('frame', ({ arrived, players, bodies, aspect }) => {
    noEyes = '';
    if (link) link.sendPose(arrived, players, bodies);
    $('#test').disabled = !eyes.ready;
    if (!link && eyes.view) speak(eyes.view, arrived);
    if ($('#dark').hidden) paint(players, aspect); // a dimmed screen saves the work
  });
  eyes.on('view', (view) => { if (paired()) link.send({ t: 'view', view }); });
  eyes.on('cue', (kind, words) => { if (paired()) link.send({ t: 'cue', kind, words }); else cue(audio, kind, words); });
  eyes.on('camera', ({ width, height, fps, dim }) => fact('#camera', `${width}×${height}, ${fps} FPS${dim ? ' (add light)' : ''}`));
  eyes.on('perf', (p) => {
    const { fps, ms, on, dim } = p;
    fact('#tracking', `${fps} FPS, ${ms} ms a frame (${on})${fps < SLOW ? `. Too slow: swings may be missed. ${dim ? 'Turn on more light' : 'Plug in the charger, close other apps, and let a hot device cool'}` : ''}`);
    if (link) link.send({ t: 'perf', ...p });
  });
  eyes.on('changed', labels);
}

function paint(players, aspect) {
  const canvas = $('#view'), w = Math.round(720 * aspect);
  if (canvas.width !== w) { canvas.width = w; canvas.height = 720; $('#picture').style.setProperty('--shape', aspect); }
  draw(canvas.getContext('2d'), w, 720, { players, view: eyes.view || { phase: 'calibrate', message: '', count: 1, hands: ['right', 'right'] }, shots, starts, now: performance.now() });
}

// Without a TV the screen is small and far away, so say what's needed once it has been true for 2 seconds.
const voice = { words: '', since: 0, said: '' };
function speak(view, t) {
  // During the test the lesson does the talking: 'Ready' would cut it off
  const words = view.phase === 'play' ? (view.test ? (view.test.phase === 'watch' ? '' : view.message) : view.message || 'Ready') : view.phase === 'calibrate' && !view.ok ? view.message : '';
  if (words !== voice.words) { voice.words = words; voice.since = t; }
  if (!words) voice.said = '';
  else if (words !== voice.said && t - voice.since >= (words === 'Ready' ? 0 : 2000)) { voice.said = words; say(words === 'Ready' ? `Ready. ${advice(eyes.pace.seen)}` : words); }
}

// Buttons

function showChoices() {
  const { count, hands } = eyes.setup;
  $('#count').value = count;
  $('#second').hidden = count === 1;
  for (const i of [0, 1]) $(`#hand${i}`).value = hands[i];
}

function setUpButtons() {
  showChoices();
  $('#count').addEventListener('change', (e) => { eyes.setCount(Number(e.target.value)); showChoices(); });
  for (const i of [0, 1]) $(`#hand${i}`).addEventListener('change', (e) => eyes.setHand(i, e.target.value));
  $('#place').addEventListener('click', () => eyes.recalibrate());
  $('#flip').addEventListener('click', async (e) => {
    const button = e.currentTarget;
    button.disabled = true; // switching takes a second, and two at once can lose a camera
    await eyes.flip();
    button.disabled = false;
  });
  $('#dim').addEventListener('click', () => { $('#dark').hidden = false; });
  $('#dark').addEventListener('click', () => { $('#dark').hidden = true; });
  $('#picture').addEventListener('click', () => $('#picture').classList.toggle('big'));
  $('#record').addEventListener('click', () => { if (eyes.recorder) eyes.saveRecording(); else eyes.record('swings'); });
  $('#test').addEventListener('click', () => {
    if (eyes.testing) { eyes.stopTest(); return; }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) { audio ??= new Audio(); audio.resume(); }
    shots.length = 0;
    if (!link) $('#picture').classList.add('big');
    eyes.startTest();
  });
}

function labels() {
  const { recorder, test, testing } = eyes, done = !!test && !testing;
  $('#record').textContent = !recorder ? 'Record' : recorder.closed || recorder.name === 'shot-test' ? 'Save recording' : 'Stop and save';
  $('#test').textContent = testing ? 'Stop the shot test' : done ? 'Do the shot test again' : 'Start the shot test';
  if (done) uncover();
  if (done && recorder) $('#more').open = true; // the button that keeps the recording is in there
  if (done && recorder) status('Test finished. Press Save recording to keep it.', true);
  else if (/^Test finished/.test($('#status').textContent)) status('Recording saved. Look in Downloads.', true);
}

function onState(state, reason) {
  eyes.resting = state === 'paused' || state === 'waiting';
  $('#resume').hidden = state !== 'paused';
  $('#open').hidden = state !== 'waiting'; // it may be open and still not want a phone, when the last game there was played with its own camera
  wayOut();
  document.body.classList.toggle('waiting', state === 'waiting');
  if (state === 'connected') {
    eyes.lastView = '';
    hideHelp();
    if (!noEyes) status('Connected to TV: stand the phone facing you, straight under the TV', true);
    else if (noEyes === 'tracker') status(`Connected to TV. ${HELP.tracker.join('. ')}`);
    else { help(noEyes, false); status('Connected to TV as a remote. The camera is off'); }
    blind();
  }
  else if (state === 'connecting') status('Connecting to the TV…');
  else if (state === 'waiting') { hideHelp(); $('#remote').hidden = true; status('Open the game on the TV. This phone joins by itself'); }
  else if (state === 'retrying') status('Reconnecting…');
  else if (state === 'paused') { uncover(); status('Paused'); }
  else if (state === 'failed') help(reason, false);
}

function onStats(s) {
  if (finger.down) return;
  $('#ping').textContent = `${s.ping} ms (worst ${s.worst})`;
  $('#path').textContent = `${s.path || 'checking'}${link.slow ? ', slow link' : ''}`;
  const slow = s.path === 'relayed' || s.ping > 50 || link.slow;
  $('#advice').hidden = !slow;
  $('#advice').textContent = 'Slow link. Put the phone and TV on the same 5 GHz Wi-Fi, not a guest network.';
}

function setUpPad() {
  const pad = $('#pad');
  const spot = $('#pad i');
  const move = (e) => {
    const r = pad.getBoundingClientRect();
    finger.x = Math.min(1, Math.max(0, (e.clientX - r.x) / r.width));
    finger.y = Math.min(1, Math.max(0, (e.clientY - r.y) / r.height));
    finger.moved = true;
    spot.style.transform = `translate(${finger.x * r.width}px, ${finger.y * r.height}px)`;
  };
  pad.addEventListener('pointerdown', (e) => { finger.down = true; pad.setPointerCapture(e.pointerId); pad.classList.add('used'); move(e); });
  pad.addEventListener('pointermove', (e) => { if (finger.down) move(e); });
  const up = () => { finger.down = false; finger.moved = true; };
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);

  // Send at once when the finger moves, and 30 times a second otherwise, like body tracking will.
  let sent = 0;
  const loop = (t) => {
    requestAnimationFrame(loop);
    if (!$('#fingers').open) return;
    if ((finger.moved || t - sent > 32) && link.sendDot(finger.x, finger.y, finger.down)) { finger.moved = false; sent = t; }
  };
  requestAnimationFrame(loop);
}

// Browsers stop the page and camera when the phone locks, so ask for one tap afterwards.
function watchForLock() {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (link.paired && Date.now() - hiddenAt > 3000) link.pause();
  });
}

async function copyReport() {
  const button = $('#copy');
  try { await navigator.clipboard.writeText($('#report pre').textContent); button.textContent = 'Copied'; } catch {
    getSelection().selectAllChildren($('#report pre'));
    button.textContent = 'Selected. Now press and hold to copy.';
  }
  setTimeout(() => { button.textContent = 'Copy the TV results'; }, 2500);
}
