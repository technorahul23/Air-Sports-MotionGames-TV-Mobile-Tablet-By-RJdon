// Turns the 13 body points that the camera sends into what an athlete needs: arms, lean, and whether the playing hand is held up.
// Points are in picture heights, x to the player's left, y down (see KEY in ../body.js).
const AHEAD = 60;       // ms: points are a little old when they arrive, so carry them on at their last speed
const ARM = 1.16;       // a straight arm, in torsos
const HOLD = 2000;      // ms the hand must stay up
const NOSE = 0, R = { shoulder: 2, elbow: 4, wrist: 6 }, L = { shoulder: 1, elbow: 3, wrist: 5 };

export class Puppet {
  constructor() {
    this.now = new Float32Array(39);     // x, y and 1 when seen, for each point
    this.before = new Float32Array(39);
    this.at = this.last = -1e9;
    this.torso = 0.2;
    this.x = 0; this.up = 0; this.run = 0; // metres to the right of where they stood at first, metres off the floor, and running on the spot 0..1
    this.held = 0;
    this.track = { r: { ex: 0, ey: -0.5, wx: 0, wy: -1, ok: false }, l: { ex: 0, ey: -0.5, wx: 0, wy: -1, ok: false }, lean: 0, crouch: 0 };
  }

  // points: 13 of { x, y, ok }. body: see MotionReader in ../motion.js. at: when the camera saw it, in this page's ms.
  // Everything is copied, because the sender uses the same objects again.
  feed(points, body, at) {
    const p = this.before;
    this.before = this.now;
    this.now = p;
    this.last = this.at;
    this.at = at;
    for (let i = 0; i < 13; i++) { p[i * 3] = points[i].x; p[i * 3 + 1] = points[i].y; p[i * 3 + 2] = points[i].ok ? 1 : 0; }
    const long = Math.hypot((p[3] + p[6] - p[21] - p[24]) / 2, (p[4] + p[7] - p[22] - p[25]) / 2); // shoulders to hips
    if (long > 0.02) this.torso += (long - this.torso) * (at - this.last < 1000 ? 0.1 : 1);
    if (!body) return;
    this.x = body.x; this.up = body.up; this.run = body.run;
    this.track.lean = body.lean; this.track.crouch = body.crouch;
  }

  live(now) { return now - this.at < 600; }
  get middle() { return (this.now[3] + this.now[6]) / 2; } // between the shoulders

  // The arms at this moment, or null when nobody has been seen for a while
  arms(now) {
    if (!this.live(now)) return null;
    this.arm(R, this.track.r, now);
    this.arm(L, this.track.l, now);
    return this.track;
  }

  arm(ids, out, now) {
    const p = this.now;
    out.ok = p[ids.shoulder * 3 + 2] + p[ids.elbow * 3 + 2] + p[ids.wrist * 3 + 2] === 3;
    if (!out.ok) return;
    const size = 1 / (this.torso * ARM), sx = this.guess(ids.shoulder * 3, now), sy = this.guess(ids.shoulder * 3 + 1, now);
    out.ex = (sx - this.guess(ids.elbow * 3, now)) * size;
    out.ey = (sy - this.guess(ids.elbow * 3 + 1, now)) * size;
    out.wx = (sx - this.guess(ids.wrist * 3, now)) * size;
    out.wy = (sy - this.guess(ids.wrist * 3 + 1, now)) * size;
  }

  guess(k, now) {
    const a = this.now[k], step = this.at - this.last;
    return step <= 0 || step > 120 ? a : a + ((a - this.before[k]) / step) * Math.min(AHEAD, Math.max(0, now - this.at));
  }

  // The playing hand held above the head: 0..1, full after two seconds. ms: since the last call, or below 0 to forget
  raised(hand, now, ms) {
    const p = this.now, wrist = (hand === 'left' ? L : R).wrist * 3;
    const up = ms > 0 && this.live(now) && p[NOSE + 2] && p[wrist + 2] && p[wrist + 1] < p[NOSE + 1] - 0.25 * this.torso;
    this.held = Math.max(0, Math.min(HOLD, this.held + (up ? ms : -3 * Math.abs(ms))));
    return this.held / HOLD;
  }
}
