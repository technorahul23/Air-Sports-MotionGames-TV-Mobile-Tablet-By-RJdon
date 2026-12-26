// Finds the swings of an imaginary bat in one player's arms, on every camera frame. Used like SwingDetector in swing.js.
// Places are measured from the middle of the shoulders in "torsos" (shoulder to hip, about half a metre), so distance and body size
// don't matter. x grows to the player's right, y grows downwards: 0 = shoulders, 1 = hips.

// Everything that depends on how real people bat. Found with made-up 3D people (tests/bat.mjs), so tune it when there are real recordings.
export const TUNING = {
  seen: 0.25,         // how sure the tracker must be of a wrist
  sure: 0.45,         // and of a wrist that starts a stroke, or that is on its own
  fore: 0.85,         // torsos from elbow to wrist, at the most. Further away it is a wrong guess
  carry: 3,           // missing pictures to bridge
  over: 100,          // ms: a hand's speed is measured over this time, because single steps mislead

  apart: { bat: 0.6, soft: 0.42 }, // torsos between the wrists: less means both hands hold the bat. Gentle strokes must be surer of it
  lift: 0.25,         // torsos the hands must go up: a backlift
  from: { two: 0.75, one: 0.5 }, // and it must have come above this height, with two hands or with one

  fast: { side: 5.5, down: 6.5, up: 6 }, // torsos per second: a stroke. "up" counts only right after the hands came down: by itself it is the backlift
  single: 1.15,       // how much faster one hand alone must be
  eager: 1.35,        // and a swing without a backlift. It could be the way back from the last one
  head: { near: 0.35, above: -0.35, more: 1.7 }, // and a hand that comes down from the face, or from up high
  soft: { speed: 2.8, travel: 0.32, face: 0.45, again: 0.25 }, // a gentle stroke: both hands, after a backlift, not from this near the face, and not up and down all the time

  flat: 0.05,         // torsos the hands go out sideways before a pull, a cut or a sweep
  decide: 135,        // ms after 'start' until the shot is judged
  quick: 100,         // the same for a camera with 25 pictures a second or more
  cool: [350, 800],   // ms after a shot until the next stroke may begin: when the hands are calm, and at the latest
  back: 1200,         // ms after a shot in which the bat may still come back from the leg side

  middle: { from: 3, lead: [38, 95], around: 150, late: 25 }, // when the stroke is halfway: ms after the hands reach the speed "from" (soft, hard strokes), and how the shot corrects it
  power: [3, 12.2],   // torsos per second for the weakest and the hardest hit
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Where one hand, or the bat in both hands, was during the last second
class Path {
  constructor() { this.list = []; this.missed = 0; this.seen = 0; this.fresh(); }
  fresh() { this.low = -Infinity; this.lifted = false; } // no backlift seen yet
  get last() { return this.list[this.list.length - 1]; }

  // p: where it is, or null when it isn't seen. arms: the elbows [left, right], each null when not seen
  add(t, p, arms) {
    const { list, last } = this;
    if (last) this.seen += (1 - Math.exp((last.t - t) / 300)) * ((p && p.v > TUNING.sure ? 1 : 0) - this.seen); // how much of the last moments it was really seen
    while (list.length && t - list[0].t > 1000) list.shift();
    if (p) {
      while (list.length && !this.last.real) list.pop(); // a straight line between two seen places is better than the guesses
      this.missed = 0;
      this.unspike(p);
      this.low = Math.max(this.low, p.y);
      if (p.y < this.low - TUNING.lift) this.lifted = true;
      list.push({ t, x: p.x, y: p.y, v: p.v, arms, real: true, lifted: this.lifted });
    } else if (list.length > 1 && ++this.missed <= TUNING.carry) list.push(this.carried(t, arms));
  }

  // A blurred hand goes on with the elbows and its last speed
  carried(t, arms) {
    const { list, last } = this, before = list[list.length - 2];
    const elbows = [0, 1].filter((i) => arms[i] && last.arms[i]), own = ((elbows.length ? 0.5 : 0.9) * (t - last.t)) / Math.max(1, last.t - before.t);
    const n = { t, x: last.x + own * (last.x - before.x), y: last.y + own * (last.y - before.y), v: 0, arms, real: false, lifted: this.lifted };
    for (const i of elbows) { n.x += (arms[i].x - last.arms[i].x) / elbows.length; n.y += (arms[i].y - last.arms[i].y) / elbows.length; }
    return n;
  }

  // One wild point from the tracker goes away and comes straight back. Fast hands do that too, but only downwards, and the elbows go with them
  unspike(p) {
    const { list } = this, b = list[list.length - 1], a = list[list.length - 2];
    if (!a || far(a, b) < 0.3 || far(b, p) < 0.3 || far(a, p) > 0.4 * far(a, b)) return;
    if (b.y > a.y - 0.3 && [0, 1].some((i) => a.arms[i] && b.arms[i] && far(a.arms[i], b.arms[i]) > 0.15)) return;
    list.pop();
    this.lifted = a.lifted;
  }

  at(t) {
    const { list } = this;
    let i = list.length - 1;
    if (t >= list[i].t) return list[i];
    while (i > 0 && list[i - 1].t > t) i--;
    if (!i) return list[0];
    const a = list[i - 1], b = list[i], f = (t - a.t) / (b.t - a.t);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  // How the hand moved between two times
  moved(from, to) { const a = this.at(from), b = this.at(to); return { x: b.x - a.x, y: b.y - a.y }; }
}

export class BatDetector {
  constructor(hand = 'right') { this.hand = hand; this.id = 0; this.reset(); }

  get spot() { return null; }
  get leg() { return this.hand === 'left' ? 1 : -1; } // the side where most strokes end

  reset() {
    this.t = null;
    this.gap = 50;                         // ms between pictures, usually
    this.torso = 0;
    this.apart = 0.4;                      // torsos between the wrists
    this.grip = { x: 0, y: 0 };            // from the left wrist to the right one
    this.paths = { both: new Path(), left: new Path(), right: new Path() };
    this.swing = null;
    this.since = -Infinity;                // movement before this moment belongs to the last stroke. Infinity: that one isn't over
    this.lastShot = -Infinity;
  }

  // Returns a list of { kind: 'start' } and { kind: 'shot' } events. body is null when the player isn't visible.
  add(t, body) {
    const out = [];
    if (this.t !== null && t - this.t > 700) this.reset(); // the camera was asleep
    if (this.t !== null) this.gap += 0.1 * (Math.min(250, t - this.t) - this.gap);
    this.t = t;
    this.sample(t, body);
    if (this.swing) this.judge(t, out);
    else if (this.rested(t)) this.watch(t, out);
    return out;
  }

  // ---------- Where the hands are ----------

  // Puts this picture's hands on the three paths
  sample(t, body) {
    let left = null, right = null, both = null, arms = [null, null];
    if (body) {
      this.torso = this.torso ? this.torso + 0.1 * (body.torso - this.torso) : body.torso;
      const get = (i, sure) => { const q = body.p[i]; return q.v < sure ? null : { x: (body.shoulders.x - q.x) / this.torso, y: (q.y - body.shoulders.y) / this.torso, v: q.v }; };
      arms = [get(13, 0.4), get(14, 0.4)];
      [left, right] = [get(15, TUNING.seen), get(16, TUNING.seen)].map((w, i) => (w && arms[i] && far(w, arms[i]) > TUNING.fore ? null : w));
      both = this.together(left, right);
    }
    const alone = (hand) => (hand && hand.v > TUNING.sure ? hand : null);
    this.paths.left.add(t, alone(left), arms);
    this.paths.right.add(t, alone(right), arms);
    this.paths.both.add(t, both, arms);
  }

  // Both hands hold the bat, so either one tells where it is. The one that is seen better counts more
  together(left, right) {
    if (!left && !right) return null;
    const g = this.grip, was = this.paths.both.last, limit = TUNING.apart.bat;
    if (left && right) {
      const d = far(left, right), sure = Math.min(left.v, right.v) > 0.5; // a hidden hand is only a guess
      this.apart += (d < this.apart ? 0.06 : sure ? 0.35 : 0.25) * (Math.min(d, 1) - this.apart); // falls slowly: hands that cross while running are not together
      if (sure && d < limit) { g.x += 0.4 * (right.x - left.x - g.x); g.y += 0.4 * (right.y - left.y - g.y); }
      if (d > limit && was) { // they can't both be right
        if (far(left, was) + 0.5 * right.v > far(right, was) + 0.5 * left.v) left = null; else right = null;
      }
    } else this.apart += 0.06 * (0.3 - this.apart); // can't tell: most likely on the bat
    const a = left ? left.v ** 2 : 0, b = right ? right.v ** 2 : 0, mix = (k) => ((left ? left[k] + g[k] / 2 : 0) * a + (right ? right[k] - g[k] / 2 : 0) * b) / (a + b);
    return { x: mix('x'), y: mix('y'), v: Math.sqrt(Math.max(a, b)) };
  }

  // How fast a hand goes, in torsos per second, measured over the time just before t. gap: ms between the pictures
  pace(p, t, gap = this.gap) {
    const over = Math.max(TUNING.over, 1.2 * this.gap), m = p.moved(Math.max(this.since, t - over), t);
    const more = 1000 / over / clamp(1.12 - 0.003 * gap, 0.65, 1); // between few pictures a curve looks shorter than it is
    return { x: m.x * more, y: m.y * more, speed: Math.hypot(m.x, m.y) * more };
  }

  // The part of a path that belongs to this stroke, in the last ms before "to"
  recent(p, to, ms) { return p.list.filter((q) => q.t >= Math.max(this.since, to - ms) && q.t <= to); }

  // ---------- Is it a stroke? ----------

  // The follow-through is over
  rested(t) {
    if (this.since < Infinity) return true;
    const p = this.path, ago = t - this.lastShot, { cool, over } = TUNING, m = p.list.length ? p.moved(t - over, t) : { x: 0, y: 0 };
    if (ago < cool[0] || (ago < cool[1] && Math.hypot(m.x, m.y) > 0.0025 * over)) return false;
    this.since = t;
    for (const q of Object.values(this.paths)) q.fresh();
    return true;
  }

  watch(t, out) {
    const { both, left, right } = this.paths, two = this.apart < TUNING.apart.bat;
    const p = two ? [both].find((q) => this.strokes(q, t, true)) : [right, left].find((q) => this.strokes(q, t, false) && !this.alike(t));
    if (!p) return;
    this.path = p;
    this.swing = { t, at: this.guess(p, t) };
    out.push({ kind: 'start', id: ++this.id, at: this.swing.at, flat: this.flat(p, t) });
  }

  // Will the bat come round flat, as in a pull, a cut or a sweep, or straight down? So the batter on screen can begin with the right kind of stroke.
  // Before a flat one the hands go out from the top of the backlift. Which side the ball will go to can't be seen yet: pulls and cuts begin the same way
  flat(p, t) {
    const top = this.recent(p, t, 600).reduce((a, b) => (b.y < a.y ? b : a), p.last), v = this.pace(p, t);
    return (top.x - p.last.x) * this.leg > TUNING.flat || Math.abs(v.x) > 1.1 * Math.abs(v.y);
  }

  // Has a stroke begun on this path? The backlift goes up, so moving up counts only right after coming down.
  strokes(p, t, two) {
    const { fast, from, single, eager, head } = TUNING, { list, last } = p;
    if (list.length < 3 || t - this.since < 40 || !last.real || !this.steady(p, two)) return false;
    const step = t - list[list.length - 2].t, lost = step > 1.6 * this.gap, { x, y, speed } = this.pace(p, t, Math.max(this.gap, step));
    if (this.returns(p, t, x)) return false;
    const top = this.recent(p, t, 600).reduce((a, b) => (b.y < a.y ? b : a), last), high = top.y < head.above || far(top, { x: 0, y: -0.5 }) < head.near;
    const side = (p.lifted && top.y < (two ? from.two : from.one) ? 1 : eager) * (two ? 1 : single), more = high ? side * head.more : side; // a hand comes down from the face, but not sideways
    if (Math.abs(x) > fast.side * side && y > (lost && p.lifted ? -1.2 : -0.6) * Math.abs(x)) return true; // when pictures were lost the hands may be on their way up again
    if (speed > (y > 0 ? fast.down : fast.up) * more && (y > 0 || this.fell(p, t, 600, 0.4))) return true;
    return p.lifted && !high && y > -0.2 * speed && this.pushes(p, top, Math.max(speed, this.pace(p, t - step).speed));
  }

  // A gentle stroke, just enough to stop the ball
  pushes(p, top, speed) {
    const { apart, from, soft } = TUNING;
    if (this.apart > apart.soft || speed < soft.speed || top.y > from.two || far(top, { x: 0, y: -0.5 }) < soft.face || far(top, p.last) < soft.travel) return false;
    return !this.fell(p, top.t, 1000, soft.again); // up and down all the time: running, or tapping the bat
  }

  // The tracker is sure of the hand, and it is not one wild point: the hand was already going that way, or the elbows moved too
  steady(p, two) {
    const [earlier, before, last] = p.list.slice(-3);
    if (last.v < TUNING.sure || p.seen < (two ? 0.4 : 0.55)) return false;
    if ((last.x - before.x) * (before.x - earlier.x) + (last.y - before.y) * (before.y - earlier.y) > 0.01) return true;
    return [0, 1].some((i) => last.arms[i] && [before, earlier].some((q) => q.arms[i] && far(last.arms[i], q.arms[i]) > 0.1));
  }

  // Did the hands come down, at least this far, in the time before this moment?
  fell(p, to, ms, way) {
    let high = Infinity;
    return this.recent(p, to, ms).some((q) => { high = Math.min(high, q.y); return q.y - high > way; });
  }

  // The bat ended on the leg side and is brought back
  returns(p, t, x) { return t - this.lastShot < TUNING.back && x * this.leg < 0 && p.list.some((q) => q.t > t - 500 && q.x * this.leg > 0.35); }

  // Two arms that go the same way without holding the same bat: cheering, or jumping
  alike(t) {
    const { left, right } = this.paths;
    if (!left.list.length || !right.list.length) return false;
    const a = left.moved(t - 150, t), b = right.moved(t - 150, t);
    return a.y * b.y > 0 && Math.min(Math.abs(a.y), Math.abs(b.y)) > 0.4 * Math.max(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y));
  }

  // ---------- What kind of stroke was it? ----------

  // When will the hands be at the middle of the fast part? This is all that is known at the start
  guess(p, t) {
    const { from, lead } = TUNING.middle, { speed } = this.pace(p, t);
    let at = t;
    while (at > t - 150 && this.pace(p, at).speed > from) at -= 5;
    return at + clamp(lead[0] + 14 * (speed - from), ...lead);
  }

  judge(t, out) {
    if (t - this.swing.t + this.gap / 2 < (this.gap < 40 ? TUNING.quick : TUNING.decide)) return;
    out.push({ kind: 'shot', id: this.id, type: 'bat', ...this.read(this.path, this.swing, t) });
    this.swing = null;
    this.lastShot = t;
    this.since = Infinity;
  }

  read(p, swing, now) {
    const { power } = TUNING, end = p.at(now), rise = p.moved(now - 60, now).y / -0.06;
    let best = this.pace(p, swing.t);
    for (let t = swing.t - 40; t <= now; t += 10) { const v = this.pace(p, t); if (v.speed > best.speed) best = v; }
    // Sideways, 1 = to the off side: which way the hands went when they were fastest, and where they ended. Even a straight drive comes across the body, so 0.25 back
    const off = clamp(0.25 - this.leg * ((0.55 * best.x) / best.speed + 0.87 * end.x), -1, 1);
    const real = best.speed * (1.25 + 0.25 * off); // the camera can't see the part towards it, which is most in a cut and least in a pull
    return {
      at: this.middle(p, swing.at, now),
      power: clamp((real - power[0]) / (power[1] - power[0]), 0, 1),
      dir: -this.leg * off,
      lift: clamp(0.25 - 0.7 * (end.y - 0.08 * rise), -1, 1), // from how high the hands are going to end
      speed: best.speed,
    };
  }

  // The middle of the way the hands really went, halfway to the first guess because lost pictures disturb it more
  middle(p, guess, now) {
    const { around, late } = TUNING.middle;
    let at = guess;
    for (let i = 0; i < 5; i++) {
      const side = clamp(now - at, 60, around); // as much before as after
      let way = 0, sum = 0;
      for (let t = Math.max(this.since, at - side); t < Math.min(at + side, now); t += 10) {
        const m = p.moved(t, t + 10), d = Math.hypot(m.x, m.y);
        way += d;
        sum += d * (t + 5);
      }
      if (way) at = sum / way;
    }
    return (at + late + guess) / 2;
  }
}
