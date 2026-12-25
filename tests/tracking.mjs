// Feeds made-up body data through the real calibration, player following and swing detector.
// Add --list to see each miss, or --seed=5 to try different random players.
import assert from 'node:assert/strict';
import { Pipeline } from '../site/js/pipeline.js';
import { CALM, MOVES, NOTHING, READY, calm, curve, ease, lerp, pose, shake, shotPath, random } from './body.mjs';

const list = process.argv.includes('--list');
const seed = 10000 * Number((process.argv.find((a) => a.startsWith('--seed=')) || '=0').split('=')[1]);
const A = 4 / 3;

// Stand still until calibrated, then run "scene(t)" which returns the people in view.
// uneven: a 30 FPS camera, some of whose pictures are skipped because the computer is busy. late: the first picture after this moment comes one step late
function play({ fps, count = 1, hands, seconds, scene, jitter = 0.015, rnd, drop = () => false, uneven = false, late = null }) {
  const pipe = new Pipeline({ count, hands });
  const events = [], shown = [];
  let t = 1000, zero = null;
  const step = 1000 / fps;
  let due = late;
  for (;;) {
    if (zero === null && pipe.ready) zero = t;
    const s = zero === null ? 0 : t - zero;
    if (s > seconds * 1000) break;
    assert.ok(t < 20000 || zero !== null, 'calibration never finished');
    const people = scene(s).filter(Boolean).map((o) => { const p = shake(pose(o), jitter, o.torso, rnd); if (drop(s)) for (const i of [15, 16]) p[i].visibility = 0; return p; });
    if (rnd() < 0.5) people.reverse(); // the tracker may list people in any order
    const r = pipe.frame(t, people, A, 120);
    for (const e of r.events) events.push({ ...e, at: e.at - zero, seen: t - zero });
    if (zero !== null) shown.push(r.players);
    t += uneven ? (1000 / 30) * (rnd() < 30 / fps - 1 ? 2 : 1) : step * (0.85 + 0.3 * rnd()); // real cameras aren't perfectly even
    if (due !== null && zero !== null && t - zero > due) { due = null; t += step; }
  }
  return { events, shown };
}

const results = {};
function shots(label, setup, tries, need, tapNeed = need) {
  for (const name of Object.keys(MOVES)) {
    if ((label.startsWith('wrist lost') || label.startsWith('quick')) && name === 'drop') continue; // only fast swings blur
    const want = MOVES[name].as || name;
    let good = 0;
    const late = [];
    for (let i = 0; i < tries; i++) {
      const rnd = random(seed + i * 31 + name.length * 7 + label.length);
      const o = setup(rnd, i);
      const [a, b] = MOVES[name].swing;
      const path = shotPath(name, 600, a + (b - a) * rnd(), o.windUp);
      const body = { x: (rnd() - 0.5) * 0.5, torso: o.torso, side: o.side };
      const missing = path.middle - 50 + rnd() * 30;
      const { events } = play({ fps: o.fps, uneven: o.uneven, hands: [o.side], jitter: o.jitter, rnd, seconds: (path.end + 500) / 1000, scene: (s) => [{ ...body, hand: path.hand(s) }], drop: (s) => o.lost > 0 && s >= missing && s < missing + (o.lost * 1000) / o.fps });
      const got = events.filter((e) => e.kind === 'shot');
      const start = events.find((e) => e.kind === 'start');
      const ok = got.length === 1 && got[0].type === want && Math.abs(got[0].at - path.middle) < 90 && (want !== 'drive' || Math.sign(got[0].dir) === ((name === 'drive') === (o.side === 'right') ? -1 : 1));
      if (ok) { good++; if (want !== 'drop') late.push(start.seen - path.middle); }
      else if (list) console.log(`  ${label} ${name} #${i} ${JSON.stringify(o)}: ${got.map((e) => `${e.type}@${Math.round(e.at - path.middle)} v${e.speed.toFixed(1)}`).join(', ') || 'nothing'}`);
    }
    (results[label] ??= []).push(`${name} ${good}/${tries}`);
    if (good < tries * (name === 'drop' ? tapNeed : need)) results.failed = true;
    if (late.length) (results.late ??= []).push(...late);
  }
}

const child = (rnd) => 0.11 + 0.12 * rnd();
shots('normal', (rnd, i) => ({ fps: 30, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.015, lost: 0 }), 60, 0.98, 0.95);
shots('slow camera, 20 FPS', (rnd, i) => ({ fps: 20, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.015, lost: 0 }), 60, 0.95, 0.9);
shots('jittery tracking', (rnd, i) => ({ fps: 25, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.03, lost: 0 }), 60, 0.93, 0.78); // far shakier than the real tracker
shots('wrist lost for 2 frames mid-swing', (rnd) => ({ fps: 30, torso: child(rnd), side: 'right', jitter: 0.015, lost: 2 }), 60, 0.93);

for (const fps of [22, 17]) shots(`skipped pictures, ${fps} FPS`, (rnd, i) => ({ fps, uneven: true, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.01, lost: 0 }), 60, 0.95, 0.9);
shots('wrist lost for 2 frames, 20 FPS', (rnd, i) => ({ fps: 20, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.008, lost: 2 }), 60, 0.9);
shots('quick wind-up, 300 ms', (rnd, i) => ({ fps: 30, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.008, lost: 0, windUp: 300 }), 60, 0.9);
shots('very slow, 14 FPS', (rnd, i) => ({ fps: 14, torso: child(rnd), side: i % 3 ? 'right' : 'left', jitter: 0.008, lost: 0 }), 60, 0.9); // below the 20 FPS we ask for

// Seen in a real recording at 10 FPS: a flat swing whose arm hangs down for a moment as it passes the body, and unhurried smashes
for (const [label, path, ms, want, [wind, before] = [path[0], 1]] of [
  ['flat swing that dips low', [[1, 0], [0.8, 0.65], [0.45, 1.05], [0.05, 0.75], [-0.35, 0.2]], [250, 330], 'drive'],
  ['unhurried smash', [[0.4, -0.3], [0.5, -0.6], [0.35, 0.3], [0.2, 1]], [320, 420], 'smash'],
  ['unhurried drive', MOVES.drive.path, [330, 420], 'drive'],
  ['unhurried clear', MOVES.clear.path, [330, 420], 'clear'],
  ['clear in one flowing move', [[0.95, 0.5], [0.8, 0.85], [0.5, 1.1], [0.2, 0.4], [0, -0.6]], [420, 500], 'clear'],
  ['clear across the body, in one move', [[1, 0.3], [0.85, 0.75], [0.6, 1.05], [0.15, 0.55], [-0.4, -0.5]], [440, 520], 'clear'],
  ['clear across the body, after a stop', [[0.6, 1.05], [0.15, 0.4], [-0.4, -0.45]], [260, 340], 'clear', [[1, 0.3], 280]],
  ['tap', MOVES.drop.path, [180, 260], 'drop'],
  ['unhurried tap', MOVES.drop.path, [260, 340], 'drop'],
  ['swing up from hanging', [[0.25, 1.1], [0.3, 0.75], [0.45, -0.1], [0.5, -0.7]], [260, 340], 'clear'],
]) for (const fps of [10, 14, 20, 30]) {
  let good = 0;
  for (let i = 0; i < 40; i++) {
    const rnd = random(seed + i + 900 + fps), long = ms[0] + (ms[1] - ms[0]) * rnd(), torso = child(rnd), c = curve(path), at = 1500 + 100 * rnd();
    const hand = (s) => (s < 800 ? lerp(READY, wind, ease(s / 800)) : s < at ? lerp(wind, path[0], ease((s - at + before) / before)) : s < at + long ? c(ease((s - at) / long)) : path[path.length - 1]);
    const got = play({ fps, jitter: 0.008, rnd, seconds: 3, scene: (s) => [{ torso, hand: hand(s) }] }).events.filter((e) => e.kind === 'shot');
    if (got.length === 1 && got[0].type === want) good++;
    else if (list) console.log(`  ${label} ${fps} FPS #${i}: ${got.map((e) => `${e.type} v${e.speed.toFixed(1)}`).join(', ') || 'nothing'}`);
  }
  (results[label] ??= []).push(`${fps} FPS ${good}/40`);
  if (good < 40 * 0.9) results.failed = true;
}

// On a slow camera, the picture that would show the end of the swing comes late
for (const fps of [10, 12]) for (const name of ['smash', 'clear', 'drive', 'backhand']) {
  let good = 0;
  for (let i = 0; i < 60; i++) {
    const rnd = random(seed + i + fps * 90 + name.length * 70 + 5000), [a, b] = MOVES[name].swing, path = shotPath(name, 600, a + (b - a) * rnd()), torso = child(rnd);
    const got = play({ fps, jitter: 0.008, rnd, late: path.middle + 40 + 60 * rnd(), seconds: (path.end + 500) / 1000, scene: (s) => [{ torso, hand: path.hand(s) }] }).events.filter((e) => e.kind === 'shot');
    if (got.length === 1 && got[0].type === (MOVES[name].as || name)) good++;
    else if (list) console.log(`  late picture ${name} ${fps} FPS #${i}: ${got.map((e) => `${e.type} v${e.speed.toFixed(1)}`).join(', ') || 'nothing'}`);
  }
  (results[`the next picture comes late, ${fps} FPS`] ??= []).push(`${name} ${good}/60`);
  if (good < 60 * (name !== 'smash' ? 0.85 : fps === 10 ? 0.4 : 0.75)) results.failed = true; // a fifth of a second without a picture can hide a whole smash
}

let falseOnes = 0, shaky = 0, slow = 0, seconds = 0;
for (const [name, [hand, length, move = () => [0, 0]]] of Object.entries(NOTHING)) {
  for (let i = 0; i < 16; i++) {
    const rnd = random(seed + i + 500), torso = child(rnd);
    const { events } = play({ fps: i < 12 ? [20, 25, 30][i % 3] : 14, jitter: i < 9 ? 0.015 : i < 12 ? 0.03 : 0.008, rnd, seconds: length, scene: (s) => { const [mx, my] = move(s / 1000); return [{ x: mx * torso, y: 0.02 + my * torso, torso, hand: hand(s / 1000) }]; } });
    seconds += length;
    const swings = events.filter((e) => e.kind === 'start').length;
    if (i < 9) falseOnes += swings; else if (i < 12) shaky += swings; else slow += swings; // then very jittery, then very slow
    if (events.length && list) console.log(`  ${name} #${i}: ${events.map((e) => `${e.kind} ${e.type || ''}@${Math.round(e.at)} ${e.speed ? e.speed.toFixed(1) : ''}`).join(', ')}`);
    if (events.length) (results.false ??= new Set()).add(name);
  }
}

// Calm movements that look most like a drop
let calmOnes = 0;
const calmTries = 30;
for (const [name, c] of Object.entries(CALM)) for (let i = 0; i < calmTries; i++) {
  const rnd = random(seed + i + 1300), { events } = play({ fps: [20, 25, 30][i % 3], jitter: 0.008, rnd, seconds: 3, scene: (s) => [{ torso: 0.17, hand: calm(c)(s / 1000) }] });
  if (events.length) { calmOnes++; if (list) console.log(`  ${name} #${i}: ${events.map((e) => `${e.kind} ${e.type || ''}@${Math.round(e.at)}`)}`); }
}

// Raising or lowering an arm in half a second, and moving a hand across the body: quick, but not swings.
// Under about 15 FPS a camera can't tell half a second from a swing: there it must take 0.6 s. The page asks for 18 or more.
const HANG = [0.55, 1.12], quick = { 'arm up': [HANG, [0.45, -1], 0.5], 'arm down': [[0.45, -1], HANG, 0.5], 'hand to the head': [HANG, [0.2, -0.6], 0.5], 'hand down from the head': [[0.2, -0.6], HANG, 0.5], 'hand across': [READY, [-0.45, 0.15], 0.38], 'hand out': [READY, [1.1, 0.1], 0.38] };
const quickOnes = [];
for (const fps of [30, 22, 17, 12]) {
  let wrong = 0;
  for (const [name, [a, b, takes]] of Object.entries(quick)) for (let i = 0; i < 20; i++) {
    const rnd = random(seed + i + fps * 17 + name.length * 40 + 3000), long = takes * (fps < 15 ? 1.2 : 1), path = curve([a, lerp(a, b, 0.5).map((v, k) => v + (k ? 0 : 0.15)), b]);
    const { events } = play({ fps, uneven: fps > 15 && fps < 30, jitter: 0.01, rnd, seconds: 2.6, scene: (s) => [{ torso: 0.16, hand: s < 700 ? lerp(READY, a, ease(s / 700)) : path(ease((s - 1000) / (long * 1000))) }] });
    if (events.length) { wrong++; if (list) console.log(`  ${name} ${fps} FPS #${i}: ${events.map((e) => `${e.kind} ${e.type || ''}@${Math.round(e.at)} ${e.speed ? e.speed.toFixed(1) : ''}`)}`); }
  }
  quickOnes.push([fps, wrong]);
}

// Standing still, the wrist is lost for a moment and comes back in the wrong place for one frame
let ghosts = 0;
for (let i = 0; i < 96; i++) {
  const rnd = random(seed + i + 1700), turn = (i / 24) * 2 * Math.PI, far = i % 2 ? 0.8 : 0.5, lost = 1 + (i >> 1) % 2, step = 1000 / 30;
  let done = false;
  const wrong = (s) => !done && (done = s >= 1500 + lost * step); // exactly one frame
  const { events } = play({ fps: 30, jitter: 0.008, rnd, seconds: 3, drop: (s) => s >= 1500 && s < 1500 + lost * step,
    scene: (s) => [{ torso: 0.17, hand: wrong(s) ? [READY[0] + far * Math.cos(turn), READY[1] + far * Math.sin(turn)] : READY }] });
  if (events.length) ghosts++;
}

// Seen with the real tracker: while the arm winds up, the wrist is put in the wrong place for one frame. The swing that follows must still be read.
for (const fps of [15, 22, 30]) {
  for (const name of ['smash', 'clear', 'drive', 'backhand']) {
    let good = 0;
    for (let i = 0; i < 40; i++) {
      const rnd = random(seed + i + 2100 + fps + name.length * 50), [a, b] = MOVES[name].swing, path = shotPath(name, 600, a + (b - a) * rnd());
      const at = 700 + 330 * rnd(), turn = 2 * Math.PI * rnd(), far = 0.4 + 0.5 * rnd(), torso = child(rnd);
      let done = false;
      const wrong = (s) => !done && (done = s >= at);
      const { events } = play({ fps, jitter: 0.008, rnd, seconds: (path.end + 500) / 1000, scene: (s) => { const [x, y] = path.hand(s); return [{ torso, hand: wrong(s) ? [x + far * Math.cos(turn), y + far * Math.sin(turn)] : [x, y] }]; } });
      const got = events.filter((e) => e.kind === 'shot');
      if (got.length === 1 && got[0].type === (MOVES[name].as || name) && Math.abs(got[0].at - path.middle) < 120) good++;
      else if (list) console.log(`  wild point ${name} ${fps} FPS #${i} at ${Math.round(at - path.middle)}: ${got.map((e) => `${e.type}@${Math.round(e.at - path.middle)} v${e.speed.toFixed(1)}`).join(', ') || 'nothing'}`);
    }
    (results[`one wild point in the wind-up, ${fps} FPS`] ??= []).push(`${name} ${good}/40`);
    if (good < 40 * (fps < 20 ? 0.8 : 0.95)) results.failed = true;
  }
}

// Two people: arms crossing over each other never swap who is who, and each swing goes to the right player.
let swaps = 0;
for (let i = 0; i < 20; i++) {
  const rnd = random(seed + i + 900), adult = 0.19, kid = 0.13 + 0.04 * rnd();
  const p1 = shotPath('drive', 2500, 260), p2 = shotPath('smash', 4500, 300);
  const cross = (s) => (s > 500 && s < 2300 ? 1.9 * Math.sin(((s - 500) / 1800) * Math.PI) : 0);
  const { events, shown } = play({ fps: 25, count: 2, hands: ['right', 'left'], rnd, seconds: 6, scene: (s) => {
    const near = 0.36 - (s > 500 && s < 2300 ? 0.14 * Math.sin(((s - 500) / 1800) * Math.PI) : 0);
    return [ // player 1 is on the picture's right
      { x: near, torso: adult, side: 'right', hand: cross(s) ? [0.4 + cross(s) * 0.5, 0.2] : p1.hand(s), other: [0.5, 0.7] },
      { x: -near, torso: kid, side: 'left', hand: cross(s) ? [0.4 + cross(s) * 0.5, 0.2] : p2.hand(s), other: [0.5, 0.7] },
    ];
  } });
  for (const [a, b] of shown) if (!a || !b || a[1].x < b[1].x) swaps++;
  const got = events.filter((e) => e.kind === 'shot' && e.at > 2400).map((e) => `${e.player}${e.type}`).join();
  if (got !== '0drive,1smash') { swaps++; if (list) console.log(`  pair #${i}: ${got}`); }
}

for (const label of Object.keys(results).filter((k) => Array.isArray(results[k]) && k !== 'late')) console.log(`${label}: ${results[label].join(', ')}`);
const late = results.late.sort((a, b) => a - b);
console.log(`swing noticed ${Math.round(late[late.length >> 1])} ms from its fastest moment (typical), ${Math.round(late[Math.floor(late.length * 0.95)])} ms (slowest 5%)`);
console.log(`everyday movements: ${falseOnes} false swings, ${shaky} more with jittery tracking, ${slow} at 14 FPS, in ${seconds} seconds${results.false ? ': ' + [...results.false].join(', ') : ''}`);
console.log(`calm movements: ${calmOnes} of ${Object.keys(CALM).length * calmTries} read as a swing. Wrist lost, then in the wrong place: ${ghosts} of 96`);
console.log(`quick arm movements read as a swing: ${quickOnes.map(([fps, n]) => `${fps} FPS ${n}/120`).join(', ')}`);
console.log(`two players: ${swaps} mix-ups in 20 rallies`);

// Calibration says what is wrong
const ask = (people, light = 120, count = 1) => new Pipeline({ count }).frame(5000, people.map(pose), A, light).calibration.message;
const good = { torso: 0.17, hand: READY };
assert.match(ask([good]), /Hold still/);
assert.match(ask([good], 20), /dark/);
assert.match(ask([]), /Step into view/);
assert.match(ask([{ ...good, x: 0.63 }]), /middle/);
assert.match(ask([{ ...good, y: 0.45 }]), /head and hips/);
assert.match(ask([{ ...good, y: -0.33 }]), /tilt the camera up/);
assert.match(ask([{ ...good, torso: 0.07 }]), /closer/);
assert.match(ask([{ ...good, x: 0.1 }, { ...good, x: -0.1 }], 120, 2), /Move apart/);
assert.match(ask([{ ...good, x: 0.3 }, { ...good, x: -0.3 }], 120, 2), /Hold still/);

const pass = !results.failed && falseOnes === 0 && shaky <= 2 && slow <= 2 && calmOnes <= 5 && quickOnes.every(([fps, n]) => n <= (fps === 17 ? 10 : 2)) && ghosts === 0 && swaps === 0;
console.log(pass ? 'PASS tracking' : 'FAIL tracking');
if (!pass) process.exitCode = 1;
