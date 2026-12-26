// Checks how site/js/motion.js reads a player's body: made-up people of many sizes in front of many cameras, and the recordings.
// node motion.mjs, --list for each miss, --seed=3 for other random people.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MotionReader } from '../site/js/motion.js';
import { readBody } from '../site/js/body.js';
import { Pipeline } from '../site/js/pipeline.js';
import { ease, lerp, random, READY, NOTHING, shotPath } from './body.mjs';

const list = process.argv.includes('--list');
const seed = 10000 * Number((process.argv.find((a) => a.startsWith('--seed=')) || '=0').split('=')[1]);
const ASPECT = 4 / 3;
const HIP = 0.93, THIGH = 0.43, SHIN = 0.43; // metres, for a person of 1.75 m

// A person in metres. x: to their right, y: up, z: towards the camera. Everything a movement leaves out is standing still.
const STILL = { x: 0, z: 0, drop: 0, lift: 0, bend: 0, side: 0, turn: 0, hand: READY, other: [0.5, 0.7], right: [0, 0, 0], left: [0, 0, 0] };

function joints(o) {
  const out = [], hipY = HIP - o.drop + o.lift, cos = Math.cos(o.turn), sin = Math.sin(o.turn);
  const hx = o.x, sx = hx + 0.5 * Math.sin(o.side), sy = hipY + 0.5 * Math.cos(o.side) * Math.cos(o.bend), sz = o.z + 0.5 * Math.sin(o.bend);
  const nose = [sx + 0.24 * Math.sin(o.side), sy + 0.24 * Math.cos(o.bend), sz + 0.1 + 0.2 * Math.sin(o.bend)];
  for (let i = 0; i <= 10; i++) out[i] = nose;
  for (const [i, s] of [[7, -1], [8, 1]]) out[i] = [nose[0] + s * 0.075 * Math.cos(o.headTurn ?? 0), nose[1], nose[2] - 0.1]; // the ears: the head keeps looking at the screen
  for (const [s, sh, el, wr, hip, knee, ankle, hand, foot, fingers, toes] of [[1, 12, 14, 16, 24, 26, 28, o.hand, o.right, [18, 20, 22], [30, 32]], [-1, 11, 13, 15, 23, 25, 27, o.other, o.left, [17, 19, 21], [29, 31]]]) {
    const S = [sx + s * 0.16 * cos, sy, sz - s * 0.16 * sin], H = [hx + s * 0.1 * cos, hipY, o.z - s * 0.1 * sin];
    const W = [sx + s * 0.5 * hand[0] * cos, sy - 0.5 * hand[1], sz + 0.15 - s * 0.5 * hand[0] * sin];
    out[sh] = S;
    out[wr] = W;
    out[el] = [(S[0] + W[0]) / 2 + s * 0.08, (S[1] + W[1]) / 2 - 0.08, (S[2] + W[2]) / 2];
    for (const f of fingers) out[f] = W;
    // The knee is where thigh and shin meet, bending forwards and a little outwards
    const A = [o.feetX + s * 0.13 + foot[0], 0.08 + foot[1] + o.lift, o.feetZ + foot[2]];
    const d = [A[0] - H[0], A[1] - H[1], A[2] - H[2]], far = Math.min(0.999 * (THIGH + SHIN), Math.hypot(...d)), out1 = Math.sqrt(THIGH ** 2 - (far / 2) ** 2);
    const k = [s * 0.25, 0, 1], along = (k[0] * d[0] + k[2] * d[2]) / far ** 2, q = [k[0] - along * d[0], -along * d[1], k[2] - along * d[2]], len = Math.hypot(...q);
    out[hip] = H;
    out[knee] = [0, 1, 2].map((i) => H[i] + d[i] / 2 + (q[i] / len) * out1);
    out[ankle] = A;
    for (const f of toes) out[f] = [A[0], A[1] - 0.05, A[2] + 0.1];
  }
  return out;
}

// Where the camera stands and which way it looks. view: 'full', 'knees' (from the head to just below the knees: the real player in front of
// the laptop) or 'hips' (to just below the hips).
function camera(rnd, view, k) {
  const f = 0.5 / Math.tan(((45 + 15 * rnd()) * Math.PI) / 360), high = 0.5 + 0.8 * rnd();
  const [top, bottom, share] = view === 'full' ? [1.95, 0, 0.92] : view === 'knees' ? [1.95, 0.32, 0.96] : [1.95, 0.66, 0.96];
  const far = (f * (top - bottom) * k) / share, middle = Math.atan2(((top + bottom) / 2) * k - high, far);
  return { f, high, far: far * (0.75 + 0.25 / Math.cos(middle)), cos: Math.cos(middle), sin: Math.sin(middle) };
}

function see(cam, k, o) {
  return joints(o).map(([x, y, z]) => {
    const up = y * k - cam.high, away = cam.far - z * k, depth = away * cam.cos + up * cam.sin;
    const px = (-x * k * cam.f) / depth, py = (-(up * cam.cos - away * cam.sin) * cam.f) / depth;
    return [px, py];
  });
}

// The tracker's noise: a little on every picture, and a slow wander. Legs shake more. (Measured on the recordings: 0.3% and 2% of the back's length.)
function noise(rnd, much) {
  const drift = new Float64Array(66);
  const g = () => (rnd() + rnd() - 1) * 2.45;
  return (points, torso, dt) => points.map(([x, y], i) => {
    const w = (i > 22 ? 1.6 : 1) * much, keep = Math.exp(-dt / 0.5), add = Math.sqrt(1 - keep * keep);
    const d = [0, 1].map((a) => (drift[i * 2 + a] = drift[i * 2 + a] * keep + add * g()));
    const seen = Math.abs(y) < 0.5 && Math.abs(x) < ASPECT / 2;
    return { x: (x + torso * w * (0.007 * g() + 0.014 * d[0])) / ASPECT + 0.5, y: y + 0.5 + torso * w * (0.007 * g() + 0.014 * d[1]), visibility: seen ? 0.7 + 0.25 * rnd() : 0.1 };
  });
}

// Plays one movement. move(seconds) says how the body differs from standing still. Returns every event, and what was read on each frame.
function play(move, seconds, o) {
  const rnd = random(seed + o.seed), k = (o.tall || 1.1 + 0.85 * rnd()) / 1.75, cam = camera(rnd, o.view || 'full', k), shake = noise(rnd, o.shaky || 1);
  const m = new MotionReader(), events = [], shown = [], at0 = o.at || 0;
  let t = 5000, zero = null;
  const step = 1000 / o.fps;
  for (;;) {
    const s = zero === null ? 0 : (t - zero) / 1000;
    if (s > seconds) break;
    const now = { ...STILL, ...move(s) };
    now.feetX = (now.footX ?? now.x) + at0; // the feet stay under the body unless a movement says otherwise
    now.feetZ = now.footZ ?? now.z;
    now.x += at0;
    const points = see(cam, k, now), torso = Math.hypot((points[11][0] + points[12][0] - points[23][0] - points[24][0]) / 2, (points[11][1] + points[12][1] - points[23][1] - points[24][1]) / 2);
    const body = now.gone ? null : readBody(shake(points, torso, step / 1000), ASPECT);
    if (zero === null) { m.reset(body, t); zero = t; }
    for (const e of m.add(t, body)) events.push({ ...e, at: s });
    shown.push({ s, ...m.state, wantX: now.x - at0, wantUp: now.lift, wantZ: now.z });
    t += o.uneven ? (1000 / 30) * (rnd() < 30 / o.fps - 1 ? 2 : 1) : step * (0.85 + 0.3 * rnd()); // real cameras aren't perfectly even
  }
  return { events, shown };
}

// Movements. Each returns a function of seconds.
const pulse = (s, from, long, hold = 0) => (s < from + long + hold / 2 ? ease((s - from) / long) : 1 - ease((s - from - long - hold) / long)); // there and back
const add = (a, b) => (a === undefined ? b : Array.isArray(a) ? a.map((v, i) => v + b[i]) : a + b);
const plan = (parts) => (s) => { const o = {}; for (const p of parts) for (const [key, v] of Object.entries(p(s))) o[key] = add(o[key], v); return o; };

// Side-steps one after another: [when, metres, seconds]. The leading foot goes first, the other one follows.
const steps = (moves) => (s) => {
  const o = { x: 0, footX: 0, right: [0, 0, 0], left: [0, 0, 0], lift: 0, drop: 0 };
  for (const [from, far, takes] of moves) {
    const f = (s - from) / takes, lead = ease(f * 1.6), after = ease(f * 1.6 - 0.6);
    o.x += far * ease(f);
    const [a, b] = far > 0 ? [o.right, o.left] : [o.left, o.right];
    a[0] += far * lead;
    b[0] += far * after;
    a[1] += 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, f * 1.6)));
    b[1] += 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, f * 1.6 - 0.6)));
    if (f > 0 && f < 1) o.drop += 0.03 * Math.sin(Math.PI * f);
  }
  return o;
};
// Bend the knees, fly, land softly
const jump = (from, height, dip = 0.18) => (s) => {
  const up = Math.sqrt(2 * 9.8 * height), air = (2 * up) / 9.8, push = 0.45, f = s - from - push;
  if (s < from) return {};
  if (f < 0) { const q = 1 + f / push; return { drop: dip * (q < 0.65 ? ease(q / 0.65) : 1 - ((q - 0.65) / 0.35) ** 2), bend: 0.25 * Math.sin(Math.PI * Math.max(0, q)) }; }
  if (f < air) return { lift: up * f - 4.9 * f * f };
  return { drop: 0.6 * dip * Math.sin(Math.PI * Math.min(1, (f - air) / 0.4)) };
};
const squat = (from, deep, takes, hold = 0.2) => (s) => { const f = pulse(s, from, takes, hold); return { drop: deep * f, bend: 0.6 * f, z: -0.4 * deep * f, footZ: 0 }; };
const lunge = (from, side, deep, takes = 0.7) => (s) => {
  const f = pulse(s, from, takes, 0.3), foot = [0, 0.12 * Math.sin(Math.PI * Math.min(1, Math.max(0, s < from + takes ? (s - from) / takes : (from + 2 * takes + 0.3 - s) / takes))), 0.55 * f], back = [0, 0.1 * f, -0.35 * f];
  return { drop: deep * f, z: 0.1 * f, footZ: 0, bend: 0.1 * f, right: side > 0 ? foot : back, left: side > 0 ? back : foot };
};
const sideLunge = (from, side, deep, takes = 0.7) => (s) => {
  const f = pulse(s, from, takes, 0.3), foot = [side * 0.75 * ease(1.5 * f), 0.05 * Math.sin(Math.PI * f), 0];
  return { drop: deep * f, x: side * 0.6 * f, footX: 0, bend: 0.4 * f, right: side > 0 ? foot : [0, 0, 0], left: side > 0 ? [0, 0, 0] : foot };
};
const knee = (from, side, angle, takes = 0.35, hold = 0.15) => (s) => { const a = angle * pulse(s, from, takes, hold), foot = [0, THIGH * (1 - Math.cos(a)), THIGH * Math.sin(a)]; return side > 0 ? { right: foot } : { left: foot }; };
// Running on the spot: rate in steps per second
const run = (from, to, rate, high, bounce) => (s) => {
  const f = Math.min(1, Math.max(0, (s - from) / 0.3)) * Math.min(1, Math.max(0, (to - s) / 0.3)), turn = Math.PI * rate * (s - from);
  return { lift: 0, drop: -bounce * f * Math.abs(Math.sin(turn)) + 0.03 * f, right: [0, high * f * Math.max(0, Math.sin(turn)), 0.4 * high * f * Math.max(0, Math.sin(turn))], left: [0, high * f * Math.max(0, -Math.sin(turn)), 0.4 * high * f * Math.max(0, -Math.sin(turn))] };
};
const swingArm = (name, from, ms) => { const path = shotPath(name, 0, ms); return (s) => {
  const f = ((s - from) * 1000 - path.middle) / ms, hit = Math.exp(-(f * f) * 2); // the body turns, leans and stretches with the shot
  return { hand: path.hand((s - from) * 1000), turn: 0.7 * hit, side: -0.12 * hit, x: 0.06 * hit, footX: 0, bend: 0.15 * hit, drop: -0.02 * hit };
}; };

const lines = [];
let failed = false;
function rule(name, ok, text) { if (!ok) failed = true; lines.push(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); }
const words = (events) => events.map((e) => `${e.kind}${e.side ? (e.side > 0 ? ' right' : ' left') : ''}`).join(', ');
const miss = (name, o, events, more = '') => { if (list) console.log(`  ${name} ${JSON.stringify(o)}: ${events.map((e) => `${words([e])}${e.height ? ' ' + e.height.toFixed(2) : ''}@${e.at.toFixed(2)}`).join(', ') || 'nothing'} ${more}`); };
const SETUPS = [
  ['30 FPS', { fps: 30 }], ['20 FPS', { fps: 20 }], ['14 FPS', { fps: 14 }], ['10 FPS', { fps: 10 }], ['22 FPS uneven', { fps: 22, uneven: true }],
  ['head to knees, 28 FPS', { fps: 28, view: 'knees' }], ['head to knees, 18 FPS', { fps: 18, view: 'knees' }],
  ['head to hips, 30 FPS', { fps: 30, view: 'hips' }], ['head to hips, 12 FPS', { fps: 12, view: 'hips' }], ['shaky, 25 FPS', { fps: 25, shaky: 2 }],
];
const KNEES = SETUPS.filter(([, o]) => o.view !== 'hips');

// Movements that must be read: exactly the wanted events, among the kinds looked at
function wanted(name, make, setups, tries, need, look) {
  const got = [];
  for (const [label, setup] of setups) {
    let good = 0;
    for (let i = 0; i < tries; i++) {
      const rnd = random(seed + i * 13 + name.length * 101 + label.length * 7), { move, seconds, want, at } = make(rnd), o = { ...setup, seed: i + name.length * 50 + label.length, at };
      const { events } = play(move, seconds, o), found = words(events.filter((e) => !look || look.includes(e.kind)));
      if (found === want) good++; else miss(`${name}, ${label}`, { i, want }, events);
    }
    got.push([label, good]);
  }
  const bad = got.filter(([label, good]) => good < tries * (typeof need === 'number' ? need : need[label] ?? need.other));
  const total = got.reduce((s, [, g]) => s + g, 0);
  rule(name, !bad.length, `${total} of ${tries * setups.length}${total < tries * setups.length ? ` (${got.filter(([, g]) => g < tries).map(([l, g]) => `${l} ${g}/${tries}`).join(', ')})` : ''}`);
}

const pick = (rnd, a, b) => a + (b - a) * rnd(), either = (rnd) => (rnd() < 0.5 ? 1 : -1);
const name = (kind, side) => `${kind}${side > 0 ? ' right' : side < 0 ? ' left' : ''}`;
const N = 16, SHAKY = 0.7; // people for each rule and camera, and how many must be right with twice the tracker's usual noise

wanted('side-steps, 0.4 to 0.8 m', (rnd) => {
  const list = [], want = [];
  let at = 0.8, x = 0;
  for (let i = 0; i < 6; i++) {
    const side = Math.abs(x) > 0.15 ? -Math.sign(x) : either(rnd), far = pick(rnd, 0.4, 0.8), takes = pick(rnd, 0.35, 0.6);
    list.push([at, side * far, takes]);
    want.push(name('step', side));
    x += side * far;
    at += takes + pick(rnd, 0.25, 0.9);
  }
  return { move: steps(list), seconds: at + 0.5, want: want.join(', ') };
}, SETUPS, N, { 'shaky, 25 FPS': SHAKY, '10 FPS': 0.8, 'head to hips, 12 FPS': 0.8, other: 0.87 });

wanted('jumps, 0.12 to 0.45 m', (rnd) => {
  const list = [0, 1, 2, 3].map((i) => jump(0.8 + 1.7 * i, pick(rnd, 0.12, 0.45), pick(rnd, 0.1, 0.24)));
  return { move: plan(list), seconds: 7.8, want: 'jump, jump, jump, jump', at: pick(rnd, -0.5, 0.5) };
}, SETUPS, N, { 'shaky, 25 FPS': SHAKY, '10 FPS': 0.75, 'head to hips, 12 FPS': 0.8, other: 0.87 });

wanted('jump smash while stepping sideways', (rnd) => {
  const side = either(rnd), far = pick(rnd, 0.45, 0.8);
  return { move: plan([steps([[0.8, side * far, 0.5]]), jump(1.1, pick(rnd, 0.18, 0.35)), swingArm('smash', 1, 280)]), seconds: 4, want: `${name('step', side)}, jump` };
}, SETUPS, N, { 'shaky, 25 FPS': SHAKY, '10 FPS': 0.7, 'head to hips, 12 FPS': 0.75, other: 0.85 }, ['step', 'jump']);

wanted('squats', (rnd) => {
  const deep = pick(rnd, 0.28, 0.45), takes = pick(rnd, 0.5, 1);
  return { move: plan([0, 1, 2].map((i) => squat(0.8 + i * (2 * takes + 0.9), deep, takes, pick(rnd, 0.1, 0.8)))), seconds: 3.4 + 3 * (2 * takes + 0.9), want: 'squat, squat, squat' };
}, KNEES, N, { 'shaky, 25 FPS': SHAKY, other: 0.87 });

wanted('lunges', (rnd) => {
  const a = either(rnd), b = either(rnd);
  return { move: plan([lunge(0.8, a, pick(rnd, 0.22, 0.38)), lunge(3.2, b, pick(rnd, 0.22, 0.38))]), seconds: 5.8, want: `${name('lunge', a)}, ${name('lunge', b)}` };
}, KNEES.filter(([, o]) => !o.view), N, { 'shaky, 25 FPS': SHAKY, other: 0.87 });

// Without the feet a lunge can look like a squat. It must count as one of the two
{
  let good = 0, lunges = 0;
  for (let i = 0; i < 40; i++) {
    const rnd = random(seed + i + 1300), moves = [lunge(0.8, either(rnd), pick(rnd, 0.22, 0.38)), lunge(3.2, either(rnd), pick(rnd, 0.22, 0.38))];
    const { events } = play(plan(moves), 5.8, { fps: i % 2 ? 28 : 18, view: 'knees', seed: i + 1300 }), down = events.filter((e) => e.kind === 'lunge' || e.kind === 'squat');
    if (down.length === 2 && events.length === 2) good++; else miss('lunges, head to knees', { i }, events);
    lunges += down.filter((e) => e.kind === 'lunge').length;
  }
  rule('lunges with the feet out of the picture', good >= 34, `${good} of 40 pairs seen, ${lunges} of 80 as a lunge, the others as a squat`);
}

wanted('lunges to the side', (rnd) => {
  const a = either(rnd), b = either(rnd);
  return { move: plan([sideLunge(0.8, a, pick(rnd, 0.22, 0.38)), sideLunge(3.4, b, pick(rnd, 0.22, 0.38))]), seconds: 6, want: `${name('lunge', a)}, ${name('lunge', b)}` };
}, KNEES.filter(([, o]) => !o.view), N, { 'shaky, 25 FPS': SHAKY, other: 0.87 }, ['lunge', 'squat', 'knee', 'jump']); // without the feet these are side-steps and squats

wanted('knee lifts', (rnd) => {
  const sides = [either(rnd), either(rnd), either(rnd), either(rnd)];
  return { move: plan(sides.map((side, i) => knee(0.8 + 1.3 * i, side, pick(rnd, 1.3, 1.7), pick(rnd, 0.25, 0.4)))), seconds: 6.5, want: sides.map((side) => name('knee', side)).join(', ') };
}, KNEES, N, { 'shaky, 25 FPS': SHAKY, other: 0.87 });

// Running on the spot: is the rate right, does it start and stop soon, and are there no jumps or steps in it?
for (const [label, setups, slack] of [['knees seen', KNEES, 0.12], ['head to hips', SETUPS.filter(([, o]) => o.view === 'hips'), 0.17]]) {
  let good = 0, total = 0, wrong = 0;
  const start = [], stop = [];
  for (const [what, setup] of setups) for (let i = 0; i < N; i++) {
    const rnd = random(seed + i + 4000), rate = pick(rnd, 1.6, 3.6), o = { ...setup, seed: i + 700 }, want = Math.min(1, rate / 3);
    const { events, shown } = play(run(1, 6, rate, pick(rnd, 0.16, 0.4), pick(rnd, 0.035, 0.07)), 8, o);
    const mid = shown.filter((q) => q.s > 3 && q.s < 5.8), mean = mid.reduce((s, q) => s + q.run, 0) / mid.length;
    const first = shown.find((q) => q.run > 0.6 * want), last = [...shown].reverse().find((q) => q.run > 0.4 * want), still = shown.filter((q) => q.s < 1).every((q) => q.run < 0.1);
    const bad = events.filter((e) => ['jump', 'step', 'squat', 'lunge'].includes(e.kind));
    total++;
    wrong += bad.length;
    if (Math.abs(mean - want) < slack && still && first && last.s < 7.3) good++; else miss(`running, ${what}`, { i, want: want.toFixed(2), got: mean.toFixed(2), first: first?.s.toFixed(2), last: last?.s.toFixed(2) }, events);
    if (bad.length) miss(`running, ${what}`, { i, rate }, bad);
    if (first) start.push(first.s - 1);
    if (last) stop.push(last.s - 6);
  }
  const mid = (a) => a.sort((p, q) => p - q)[a.length >> 1].toFixed(1);
  rule(`running on the spot, ${label}`, good >= 0.88 * total && wrong <= total * 0.03, `rate right for ${good} of ${total}, noticed after ${mid(start)} s, over after ${mid(stop)} s, ${wrong} false jumps or steps`);
}

// Movements that must not count
const HANG = [0.55, 1.12];
const sit = (s) => { const f = ease((s - 1) / 0.9), up = s > 6.5 ? ease((s - 6.5) / 0.9) : 0; return { drop: 0.42 * (f - up), z: -0.4 * (f - up), footZ: 0, bend: 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, s - 1))) - 0.25 * (f - up) }; };
const walk = (path, length) => [(s) => { // [metres towards the camera] at each second, with the small sway and bounce of walking
  const i = Math.min(path.length - 2, Math.floor(s)), z = path[i] + (path[i + 1] - path[i]) * ease(s - i), go = Math.min(1, Math.abs(path[i + 1] - path[i]) * 2), w = Math.PI * 1.9 * s;
  return { z, footZ: z, x: 0.03 * go * Math.sin(w), footX: 0, drop: -0.02 * go * Math.abs(Math.cos(w)), right: [0, 0.1 * go * Math.max(0, Math.sin(w)), 0.2 * go * Math.cos(w)], left: [0, 0.1 * go * Math.max(0, -Math.sin(w)), -0.2 * go * Math.cos(w)], hand: [0.5, 1.05], other: [0.5, 1.05] };
}, length];
const never = {
  standing: [() => ({}), 8],
  swaying: [(s) => ({ x: 0.1 * Math.sin(2.4 * s), footX: 0, side: 0.1 * Math.sin(2.4 * s) }), 8],
  'walking to the camera': walk([0, 0, 0.35, 0.7, 1, 1, 1], 6),
  'walking away': walk([0, 0, -0.4, -0.9, -1.3, -1.3], 5),
  'walking back and forth': walk([0, 0, -0.5, -1, -0.5, 0, 0.4, 0.8, 0.4, 0, 0], 10),
  ...Object.fromEntries(['smash', 'clear', 'drive', 'backhand', 'drop'].map((shot, i) => [`swing: ${shot}`, [plan([swingArm(shot, 0.8, 280 + 10 * i)]), 3]])),
  'scratching the head': [(s) => ({ hand: NOTHING['scratching my head'][0](s) }), 6],
  'raising a hand': [(s) => ({ hand: NOTHING['raising my hand for the menu'][0](s) }), 6],
  'both arms up': [(s) => { const f = pulse(s, 1, 0.5, 1), h = lerp(HANG, [0.4, -1], f); return { hand: h, other: h, drop: -0.02 * f }; }, 4],
  'sitting down on a sofa': [sit, 9],
  'sitting, leaning back': [(s) => ({ ...sit(Math.min(s, 6)), side: 0.1 * Math.sin(s) }), 8],
  'on tiptoe': [(s) => ({ lift: 0.06 * pulse(s, 1, 0.4, 1) }), 4],
  'bending over': [(s) => { const f = pulse(s, 1, 0.7, 0.8); return { bend: 1.1 * f, drop: 0.04 * f, z: -0.1 * f, footZ: 0, hand: lerp(READY, [0.3, 1.5], f) }; }, 5],
  'leaning over to the side': [(s) => { const f = pulse(s, 1, 0.5, 0.5); return { side: 0.45 * f, x: -0.08 * f, footX: 0 }; }, 4],
  'turning side-on': [(s) => ({ turn: 1.4 * pulse(s, 1, 0.6, 3) }), 7],
  'walking on the spot': [run(1, 5, 1.8, 0.1, 0.02), 6],
  'getting ready': [(s) => { const f = pulse(s, 1, 0.35, 2.5); return { drop: 0.1 * f, bend: 0.2 * f }; }, 6],
};
let seconds = 0;
const wrong = {}, tries = 3;
for (const [label, setup] of SETUPS) for (const [what, [move, long]] of Object.entries(never)) for (let i = 0; i < tries; i++) {
  const rnd = random(seed + i * 11 + label.length * 5 + what.length + 60), o = { ...setup, seed: i * 17 + what.length * 3 + 9000, at: pick(rnd, -0.8, 0.8) };
  const { events } = play(move, long, o), bad = events.filter((e) => e.kind !== 'knee' || !what.startsWith('walking on'));
  seconds += long;
  if (bad.length) { miss(`${what}, ${label}`, { i, at: o.at.toFixed(2) }, bad); (wrong[what] ??= []).push(...bad.map((e) => e.kind)); }
}
const count = Object.values(wrong).flat().length;
rule('movements that must not count', count <= 7, `${count} false in ${Math.round(seconds / 60)} minutes of ${Object.keys(never).length} movements${count ? ` (${Object.entries(wrong).map(([w, l]) => `${w}: ${[...new Set(l)].join(', ')} x${l.length}`).join('; ')})` : ''}`);

// How exact the numbers are
{
  let far = 0, shake = [], lag = [], tall = [], bent = [], tries = 0;
  for (const fps of [30, 20]) for (let i = 0; i < 20; i++) {
    const rnd = random(seed + i + 77), side = either(rnd);
    const a = play(steps([[1, side * 0.7, 0.5], [3, -side * 0.7, 0.5]]), 5, { fps, seed: i + 300, at: pick(rnd, -0.3, 0.3) }).shown;
    const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length, x = (from, to) => a.filter((q) => q.s > from && q.s < to).map((q) => q.x);
    const there = x(1.9, 2.9), back = x(0.2, 0.9);
    if (Math.abs(mean(there) - mean(back) - side * 0.7) > 0.12) { far++; miss('distance', { i, fps, got: (mean(there) - mean(back)).toFixed(2), want: side * 0.7 }, []); }
    // Trembling: how much it moves from one picture to the next while the player stands
    const jumps = there.slice(1).map((v, j) => Math.abs(v - there[j])).sort((p, q) => p - q);
    shake.push(jumps[Math.floor(jumps.length * 0.9)]);
    // Lag: how long after the body the reading passes the middle of the step
    const cross = (key) => { const n = a.findIndex((q) => Math.abs(q[key]) > 0.35), [p, q] = [a[n - 1], a[n]]; return p.s + ((q.s - p.s) * (0.35 - Math.abs(p[key]))) / (Math.abs(q[key]) - Math.abs(p[key])); };
    lag.push(1000 * (cross('x') - cross('wantX')));
    const high = pick(rnd, 0.15, 0.4), j = play(jump(1, high), 3, { fps, seed: i + 400 }), e = j.events.find((q) => q.kind === 'jump');
    tall.push(e ? Math.abs(e.height - high) / high : 1);
    const deep = play(squat(1, 0.4, 0.7, 1), 4, { fps, seed: i + 500 }).shown;
    bent.push(mean(deep.filter((q) => q.s > 1.9 && q.s < 2.5).map((q) => q.crouch)) > 0.75 && mean(deep.filter((q) => q.s < 0.9).map((q) => q.crouch)) < 0.08 ? 0 : 1);
    tries++;
  }
  const mid = (l, f = 0.5) => l.sort((p, q) => p - q)[Math.floor(l.length * f)];
  rule('place', far <= 2 && mid(lag) < 60 && mid(shake) < 0.006, `${tries - far} of ${tries} distances within 12 cm, ${Math.round(mid(lag))} ms behind the body, trembles ${(1000 * mid(shake)).toFixed(1)} mm a picture`);
  rule('height of jumps', mid(tall) < 0.2 && mid(tall, 0.9) < 0.4, `typically ${Math.round(100 * mid(tall))}% off, ${Math.round(100 * mid(tall, 0.9))}% in the worst tenth`);
  rule('crouching', bent.reduce((s, v) => s + v, 0) <= 2, `${tries - bent.reduce((s, v) => s + v, 0)} of ${tries} read as low, and standing as straight`);
}

// Forward and back: steps, everything that must not look like one, and somebody who gets so close that the hips leave the picture
{
  const got = [], lag = [], at = (l, f) => l.sort((p, q) => p - q)[Math.min(l.length - 1, Math.floor(l.length * f))];
  let wrongWay = 0, tries = 0;
  for (const fps of [30, 20]) for (const view of ['full', 'knees', 'hips']) for (let i = 0; i < 16; i++) {
    const way = i % 2 ? 1 : -1, { shown } = play((s) => { const z = way * 0.5 * ease((s - 1) / 0.6); return { z, footZ: z }; }, 3.2, { fps, view, seed: i + 900 });
    const end = shown.filter((q) => q.s > 2.2), z = way * end.reduce((s, q) => s + q.z, 0) / end.length, half = shown.find((q) => q.z * way > 0.17), real = shown.find((q) => q.wantZ * way > 0.25);
    tries++;
    got.push(z);
    if (z < 0.2) wrongWay++;
    lag.push(half ? 1000 * (half.s - real.s) : 999);
  }
  rule('forward and back', wrongWay <= 2 && at(got, 0.05) > 0.22 && at(got, 0.95) < 0.62 && at(lag, 0.5) < 80 && at(lag, 0.9) < 150,
    `steps of 0.5 m read ${at(got, 0.05).toFixed(2)} to ${at(got, 0.95).toFixed(2)} m, typically ${at(got, 0.5).toFixed(2)}, half way ${Math.round(at(lag, 0.5))} ms after the body`);

  // What moves the body without a step. Bent over side-on is the worst: that is a batter in guard
  const bat = (s) => { const f = ease((s - 1) / 0.6); return { turn: 1.25 * f, bend: 0.45 * f, drop: 0.1 * f, hand: lerp(READY, [0.2, 0.9], f), other: lerp([0.5, 0.7], [-0.1, 0.9], f) }; };
  const calm = Object.entries(never).filter(([what]) => !/^walking (to|away|back)|sitting/.test(what)).concat([['in guard with a bat', [bat, 10]], ['deep squats', [plan([squat(0.8, 0.4, 0.7), squat(3.2, 0.4, 0.7)]), 6]], ['jumps', [plan([jump(0.8, 0.3), jump(2.5, 0.3)]), 4.5]], ['side-steps', [steps([[0.8, 0.6, 0.5], [2, -0.6, 0.5]]), 4]]]);
  const far = [], worst = { v: 0 };
  for (const [label, setup] of SETUPS.filter(([, o]) => !o.shaky)) for (const [what, [move, long]] of calm) {
    const z = play(move, long, { ...setup, seed: what.length * 7 + label.length }).shown.map((q) => Math.abs(q.z)), v = at(z, 0.95);
    far.push(v);
    if (v > worst.v) Object.assign(worst, { v, what });
  }
  rule('no step forward or back', at(far, 0.95) < 0.2 && worst.v < 0.4, `${far.length} movements, 95% read less than ${at(far, 0.95).toFixed(2)} m, the worst is ${worst.what} with ${worst.v.toFixed(2)} m`);

  const pipe = new Pipeline({ count: 1 });
  const cam = { f: 1.07, high: 1.25, far: 1.9, cos: Math.cos(0.16), sin: Math.sin(0.16) };
  const look = (z, x = 0) => see(cam, 1, { ...STILL, x, z, feetX: x, feetZ: z }).map(([px, py]) => ({ x: px / ASPECT + 0.5, y: py + 0.5, visibility: Math.abs(py) < 0.5 ? 0.95 : 0.1 }));
  const front = [], gone = [];
  let t = 0, side = 0;
  for (; t < 6000 && !pipe.ready; t += 33) pipe.frame(t, [look(0)], ASPECT);
  const from = t;
  for (; t < from + 6500; t += 33) { // forward by 0.9 m in half a second, and staying there: the hips are below the picture
    const s = (t - from) / 1000, r = pipe.frame(t, [look(0.9 * ease((s - 0.5) / 0.5), 0.3 * ease((s - 2) / 0.5))], ASPECT);
    front.push({ s, missing: r.missing, near: r.near, z: r.bodies[0].z });
    if (s < 3) side = r.bodies[0].x;
  }
  const called = front.find((q) => q.missing === 0);
  for (const back = t; t < back + 3000; t += 33) gone.push({ s: (t - back) / 1000, missing: pipe.frame(t, [look(0)], ASPECT).missing });
  const home = pipe.motion[0].state.z;
  let left = null;
  for (const leaves = t; t < leaves + 3000 && left === null; t += 33) if (pipe.frame(t, [], ASPECT).missing === 0) left = (t - leaves) / 1000;
  rule('stepping close to the camera', pipe.ready && called && called.near && called.s > 4.2 && called.s < 6 && front.at(-1).z > 0.5 && side > 0.15 && gone.at(-1).missing < 0 && Math.abs(home) < 0.35 && left > 0.9 && left < 1.3,
    `the hips are gone after 1 s, asked back at ${called ? called.s.toFixed(1) : '?'} s, still followed sideways (${side.toFixed(2)} of 0.30 m), at home again it reads ${home.toFixed(2)} m, and somebody who leaves is missed after ${left?.toFixed(1)} s`);
}

// Standing forward for a while isn't forgotten soon, and going home again is no big step back
{
  const got = { early: [], late: [], home: [] };
  for (const fps of [30, 14]) for (const view of ['full', 'knees', 'hips']) for (let i = 0; i < 4; i++) {
    const { shown } = play((s) => { const z = 0.6 * (ease(s - 1) - ease((s - 61) / 0.7)); return { z, footZ: z }; }, 66, { fps, view, seed: i + 1200 }), at = (a, b) => { const l = shown.filter((q) => q.s > a && q.s < b); return l.reduce((s, q) => s + q.z, 0) / l.length; };
    got.early.push(at(3, 5)); got.late.push(at(20, 22)); got.home.push(at(63, 65));
  }
  const mid = (l) => l.sort((p, q) => p - q)[l.length >> 1];
  rule('standing forward', mid(got.late) > 0.75 * mid(got.early) && got.home[0] > -0.4 && mid(got.home) > -0.3, `0.6 m forward reads ${mid(got.early).toFixed(2)} m at first and ${mid(got.late).toFixed(2)} m after 20 s, and home again after a minute ${mid(got.home).toFixed(2)} m`);
}

// A rest on the sofa: getting up is no jump, however long it was, and afterwards jumps and squats count as before
{
  const rest = (from, long, takes, back) => (s) => { const down = (s - from) / takes, up = (s - from - long) / takes, f = ease(down) - ease(up), lean = (v) => Math.sin(Math.PI * Math.min(1, Math.max(0, v))); return { drop: 0.42 * f, z: -back * f, footZ: -0.6 * back * f, bend: 0.5 * lean(down) + 0.4 * lean(up) }; };
  let high = 0, times = 0, after = 0, tries = 0;
  const wrong = [];
  for (const [, setup] of KNEES.filter(([, o]) => !o.shaky)) for (const long of [9, 12, 30]) for (const takes of [0.6, 1]) for (const back of [0, 0.4]) {
    const o = { ...setup, seed: 2000 + times }, got = play(rest(1, long, takes, back), long + 5, o), up = Math.max(...got.shown.filter((q) => q.s > long).map((q) => q.up)), bad = got.events.filter((e) => e.at > long && e.kind !== 'knee');
    times++;
    high = Math.max(high, up);
    if (up > 0.08 || bad.length) { wrong.push(long); miss('a rest on the sofa', { ...o, long, takes, back, up: up.toFixed(2) }, bad); }
  }
  for (let i = 0; i < 12; i++) for (const [want, next] of [['jump', jump(17, 0.25)], ['squat', squat(17, 0.38, 0.7)]]) {
    tries++;
    if (words(play(plan([rest(1, 12, 0.9, 0), next]), 20, { fps: i % 2 ? 28 : 18, view: i % 3 ? 'full' : 'knees', seed: 2300 + i }).events.filter((e) => e.at > 15)) === want) after++;
  }
  rule('a rest on the sofa', wrong.length <= 1 && after >= tries - 1, `${times - wrong.length} of ${times} get up without a jump, at most ${high.toFixed(2)} m off the floor, and ${after} of ${tries} jumps and squats after it count`);
}

// Somebody else takes over, much smaller or much bigger, or the same person comes back: where they come to a stand is home
{
  const child = 1.25, go = (from, s) => from * (1 - ease(s / 1.2)), change = {
    'a child after an adult': [1.75, (s) => (s < 4 ? { x: 2.5 * ease(s - 3) } : s < 6 ? null : { tall: child, x: go(-2, s - 6) })],
    'an adult after a child': [child, (s) => (s < 3 ? { tall: child } : s < 6 ? null : { x: go(-1.2, s - 6) })],
    'a child from one picture to the next': [1.75, (s) => (s < 6 ? { x: 1.2 * ease((s - 4) / 1.5) } : { tall: child })],
    'the same person': [1.75, (s) => (s < 3 ? {} : s < 6 ? null : { x: go(-1.5, s - 6) })],
  };
  const off = {}, step = [];
  for (const [what, [first, who]] of Object.entries(change)) for (const fps of [28, 12]) for (const view of ['full', 'knees', 'hips']) for (let i = 0; i < 3; i++) {
    const rnd = random(seed + i + 3000), cam = camera(rnd, view, first / 1.75), shake = noise(rnd, 1), pipe = new Pipeline({ count: 1 }), z = [];
    let zero = null;
    for (let t = 0; zero === null ? t < 20000 : t < zero + 14000; t += 1000 / fps) {
      const s = zero === null ? 0 : (t - zero) / 1000, w = who(s), forward = 0.5 * ease((s - 11) / 0.6);
      let people = [];
      if (w) { const o = { ...STILL, ...w, z: forward, feetZ: forward, feetX: w.x || 0 }, p = see(cam, (w.tall || 1.75) / 1.75, o); people = [shake(p, Math.abs(p[11][1] - p[23][1]), 1 / fps)]; }
      const r = pipe.frame(t, people, ASPECT, 120);
      if (pipe.ready && zero === null) zero = t;
      if (s > 6) z.push([s, r.bodies[0].z]);
    }
    const mean = (a, b) => { const l = z.filter((q) => q[0] > a && q[0] < b); return l.reduce((n, q) => n + q[1], 0) / l.length; };
    off[what] = Math.max(off[what] || 0, Math.max(...z.filter((q) => q[0] < 11).map((q) => Math.abs(q[1]))));
    if (what === 'the same person') step.push(mean(12.5, 14));
  }
  rule('somebody else takes over', Object.values(off).every((v) => v < 0.25) && Math.min(...step) > 0.2, `${Object.entries(off).map(([what, v]) => `${what} ${v.toFixed(2)} m`).join(', ')} from home at most, and a step forward of 0.5 m after it still reads ${Math.min(...step).toFixed(2)} m or more`);
}

// The legs moved just now: soon after the first knee lift, and never while somebody only stands or swings
{
  const late = [];
  let missed = 0, early = 0, still = 0, all = 0;
  for (const [, setup] of KNEES.filter(([, o]) => !o.shaky)) for (let i = 0; i < 12; i++) {
    const { shown } = play(knee(1, i % 2 ? 1 : -1, 1.4, 0.35, 0.1), 3, { ...setup, seed: i + 77 }), first = shown.find((q) => q.stir && q.s > 1);
    if (first) late.push(first.s - 1); else missed++;
    if (shown.some((q) => q.stir && q.s < 1)) early++;
  }
  for (const [, setup] of SETUPS.filter(([, o]) => !o.shaky)) for (const what of ['standing', 'swaying', 'swing: smash', 'swing: drive', 'getting ready']) for (const q of play(...never[what], { ...setup, seed: what.length }).shown) { all++; if (q.stir) still++; }
  late.sort((p, q) => p - q);
  rule('the first knee lift', !missed && early <= 2 && late[late.length >> 1] < 0.3 && still < 0.03 * all, `noticed after ${late[late.length >> 1].toFixed(2)} s, ${missed} missed, ${early} too early, ${((100 * still) / all).toFixed(1)}% of the time while standing and swinging`);
}

// Home follows slowly, a lost player comes back in peace, and one wild picture does nothing
{
  const stay = play((s) => ({ x: 0.6 * ease(s - 1) }), 90, { fps: 15, seed: 5 }).shown, at = (s) => stay.find((q) => q.s > s).x;
  rule('home follows slowly', at(4) > 0.45 && at(88) < 0.12, `0.6 m to the side reads ${at(4).toFixed(2)} m after 3 s and ${at(88).toFixed(2)} m after 87 s`);
  let odd = 0;
  for (let i = 0; i < 20; i++) {
    const gone = play((s) => ({ gone: s > 1.5 && s < 3 + i / 10, z: s > 2 ? -0.5 + 0.04 * i : 0 }), 7, { fps: 25, seed: i + 5, view: i % 2 ? 'hips' : 'full' });
    const wild = play((s) => ({ x: s > 2 && s < 2.05 ? 1.2 * either(random(i)) : 0, lift: s > 3 && s < 3.05 ? 0.5 : 0 }), 5, { fps: 20, seed: i + 5 });
    if (gone.events.length || wild.events.length) { odd++; miss('lost or wild', { i }, [...gone.events, ...wild.events]); }
  }
  // The very first picture after the set-up shows only the shoulders
  const first = play((s) => ({ z: s > 0 && s < 0.6 ? 1.1 : 0 }), 2, { fps: 25, seed: 3, view: 'hips' }).shown;
  if (first.some((q) => !Number.isFinite(q.x + q.z + q.up + q.crouch))) odd = 99;
  rule('lost players and wild pictures', odd <= 1, `${20 - odd} of 20 without a false event`);
}

// The recordings of the real tracker. Players mostly stand and swing; the 3D figure also moves its whole body in "everyday".
{
  const dir = new URL('./recordings/', import.meta.url), totals = { stand: 0, minutes: 0 }, moves = {};
  let good = 0, all = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json.gz'))) {
    const { about, frames, did = [] } = JSON.parse(gunzipSync(readFileSync(new URL(file, dir))));
    for (let who = 0; who < about.count; who++) {
      const m = new MotionReader(), events = [];
      for (const [t, aspect, ...people] of frames) {
        if (people.length <= who) continue;
        const sorted = people.map((f) => readBody(Array.from({ length: 33 }, (_, i) => ({ x: f[i * 4], y: f[i * 4 + 1], visibility: f[i * 4 + 3] })), aspect)).sort((a, b) => b.center.x - a.center.x);
        for (const e of m.add(t, sorted[who])) events.push({ ...e, at: t });
      }
      const during = (what) => { const i = did.findIndex((d) => d.name === what); return events.filter((e) => i >= 0 && e.at > did[i].at && e.at < did[i].at + 6200); };
      const moving = ['walking', 'jumping', 'side steps', 'squatting', 'picking up the shuttle'];
      const free = events.filter((e) => !moving.some((what) => during(what).includes(e)));
      totals.stand += free.length;
      totals.minutes += (frames[frames.length - 1][0] - frames[0][0]) / 60000;
      if (free.length) miss(file, {}, free.map((e) => ({ ...e, at: e.at / 1000 })));
      if (did.some((d) => d.name === 'jumping')) {
        const jumps = during('jumping').filter((e) => e.kind === 'jump').length, side = during('side steps').filter((e) => e.kind === 'step').length;
        all++;
        if (jumps >= 4 && jumps <= 5 && side >= 5 && side <= 8 && !during('jumping').some((e) => e.kind !== 'jump')) good++;
        else miss(file, { jumps, side }, [...during('jumping'), ...during('side steps')].map((e) => ({ ...e, at: e.at / 1000 })));
      }
    }
  }
  rule('recordings, standing and swinging', totals.stand <= 6, `${totals.stand} steps, jumps or squats in ${totals.minutes.toFixed(0)} minutes`);
  rule('recordings, the figure jumps and side-steps', good === all && all > 0, `${good} of ${all} read right`);
}

console.log(lines.join('\n'));
console.log(failed ? 'FAIL motion' : 'PASS motion');
if (failed) process.exitCode = 1;
