// A moving example of each shot, drawn before the player tries it.
// Hand places are in torsos from the middle of the shoulders: x outwards on the racket side, y downwards.
// They are a little bigger and faster than needed, so that a slower copy, or a camera with few pictures, still works.
// A test feeds every example to the swing detector, so what is shown is always what is read.
const LESSONS = {
  smash: { ms: 320, points: [[0.55, -0.5], [0.52, -0.95], [0.38, -0.2], [0.2, 1.05]] },
  clear: { ms: 260, points: [[0.6, 1.05], [0.68, 0.4], [0.48, -0.4], [0.1, -0.9]] },
  drive: { ms: 280, points: [[1.1, 0.2], [0.5, 0.1], [-0.45, 0.05]] },
  drop: { ms: 240, points: [[0.45, -0.12], [0.34, 0.2], [0.2, 0.52]] }, // a longer tap than needed, because people make theirs shorter
};
const HOLD = 1000, STOP = 600, BACK = 1000, SLOWER = 4; // the first time round is in slow motion

const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const ease = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * f * (10 - 15 * f + 6 * f * f)); // how hands naturally speed up and slow down

// 41 places at equal distances along a smooth curve through the points
function smooth(points) {
  const n = points.length - 1, p = (k) => points[Math.max(0, Math.min(n, k))], raw = [];
  for (let k = 0; k <= 160; k++) {
    const f = (k / 160) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    raw.push([0, 1].map((d) => 0.5 * (2 * p(i)[d] + (p(i + 1)[d] - p(i - 1)[d]) * u + (2 * p(i - 1)[d] - 5 * p(i)[d] + 4 * p(i + 1)[d] - p(i + 2)[d]) * u * u + (3 * p(i)[d] - p(i - 1)[d] - 3 * p(i + 1)[d] + p(i + 2)[d]) * u ** 3)));
  }
  const far = [0];
  for (let k = 1; k <= 160; k++) far.push(far[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
  return Array.from({ length: 41 }, (_, i) => raw[Math.max(0, far.findIndex((d) => d >= (far[160] * i) / 40 - 1e-9))]);
}
for (const l of Object.values(LESSONS)) l.path = smooth(l.points);

export const pathOf = (type) => LESSONS[type].path;
export const loopTime = (type, slow = false) => HOLD + LESSONS[type].ms * (slow ? SLOWER : 1) + STOP + BACK;

// Where the hand is, t milliseconds into the lesson: { hand, swinging, slow, done }. done is how much of the path is behind it.
export function lesson(type, t) {
  const { path, ms } = LESSONS[type], first = loopTime(type, true);
  const slow = t < first, swing = ms * (slow ? SLOWER : 1);
  const s = slow ? Math.max(0, t) : (t - first) % loopTime(type);
  const along = (f) => { const i = Math.min(39, Math.floor(f * 40)); return lerp(path[i], path[i + 1], f * 40 - i); };
  if (s < HOLD) return { hand: path[0], swinging: false, slow, done: 0 };
  if (s < HOLD + swing) { const done = ease((s - HOLD) / swing); return { hand: along(done), swinging: true, slow, done }; }
  if (s < HOLD + swing + STOP) return { hand: path[40], swinging: false, slow, done: 1 };
  return { hand: lerp(path[40], path[0], ease((s - HOLD - swing - STOP) / BACK)), swinging: false, slow, done: 0 };
}

// The example player's 13 points, in torsos, in the same order as KEY in body.js. x grows to the player's left, as in the camera's picture.
export function stand(hand, side = 'right') {
  const p = [{ x: 0, y: -0.48, ok: true }];
  for (const [s, at] of [[1, 1], [-1, 2]]) { // left side, then right side
    const playing = (s === -1) === (side === 'right');
    const [hx, hy] = playing ? hand : [0.5, 0.75];
    const S = [s * 0.36, 0], dx = s * hx - S[0], dy = hy, d = Math.max(0.05, Math.hypot(dx, dy)), h = Math.sqrt(Math.max(0, 0.58 ** 2 - (d / 2) ** 2));
    // The elbow bends outwards and down
    const bend = [[-dy / d, dx / d], [dy / d, -dx / d]].sort((a, b) => b[0] * s + b[1] * 0.6 - a[0] * s - a[1] * 0.6)[0];
    p[at] = { x: S[0], y: 0, ok: true };
    p[at + 2] = { x: S[0] + dx / 2 + bend[0] * h, y: dy / 2 + bend[1] * h, ok: true };
    p[at + 4] = { x: s * hx, y: hy, ok: true };
    p[at + 6] = { x: s * 0.22, y: 1, ok: true };
    p[at + 8] = { x: s * 0.27, y: 1.8, ok: true };
    p[at + 10] = { x: s * 0.27, y: 2.6, ok: false }; // the text goes over the feet
  }
  return p;
}
