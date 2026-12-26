// Checks how site/js/bat.js reads a batter: made-up 3D people of many sizes, right- and left-handed, facing the camera or side-on.
// Prints one line per rule. node bat.mjs, --list for every single miss, --seed=3 for other people.
import { fileURLToPath } from 'node:url';
import { BatDetector } from '../site/js/bat.js';
import { readBody } from '../site/js/body.js';
import { ease, random } from './body.mjs';

const ASPECT = 4 / 3;

// ---------- The figure ----------
// Metres, for a person of 1.75 m. x: to the right of somebody facing the camera, y: up, z: towards the camera.
// A right-handed batter is written down here. A left-handed one is the mirror image.
const HIP = 0.93, BACK = 0.5, UPPER = 0.29, FORE = 0.26, GRIP = 0.055;

const add = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const size = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => { const l = size(v) || 1; return v.map((q) => q / l); };
const around = (yaw) => ({ right: [Math.cos(yaw), 0, -Math.sin(yaw)], ahead: [Math.sin(yaw), 0, Math.cos(yaw)] }); // yaw 90 degrees: the chest looks right, the left shoulder points at the camera

// o: where the hips are (x, z), drop (lower than standing), bend (forwards), yaw of the hips and of the shoulders,
// and the hands: "bat" for both on one handle, or "right" and "left". All relative to the ground under the hips.
export function joints(o) {
  const hipY = HIP - o.drop, low = around(o.hips), top = around(o.yaw), p = [];
  const hips = [0, hipY, 0], neck = add([0, hipY + BACK * Math.cos(o.bend), 0], low.ahead, BACK * Math.sin(o.bend));
  const shoulders = [add(neck, top.right, 0.18), add(neck, top.right, -0.18)];
  let wrists = [o.right, o.left];
  if (o.bat) {
    let m = o.bat; // both arms must reach the handle
    const grip = unit(add(m, neck, -1));
    for (let i = 0; i < 4; i++) for (const s of [0, 1]) {
      const w = add(m, grip, s ? -GRIP : GRIP), far = add(w, shoulders[s], -1), long = size(far) - 0.99 * (UPPER + FORE);
      if (long > 0) m = add(m, unit(far), -long);
    }
    wrists = [add(m, grip, GRIP), add(m, grip, -GRIP)]; // right hand lower on the handle
  }
  for (const s of [0, 1]) {
    const out = s ? -1 : 1, S = shoulders[s], d = add(wrists[s], S, -1), long = Math.min(size(d), 0.99 * (UPPER + FORE)), u = unit(d);
    const W = add(S, u, long), along = (UPPER ** 2 - FORE ** 2 + long ** 2) / (2 * long);
    const want = add(add([0, -1, 0], top.right, 0.5 * out), top.ahead, -0.3), k = want[0] * u[0] + want[1] * u[1] + want[2] * u[2]; // elbows bend down and out
    p[12 - s] = S;
    p[14 - s] = add(add(S, u, along), unit(add(want, u, -k)), Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2)));
    p[16 - s] = W;
    for (const i of [18, 20, 22]) p[i - s] = add(W, unit(add(W, p[14 - s], -1)), 0.08);
    const H = p[24 - s] = add(hips, low.right, 0.1 * out), foot = add([0, 0.08 + ((s ? o.stepL : o.stepR) || 0), 0], low.right, 0.17 * out);
    p[26 - s] = add(mix(H, foot, 0.5), low.ahead, 0.05 + 0.6 * o.drop);
    p[28 - s] = foot;
    p[30 - s] = add(foot, low.ahead, -0.05);
    p[32 - s] = add(foot, low.ahead, 0.17);
  }
  const face = add(add(neck, [0, 0.24, 0]), top.ahead, 0.1);
  for (let i = 0; i <= 10; i++) p[i] = add(face, top.right, ((i % 3) - 1) * 0.04);
  return p.map((q) => [q[0] + o.x, q[1], q[2] + o.z]);
}

// Is this point behind the chest or belly, as the camera sees it?
function behind(p, eye, o) {
  const cos = Math.cos(o.yaw), sin = Math.sin(o.yaw), away = Math.hypot(eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]), low = HIP - o.drop;
  for (let far = 0.05; far < 0.6; far += 0.05) {
    const f = far / away, x = p[0] + (eye[0] - p[0]) * f - o.x, y = p[1] + (eye[1] - p[1]) * f - low, z = p[2] + (eye[2] - p[2]) * f - o.z;
    if (((x * cos - z * sin) / 0.17) ** 2 + ((x * sin + z * cos) / 0.11) ** 2 < 1 && y > -0.1 && y < BACK) return true;
  }
  return false;
}

// ---------- The camera and the tracker ----------
// The real tracker shakes a little, wanders slowly, lags on fast hands or loses them for a moment, guesses where hidden points are,
// sometimes takes one arm for the other, and once in a while puts a wrist in a wild place for one picture.
export class Tracker {
  constructor(rnd, tall) {
    Object.assign(this, { rnd, k: tall / 1.75, high: 1 + 0.6 * rnd(), far: 2 + 1.5 * rnd(), zoom: 0.95 + 0.25 * rnd() });
    this.tip = Math.atan2(this.high - 0.95 * this.k, this.far); // it looks at the player's middle
    this.old = null;
    this.drift = new Float64Array(66);
    this.guess = new Float64Array(66);
    this.lost = 0;
    this.swapped = 0;
  }

  shake() { const { rnd } = this; return (rnd() + rnd() + rnd() + rnd() - 2) * 1.73; }

  see(o, t) {
    const { rnd, k, old } = this, eye = [0, this.high / k, this.far / k], cos = Math.cos(this.tip), sin = Math.sin(this.tip);
    const dt = old ? (t - old.t) / 1000 : 0.05, keep = Math.exp(-dt / 0.5), p = joints(o);
    const flat = p.map(([x, y, z]) => { // no mirror: the player's right is the picture's left
      const up = y * k - this.high, away = this.far - z * k, deep = away * cos - up * sin;
      return [(-x * k * this.zoom) / deep, (-(up * cos + away * sin) * this.zoom) / deep];
    });
    const torso = Math.hypot((flat[11][0] + flat[12][0] - flat[23][0] - flat[24][0]) / 2, (flat[11][1] + flat[12][1] - flat[23][1] - flat[24][1]) / 2);
    const seen = flat.map((q, i) => (i > 12 && i < 23 && behind(p[i], eye, o) ? 0 : 1));
    const speed = old ? Math.max(...[15, 16].map((i) => Math.hypot(flat[i][0] - old.flat[i][0], flat[i][1] - old.flat[i][1]))) / torso / dt : 0;
    const luck = speed > 7 && this.lost < 3 ? rnd() : 1, gone = [luck < 0.2 || (luck > 0.25 && luck < 0.3), luck < 0.25]; // the left wrist, the right one
    this.lost = gone[0] || gone[1] ? this.lost + 1 : 0;
    if (rnd() < dt * 2) this.swapped = rnd() < 0.2 ? 1 : 0;
    const wild = rnd() < 0.003 ? (rnd() < 0.5 ? 15 : 16) : 0;
    const points = flat.map((q, i) => {
      if (i < 11 || i > 24) return [...q, 0.95]; // head and legs play no part here
      const arm = i > 12 && i < 23, side = (i + 1) % 2, twin = side ? i - 1 : i + 1;
      const from = arm && !seen[i] && this.swapped && seen[twin] ? flat[twin] : q;
      if (rnd() < dt * 3) { this.guess[2 * i] = 0.18 * this.shake(); this.guess[2 * i + 1] = 0.18 * this.shake(); }
      const at = [0, 1].map((a) => {
        const n = 2 * i + a;
        this.drift[n] = this.drift[n] * keep + Math.sqrt(1 - keep * keep) * this.shake();
        let v = from[a] + torso * (0.008 * this.shake() + 0.015 * this.drift[n] + (seen[i] ? 0 : 0.05 * this.shake() + this.guess[n]));
        if (old && arm) v = old.points[i][a] + (v - old.points[i][a]) * (1 - Math.exp(-dt / 0.016)); // the tracker's own smoothing
        if (i === wild) v += torso * (a ? 0.6 : 0.9) * (rnd() - 0.5) * 2;
        return v;
      });
      let v = seen[i] ? (arm ? 0.6 + 0.38 * rnd() : 0.95) : 0.1 + 0.4 * rnd();
      if ((i === 15 && gone[0]) || (i === 16 && gone[1])) { v = 0.05 + 0.15 * rnd(); if (old) { at[0] = old.points[i][0]; at[1] = old.points[i][1]; } }
      if (Math.abs(at[1]) > 0.5) v = 0.1;
      return [...at, v];
    });
    this.old = { t, flat, points };
    return points.map(([x, y, v]) => ({ x: x / ASPECT + 0.5, y: y + 0.5, visibility: v }));
  }
}

const mirror = (points) => { // somebody left-handed
  const twin = (i) => (i < 11 ? i : i % 2 ? i + 1 : i - 1);
  return points.map((q, i) => ({ ...points[twin(i)], x: 1 - points[twin(i)].x }));
};

// ---------- What a batter does ----------
const DEG = Math.PI / 180;
const about = (rnd, a, b) => a + (b - a) * rnd();

// A smooth line through some places, travelled at an even pace
function line(places) {
  const at = (f) => {
    const n = places.length - 1, s = Math.min(n - 0.0001, f * n), i = Math.floor(s), u = s - i, q = (k) => places[Math.max(0, Math.min(n, k))];
    return [0, 1, 2].map((d) => { const [a, b, c, e] = [q(i - 1)[d], q(i)[d], q(i + 1)[d], q(i + 2)[d]]; return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (3 * b - a - 3 * c + e) * u ** 3); });
  };
  const steps = [[0, at(0)]];
  for (let i = 1; i <= 40; i++) { const q = at(i / 40); steps.push([steps[i - 1][0] + size(add(q, steps[i - 1][1], -1)), q]); }
  return (f) => {
    const want = f * steps[40][0];
    let i = 1;
    while (i < 40 && steps[i][0] < want) i++;
    return mix(steps[i - 1][1], steps[i][1], (want - steps[i - 1][0]) / (steps[i][0] - steps[i - 1][0] || 1));
  };
}

// Strokes: the places the hands go through after the backlift, seconds, how far the chest opens to the camera (1 = stays as it was), and crouching.
// "lift" is [to the back foot, up, in front of the chest], turned with the body.
const LIFT = [0.28, 1.28, 0.22];
export const STROKES = {
  'straight drive': { path: [[0.12, 0.72, 0.28], [-0.08, 1.32, 0.42]], s: [0.3, 0.42], open: 0.75, dir: 0 },
  'on drive': { path: [[0.05, 0.72, 0.25], [-0.28, 1.25, 0.36]], s: [0.3, 0.42], open: 0.6 },
  'off drive': { path: [[0.25, 0.74, 0.25], [0.24, 1.28, 0.42]], s: [0.3, 0.42], open: 0.85 },
  pull: { path: [[0.42, 1.12, 0.18], [0.05, 1.12, 0.5], [-0.5, 1.25, 0.1]], s: [0.3, 0.42], open: 0.1, dir: -1 },
  cut: { path: [[0.45, 1.12, 0.05], [0.64, 0.98, 0.25]], s: [0.26, 0.38], open: 0.9, dir: 1, after: [0.2, 1.3, 0.4], facing: [-0.12, 1.25, 0.25] },
  sweep: { path: [[0.38, 0.6, 0.25], [0, 0.52, 0.5], [-0.5, 0.75, 0.15]], s: [0.32, 0.45], open: 0.3, drop: 0.35, dir: -1 },
  'lofted slog': { path: [[0.2, 0.7, 0.25], [-0.05, 1.05, 0.5], [-0.35, 1.65, 0.25]], s: [0.3, 0.42], open: 0.3 },
  'gentle push': { lift: [0.24, 1.2, 0.24], path: [[0.1, 0.8, 0.38]], s: [0.28, 0.4], open: 0.95 },
  'baseball swing': { lift: [0.3, 1.38, 0.15], path: [[0.4, 1.12, 0.15], [0.05, 1.02, 0.5], [-0.42, 1.35, 0.15]], s: [0.26, 0.38], open: 0 },
  'one-handed swing': { path: [[0.22, 0.75, 0.28], [-0.2, 1.3, 0.4]], s: [0.28, 0.4], open: 0.6, one: true },
};

// A list of steps: [seconds, change] where change says what the body is like at the end of the step
export function act(start, steps) {
  const keys = [];
  let from = start, at = 0;
  for (const [seconds, change] of steps) {
    const to = { ...from, ...change };
    keys.push({ at, seconds, from, to, path: change.path && line([from.bat || from.right, ...change.path]) });
    if (change.path) to[from.bat ? 'bat' : 'right'] = change.path[change.path.length - 1];
    delete to.path;
    from = to;
    at += seconds;
  }
  return {
    seconds: at,
    keys,
    body(t) {
      let i = keys.length - 1;
      while (i > 0 && t < keys[i].at) i--;
      const { at: t0, seconds, from: a, to: b, path } = keys[i], f = ease((t - t0) / seconds), o = {};
      for (const n of Object.keys(a)) o[n] = a[n] === null || b[n] === null ? b[n] : Array.isArray(a[n]) ? mix(a[n], b[n], f) : a[n] + (b[n] - a[n]) * f;
      if (path) o[a.bat ? 'bat' : 'right'] = path(f);
      if (b.move) Object.assign(o, b.move(t - t0, o));
      return o;
    },
  };
}

const turned = ([r, y, a], yaw) => { const { right, ahead } = around(yaw); return add(add([0, y, 0], right, r), ahead, a); };

// Someone in guard: turn 0 faces the camera, 90 is side-on. "one": the other hand hangs down
export function guard(turn, one, x = 0) {
  const yaw = turn * DEG, hands = turned([0.1, 0.78, 0.3], yaw);
  return { x, z: 0, drop: 0.06, bend: 0.2, hips: yaw, yaw, bat: one ? null : hands, right: one ? hands : [0, 0, 0], left: turned([-0.24, 0.88, 0.05], yaw), stepL: 0, stepR: 0, move: null };
}

// Guard, backlift, perhaps a wait, the stroke, and back again
export function strokeSteps(name, turn, rnd) {
  const m = STROKES[name], yaw = turn * DEG, hand = m.one ? 'right' : 'bat';
  const near = (q) => q.map((v) => v + about(rnd, -0.05, 0.05));
  const lift = turned(near(m.facing ? mix(m.facing, LIFT, Math.min(1, turn / 60)) : m.lift || LIFT), yaw), open = yaw * m.open;
  const steps = [[about(rnd, 0.4, 0.8), {}], [about(rnd, 0.25, 0.5), { [hand]: lift, yaw: yaw + 0.2 }]];
  if (rnd() < 0.5) steps.push([about(rnd, 0.05, 0.7), {}]);
  steps.push([about(rnd, ...m.s), { path: m.path.map(near), yaw: open, hips: (yaw + open) / 2, z: about(rnd, 0, 0.25), drop: m.drop ?? 0.1, bend: 0.25 }]);
  const stroke = steps.length - 1;
  if (m.after && turn > 45) steps.push([0.35, { [hand]: m.after }]);
  steps.push([about(rnd, 0.05, 0.4), {}], [about(rnd, 0.5, 0.8), guard(turn, m.one)]);
  return { steps, stroke };
}

// Everything that is not a stroke. Each gives [the first body, steps]
const wave = (t, perSecond, start = 0) => Math.sin(2 * Math.PI * perSecond * t + start);
const HANG = { right: [0.26, 0.86, 0.02], left: [-0.26, 0.86, 0.02] };
const loose = (turn) => ({ ...guard(turn), bat: null, bend: 0.05, drop: 0, right: turned(HANG.right, turn * DEG), left: turned(HANG.left, turn * DEG) }); // arms hanging
// A backlift of any kind: straight up, or out to the back foot. "quick" ones take a quarter of a second
const lifted = (turn, rnd) => turned([about(rnd, 0.18, 0.36), about(rnd, 1.15, 1.45), about(rnd, 0.12, 0.26)], turn * DEG);
export const NOTHING = {
  'taking guard': (rnd, turn) => { const g = guard(turn); return [loose(0), [[0.4, {}], [about(rnd, 0.6, 1), { ...g, bat: null, right: add(g.bat, [0, -GRIP, 0]), left: add(g.bat, [0, GRIP, 0]) }], [1, {}]]]; },
  'tapping the bat': (rnd, turn) => { const high = about(rnd, 0.08, 0.17), rate = about(rnd, 1.8, 2.6); return [guard(turn), [[0.4, {}], [2.5, { move: (t, o) => ({ bat: add(o.bat, [0, high * (0.5 - 0.5 * Math.cos(2 * Math.PI * rate * t)), 0]) }) }], [0.5, { move: null }]]]; },
  'the backlift alone': (rnd, turn, down = [1.3, 1.8]) => [guard(turn), [[0.4, {}], [about(rnd, 0.22, 0.5), { bat: lifted(turn, rnd), yaw: turn * DEG + 0.2 }], [about(rnd, 0.3, 1), {}], [about(rnd, ...down), guard(turn)], [0.4, {}]]],
  'small wiggles': (rnd, turn) => { const r = about(rnd, 0.03, 0.07), rate = about(rnd, 1, 2.4); return [guard(turn), [[0.4, {}], [0.45, { bat: lifted(turn, rnd) }], [2, { move: (t, o) => ({ bat: add(o.bat, [r * wave(t, rate), r * wave(t, rate, 1.3), 0]) }) }], [1.4, { ...guard(turn), move: null }]]]; },
  walking: (rnd, turn) => { const rate = about(rnd, 0.8, 1.05), step = (t, o) => { const s = 0.22 * wave(t, rate), { ahead } = around(o.yaw); return { right: add(add(o.right, ahead, s), [0, Math.abs(s) * 0.3, 0]), left: add(add(o.left, ahead, -s), [0, Math.abs(s) * 0.3, 0]), drop: 0.02 + 0.02 * wave(t, 2 * rate) }; };
    return [{ ...loose(90), x: -0.9, z: -0.3 }, [[1.8, { x: 0, z: 0, move: step }], [0.6, { ...loose(turn), x: 0, move: null }], [0.5, {}]]]; },
  'turning side-on': (rnd) => [guard(0), [[0.4, {}], [about(rnd, 0.5, 0.9), guard(90)], [0.5, {}], [about(rnd, 0.5, 0.9), guard(0)], [0.4, {}]]],
  'running on the spot': (rnd, turn) => { const rate = about(rnd, 1.3, 1.7), yaw = turn * DEG, { ahead } = around(yaw), arm = (r, s) => add(add(turned([r, 1.02, 0.18], yaw), ahead, 0.16 * s), [0, 0.12 * s, 0]);
    return [{ ...loose(turn), right: arm(0.24, 0), left: arm(-0.24, 0) }, [[0.3, {}], [3, { move: (t) => { const s = wave(t, rate); return { right: arm(0.24, s), left: arm(-0.24, -s), drop: 0.03 - 0.05 * Math.abs(s), stepR: 0.2 * Math.max(0, -s), stepL: 0.2 * Math.max(0, s) }; } }]]]; },
  'running with the bat': (rnd, turn) => { const rate = about(rnd, 1.3, 1.7), far = about(rnd, 0.05, 0.1), hold = turned([0.05, 1.12, 0.28], turn * DEG);
    return [{ ...guard(turn), bat: hold }, [[0.3, {}], [3, { move: (t) => ({ bat: add(hold, [far * wave(t, rate), 0.03 * wave(t, 2 * rate), 0]), drop: 0.03 - 0.05 * Math.abs(wave(t, rate)) }) }]]]; },
  'scratching the head': (rnd, turn) => { const yaw = turn * DEG, head = turned([0.1, 1.72, 0.1], yaw); return [loose(turn), [[0.4, {}], [about(rnd, 0.5, 0.8), { right: head }], [1.5, { move: (t, o) => ({ right: add(o.right, [0.03 * wave(t, 3.5), 0.03 * wave(t, 3.5, 1), 0]) }) }], [about(rnd, 0.6, 0.8), { right: turned(HANG.right, yaw), move: null }], [0.4, {}]]]; },
  'wiping the face': (rnd, turn) => { const yaw = turn * DEG, face = turned([0.02, 1.62, 0.2], yaw), side = around(yaw).right; return [loose(turn), [[0.4, {}], [about(rnd, 0.4, 0.6), { right: face }], [1.3, { move: (t, o) => ({ right: add(o.right, side, 0.07 * wave(t, 1.5)) }) }], [about(rnd, 0.5, 0.7), { right: turned(HANG.right, yaw), move: null }], [0.4, {}]]]; },
  cheering: (rnd, turn) => { const yaw = turn * DEG; return [loose(turn), [[0.4, {}], [about(rnd, 0.45, 0.7), { right: turned([0.3, 1.95, 0.1], yaw), left: turned([-0.3, 1.95, 0.1], yaw) }], [1.2, { move: (t, o) => ({ right: add(o.right, [0.05 * wave(t, 2), 0, 0]), left: add(o.left, [0.05 * wave(t, 2), 0, 0]) }) }], [about(rnd, 0.6, 0.9), { ...loose(turn), move: null }], [0.4, {}]]]; },
};
NOTHING['putting the bat down quickly'] = (rnd, turn) => NOTHING['the backlift alone'](rnd, turn, [0.6, 1]);
export const nothing = (name, rnd, turn) => act(...NOTHING[name](rnd, turn));

// ---------- Playing it ----------
// Shows one plan to the detector. Times are in ms from the start of the plan. chosen: the hand in the settings. sleep: the camera stops for a while at this moment
export function play(plan, { fps, hand, rnd, tall, x = 0, uneven = 0.15, chosen = hand, sleep = Infinity }) {
  const eye = new Tracker(rnd, tall), bat = new BatDetector(chosen), events = [], end = plan.seconds * 1000 + 400;
  let t = -600 - 100 * rnd();
  while (t < end) {
    const o = plan.body(Math.max(0, t / 1000));
    o.x += x;
    let points = eye.see(o, t);
    if (hand === 'left') points = mirror(points);
    for (const e of bat.add(t + 5000, readBody(points, ASPECT))) events.push({ ...e, at: e.at - 5000, seen: t });
    t += (1000 / fps) * (1 - uneven + 2 * uneven * rnd());
    if (t > sleep) { t += 2000; sleep = Infinity; }
  }
  return events;
}

// When the hands were at the middle of the fast part, and when they got fast (half of their highest speed). ms
export function truth(plan, stroke) {
  const { at, seconds } = plan.keys[stroke], n = 60, way = [0], hand = (i) => { const o = plan.body(at + (seconds * i) / n); return o.bat || o.right; };
  for (let i = 1; i <= n; i++) way.push(way[i - 1] + size(add(hand(i), hand(i - 1), -1)));
  const step = way.map((w, i) => (i ? w - way[i - 1] : 0)), top = Math.max(...step);
  const ms = (i) => (at + (seconds * i) / n) * 1000;
  return { middle: ms(way.findIndex((w) => w >= way[n] / 2)), fast: ms(step.findIndex((v) => v >= top / 2)), begin: at * 1000, end: ms(n), speed: (top * n) / seconds };
}

// ---------- The rules ----------
const RATES = [10, 12, 15, 20, 30];
const VIEWS = { 'facing the camera': [0, 20, 45], 'side-on': [90, 80, 100] };
const middle = (list, f = 0.5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * f))] ?? NaN;
const share = (list, good) => list.filter(good).length / (list.length || 1);
const percent = (f) => `${Math.floor(100 * f + 0.001)}%`;
const spread = (list, digits = 0) => `${middle(list).toFixed(digits)} (8 of 10 between ${middle(list, 0.1).toFixed(digits)} and ${middle(list, 0.9).toFixed(digits)})`;

function main() {
  const seed = +(process.argv.find((a) => a.startsWith('--seed=')) || '=1').split('=')[1], list = process.argv.includes('--list');
  let failed = false, runs = 0;
  const rule = (name, ok, text) => { if (!ok) failed = true; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); };
  const perRate = (rows, good) => RATES.map((fps) => `${percent(share(rows.filter((r) => r.fps === fps), good))} at ${fps}`).join(', ');
  // One batter. Everything about the person and the movement comes from "who", so the same can be shown at other picture rates
  const person = (who, i) => {
    const rnd = random(seed * 100003 + who * 977 + i * 31);
    rnd();
    const view = Object.keys(VIEWS)[i % 2], turn = VIEWS[view][Math.floor(rnd() * 3)];
    return { rnd, view, turn, hand: i % 4 < 2 ? 'right' : 'left', tall: about(rnd, 1.1, 1.95), x: about(rnd, -0.3, 0.3) };
  };
  const watch = (plan, who, fps, i) => { runs++; return play(plan, { ...who, fps, rnd: random(seed * 7919 + fps * 104729 + i * 13 + runs) }); };
  const inside = (e, real) => e.seen > real.begin && e.seen < real.end + 150;

  // Every stroke
  const rows = [], names = Object.keys(STROKES);
  let odd = 0;
  for (const [n, name] of names.entries()) for (let i = 0; i < (name === 'pull' || name === 'cut' ? 56 : 28); i++) {
    const who = person(n + 1, i), { steps, stroke } = strokeSteps(name, who.turn, who.rnd), plan = act(guard(who.turn, STROKES[name].one), steps), real = truth(plan, stroke);
    for (const fps of RATES) {
      const events = watch(plan, who, fps, i), starts = events.filter((e) => e.kind === 'start'), start = starts[0], shot = events.find((e) => e.kind === 'shot');
      // Each start must get its own shot, soon, with numbers that make sense
      for (const [k, s] of starts.entries()) {
        const h = events[events.indexOf(s) + 1];
        if (s.id !== k + 1 || !h || h.kind !== 'shot' || h.id !== s.id || h.type !== 'bat' || h.seen - s.seen > 220 || !(h.power >= 0 && h.power <= 1 && Math.abs(h.dir) <= 1 && Math.abs(h.lift) <= 1 && h.speed > 0 && Math.abs(h.at - s.at) < 400)) odd++;
      }
      const ok = starts.length === 1 && inside(start, real);
      const dir = ok && shot.dir * (who.hand === 'left' ? -1 : 1), turned = ok && STROKES[name].dir && dir * STROKES[name].dir < 0.3;
      if (list && (!ok || turned)) console.log(`     ${name}, ${fps} pictures a second, ${who.view} (${who.turn}), ${who.hand}-handed, ${who.tall.toFixed(2)} m: ${turned ? `dir ${dir.toFixed(2)}` : starts.map((e) => `${Math.round(e.seen - real.middle)} ms`).join(' and ') || 'nothing'}`);
      rows.push({ name, i, fps, ...who, ok, early: starts.some((e) => e.seen <= real.begin), dir, lift: shot?.lift, power: shot?.power, delay: ok && start.seen - real.fast, start: ok && start.at - real.middle, flat: ok && start.flat, at: ok && shot.at - real.middle, wait: ok && shot.seen - start.seen });
    }
  }
  const quick = rows.filter((r) => r.fps >= 12), good = quick.filter((r) => r.ok), of = (name) => good.filter((r) => r.name === name);
  for (const name of names) rule(name, share(quick.filter((r) => r.name === name), (r) => r.ok) >= 0.9, `found once, ${perRate(rows.filter((r) => r.name === name), (r) => r.ok)} pictures a second`);
  rule('all strokes', RATES.every((fps) => fps < 12 || share(rows.filter((r) => r.fps === fps), (r) => r.ok) >= 0.9), perRate(rows, (r) => r.ok));
  for (const view of Object.keys(VIEWS)) for (const hand of ['right', 'left']) {
    const mine = quick.filter((r) => r.view === view && r.hand === hand), right = (name, way) => share(mine.filter((r) => r.ok && r.name === name), (r) => r.dir * way > 0.3);
    rule(`${hand}-handed, ${view}`, share(mine, (r) => r.ok) >= 0.9 && right('pull', -1) >= 0.9 && right('cut', 1) >= 0.9, `${percent(share(mine, (r) => r.ok))} found, direction right for ${percent(right('pull', -1))} of the pulls, ${percent(right('cut', 1))} of the cuts`);
  }
  const slow = rows.filter((r) => r.fps === 10 && r.ok && (r.name === 'pull' || r.name === 'cut'));
  console.log(`     at 10 pictures a second the direction is right for ${percent(share(slow, (r) => r.dir * STROKES[r.name].dir > 0.3))} of the pulls and cuts. This is only shown`);
  const dir = (name) => of(name).map((r) => r.dir), mid = (name, what) => middle(of(name).map((r) => r[what]));
  rule('straight drives go straight', Math.abs(middle(dir('straight drive'))) < 0.2 && share(dir('straight drive'), (d) => Math.abs(d) < 0.45) >= 0.9, `dir ${spread(dir('straight drive'), 2)}, on drives ${middle(dir('on drive')).toFixed(2)}, off drives ${middle(dir('off drive')).toFixed(2)}, pulls ${middle(dir('pull')).toFixed(2)}, cuts ${middle(dir('cut')).toFixed(2)}`);
  // What is known at the start already, so that the batter on screen can begin with the right stroke
  for (const fps of [20, 30]) {
    const flat = (name) => share(good.filter((r) => r.fps === fps && r.name === name), (r) => r.flat), yes = ['pull', 'cut'], no = ['straight drive', 'on drive', 'gentle push'];
    rule(`flat or straight, at the start, at ${fps} pictures a second`, yes.every((n) => flat(n) >= 0.8) && no.every((n) => flat(n) <= 0.2), `read as flat: ${[...yes, 'sweep', 'baseball swing', ...no, 'off drive', 'lofted slog'].map((n) => `${n} ${percent(flat(n))}`).join(', ')}`);
  }
  const say = (what, all) => all.map((name) => `${name} ${mid(name, what).toFixed(2)}`).join(', ');
  rule('lift', mid('lofted slog', 'lift') > 0.5 && mid('gentle push', 'lift') < -0.2 && mid('straight drive', 'lift') > 0, say('lift', ['lofted slog', 'baseball swing', 'straight drive', 'pull', 'cut', 'sweep', 'gentle push']));
  rule('power', mid('gentle push', 'power') < 0.35 && mid('straight drive', 'power') > 0.45 && mid('straight drive', 'power') < 0.8 && mid('lofted slog', 'power') > 0.8, say('power', ['gentle push', 'straight drive', 'sweep', 'cut', 'pull', 'lofted slog', 'baseball swing']));
  rule('one start, then one shot', odd === 0 && middle(good.map((r) => r.wait)) < 170, `${odd} wrong pairs, the shot comes ${spread(good.map((r) => r.wait))} ms after the start`);
  rule('the backlift is never the stroke', share(rows, (r) => r.early) < 0.01, `read too early in ${rows.filter((r) => r.early).length} of ${rows.length}`);

  // Times
  rule('how fast it notices', middle(good.map((r) => r.delay)) < 100, `ms after the hands get fast: ${RATES.map((fps) => { const l = rows.filter((r) => r.ok && r.fps === fps).map((r) => r.delay); return `${Math.round(middle(l))} (9 of 10 within ${Math.round(middle(l, 0.9))}) at ${fps}`; }).join(', ')}`);
  const twins = good.filter((r) => r.fps === 12).map((a) => [a, good.find((b) => b.fps === 30 && b.i === a.i && b.name === a.name)]).filter(([, b]) => b);
  for (const what of ['start', 'at']) {
    const apart = twins.map(([a, b]) => Math.abs(a[what] - b[what]));
    rule(what === 'at' ? "the shot's time" : "the start's time", Math.abs(middle(good.map((r) => r[what]))) < 25 && share(apart, (d) => d < 40) >= (what === 'at' ? 0.8 : 0.7), `off by ${spread(good.map((r) => r[what]))} ms. The same swing at 12 and at 30 pictures a second: ${Math.round(middle(apart))} ms apart, ${percent(share(apart, (d) => d < 40))} within 40 ms`);
  }

  // Two swings, 1.2 s from middle to middle, and a swing after tapping the ground
  const pairs = [], taps = [], others = [], both = names.filter((n) => !STROKES[n].one);
  for (let i = 0; i < 48; i++) for (const fps of [10, 12, 20]) {
    const who = person(50, i), { rnd, turn } = who, one = strokeSteps(both[i % both.length], turn, rnd), two = strokeSteps(both[Math.floor(rnd() * both.length)], turn, rnd), swing = two.steps[two.stroke], first = one.steps.slice(0, one.stroke + 1);
    const gap = 1.2 - (first[one.stroke][0] + swing[0]) / 2, up = Math.min(0.4, 0.45 * gap);
    const plan = act(guard(turn), [...first, [0.12, {}], [gap - 0.12 - up, guard(turn)], [up, two.steps[1][1]], swing, ...two.steps.slice(two.stroke + 1)]), starts = watch(plan, who, fps, i).filter((e) => e.kind === 'start');
    pairs.push({ fps, ok: starts.length === 2 && inside(starts[0], truth(plan, one.stroke)) && inside(starts[1], truth(plan, one.stroke + 4)) });
    const tapping = NOTHING['tapping the bat'](rnd, turn)[1].slice(0, 2), after = act(guard(turn), [...tapping, [0.05, { move: null }], ...two.steps.slice(1)]), got = watch(after, who, fps, i).filter((e) => e.kind === 'start');
    taps.push({ fps, ok: got.length === 1 && inside(got[0], truth(after, tapping.length + two.stroke)) });
    const alone = act(guard(turn), one.steps), other = watch(alone, { ...who, chosen: who.hand === 'left' ? 'right' : 'left' }, fps, i).filter((e) => e.kind === 'start');
    others.push({ fps, ok: other.length > 0 && inside(other[0], truth(alone, one.stroke)) });
  }
  const some = (list) => [10, 12, 20].map((fps) => `${percent(share(list.filter((r) => r.fps === fps), (r) => r.ok))} at ${fps}`).join(', ');
  rule('a new swing 1.2 s later', share(pairs.filter((r) => r.fps >= 12), (r) => r.ok) >= 0.9, `both found, ${some(pairs)}`);
  rule('a swing right after tapping the ground', share(taps.filter((r) => r.fps >= 12), (r) => r.ok) >= 0.9, some(taps));

  rule('batting with the other hand than chosen', share(others.filter((r) => r.fps >= 12), (r) => r.ok) >= 0.9, some(others));

  // Everything that is not a stroke
  for (const [n, name] of Object.keys(NOTHING).entries()) {
    const wrong = [];
    for (let i = 0; i < 20; i++) for (const fps of RATES) {
      const who = person(100 + n, i), starts = watch(nothing(name, who.rnd, who.turn), who, fps, i).filter((e) => e.kind === 'start');
      if (list && starts.length) console.log(`     ${name}, ${fps} pictures a second, ${who.view} (${who.turn}), ${who.hand}-handed: ${starts.map((e) => Math.round(e.seen)).join(' and ')} ms`);
      wrong.push({ fps, ok: !starts.length });
    }
    const bad = share(wrong.filter((r) => r.fps >= 12), (r) => !r.ok), text = `read as a stroke ${perRate(wrong, (r) => !r.ok)}`;
    if (name === 'putting the bat down quickly') console.log(`     ${name}: ${text}. It looks like a gentle push, so this is only shown`);
    else rule(name, bad <= 0.1, text);
  }

  // Nobody there, and starting afresh
  const bat = new BatDetector('left');
  let quiet = true;
  for (let t = 0; t < 3000; t += 50) if (bat.add(t, null).length) quiet = false;
  bat.id = 7;
  bat.reset();
  for (let i = 0; i < 20; i++) { // it must not trip over a camera that sleeps in the middle of a swing
    const who = person(200, i), { steps, stroke } = strokeSteps('pull', who.turn, who.rnd), plan = act(guard(who.turn), steps);
    watch(plan, { ...who, sleep: truth(plan, stroke).middle + 10 * i - 50 }, 15, i);
  }
  rule('nobody there, or the camera sleeps', quiet && bat.id === 7 && bat.spot === null, 'no events, and the number of the last swing survives a reset');

  console.log(`${failed ? 'FAIL' : 'PASS'} bat`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
