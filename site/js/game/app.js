// The game: one page with the 3D picture, the menus and the words on top. It runs on the TV, on a laptop, or on the camera device.
import { DEV, VERSION } from '../config.js';
import { joinUrl } from '../net.js';
import { drawQr, qrWorks, NEEDS_HTTPS } from '../lobby.js';
import { $, show, keepAwake, HELP } from '../ui.js';
import { draw } from '../practice.js';
import { cue } from '../sound.js';
import { quiet as atRest, ready, useNew } from '../install.js';
import { Stage } from './stage.js';
import { Sound } from './audio.js';
import { Menu } from './menu.js';
import { Hud } from './hud.js';
import { Puppet } from './puppet.js';
import { Effort } from './effort.js';
import { Lesson3D } from './lesson3d.js';
import { store } from './store.js';
import { LinkFeed, CameraFeed, KeysFeed } from './feed.js';

const VENUES = {
  badminton: async () => (await import('./court.js')).Court,
  cricket: async () => (await import('./ground.js')).Ground,
};
const LEVELS = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'pro', label: 'Pro' }];
const HANDS = [{ id: 'right', label: 'Right hand' }, { id: 'left', label: 'Left hand' }];
const ONOFF = [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }];
const BLUE = '#3f86d0', ORANGE = '#d9703f';
// What to know, on the card "How to play". Before the first badminton match there is a lesson on the court instead
const HOW = {
  badminton: ['A swing is one quick move of your hand, from START to END. Then stop', 'Swing when the big ring closes on the small one. Watch the ring, not the shuttle', 'The start decides the shot. High, then down: a smash. Low, then up: a high clear', 'Your player steps when you step: left, right, forward and back'],
  cricket: ['Stand facing the TV, both hands together at your back hip', 'Lift your hands to your shoulder. When the ring closes on the ball, swing down and through', 'Hands finish left: the ball goes left. A low, soft swing keeps it down', 'RUN! means run on the spot. STAY means stand still'],
  workout: ['Stand where the camera sees all of you, feet too', 'Copy the coach like a mirror. The big number counts your repeats', 'Then play: any swing serves, and you keep the rally going', 'Too hard? Slow down. Stop if anything hurts'],
};
const HOW_KEYS = {
  badminton: ['Move the mouse to step left and right, W and S for forward and back', 'Hold the mouse button, drag and let go to swing, when the big ring closes', 'Drag down for a smash, up for a high clear, sideways for a drive. A click is a drop'],
  cricket: ['Hold the mouse button, drag and let go to swing, when the big ring closes', 'The way you drag is the way the ball goes. Up lifts it', 'RUN! means hold the mouse button. STAY means let go'],
};
const RAISE = 'Or hold your playing hand above your head', OTHER = 'Or hold your other hand above your head';
const WHERE = 'Camera straight under the TV, at chest height, 2 to 2.5 metres from you';

const game = {
  source: 'link', screen: null, shown: null, sent: '', venue: null, sport: null, mode: 'solo', view: null, poses: null, poseAt: 0,
  playing: false, paused: '', waiting: null, gone: false, away: 0, close: 0, count: 0, effort: new Effort(1), slowSaid: false, trouble: null,
  lesson: null, after: 'match', // the lesson on the court, and what comes after it: the match, the pause menu or the home screen
  matches: 0, pairedAt: 0, askedAt: 0, nearAt: -1e9,
  turn: 0, between: false, // cricket for two: who is batting, and whether the second player is getting ready
};
const puppets = [new Puppet(), new Puppet()];
const { settings } = store;
const shots = [], starts = []; // the last swings, for the practice picture
let stage, sound, audio, menu, hud, feed, picture, qr, fresh = false, newer = false;
ready.then(() => { newer = true; if (game.screen === 'settings') go('settings'); }); // a newer version has been downloaded

// source: 'link' = a phone is the camera, 'camera' = this device's own camera. taken: the connection that the first page has made already
export async function startGame(context, source, taken = null) {
  audio = context;
  document.body.className = 'game';
  show('<canvas id="stage"></canvas><div id="hud"></div><div id="teach" hidden></div><div id="menu"></div><video id="eye" playsinline muted autoplay></video><p id="turn">Turn sideways for a bigger picture</p><p id="curtain">Opening the arena…</p>');
  const beats = []; // how often this screen shows a picture, measured while only a few words are on it
  for (let i = 0; i < 21; i++) beats.push(await new Promise((ok) => requestAnimationFrame(ok)));
  const gaps = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b), gap = gaps[10];
  const even = gap > 28 && gaps.filter((g) => Math.abs(g - gap) < 4).length > 14; // a slow start is uneven, a 30 Hz screen isn't
  sound = new Sound(audio);
  hud = new Hud($('#hud'));
  menu = new Menu($('#menu'), press);
  picture = document.createElement('canvas');
  picture.width = 1280; picture.height = 720;
  qr = document.createElement('canvas');
  settle();
  try { stage = new Stage($('#stage'), { ...pickLevel(), ...measured() }); } catch (e) {
    console.error(e);
    $('#curtain').remove();
    go('help', { title: 'This screen can\'t show 3D graphics', text: 'It has no WebGL 2. On a TV, try the TV Bro browser. If it says the same, plug a laptop into the TV.', items: [{ id: 'check', label: 'Screen check', main: true }] });
    return;
  }
  stage.most = even ? 1000 / gap : 0;
  $('#stage').addEventListener('webglcontextlost', () => { if (game.playing || game.count) pause('The picture stopped', 'It comes back by itself. If it doesn\'t, reload this page.'); });
  keepAwake();
  addEventListener('resize', () => stage.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (game.playing || game.count)) pause('Paused', 'The page was hidden.');
    if (document.hidden) { sound.quiet(); audio?.suspend(); } else audio?.resume();
  });
  addEventListener('keydown', keys);
  for (const name of ['pointerdown', 'keydown', 'touchend']) addEventListener(name, () => sound.unlock()); // an iPhone stops the sound after a call
  $('#menu').addEventListener('focusin', () => sound.ui('move'));
  history.pushState(null, ''); // the TV remote's Back button would leave the page in the middle of a match
  addEventListener('popstate', () => { history.pushState(null, ''); back(); });
  await openVenue('badminton');
  requestAnimationFrame(frame);
  $('#curtain').remove();
  sound.music('menu', 0.3);
  connect(source, taken);
}

// Picture quality. 'high' has shadows, glow and a fuller crowd: only for a real graphics card or an Apple chip, which can draw it
// smoothly while the camera works too. Everything else gets the light version, in more pixels (sharp) on a laptop than on a TV.
function pickLevel() {
  const agent = navigator.userAgent, touch = navigator.maxTouchPoints > 1 && /Android|iPhone|iPad|Mac/.test(agent), tv = /TV|AFT|BRAVIA|Tizen|Web0S|CrKey/.test(agent);
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const chip = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const small = tv || /Mali|Adreno|PowerVR|VideoCore|Immortalis|Swift|llvmpipe|Basic Render/i.test(chip);
  const strong = !touch && !small && /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Arc|Apple/i.test(chip);
  return { level: settings.graphics === 'auto' ? (strong ? 'high' : 'tv') : settings.graphics, sharp: !small };
}
// What play has shown about this screen before
function measured() { try { return JSON.parse(localStorage.getItem('screen')) || {}; } catch { return {}; } }

const settle = () => sound.set({ music: settings.music === 'on', voice: settings.voice === 'on' });

async function openVenue(sport) {
  if (game.sport === sport) return;
  const Venue = await VENUES[sport]();
  game.venue?.dispose();
  game.venue = new Venue({ stage, sound, hud, settings });
  game.venue.onOver = over;
  game.venue.onTurn = nextPlayer;
  game.sport = sport;
  if (stage.high) stage.renderer.setRenderTarget(stage.picture); // the shaders depend on where the picture goes
  stage.renderer.compile(stage.scene, game.venue.cameras[0]); // now, not at the first smash
  stage.renderer.setRenderTarget(null);
  game.venue.update(performance.now(), 0.016, puppets); // the first picture takes longest, so it's drawn while the words are still up
  stage.render(game.venue.cameras, 0.016);
}

// The camera

function connect(source, taken = null) {
  game.source = source;
  if (stage?.shade) stage.shade.on = source !== 'camera'; // where the camera is on this device too, the tracker needs the graphics chip more than the shadows do
  if (source !== 'keys') { settings.source = source; store.save(); } // the first page is made for this the next time
  feed = source === 'link' ? taken || new LinkFeed() : source === 'camera' ? new CameraFeed($('#eye')) : new KeysFeed($('#stage'));
  if (game.paused) feed.ask(cast()); // another camera in the middle of a match: it has to know the sport, the players and their hands
  feed.on('pose', (players, at, bodies) => {
    for (let i = 0; i < 2; i++) if (players[i]) puppets[i].feed(players[i], bodies && bodies[i], at);
    game.poses = players;
    game.poseAt = at;
    fresh = true;
  });
  feed.on('start', (e) => { starts[e.player] = performance.now(); if (game.playing) game.venue.swing(e); else if (game.lesson && !e.player) game.lesson.show.swing(); });
  feed.on('shot', (e) => {
    shots[e.player] = { ...e, shown: performance.now() };
    if (game.lesson && !e.player) game.lesson.show.shot(e);
    if (!game.playing) return;
    if (!game.venue.coaching) game.effort.add(batting(e.player), 'swing'); // the arms of an exercise are no swings
    game.venue.shot(e);
  });
  feed.on('move', (e) => { if (game.playing) { game.effort.add(batting(e.player), e.kind); game.venue.moved(e); } });
  feed.on('view', onView);
  feed.on('cue', (c) => { if (['place', 'lesson'].includes(game.screen)) { cue(audio, c.kind, ''); sound.say(c.words, true); } else cue(audio, c.kind, c.words); });
  feed.on('press', (id, value) => press(id, value));
  feed.on('state', onState);
  feed.on('trouble', trouble);
  if (source === 'link') {
    feed.on('code', (code) => { drawQr(qr, joinUrl(code)); if (game.screen === 'pair') go('pair'); });
    feed.on('problem', (p) => { game.trouble = p; if (game.screen === 'pair') go('pair'); });
    const hello = () => {
      game.sent = '';
      sendScreen();
      if (feed.phoneVersion !== VERSION) hud.toast('The phone has another version. Reload this page and the phone\'s page.');
    };
    feed.on('hello', hello);
    if (taken) { // the phone may be there already
      if (feed.code) drawQr(qr, joinUrl(feed.code));
      if (feed.state === 'connected') { game.screen = 'pair'; hello(); onState('connected'); } else go('pair');
      return;
    }
    go('pair');
  } else if (source === 'camera') go('wait');
  feed.start();
}

function onState(state) {
  if (state === 'connected') {
    game.pairedAt = performance.now();
    if (game.screen === 'lesson') return; // only a short break, and the phone goes on with the lesson
    if (game.paused) { game.gone = false; pause(game.paused, feed.kind === 'keys' ? '' : 'The camera is back.'); } else if (['pair', 'wait', 'trouble'].includes(game.screen)) { if (game.between) nextPlayer(game.venue.match.target); else go('home'); }
  } else if (state === 'lost') {
    if (game.playing || game.count || (game.paused && game.waiting === 'away')) { game.gone = true; pause('Phone lost', 'Unlock the phone and tap Resume. The score is safe.'); } else if (game.screen !== 'pair') hud.toast('Phone lost. Unlock it and tap Resume.');
  } else if (state === 'waiting' && game.screen !== 'pair') { // the QR code again, and the score is kept
    if (game.playing || game.count) pause('Phone lost');
    unfinished();
    go('pair');
  }
}

function trouble(kind) {
  if (game.playing) pause(...HELP[kind]);
  unfinished();
  go('trouble', { title: HELP[kind][0], text: HELP[kind][1], items: [{ id: 'retry', label: 'Try again', main: true }, { id: 'link', label: 'Use a phone as the camera', art: 'phone' }, { id: 'keys', label: 'Mouse and keys' }] });
}

// Ends the lesson or the shot test on the camera's side, also one that still waits for somebody to stand in place
const hush = () => feed.ask({ test: 'stop' });
// The camera is gone. The shot test may go on when it's back, but a lesson belongs to the match that was about to begin
const unfinished = () => { if (['place', 'lesson'].includes(game.screen)) hush(); };

// What the camera says about the players: setting up, in place, or gone
function onView(view) {
  if (!view || typeof view.phase !== 'string') return;
  game.view = view;
  const { test } = view, lesson = test && test.quick;
  if (test && !lesson && !['learn', 'learned'].includes(game.screen) && !game.playing && !game.paused) { quiet(); go('learn'); } // started on the phone
  if (lesson && !['place', 'lesson'].includes(game.screen)) hush(); // nobody is looking at it, and it talks
  if (game.screen === 'lesson') {
    if (lesson) { game.lesson.seen = true; game.lesson.show.show(test); go('lesson'); } else if (view.phase === 'calibrate' && game.lesson.after !== 'pause') go('place'); // somebody pressed "Set up again"
    else if (game.lesson.seen) lessonOver();
  } else if (game.screen === 'place') {
    guide(view);
    if (view.phase !== 'play') go('place');
    else if (lesson) { openLesson(game.after); game.lesson.seen = true; game.lesson.show.show(test); go('lesson'); } else if (view.message) go('place');
    else if (game.after === 'resume') resume();
    else if (game.after === 'home') { hud.toast('The phone has an older version. Reload its page.'); home(); } else begin();
  }
  if (game.screen === 'learn' && view.phase === 'done') go('learned', { title: 'Shot test', stats: view.summary.map((s) => ({ label: s.title, value: s.score })), text: view.note });
}

// Someone setting up stands far from the screen, so what to do is also said, once it has been true for a moment
const guiding = { text: '', since: 0, said: '', at: -Infinity };
function guide({ phase, message = '', ok, stuck }) {
  const now = performance.now(), text = phase === 'calibrate' && !ok && !/…$/.test(message) ? `${message}${stuck ? '. Or hold your playing hand up, to play anyway' : ''}` : '';
  if (text !== guiding.text) Object.assign(guiding, { text, since: now });
  if (!text || now - guiding.since < 1200 || now - guiding.at < (text === guiding.said ? 9000 : 2500)) return;
  Object.assign(guiding, { said: text, at: now });
  sound.say(text);
}

// Screens. Each is plain data: menu.js draws it here and remote.js draws it on the phone.

const SCREENS = {
  pair: () => ({
    text: game.trouble ? HELP[game.trouble].join('. ') : !qrWorks() ? NEEDS_HTTPS : game.paused ? 'The score is safe. Scan the code, or go on without a phone' : 'Your phone remembers this TV. Next time just open the game on it', qr: qrWorks() ? qr : null, code: feed.code,
    items: [{ id: 'camera', label: 'Use this device\'s camera' }, { id: 'keys', label: 'Mouse and keys' }, game.paused ? { id: 'home', label: 'End this game' } : { id: 'check', label: 'Screen check' }], // the screen check opens the page again, which would end the match
  }),
  wait: () => ({ title: 'Starting the camera…', text: 'Say yes when the browser asks. The video never leaves this device.', items: [] }),
  home: () => ({
    text: store.streak > 1 ? `${store.streak} days in a row` : '',
    items: [
      { id: 'quick', label: settings.sport === 'workout' ? 'Start the workout' : `Play ${settings.sport}`, sub: summary(), main: true }, // the last game again, with one press
      { id: 'badminton', label: 'Badminton', sub: 'Smash, drop, drive, clear', art: 'badminton', big: true },
      { id: 'cricket', label: 'Cricket', sub: '12 balls, 3 outs. Hit, then run', art: 'cricket', big: true },
      { id: 'workout', label: 'Workout', sub: '10 to 20 minutes', art: 'workout', big: true },
      ...(feed.kind === 'keys' ? [] : [{ id: 'shots', label: 'Learn the shots', art: 'learn' }]), { id: 'settings', label: 'Settings' },
    ],
    hold: feed.kind === 'keys' ? '' : RAISE,
  }),
  setup: () => {
    const { sport, levels, hands, minutes, warm, cool } = settings, rows = [];
    const people = [{ id: 'solo', label: 'One player' }, ...(sport === 'badminton' ? [{ id: 'coop', label: 'Two, same side' }] : []), { id: 'versus', label: sport === 'cricket' ? 'Two, taking turns' : 'Two, against each other' }];
    if (sport === 'workout') rows.push({ id: 'minutes', label: 'Length', options: [10, 15, 20].map((n) => ({ id: String(n), label: `${n} min` })), value: String(minutes) }, { id: 'warm', label: 'Warm-up', options: ONOFF, value: warm }, { id: 'cool', label: 'Cool-down', options: ONOFF, value: cool });
    else rows.push({ id: 'mode', label: 'Players', options: people, value: modeFor(sport) });
    const pair = sport !== 'workout' && rows[0].value !== 'solo';
    rows.push({ id: 'level0', label: pair ? 'Player 1' : 'Level', options: LEVELS, value: levels[0], color: BLUE }, { id: 'hand0', label: pair ? 'P1 plays with' : 'Plays with', options: HANDS, value: hands[0], color: BLUE });
    if (pair) rows.push({ id: 'level1', label: 'Player 2', options: LEVELS, value: levels[1], color: ORANGE }, { id: 'hand1', label: 'P2 plays with', options: HANDS, value: hands[1], color: ORANGE });
    return { title: { badminton: 'Badminton', cricket: 'Cricket', workout: 'Workout' }[sport], art: sport, rows, hold: RAISE, items: [{ id: 'start', label: 'Start', main: true }, { id: 'home', label: 'Back', art: 'back' }, { id: 'how', label: 'How to play', art: 'learn' }] };
  },
  how: () => ({ title: 'How to play', art: settings.sport, steps: howTo(), hold: RAISE, items: [{ id: 'start', label: 'Play', main: true }, { id: 'back', label: 'Back' }, ...(settings.sport === 'badminton' && feed.kind !== 'keys' ? [{ id: 'teach', label: 'Show me the swings', art: 'learn' }] : [])] }),
  place: () => {
    const v = game.view && game.view.phase === 'calibrate' ? game.view : null, stuck = !!v && !!v.stuck && performance.now() - game.askedAt > 9000; // not what the camera's side still says about the time in the menu
    return { title: settings.sport === 'cricket' && game.mode === 'versus' ? `Player ${game.turn + 1}: get in place` : 'Get in place', text: v ? v.message : feed.phonePerf ? 'Looking for you…' : 'Starting the camera. The first time takes a minute', ok: !!v && v.ok, progress: v ? v.progress : 0, lights: v ? v.lights : null, hint: v ? [v.note, v.lights ? '' : v.slow].filter(Boolean).join('. ') : '', where: stuck ? '' : WHERE, picture, hold: stuck ? RAISE : '', items: [...(stuck ? [{ id: 'anyway', label: 'Play anyway', main: true }] : []), { id: game.after === 'resume' ? 'back' : 'home', label: 'Back', art: 'back' }] };
  },
  lesson: () => {
    const v = game.view, t = v && v.test && v.test.quick ? v.test : null, done = { id: 'skip', label: game.lesson.after === 'match' ? 'Skip' : 'Done', main: true };
    if (!t) return { title: 'Watch the coach', text: 'One moment…', items: [done] };
    const yes = t.last && t.right, no = t.last && !t.right;
    return {
      title: t.title, part: `${t.index} of ${t.of}`, text: t.any && t.phase === 'watch' ? t.like : `${t.hint}.`, tries: t.tries, marks: t.marks.length, mood: yes ? 'yes' : no ? 'no' : t.phase === 'try' ? 'go' : '',
      answer: yes ? `Yes!${t.any ? ' That serves' : t.type ? ` That's a ${t.read}` : ''}` : no ? (t.read ? `That was a ${t.read}` : t.type ? 'No swing seen' : 'A bigger step') : t.phase === 'try' ? 'Your turn!' : 'Watch the coach',
      hint: v.message || (no ? `${t.tip}.` : yes && t.more ? 'Once more.' : v.slow || ''), hold: OTHER, items: [done],
    };
  },
  learn: () => ({ picture, items: [{ id: 'stoptest', label: 'Stop' }] }),
  learned: (more) => ({ hold: RAISE, items: [{ id: 'home', label: 'Done', main: true }, { id: 'learn', label: 'Do it again' }, ...(feed.save ? [{ id: 'save', label: 'Save recording' }] : [])], ...more }),
  pause: (more) => ({ hold: RAISE, score: game.venue.standing, items: [{ id: 'resume', label: 'Resume', main: true }, { id: 'restart', label: 'Restart' }, ...(canTeach() ? [{ id: 'teach', label: 'Show me the swings', art: 'learn' }] : []), { id: 'home', label: 'Change game' }], ...more }),
  results: (more) => ({ hold: RAISE, items: [{ id: 'rematch', label: 'Rematch', main: true }, { id: 'home', label: 'Change game' }], ...more }),
  settings: () => ({
    title: 'Settings', // the phone shows this page too, so its buttons can't say "this device"
    rows: [
      { id: 'music', label: 'Music', options: ONOFF, value: settings.music }, { id: 'voice', label: 'Voice', options: ONOFF, value: settings.voice },
      { id: 'graphics', label: 'Graphics', options: [{ id: 'auto', label: 'Auto' }, { id: 'tv', label: 'Smooth' }, { id: 'high', label: 'Best' }], value: settings.graphics },
      { id: 'skeleton', label: 'Small body view', options: ONOFF, value: settings.skeleton }, { id: 'perf', label: 'Speed numbers', options: ONOFF, value: settings.perf },
      ...(feed.kind === 'camera' ? [{ id: 'sharp', label: 'Sharp camera', options: ONOFF, value: settings.sharp }] : []),
    ],
    items: [{ id: 'home', label: 'Done', main: true }, ...(newer ? [{ id: 'update', label: 'Use the new version' }] : []), { id: 'learn', label: 'Shot test' }, { id: 'tips', label: 'Camera tips' }, { id: 'check', label: 'Screen check' }, ...(feed.kind === 'link' ? [{ id: 'newcode', label: 'New code', art: 'phone' }, { id: 'camera', label: 'Use the big screen\'s camera' }] : [{ id: 'link', label: 'Use a phone as the camera', art: 'phone' }])],
    text: `Version ${VERSION}`,
  }),
  help: (more) => more,
  trouble: (more) => more,
};

// Two on the same side is only for badminton
const modeFor = (sport) => (sport === 'workout' || (sport === 'cricket' && settings.mode === 'coop') ? 'solo' : settings.mode);
// The last game in a few words
function summary() {
  const { sport, levels, hands, minutes } = settings, mode = modeFor(sport), level = LEVELS.find((l) => l.id === levels[0]).label;
  return sport === 'workout' ? `${minutes} minutes, ${level.toLowerCase()}` : mode !== 'solo' ? `Two players, ${level.toLowerCase()}` : `${level}, ${hands[0]} hand`;
}
const howTo = () => (feed.kind === 'keys' && HOW_KEYS[settings.sport]) || HOW[settings.sport];
const canTeach = () => game.sport === 'badminton' && feed.kind !== 'keys' && !game.venue.coaching;

function go(id, more) {
  if (id !== 'lesson') closeLesson();
  game.screen = id;
  game.shown = { id, ...SCREENS[id](more) };
  menu.show(game.shown);
  sendScreen();
  atRest(!['place', 'learn', 'lesson'].includes(id)); // big files for the next time are fetched only while a menu is up
}
function close() { closeLesson(); atRest(false); game.screen = game.shown = null; menu.show(null); sendScreen(); }

// The phone shows the same choices as big buttons. Pictures stay here.
function sendScreen() {
  if (!feed || feed.kind !== 'link') return;
  const s = game.shown, plain = s ? { ...s, qr: undefined, picture: undefined, code: undefined } : { id: 'play', items: [{ id: 'pause', label: 'Pause', main: true }] };
  const text = JSON.stringify(plain);
  if (text === game.sent) return;
  game.sent = text;
  feed.send({ t: 'screen', screen: JSON.parse(text) });
}

const ACTIONS = {
  badminton: () => pick('badminton'), cricket: () => pick('cricket'), workout: () => pick('workout'),
  quick: start, home, start, how, back, resume, restart: again, rematch: again, settings: () => go('settings'),
  anyway: () => feed.ask({ anyway: true }), // the camera is slow or the room is dark, and they want to play all the same
  teach: () => { if (game.paused) lessonFromPause(); else place('match', 'lesson'); }, skip: () => { hush(); lessonOver(); }, shots: () => place('home', 'shots'),
  tips: () => go('help', { title: HELP.laptop[0], text: HELP.laptop[1], items: [{ id: 'settings', label: 'Back', main: true }] }), newcode: () => feed.changeCode(),
  learn, stoptest: home, save: () => feed.save(),
  pause: () => pause('Paused'), retry: () => { if (game.shown.title === HELP.tracker[0]) location.reload(); else { go('wait'); feed.open(); } }, // the tracker only starts again with the page
  update: () => useNew(),
  camera: () => swap('camera'), link: () => swap('link'), keys: () => swap('keys'),
  check: () => { location.hash = 'check'; }, // main.js reloads the page there
};
function press(id, value) {
  sound.ui(id === 'home' ? 'back' : 'pick');
  if (value !== undefined) choose(id, String(value));
  else if (Object.prototype.hasOwnProperty.call(ACTIONS, id)) ACTIONS[id]();
}

function choose(id, value) {
  const n = id.endsWith('1') ? 1 : 0;
  if (/^level[01]$/.test(id)) settings.levels[n] = value;
  else if (/^hand[01]$/.test(id)) settings.hands[n] = value;
  else if (id === 'minutes') settings.minutes = Number(value);
  else if (['mode', 'warm', 'cool', 'music', 'voice', 'graphics', 'skeleton', 'perf', 'sharp'].includes(id)) settings[id] = value;
  store.save();
  if (id === 'music' || id === 'voice') settle();
  if (id === 'sharp' && feed.kind === 'camera') feed.ask({ sharp: value === 'on' }); // off: the camera gets its own setting back at once
  if (id === 'skeleton') hud.body(null);
  if (id === 'perf' && value === 'off') hud.perf(null);
  if (id === 'graphics' && pickLevel().level !== stage.level) hud.toast('The new graphics show after a reload of this page.');
  if (['setup', 'settings'].includes(game.screen)) go(game.screen); // the others were opened with words of their own
}

function pick(sport) { game.between = false; game.turn = 0; settings.sport = sport; store.save(); if (sport === 'cricket') sound.music('cricket', 0); go('setup'); }

function home() {
  game.turn = game.count = 0;
  game.between = false;
  hud.count(null);
  hush();
  if (game.playing || game.paused || game.venue.state !== 'demo') { game.playing = false; game.paused = ''; game.venue.pause(false, performance.now()); game.venue.demo(); hud.show(false); }
  sound.music('menu', 0.3);
  go(feed.state === 'connected' ? 'home' : 'pair');
}

// Another way of tracking. The old one is closed first
function swap(source) {
  if (feed) feed.close();
  game.trouble = game.view = null;
  connect(source);
}

// From Start to the first serve

// Before the first match of a sport it is explained: badminton with the lesson on the court, the others with the card
function start() {
  const { sport } = settings, isNew = !store.taught.includes(way(sport));
  if (isNew && sport === 'badminton' && feed.kind !== 'keys') { place('match', 'lesson'); return; }
  if (isNew && game.screen !== 'how') { how(); return; }
  taught(way(sport));
  place();
}
function how() { go('how'); sound.say(`${howTo().join('. ')}.`); }
// Mouse and keys are explained in other words, so that counts apart
const way = (what) => (feed.kind === 'keys' ? `${what} keys` : what);
function taught(sport) { if (!store.taught.includes(sport)) { store.taught.push(sport); store.save(); } }

// after: what comes when everyone is in place and has had their lesson. lesson: 'lesson', 'shots' or nothing
async function place(after = 'match', lesson = undefined) {
  const sport = after === 'home' ? 'badminton' : settings.sport, venue = sport === 'cricket' ? 'cricket' : 'badminton';
  game.after = after;
  game.mode = after === 'home' ? 'solo' : modeFor(sport);
  if (game.sport !== venue) {
    go('help', { title: venue === 'cricket' ? 'Opening the stadium…' : 'Opening the arena…', items: [] });
    await new Promise((ok) => setTimeout(ok, 60));
    try { await openVenue(venue); } catch (e) {
      console.error(e);
      go('help', { title: 'That didn\'t load', text: 'Check the internet, then try again.', items: [{ id: after === 'home' ? 'shots' : 'start', label: 'Try again', main: true }, { id: 'home', label: 'Back' }] });
      return;
    }
  }
  if (!game.between) game.turn = 0;
  if (feed.kind === 'keys') { begin(); return; }
  game.view = null;
  game.askedAt = performance.now();
  go('place');
  feed.ask({ ...cast(), again: true, test: lesson });
}
// Who plays what, for the camera's side. In cricket they take turns
function cast() {
  const { hands, sharp } = settings;
  return { count: game.mode === 'solo' || game.sport === 'cricket' ? 1 : 2, hands: game.turn ? [hands[1], hands[0]] : hands, sport: game.sport, sharp: feed.kind === 'camera' ? sharp === 'on' : undefined };
}

// The lesson on the court. The camera's side decides what comes next, lesson3d.js shows it

function openLesson(after) {
  const { venue } = game;
  game.lesson = { after, cameras: venue.cameras, since: performance.now(), seen: false, show: new Lesson3D({ court: venue, root: $('#teach'), hand: settings.hands[0] }) };
  venue.teach(game.lesson.show);
  hud.show(false);
  sound.music('rest', 0.15);
}
function closeLesson() {
  const { lesson, venue } = game;
  if (!lesson) return;
  game.lesson = null;
  venue.teach(null);
  venue.cameras = lesson.cameras; // two pictures side by side, when two play against each other
}
// It ended by itself, or somebody pressed Skip
function lessonOver() {
  const { after } = game.lesson;
  taught('badminton');
  if (after === 'match') begin(); else if (after === 'home') home(); else { closeLesson(); hud.show(true); resume(); }
}
// The score waits meanwhile
function lessonFromPause() {
  if (feed.state !== 'connected') { resume(); return; }
  if (unplaced()) { resume(); feed.ask({ test: 'lesson' }); return; } // into place first, and the lesson begins there
  openLesson('pause');
  go('lesson');
  feed.ask({ test: 'lesson' });
}

// Cricket for two: the first innings is over
const batting = (player) => (settings.sport === 'cricket' && settings.mode !== 'solo' ? game.turn : player);
function nextPlayer(target) {
  Object.assign(game, { playing: false, turn: 1, between: true });
  sound.music('rest', 0.2);
  go('help', { title: 'Player 2, you\'re in!', text: `${target} runs to win. Stand where Player 1 stood.`, art: 'star', hold: RAISE, items: [{ id: 'start', label: 'I\'m ready', main: true }, { id: 'home', label: 'Stop' }] });
}

function begin() {
  close();
  const { sport, levels, hands, minutes, warm, cool } = settings;
  game.playing = true;
  game.paused = '';
  game.waiting = null;
  game.venue.pause(false, performance.now());
  if (game.between) { game.between = false; game.venue.second(); sound.music('cricket', 0.3); return; }
  game.effort = new Effort(game.mode === 'solo' ? 1 : 2);
  game.venue.play({
    mode: game.mode, levels, hands, effort: game.effort, timing: feed.kind === 'keys' ? { wait: 0, lag: 0 } : store.lags[feed.kind], // how late their swings were the last time with this kind of camera
    nets: sport === 'cricket' && !store.taught.includes(way('nets')) ? 3 : 0, short: game.matches > 0, workout: sport === 'workout' ? { minutes, warm: warm === 'on', cool: cool === 'on' } : null,
  });
  sound.music(sport === 'cricket' ? 'cricket' : 'match', 0.3);
  if (feed.kind === 'keys') hud.toast(sport === 'cricket' ? 'Drag the mouse and let go to hit. Hold the button to run.' : 'Mouse to step, W and S for forward and back. Drag and let go to swing: down is a smash.');
}
function again() {
  game.playing = game.between = false;
  if (settings.sport === 'cricket' && game.mode === 'versus') {
    if (!game.turn) { place(); return; }
    game.turn = 0; // player 1 has to come back first
    go('help', { title: 'Player 1, you\'re in!', text: 'Player 2, step out of view.', art: 'star', hold: RAISE, items: [{ id: 'start', label: 'I\'m ready', main: true }, { id: 'home', label: 'Stop' }] });
    return;
  }
  if (unplaced()) place(); else begin();
}

function pause(title, text = '', waiting = null) {
  if (!game.playing && !game.paused) return;
  Object.assign(game, { playing: false, paused: title, waiting, count: 0, away: 0, close: 0 });
  hud.count(null);
  hud.show(false); // resume() brings the score and the words back
  game.venue.pause(true, performance.now());
  sound.music('rest', 0.2);
  go('pause', { title, text });
}

// Another camera, or a phone that has opened its page again: it must see everyone in place before it can follow them
const unplaced = () => feed.kind !== 'keys' && game.view?.phase !== 'play';

// Three, two, one, so that everyone is back in place before the shuttle moves
function resume() {
  if (!game.paused || game.count) return;
  if (feed.state !== 'connected') { go(feed.state === 'lost' ? 'pause' : 'pair', { title: 'Phone lost', text: 'First unlock the phone and tap Resume there. The score is safe.' }); return; }
  if (unplaced()) {
    game.after = 'resume';
    game.askedAt = performance.now();
    go('place');
    return;
  }
  close();
  hud.show(true);
  game.count = 3.4;
}

function countDown(dt) {
  const before = Math.ceil(game.count - 0.4);
  game.count = Math.max(0, game.count - dt);
  const now = Math.ceil(game.count - 0.4);
  if (now !== before || game.count + dt >= 3.4) { hud.count(now > 0 ? now : 'GO'); sound.ui(now > 0 ? 'count' : 'go'); }
  if (game.count) return;
  hud.count(null);
  game.paused = '';
  game.waiting = null;
  game.playing = true;
  game.venue.pause(false, performance.now());
  sound.music(settings.sport === 'cricket' ? 'cricket' : 'match', 0.3);
}

// The end screen: the result, what the body did, and personal bests
function over(result) {
  game.playing = false;
  game.matches++;
  if (settings.sport === 'cricket') taught(way('nets'));
  const { timing } = game.venue; // for the next match with the same kind of camera
  if (feed.kind !== 'keys' && timing && Number.isFinite(timing.wait) && Number.isFinite(timing.lag)) store.lags[feed.kind] = { wait: timing.wait, lag: timing.lag };
  sound.music('menu', 0.4);
  const { effort } = game, { people } = effort, alone = people.length < 2, who = alone ? '' : ' P1, P2', each = (f) => people.map((p) => Math.round(f(p))).join(', ');
  const kcal = effort.sum('kcal'), minutes = people[0].active / 60;
  const best = (name, value) => store.record(`${settings.sport} ${name}`, value);
  const stats = [
    ...result.stats.map(({ label, value, key, score }) => ({ label, value, best: !!key && best(key, score) })),
    { label: `Active min${who}`, value: each((p) => p.active / 60), best: alone && best('minutes', Math.round(minutes)) },
    { label: `Est. calories${who}`, value: each((p) => p.kcal), best: alone && best('kcal', Math.round(kcal)) },
    { label: 'Side-steps', value: String(effort.sum('step')) }, { label: 'Jumps', value: String(effort.sum('jump')) },
  ];
  go('results', { title: result.title, text: result.text, score: result.score, stats: stats.slice(0, 8), streak: store.played(minutes, kcal) });
}

// Learn the shots, then ten of each. The camera's side runs it; this screen shows it.
function quiet() { sound.music(null, 0); shots.length = starts.length = 0; }
function learn() {
  if (feed.kind === 'keys') { hud.toast('This needs a camera'); return; }
  quiet();
  game.view = null;
  feed.ask({ count: 1, hands: settings.hands, sport: 'badminton', test: 'start' });
  go('learn');
}

function keys(e) {
  if (['Escape', 'Backspace', 'GoBack', 'BrowserBack'].includes(e.key)) { e.preventDefault(); back(); }
  if (e.key === 'm' && !e.repeat) { const mute = settings.music === 'on' ? 'off' : 'on'; choose('music', mute); hud.toast(`Music ${mute}`); }
  if (e.key === 'p' && !e.repeat) choose('perf', settings.perf === 'on' ? 'off' : 'on');
}
function back() {
  if (game.playing) pause('Paused');
  else if (game.screen === 'pause') resume();
  else if (game.paused && (game.screen === 'pair' || (game.screen === 'place' && game.after === 'resume'))) { unfinished(); pause(game.paused); }
  else if (game.screen === 'how') go('setup');
  else if (game.screen === 'lesson') press('skip');
  else if (['trouble', 'wait'].includes(game.screen)) swap('link');
  else if (game.screen === 'help') { const out = game.shown.items.find((i) => i.id === 'settings' || (i.id === 'home' && !game.between)); if (out) press(out.id); } // not between two innings: there it would end the match
  else if (['setup', 'settings', 'results', 'learned', 'place', 'learn'].includes(game.screen)) press('home');
}

// Every frame

let before = 0, second = 0;
function frame(at) {
  requestAnimationFrame(frame);
  const ms = Math.min(100, at - before || 16), dt = ms / 1000, now = performance.now();
  before = at;
  if (feed.step) { feed.step(dt); puppets[0].x = feed.x[0]; puppets[1].x = feed.x[1]; puppets[0].z = feed.z[0]; puppets[1].z = feed.z[1]; puppets[0].run = feed.run[0]; puppets[0].stir = feed.run[0] > 0.3; }
  if (game.count) countDown(dt);
  if (game.playing) { game.effort.tick(dt, puppets, settings.sport === 'cricket' ? game.turn : -1); watchPlayers(now, ms); }
  raise(now, ms);
  if (game.lesson && !game.lesson.seen && now - game.lesson.since > 5000) { hush(); hud.toast('The phone has an older version. Reload its page.'); go('pause', { title: game.paused }); }
  if (game.screen === 'place' || game.screen === 'learn') drawPlayers(now);
  if (game.screen !== 'learn') { // the shot test covers the whole screen, and the tracker can use the time
    game.venue.update(now, dt, puppets);
    stage.render(game.venue.cameras, dt);
    stage.watch(at, !game.playing || !game.venue.busy); // never a sharper picture in the middle of a rally
  }
  if (fresh) { fresh = false; feed.drawn(game.poseAt); }
  if (settings.skeleton === 'on' && game.playing && game.poses) { if (stage && game.mode === 'versus' && game.sport === 'badminton') { hud.body(game.poses[0], 0); hud.body(game.poses[1], 1); } else hud.body(game.poses[0], null); }
  if (now - second > 1000) { second = now; if (settings.perf === 'on') hud.perf(numbers()); checkSpeed(); }
}

function checkSpeed() {
  // One computer that watches and draws: if the watching falls behind, the picture gives way first
  // Compared with what the camera sends: in a dim room a smaller picture would help nobody
  const p = feed.phonePerf;
  game.behind = feed.kind === 'camera' && game.playing && p && p.fps < 24 && p.fps < 0.85 * p.camera ? (game.behind || 0) + 1 : 0;
  if (game.behind > 3 && !game.venue.busy) { game.behind = 0; stage.lower(630); }
  if (stage.most && game.playing && !game.slowSaid && !game.venue.busy) { game.slowSaid = true; hud.toast('This screen shows only 30 pictures a second. Set it to 60 Hz in the display settings, and turn off battery saving.'); return; }
  if (!stage.slow || !game.playing || game.slowSaid || (game.venue.busy)) return; // never in the middle of a rally
  game.slowSaid = true;
  hud.toast(stage.level === 'high' ? 'This screen is slow. Settings, Graphics, Smooth runs faster.' : stage.rich ? 'The picture is slow. Plug in the charger and close other apps.' : 'This screen is slow. A laptop on HDMI runs smoother.');
}

// Someone walked away, or two players are about to bump into each other
function watchPlayers(now, ms) {
  if (feed.kind === 'keys' || game.venue.gym?.resting) { game.away = 0; return; } // in a workout's rest they may fetch some water
  const v = game.view, stopped = now - game.poseAt > 1500, lost = stopped ? 'The camera has stopped' : v && (v.phase === 'play' || !v.ok) && v.message; // stopped: no pictures at all
  game.away = lost ? game.away + ms : 0;
  // Stepping forward is part of the game. Whoever comes too close is told, and gets time to step back
  const near = lost && !stopped && (v.near ?? / back\. Show/.test(lost));
  if (near && now - game.nearAt > 8000) { game.nearAt = now; hud.toast('Step back a little, so the camera sees your hips'); }
  if (game.away > (near ? 2500 : 1500)) { pause(lost, !stopped ? 'The game goes on when you are back.' : feed.kind === 'link' ? 'Go back to the game on the phone and tap Resume there.' : 'Is another app using it? The game goes on when it works again.', 'away'); return; }
  const [a, b] = puppets;
  if (game.effort.people.length < 2 || !a.live(now) || !b.live(now)) return;
  game.close = tooClose() ? game.close + ms : 0;
  if (game.close > 500) pause('Too close!', 'Move apart, about two big steps.', 'close');
}
const tooClose = () => Math.abs(puppets[0].middle - puppets[1].middle) < 1.3 * Math.max(puppets[0].torso, puppets[1].torso);

// On menus a hand held up presses the main button. After walking away, being back is enough.
function raise(now, ms) {
  if (game.waiting && game.screen === 'pause') {
    const fine = game.waiting === 'away' ? now - game.poseAt < 500 && game.view && game.view.phase === 'play' && !game.view.message : !tooClose();
    game.away = fine ? game.away + ms : 0;
    if (game.away > 1500) { game.away = 0; resume(); }
  }
  // Not right after pairing: whoever stands the phone up mustn't start a match with it. In the lesson the playing hand is busy, so it's the other one
  const s = game.shown, main = s && s.hold && !(game.screen === 'home' && now - game.pairedAt < 3000) && s.items.find((i) => i.main);
  let most = 0, who = 0;
  for (let i = 0; i < 2; i++) { const own = settings.hands[i || !game.turn ? i : 1], f = puppets[i].raised(game.lesson ? (own === 'left' ? 'right' : 'left') : own, now, main ? ms : -ms); if (f > most) { most = f; who = i; } }
  if (!main) return;
  menu.hold(who, most);
  if (most >= 1) { puppets[0].held = puppets[1].held = 0; press(main.id); }
}

function drawPlayers(now) {
  const live = game.poses && now - game.poseAt < 500;
  draw(picture.getContext('2d'), 1280, 720, { players: live ? game.poses : [], view: game.view || { phase: 'calibrate', message: '', count: game.mode === 'solo' ? 1 : 2, hands: settings.hands }, shots, starts, now, bare: game.screen === 'place' });
}

function numbers() {
  const c = stage.cost, s = feed.stats, p = feed.phonePerf;
  const { timing } = game.venue, heard = game.playing && feed.kind !== 'keys' && timing ? `, swing after ${Math.round(timing.wait * 1000)} ms` : '';
  const eye = !p ? '' : `${p.camera ? `camera ${p.camera}, ` : ''}tracked ${p.fps} a second, ${p.ms} ms (${p.on})${p.width ? `\n${p.width}x${p.height}, light ${p.light}${p.shutter ? `, ${p.shutter}` : ''}` : ''}  `;
  return `${Math.round(c.fps)} FPS  ${c.calls} draws  ${Math.round(c.triangles / 1000)}k tri  ${c.width}x${c.height}\n${eye}${s.path || ''}${s.ping ? ` ${s.ping} ms` : ''}${s.lag ? `\non screen after ${s.lag} ms${heard}` : ''}`;
}

// Tests look inside through this. It exists only on this computer's own address.
if (DEV.local) window.airsports = { game, puppets, settings, store, press, get stage() { return stage; }, get feed() { return feed; }, get sound() { return sound; }, get hud() { return hud; } };
