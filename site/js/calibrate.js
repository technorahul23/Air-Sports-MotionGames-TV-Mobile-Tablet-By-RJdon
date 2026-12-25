// Decides when everyone is standing in a good place. All must be well for 3 seconds.
export const HOLD = 3000;
const APART = 3; // torsos, about 1.5 metres

// What the camera can see of a player, from the top down.
export function view(body) {
  const seen = (...ids) => ids.every((i) => body.p[i].v > 0.5 && Math.abs(body.p[i].y) < 0.5);
  if (!seen(0, 11, 12, 23, 24)) return 'part';
  if (!seen(25, 26)) return 'hips';
  return seen(27, 28) ? 'ankles' : 'knees';
}

export class Calibration {
  constructor(count) { this.count = count; this.since = null; this.lastGood = 0; }

  // light is the picture's average brightness, 0 to 255, or null when it wasn't measured.
  update(t, bodies, aspect, light) {
    const problem = this.problem(bodies, aspect, light);
    if (problem) {
      if (this.since === null || t - this.lastGood > 250) this.since = null; // forgive one bad frame
      return { ok: false, message: problem, progress: 0, done: false, knees: true };
    }
    if (this.since === null) this.since = t;
    this.lastGood = t;
    const progress = Math.min(1, (t - this.since) / HOLD);
    const knees = bodies.every((b) => view(b) !== 'hips');
    return { ok: true, message: `Hold still… ${Math.max(1, Math.ceil(3 - 3 * progress))}`, progress, done: progress >= 1, knees };
  }

  problem(bodies, aspect, light) {
    if (light !== null && light < 40) return 'Too dark. Turn on a light';
    if (bodies.length < this.count) return this.count === 2 ? 'Both players, step into view' : 'Step into view';
    for (const b of bodies.slice(0, this.count)) {
      if (Math.abs(b.center.x) > aspect / 2 - 0.4 * b.torso) return 'Move towards the middle';
      if (view(b) === 'part') return 'Step back. Show your head and hips';
      if (b.shoulders.y - 0.8 * b.torso < -0.5) return 'Step back, or tilt the camera up';
      if (b.torso < 0.1) return 'Come a little closer';
    }
    if (this.count === 2 && Math.abs(bodies[0].center.x - bodies[1].center.x) < APART * Math.max(bodies[0].torso, bodies[1].torso)) {
      return 'Move apart, about two big steps';
    }
    return null;
  }
}
