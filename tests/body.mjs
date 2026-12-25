// A made-up player: returns the 33 points a camera would see. Used by the tests and the 3D figure.
export function random(seed) { // same numbers every run
  let a = seed * 7919 + 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const ease = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * f * (10 - 15 * f + 6 * f * f)); // how hands naturally speed up and slow down
export const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

// A smooth curve through the points, travelled at an even pace, then eased.
export function curve(points) {
  const at = (f) => {
    const s = Math.min(points.length - 1.0001, f * (points.length - 1)), i = Math.floor(s), u = s - i;
    const p = (k) => points[Math.max(0, Math.min(points.length - 1, k))];
    return [0, 1].map((d) => 0.5 * (2 * p(i)[d] + (p(i + 1)[d] - p(i - 1)[d]) * u + (2 * p(i - 1)[d] - 5 * p(i)[d] + 4 * p(i + 1)[d] - p(i + 2)[d]) * u * u + (3 * p(i)[d] - p(i - 1)[d] - 3 * p(i + 1)[d] + p(i + 2)[d]) * u ** 3));
  };
  const steps = [[0, at(0)]];
  for (let i = 1; i <= 60; i++) { const q = at(i / 60), l = steps[i - 1]; steps.push([l[0] + Math.hypot(q[0] - l[1][0], q[1] - l[1][1]), q]); }
  const total = steps[60][0];
  return (f) => { const want = f * total; const i = Math.max(1, steps.findIndex((s) => s[0] >= want)); const [a, b] = [steps[i - 1], steps[i]]; return lerp(a[1], b[1], b[0] > a[0] ? (want - a[0]) / (b[0] - a[0]) : 0); };
}

// Hand positions from the middle of the shoulders, in torsos. x is outwards on the playing side, y downwards.
export const READY = [0.45, 0.35];
const HANG = [0.55, 1.12];
export const MOVES = {
  smash: { prep: [0.42, -0.5], ms: 420, path: [[0.42, -0.5], [0.5, -1.0], [0.2, -0.45], [-0.25, 0.5]], swing: [250, 360] },
  clear: { prep: [0.6, 1.08], ms: 420, path: [[0.6, 1.08], [0.65, 0.4], [0.35, -0.45], [-0.1, -0.85]], swing: [230, 340] },
  drive: { prep: [1.1, 0.1], ms: 420, path: [[1.1, 0.1], [0.55, 0.05], [-0.45, 0]], swing: [210, 320] },
  backhand: { prep: [-0.45, 0.15], ms: 420, path: [[-0.45, 0.15], [0.3, 0.1], [1.1, -0.05]], swing: [210, 320], as: 'drive' },
  drop: { prep: [0.42, -0.1], ms: 420, path: [[0.42, -0.1], [0.3, 0.15], [0.15, 0.42]], swing: [180, 260] },
};

// Everyday movements: [hand path as a function of seconds, seconds, body movement]
export const NOTHING = {
  standing: [() => READY, 6],
  'arms hanging': [() => HANG, 6],
  walking: [(t) => [0.5 + 0.08 * Math.sin(6.3 * t), 1.08 - 0.12 * Math.abs(Math.sin(6.3 * t)) + 0.2 * Math.sin(6.3 * t)], 6, (t) => [Math.sin(t) * 0.9, Math.abs(Math.sin(6.3 * t)) * 0.05]],
  'running on the spot': [(t) => [0.42, 0.62 + 0.18 * Math.sin(17 * t)], 6, (t) => [0, Math.abs(Math.sin(8.5 * t)) * 0.12]],
  'scratching my head': [(t) => (t < 1 ? HANG : t < 1.7 ? lerp(HANG, [0.2, -0.6], ease((t - 1) / 0.7)) : t < 4 ? [0.2 + 0.08 * Math.sin(22 * t), -0.6 + 0.05 * Math.cos(22 * t)] : lerp([0.2, -0.6], HANG, ease((t - 4) / 0.7))), 6],
  'wiping my face': [(t) => (t < 1 ? READY : t < 1.45 ? lerp(READY, [0.15, -0.4], ease((t - 1) / 0.45)) : t < 3 ? [0.15 - 0.15 * Math.sin(9 * (t - 1.45)), -0.4] : lerp([0.15, -0.4], READY, ease((t - 3) / 0.5))), 5],
  'raising my hand for the menu': [(t) => (t < 1 ? HANG : t < 1.6 ? lerp(HANG, [0.45, -1], ease((t - 1) / 0.6)) : t < 4 ? [0.45, -1] : lerp([0.45, -1], HANG, ease((t - 4) / 0.65))), 6],
  'hands on hips': [(t) => (t < 1 ? HANG : t < 1.5 ? lerp(HANG, [0.45, 0.9], ease((t - 1) / 0.5)) : t < 4 ? [0.45, 0.9] : lerp([0.45, 0.9], READY, ease((t - 4) / 0.5))), 6],
  jumping: [() => READY, 6, (t) => [0, -0.6 * Math.max(0, Math.sin(4.5 * t))]],
  'side steps': [() => READY, 6, (t) => [1.1 * Math.sin(3 * t), 0.04 * Math.abs(Math.sin(12 * t))]],
  squatting: [() => READY, 6, (t) => [0, 0.45 * (1 - Math.cos(2.5 * t))]],
  'picking up the shuttle': [(t) => (t < 1 ? READY : t < 1.8 ? lerp(READY, [0.3, 1.5], ease((t - 1) / 0.8)) : t < 2.6 ? [0.3, 1.5] : lerp([0.3, 1.5], READY, ease((t - 2.6) / 0.8))), 5, (t) => [0, t > 1 && t < 3.4 ? 0.5 * ease((t - 1) / 0.8) * ease((3.4 - t) / 0.8) : 0]],
};
// Calm movements that look most like a drop: from, to, and seconds taken
export const CALM = {
  'hand down from my ear': [[0.42, -0.5], READY, 0.6],
  'arm back in': [[1.1, 0.1], READY, 0.6],
  'folding my arms': [READY, [-0.1, 0.45], 0.6],
};
export const calm = ([from, to, takes]) => (t) => lerp(from, to, ease((t - 1) / takes));

// Hand position at time ms for one shot that starts moving at "from". Returns where the swing's middle is too.
export function shotPath(name, from, swingMs, windUp = MOVES[name].ms, rest = READY) {
  const m = { ...MOVES[name], ms: windUp }, c = curve(m.path), end = m.path[m.path.length - 1];
  const start = from + m.ms + 120;
  return {
    middle: start + swingMs / 2,
    end: start + swingMs + 700,
    hand(t) {
      if (t < from) return rest;
      if (t < start) return lerp(rest, m.prep, ease((t - from) / m.ms));
      if (t < start + swingMs) return c(ease((t - start) / swingMs));
      return lerp(end, rest, ease((t - start - swingMs - 60) / 640));
    },
  };
}

// Builds the 33 points. hand is [x, y] in torsos, for the playing side. Everything is in picture heights until the end.
export function pose({ x = 0, y = 0.02, torso = 0.17, side = 'right', hand = READY, other = [0.5, 0.7], aspect = 4 / 3 }) {
  const p = Array.from({ length: 33 }, () => [0, 0]);
  const cx = x, sy = y - torso / 2; // middle of the shoulders
  const set = (i, dx, dy) => { p[i] = [cx + dx * torso, sy + dy * torso]; };
  for (let i = 0; i <= 10; i++) set(i, ((i % 3) - 1) * 0.06, -0.5);
  set(0, 0, -0.48);
  const sides = [[-1, 12, 14, 16, 24, 26, 28, [18, 20, 22], [30, 32]], [1, 11, 13, 15, 23, 25, 27, [17, 19, 21], [29, 31]]]; // their right is the picture's left
  for (const [s, sh, el, wr, hip, knee, ankle, fingers, feet] of sides) {
    const playing = (s === -1) === (side === 'right');
    const [hx, hy] = playing ? hand : other;
    const S = [s * 0.36, 0], W = [s * hx, hy];
    set(sh, ...S);
    // Bend the elbow outwards and down so both halves of the arm keep their length when they can
    const dx = W[0] - S[0], dy = W[1] - S[1], d = Math.max(0.05, Math.hypot(dx, dy)), h = Math.sqrt(Math.max(0, 0.58 ** 2 - (d / 2) ** 2));
    const bend = [[-dy / d, dx / d], [dy / d, -dx / d]].sort((a, b) => b[0] * s + b[1] * 0.6 - a[0] * s - a[1] * 0.6)[0];
    set(el, S[0] + dx / 2 + bend[0] * h, S[1] + dy / 2 + bend[1] * h);
    set(wr, ...W);
    for (const f of fingers) set(f, W[0] + (dx / d) * 0.12, W[1] + (dy / d) * 0.12);
    set(hip, s * 0.22, 1);
    set(knee, s * 0.26, 1.85);
    set(ankle, s * 0.26, 2.65);
    for (const f of feet) set(f, s * 0.32, 2.75);
  }
  return p.map(([px, py]) => ({ x: px / aspect + 0.5, y: py + 0.5, z: 0, visibility: Math.abs(py) < 0.5 ? 0.95 : 0.1 }));
}

// Adds tracking jitter, in torsos
export function shake(points, amount, torso, rnd, aspect = 4 / 3) {
  const g = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73 * amount * torso;
  return points.map((q) => ({ ...q, x: q.x + g() / aspect, y: q.y + g() }));
}
