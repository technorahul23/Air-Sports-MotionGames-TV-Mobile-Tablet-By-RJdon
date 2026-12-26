// Counts the repeats of every workout exercise from the player's whole body, as whole() in puppet.js gives it, and knows what
// each one needs: the knees in view, or an arm that goes all the way up. Pure logic, no screen and no sound.
// Heights and widths of a limb are 0..1: an arm that hangs is -1, held out to the side 0, straight up 1.

const NONE = NaN; // a limb that can't be seen says nothing

// One arm, 0 or 1: how far it is raised, and how far it is stretched out to its own side. Raised hands often leave the picture, then the upper arm is enough
const part = (t, i, axis) => { const u = i * 2; return !t.ok[u] ? NONE : t.ok[u + 1] ? 0.52 * t.seg[u * 3 + axis] + 0.48 * t.seg[u * 3 + 3 + axis] : t.seg[u * 3 + axis]; };
const both = (a, b) => (a !== a ? b : b !== b ? a : (a + b) / 2);
const raised = (t) => both(part(t, 0, 1), part(t, 1, 1));
const wide = (t) => both(part(t, 0, 0), -part(t, 1, 0));
// Which arm reaches higher, seen from the body, while both are up. When one hand is out of the picture, the upper arms are compared
const taller = (t) => {
  if (!t.ok[0] || !t.ok[2]) return NONE;
  const a = t.seg[1], b = t.seg[7], hands = t.ok[1] && t.ok[3];
  return a + b < 0.9 ? 0 : (hands ? 0.52 * (a - b) + 0.48 * (t.seg[4] - t.seg[10]) : a - b) - t.side;
};
// How much higher one knee is than the other: 0 standing, 1 when a thigh is level
const knees = (t) => (t.ok[4] && t.ok[6] ? t.seg[13] - t.seg[19] : NONE);
const low = (t) => t.crouch;
const turned = (t) => t.narrow; // it doesn't matter which way, which the picture hardly shows

const LOW = { squat: true, lunge: true }; // with the feet out of the picture the camera can't always tell these two apart

// loop: seconds of the coach's movement, and each: how many repeats are in it.
// signal: what goes up and down. high: how far it must get for a repeat. by: how far it must come back before the next one, which
// also forgives people who stand a little crooked. twice: both ways count, one for each side. event: the camera side counts it instead.
// calm: a small and slow movement, so the trembling is smoothed away first.
// knees: it needs them in view. less, more: when the best of a loop is between these, say `lack`.
export const EXERCISES = {
  coachCircles: { loop: 2.8, each: 1, signal: raised, high: 0.55, by: 0.9, less: -0.45, more: 0.5, lack: 'Arms all the way up' },
  coachSteps: { loop: 2.4, each: 2, event: 'step' },
  coachKnees: { loop: 1.6, each: 2, signal: knees, high: 0.26, by: 0.16, twice: true, knees: true },
  coachJacks: { loop: 1.2, each: 1, signal: raised, high: 0.4, by: 0.8, event: 'step', less: -0.3, more: 0.35, lack: 'Arms all the way up' },
  coachReach: { loop: 5, each: 2, signal: taller, high: 0.1, by: 0.12, twice: true, wait: 1, calm: 8 },
  coachSide: { loop: 7, each: 2, signal: (t) => t.side, high: 0.2, by: 0.12, twice: true, wait: 0.7 },
  coachChest: { loop: 5, each: 1, signal: wide, high: 0.6, by: 0.4, wait: 0.7 },
  coachLeg: { loop: 10, each: 8, hold: true, knees: true }, // counts seconds
  coachBreathe: { loop: 7, each: 1, signal: raised, high: 0.5, by: 0.9, wait: 0.7 },
  coachSquats: { loop: 3, each: 1, event: 'squat', best: low, knees: true, less: 0.12, more: 0.52, lack: 'A little lower, like sitting on a chair' },
  coachLunges: { loop: 4.4, each: 2, event: 'lunge', best: low, knees: true, less: 0.12, more: 0.28, lack: 'A little lower' },
  coachTwists: { loop: 2.8, each: 2, signal: turned, high: 0.5, by: 0.3 },
};

// One signal that goes up and down. next() is true once each time it has come up far enough from its lowest point.
class Wave {
  reset() { this.down = Infinity; this.top = -Infinity; this.up = false; }
  next(v, high, by) {
    if (this.up) {
      if (v > this.top) this.top = v;
      if (v > this.top - by) return false;
      this.up = false;
      this.down = v;
    }
    if (v < this.down) this.down = v;
    if (v < high || v < this.down + by) return false;
    this.up = true;
    this.top = v;
    return true;
  }
}

export class Reps {
  constructor() {
    this.waves = [new Wave(), new Wave()];
    this.slow = new Float64Array(17);
    this.blank = true; // nobody seen yet
    this.start('');
  }

  start(mood) {
    this.how = EXERCISES[mood] || null; // null: a rest
    for (const w of this.waves) w.reset();
    this.last = -9;  // when the last one counted
    this.soft = 0;
    this.held = 0;   // seconds of a stretch, and how sure it is one
    this.sure = 0; this.holding = false;
    this.still = 0;  // seconds without any movement
    this.lap();
  }

  // The best of this loop, for the advice
  lap() { this.best = -Infinity; }
  get lack() { const h = this.how; return h && h.lack && this.best > h.less && this.best < h.more ? h.lack : ''; }

  // Every frame. track: from whole(), or null. x: where they stand. now in seconds. Returns how many new repeats
  next(track, x, now, dt) {
    const h = this.how;
    if (!track) { this.still = 0; return 0; }
    this.moving(track, x, dt);
    if (!h) return 0;
    if (h.hold) return this.stretch(track, dt);
    let v = (h.best || h.signal || low)(track);
    if (h.calm && v === v) v = this.soft += (v - this.soft) * (1 - Math.exp(-h.calm * dt));
    if (v > this.best) this.best = v;
    if (!h.signal || v !== v) return 0;
    let n = this.waves[0].next(v, h.high, h.by) ? 1 : 0;
    if (h.twice && this.waves[1].next(-v, h.high, h.by)) n = 1;
    if (!n || now - this.last < (h.wait || 0.2)) return 0;
    this.last = now;
    return 1;
  }

  // Something the camera side counts. Stepping from side to side is also allowed instead of jumping, but a jack with a step in it is one
  moved(kind, now) {
    const h = this.how;
    if (!h || !(h.event === kind || (LOW[h.event] && LOW[kind])) || (h.signal && now - this.last < 2)) return 0;
    if (!h.signal) this.last = now;
    return 1;
  }

  // A calf stretch: one leg in front and bent, or the body lower, and it stays there. One for every second
  stretch(t, dt) {
    const on = Math.abs(knees(t)) > 0.1 || t.crouch > 0.2;
    this.sure = Math.max(0, Math.min(0.5, this.sure + (on ? dt : -dt)));
    if (this.sure < (this.holding ? 0.1 : 0.4)) { this.holding = false; return 0; }
    this.holding = true;
    this.still = 0;
    const before = Math.floor(this.held);
    this.held += dt;
    return Math.floor(this.held) > before ? 1 : 0;
  }

  // Seconds since anything moved: every limb, the height and the place are compared with where they were a second ago
  moving(t, x, dt) {
    const { slow } = this, f = this.blank ? 1 : 1 - Math.exp(-dt * 1.2);
    let most = 0;
    for (let i = 0; i < 17; i++) {
      const limb = i < 16, seen = !limb || t.ok[i >> 1], v = limb ? t.seg[(i >> 1) * 3 + (i & 1)] : t.crouch * 0.7 + t.up * 3 + x;
      if (!seen) continue;
      const d = v - slow[i];
      if (Math.abs(d) > most) most = Math.abs(d);
      slow[i] += d * f;
    }
    this.still = !this.blank && (most > 0.22 || t.run > 0.3) ? 0 : this.still + dt;
    this.blank = false;
  }
}

// Are the knees in the picture? A knee just under the picture's edge is only a guess of the tracker, and the camera side counts nothing with it
export const seesKnees = (track, { now: p }) => track.legs > 0 && !(p && Math.max(p[28], p[31]) > 0.5);
