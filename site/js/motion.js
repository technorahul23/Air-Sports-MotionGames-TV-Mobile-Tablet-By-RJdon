// How a player's body moves: where they stand, sideways and towards the camera, how high they jump, crouching, leaning and running on the spot,
// and the moments that count: side-steps, jumps, squats, lunges and knee lifts. Runs on the tracker's raw points, on every camera frame.
// Metres are for a body with half a metre from shoulders to hips, so a child's step counts as much as an adult's.
// Heights are up, sideways is positive to the player's right. Only an event creates a new object.

export const TUNING = {
  torso: 0.5,         // metres from shoulders to hips
  home: 25,           // seconds for home to follow the player
  step: { far: 0.28, foot: 0.13, pace: 0.3, more: 0.75 }, // metres the hips and a foot must move, metres per second, and metres to the next step without a stop
  jump: { min: 0.09, busy: 0.15, lift: 0.45, rise: 550, fall: 0.3 }, // metres, metres while running on the spot, speed it starts with, ms to the top, and how much of it must be lost again
  crouch: [0.04, 0.32], // metres the hips are lower: 0 and 1
  squat: { min: [0.2, 0.17], ms: 550, rest: 3000 },  // metres down (with the feet in the picture, and without: so close the hips look less low), shortest time, and longest rest at the bottom: after that they sat down
  lunge: { min: 0.13, uneven: [0.2, 0.13], aside: 100 }, // metres down, how differently the two legs bend (with the feet in the picture, and without), and ms with the hips over one of two wide feet
  knee: { min: 0.15, own: 0.11, wait: 220, again: 430 }, // metres above the other knee and above its own usual place, ms to see whether it was the start of a lunge, and ms to the next one
  run: { knee: 0.09, foot: 0.12, bounce: [0.02, 0.13], full: 3, slowest: 850 }, // metres there and back, steps per second for 1, and ms between the slowest steps
};

// How far away somebody is: this, divided by the picture heights in a metre at their place. Web pages can't ask a camera for its angle,
// but between 45 and 60 degrees, where nearly all are, a step is read at most 20% too short or too long.
const FOCAL = 1.05;
const DEEP = { still: 0.08, clear: 0.25, most: 1.5 }; // metres: the tracker trembles this much on somebody who stands, from here on a step is meant, and nobody goes further
const COME = { stand: 0.8, still: 0.15, most: 6 }; // seconds somebody who has come in must stand, the metres that still count as standing, and how long that is waited for
const STIR = 600; // ms after a foot, a knee or a bounce in which the legs count as busy
const NONE = Object.freeze([]);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const follow = (seconds, dt) => 1 - Math.exp(-dt / seconds); // how much of the way to go in this frame

// One Euro filter: steady when still, hardly any lag when fast.
class Steady {
  constructor(calm, eager) { this.calm = calm; this.eager = eager; this.set(0); }
  set(v) { this.v = v; this.speed = 0; }
  next(v, dt) {
    this.speed += follow(0.04, dt) * ((v - this.v) / dt - this.speed);
    this.v += follow(0.159 / (this.calm + this.eager * Math.abs(this.speed)), dt) * (v - this.v);
    return this.v;
  }
}

// Counts the beat of something that goes back and forth. "far": how much it must come back before that counts as a turn.
class Beat {
  constructor(far, most) { this.far = far; this.most = most; this.twoSided = most === Infinity; this.reset(); }
  reset() { this.way = 0; this.edge = null; this.before = 0; this.edgeAt = this.at = 0; this.count = 0; this.gap = 0; this.usual = 0; }
  next(v, t) {
    this.edge ??= v;
    if (t - this.at > TUNING.run.slowest) this.usual = 0;
    if (this.way >= 0 ? v > this.edge : v < this.edge) { this.edge = v; this.edgeAt = t; return; }
    const back = Math.abs(v - this.edge);
    if (back < Math.max(this.far, 0.4 * this.usual)) return; // after big steps, a tremble isn't one more
    if (back > this.most) { this.reset(); return; } // that was a jump or a squat
    // Two legs: each turn is a step, if it is on the other side of the middle. A bounce goes up and down for one step
    if (this.twoSided ? this.edge * this.way > 0.2 * this.far || !this.way : this.way > 0) this.tap(this.edgeAt);
    this.usual += 0.5 * (Math.abs(this.edge - this.before) - this.usual);
    this.before = this.edge;
    this.way = v > this.edge ? 1 : -1;
    this.edge = v;
    this.edgeAt = t;
  }
  tap(at) {
    const gap = at - this.at;
    this.at = at;
    if (gap > TUNING.run.slowest || gap < 120) { this.count = 0; this.gap = 0; return; }
    this.count++;
    this.gap = this.gap ? this.gap + 0.5 * (gap - this.gap) : gap;
  }
  // Steps per second, or 0 when it has stopped. "steps": how many in a row it takes to believe it
  rate(t, steps) { return this.count >= steps - 1 && t - this.at < 1.7 * this.gap + 60 ? 1000 / this.gap : 0; }
}

export class MotionReader {
  constructor() {
    // z: metres towards the camera since the set-up, null when unknown. stir: a foot, a knee or a bounce just now
    this.state = { x: 0, up: 0, crouch: 0, lean: 0, knees: false, run: 0, z: null, stir: false };
    this.x = new Steady(1.5, 6);
    this.hipX = new Steady(1.5, 6);
    this.deep = new Steady(0.8, 5);
    this.tall = new Steady(3, 12); // how much higher or lower the whole body is than when standing
    this.lean = new Steady(1.5, 5);
    this.kneeR = new Steady(3, 12); // how far each knee is below its hip
    this.kneeL = new Steady(3, 12);
    this.foot = new Steady(3, 12); // how much higher the right foot is than the left
    this.beatK = new Beat(TUNING.run.knee, Infinity);
    this.beatF = new Beat(TUNING.run.foot, Infinity);
    this.bounce = new Beat(...TUNING.run.bounce);
    this.body = null;
  }

  // The player stands ready: this place is home.
  reset(body, t) {
    this.size = body.torso / TUNING.torso; // picture heights in a metre, at the player's distance
    this.usual = this.size;
    this.wide = Math.max(0.12, this.width(body) / this.size); // the shoulders, in metres
    this.home = this.place(body, 0.65);
    this.face = this.wide; // the shoulders as they are when facing the camera
    this.head = 0;         // from ear to ear, in metres; 0 = not known yet
    this.far = FOCAL / this.size;
    this.settle = 1;       // seconds in which the home distance may still settle: one picture alone can be 5 cm off
    this.stood = -1;       // somebody has just come in: seconds they have stood still. Below 0: everybody is here
    this.upright = clamp(this.tilt(body), -0.15, 0.15);
    this.state.run = 0;
    this.state.z = 0;
    this.start(body, t);
  }

  // Begins to measure here and now. Home stays where it was.
  start(body, t) {
    this.t = this.seen = t; // seen: also counts pictures that show only the shoulders
    this.body = body;
    this.wild = 0;
    this.fresh = 0.5; // seconds in which the standing height may still settle
    this.hipLevel = body.hips.y / this.size;
    this.topLevel = body.shoulders.y / this.size;
    this.deepSize = this.size;
    this.deep.set(clamp(this.far - FOCAL / this.size, -2, 2));
    this.x.set(this.place(body, 0.65));
    this.hipX.set(this.place(body, 0.85));
    this.lean.set(this.tilt(body));
    this.tall.set(0);
    this.steady = 0;
    this.low = 0;
    this.sunk = 0;    // how far the standing height has followed somebody down who sat for long, in metres
    this.rise = 0;    // going up from there: 1 getting up, -1 a jump
    this.state.knees = false;
    this.sure = 0.3;
    this.leg = 0;
    this.stop(t);
    this.air = null;
    this.landed = -1e9;
    this.dip = null;
    this.sat = false;
    this.lifted = 0;
    this.kneeDue = 0;
    this.kneeNext = 0;
    this.calm = 0;     // until then the legs are busy with something else
    this.kneeSide = 0;
    this.stirred = this.kneesAt = -1e9;
    this.kneesFor = 0;
    this.kneeRest = null; // how much higher one knee usually is: a batter stands with one in front
    this.beatK.reset();
    this.beatF.reset();
    this.bounce.reset();
  }

  // Returns the events of this frame. body is null when the player isn't seen.
  add(t, body) {
    this.events = null;
    if (!body || Math.min(body.p[23].v, body.p[24].v) < 0.3) { // too close shows no hips
      if (this.body && t - this.t > 300) this.rest(0.1);
      if (this.body && body) this.close(t, body);
      return NONE;
    }
    if (!this.body) { this.reset(body, t); return NONE; }
    const dt = (t - this.t) / 1000;
    if (dt <= 0) return NONE;
    if (t - this.seen > 1000) this.arrive();
    if (dt > 1) { this.size = body.torso / TUNING.torso; this.start(body, t); return NONE; }
    // For a picture or two the tracker can see somebody in the furniture
    const leap = Math.hypot(body.center.x - this.body.center.x, body.center.y - this.body.center.y) / body.torso;
    if (leap > 0.2 + 8 * dt && ++this.wild < 4) return NONE;
    // But staying there, or much bigger or smaller from one moment to the next, it's somebody else
    if ((this.wild && leap > 0.6) || ((this.wild || dt > 0.3) && Math.abs(Math.log(body.torso / TUNING.torso / this.size)) > 0.25)) {
      this.size = body.torso / TUNING.torso;
      this.arrive();
      this.start(body, t);
      return NONE;
    }
    this.wild = 0;
    this.t = this.seen = t;
    this.body = body;
    this.measure(body, dt);
    this.legs(body, dt);
    this.level(body, dt);
    this.jumping(t);
    const s = this.state, h = this.tall.v;
    s.up = this.air ? Math.max(0, h) * clamp((h - 0.015) / 0.05, 0, 1) : s.up * 0.6; // in the same picture in which the jump is noticed
    this.stepping(t, body, dt);
    if (this.state.knees) { this.kneesAt = t; if (this.tall.v < 0.03) this.kneesFor += dt; this.lifting(t); this.dipping(t); }
    else {
      this.lifted = 0;
      this.kneeDue = 0;
      // Going down, the knees can leave the picture for a while. But knees that only show up in a jump say nothing about a squat
      if (this.kneesFor > 0.4 && t - this.kneesAt < (this.dip ? 4000 : 700)) this.dipping(t);
      else { this.dip = null; this.kneesFor = 0; }
    }
    this.running(t, dt);
    return this.events || NONE;
  }

  tell(event) { if (this.events) this.events.push(event); else this.events = [event]; }

  // Nobody is seen: come back to rest
  rest(f) {
    const s = this.state;
    s.up -= f * s.up;
    s.crouch -= f * s.crouch;
    s.lean -= f * s.lean;
    s.run -= f * s.run;
    s.knees = s.stir = false;
  }

  // Stepped forward so far that the hips are below the picture. The shoulders still say where they are
  close(t, body) {
    const p = body.p, dt = (t - this.seen) / 1000;
    if (Math.min(p[11].v, p[12].v) < 0.5 || dt <= 0) return;
    this.seen = t;
    if (dt > 1) this.arrive();
    if (dt > 0.5) return;
    this.size += follow(0.15, dt) * (this.near(body, dt) - this.size);
    this.state.x = this.x.next(this.place(body, 0), dt) - this.home;
    if (this.stood < 0) this.depth(body, dt);
  }

  // Somebody comes in after a while with nobody. It may be a child after a parent, and with another body the old home distance means nothing
  arrive() { this.stood = this.came = 0; this.stand = 9; this.head = 0; this.state.z = 0; }

  // Until they stand still they count as at home. If that isn't about the old place, it is the new one
  arriving(z, dt) {
    this.came += dt;
    this.stood += dt;
    if (Math.abs(z - this.stand) > COME.still) { this.stand = z; this.stood = 0; }
    const stands = this.stood > COME.stand;
    if (!stands && this.came < COME.most) return;
    if (stands && Math.abs(z) > DEEP.clear) { this.far -= z; this.deep.set(0); this.settle = 1; }
    this.stood = -1;
  }

  width(body) { return Math.hypot(body.p[11].x - body.p[12].x, body.p[11].y - body.p[12].y); }
  tilt(body) { return Math.atan2(body.hips.x - body.shoulders.x, Math.max(0.3 * body.torso, body.hips.y - body.shoulders.y)); }
  // Metres right of the picture's middle. The picture isn't mirrored, so the player's right is its left. "low": how much the hips count
  place(body, low) { return -(low * body.hips.x + (1 - low) * body.shoulders.x) / this.size; }

  measure(body, dt) {
    const s = this.state;
    this.size += follow(0.15, dt) * (this.near(body, dt) - this.size);
    this.usual += follow(0.8, dt) * (this.size - this.usual);
    this.walk = Math.abs(this.size / this.usual - 1); // coming closer or going away
    const x = this.x.next(this.place(body, 0.65), dt);
    this.home += follow(TUNING.home, dt) * (x - this.home);
    s.x = x - this.home;
    const lean = this.lean.next(this.tilt(body), dt);
    this.upright += follow(20, dt) * (clamp(lean, -0.15, 0.15) - this.upright); // the phone may lean a little itself
    s.lean = lean - this.upright;
    this.depth(body, dt);
  }

  // Towards the camera or away from it. Like near(), but with this picture's own numbers: the smoothed size is too late for a step
  depth(body, dt) {
    const s = this.state, p = body.p, back = body.torso / TUNING.torso, width = this.width(body), ears = Math.hypot(p[7].x - p[8].x, p[7].y - p[8].y);
    const was = this.deepSize, sure = Math.min(p[7].v, p[8].v) > 0.5, head = this.head > 0 && sure ? ears / this.head : 0;
    let other = width / this.wide;
    if (width / back < 0.75 * this.face) { if (head) other = head; } // turned side-on the shoulders say nothing. The head still faces the camera
    else if (back > 0.85 * this.size) { // learned only from somebody upright: bending over shortens the back, not the shoulders
      this.face += follow(10, dt) * (Math.max(0.12, width / back) - this.face);
      const wide = ears / was;
      if (sure && wide > 0.08) this.head = this.head ? this.head + follow(5, dt) * (wide - this.head) : wide;
    }
    // Bent over and half turned, like a batter in guard, both look smaller, as after a step back. But then the head would be smaller too
    this.deepSize = Math.max(Math.min(back, other), Math.min(Math.max(back, other), was), Math.min(head, was));
    if (this.settle > 0) {
      this.settle -= dt;
      const off = FOCAL / this.deepSize - this.far;
      if (Math.abs(off) < 0.15) this.far += follow(0.4, dt) * off; // more than that is already a step
    }
    const z = this.deep.next(this.far - FOCAL / this.deepSize, dt);
    if (this.stood >= 0) { this.arriving(z, dt); return; }
    this.far -= follow(Math.abs(z) < DEEP.clear ? TUNING.home : 4 * TUNING.home, dt) * z; // a real step forward is meant: forget it very slowly, or the player slides back from the net, and walking home reads as a step back
    s.z = Math.sign(z) * clamp(Math.abs(z) - DEEP.still, 0, DEEP.most);
  }

  // Picture heights in a metre. Turning narrows the shoulders, leaning or being near the picture's edge changes the back's length,
  // but only distance changes both. So of the two and the size so far, the middle one is right.
  near(body, dt) {
    const back = body.torso / TUNING.torso, width = this.width(body), wide = width / this.wide;
    if (!this.low && back > 0.85 * this.size) this.wide += follow(10, dt) * (Math.max(0.12, width / back) - this.wide);
    return Math.max(Math.min(back, wide), Math.min(Math.max(back, wide), this.size));
  }

  legs(body, dt) {
    const s = this.state, r = body.p[26], l = body.p[25];
    const now = Math.min(r.v, l.v) > (s.knees ? 0.35 : 0.5) && Math.max(r.y, l.y) < 0.5;
    this.sure = clamp(this.sure + (now ? dt : -dt), 0, 0.3); // at the picture's edge they come and go
    const seen = s.knees ? this.sure > 0 : this.sure >= 0.3;
    if (seen && !now) { this.below = this.kneesFor > 0.4; return; } // just left the picture, usually at the bottom
    this.below = false;
    const right = (r.y - body.p[24].y) / this.size, left = (l.y - body.p[23].y) / this.size;
    if (seen && !s.knees) { this.kneeR.set(right); this.kneeL.set(left); if (!this.dip) this.leg = Math.max(0.3, (right + left) / 2); this.beatK.reset(); this.beatF.reset(); }
    s.knees = seen;
    const feet = seen && Math.min(body.p[27].v, body.p[28].v) > 0.5 && Math.max(body.p[27].y, body.p[28].y) < 0.5, foot = (body.p[27].y - body.p[28].y) / this.size;
    if (feet && !this.feet) this.foot.set(foot);
    if (!feet && this.feet) this.bounce.reset();
    this.feet = feet;
    if (!seen) return;
    if (feet) this.foot.next(foot, dt);
    // Legs wide apart with the hips over one of them: 1 or -1 is the bent one
    const a = body.p[feet ? 28 : 26].x, b = body.p[feet ? 27 : 25].x, apart = (b - a) / this.size, over = ((a + b) / 2 - body.hips.x) / (b - a);
    this.aside = apart > (feet ? 0.65 : 0.45) && Math.abs(over) > (feet ? 0.17 : 0.11) ? Math.sign(over) : 0;
    this.kneeR.next(right, dt);
    this.kneeL.next(left, dt);
    const leg = (this.kneeR.v + this.kneeL.v) / 2;
    if (Math.abs(this.tall.v) < 0.08) this.leg += follow(leg > this.leg ? 0.5 : 6, dt) * (Math.max(0.3, leg) - this.leg); // a straight leg
  }

  // The body's height above or below its standing height, and that standing height itself
  level(body, dt) {
    const s = this.state, hipY = body.hips.y / this.size, topY = body.shoulders.y / this.size;
    const hip = this.hipLevel - hipY, top = this.topLevel - topY;
    // Shoulders and hips must agree. Raised arms lift only the shoulders, and bending over lowers only them
    const both = hip > 0 && top > 0 ? Math.min(hip, top) : hip < 0 && top < 0 ? Math.max(hip, top) : 0;
    let h = this.tall.next(both, dt);
    // After a long rest on the sofa, sitting has become the standing height. Getting up gives that back first, or it would look like
    // a jump. It begins slowly or from a long time down there, but whoever jumps bends the knees only for a moment and is fast here
    if (h < -0.05) this.rise = this.low > 2 ? 1 : 0;
    else if (this.sunk > 0) {
      this.rise ||= this.tall.speed < 0.8 ? 1 : -1;
      if (this.rise > 0 && h > 0) {
        const back = Math.min(h, this.sunk);
        this.sunk -= back;
        this.hipLevel -= back;
        this.topLevel -= back;
        this.tall.v = h -= back;
      }
    }
    const v = Math.abs(this.tall.speed);
    this.steady = v < 0.35 ? this.steady + dt : 0;
    this.low = h < -0.05 ? this.low + dt : 0;
    // In a lunge only the front thigh looks shorter: a camera that stands low even sees the other knee further down
    const bent = this.leg - (this.kneeR.v + this.kneeL.v) / 2 > -0.25 * h || this.leg - Math.min(this.kneeR.v, this.kneeL.v) > Math.max(0.05, -0.35 * h);
    const straight = s.knees && h < -0.06 && !bent && !(this.below && this.walk < 0.07) && body.torso > 0.45 * this.size; // lower, but upright on straight legs: they walked, or the camera moved
    const crouched = s.knees ? h < -0.06 && bent : h < -0.1 - this.walk; // this also moves the hips back, away from the camera
    if (this.air && this.steady > 0.2) this.air = null; // nobody hangs in the air: they stood up
    let seconds;
    if (this.fresh > 0) { this.fresh -= v < 0.35 ? dt : 0.3 * dt; seconds = 0.15; }
    else if (this.walk > 0.07 && !crouched) seconds = 0.03 / (this.walk - 0.05);
    else if (straight) seconds = 0.4;
    else if (this.air) seconds = 1e9;
    else if (h > 0.03) seconds = this.steady > 0.2 ? 0.12 : 5;
    else if (h > -0.03) seconds = 2;
    else seconds = this.low > 8 ? 2 : h > -0.12 ? 10 : 60; // nobody crouches that long
    const f = follow(seconds, dt);
    if (this.low > 0 || this.sunk > 0) this.sunk = Math.max(0, this.sunk + f * (hipY - this.hipLevel));
    this.hipLevel += f * (hipY - this.hipLevel);
    this.topLevel += f * (topY - this.topLevel);

    s.crouch = straight ? s.crouch * 0.8 : clamp((-h - TUNING.crouch[0]) / (TUNING.crouch[1] - TUNING.crouch[0]), 0, 1);
  }

  // A jump leaves fast, and comes down again at once
  jumping(t) {
    const h = this.tall.v, a = this.air, k = TUNING.jump, rising = t < this.calm; // straightening up again looks a little like taking off
    if (!a) {
      if (h > (rising ? k.min : 0.03) && this.tall.speed > k.lift && this.walk < 0.12 && this.fresh <= 0) this.air = { from: t, top: h, at: t, counted: false };
      return;
    }
    if (h > a.top) { a.top = h; a.at = t; }
    if (!a.counted && h < a.top - Math.max(0.025, k.fall * a.top)) {
      a.counted = true;
      if (a.top >= (this.state.run > 0.3 ? k.busy : k.min) && a.at - a.from <= k.rise && t - a.at < 450 && this.walk < 0.12) {
        this.tell({ kind: 'jump', height: a.top });
        this.landed = t;
        this.noKnee(t + 500);
      }
    }
    if (h < 0.02 || t - a.from > 1200) this.air = null;
  }

  // They stand still here, or turn round: the next step is measured from this place
  stop(t) {
    this.going = 0;
    this.left = this.right = this.hipX.v; // how far they got to each side since
    this.leftAt = this.rightAt = t;
    this.feetAt(this.body, 'both');
  }

  feetAt(body, which) {
    const r = -body.p[28].x / this.size, l = -body.p[27].x / this.size;
    if (which !== 'right') { this.leftR = r; this.leftL = l; }
    if (which !== 'left') { this.rightR = r; this.rightL = l; }
  }

  // A side-step moves the hips, and at least one foot. Swaying leaves the feet where they are.
  stepping(t, body, dt) {
    const k = TUNING.step, x = this.hipX.next(this.place(body, 0.85), dt), v = this.hipX.speed;
    if (this.going) {
      this.noKnee(t + 300);
      const along = v * this.going;
      this.fastest = Math.max(this.fastest, along);
      if (along < Math.max(0.15, 0.35 * this.fastest)) this.stop(t);
      else if ((x - this.from) * this.going > k.more) { this.from = x; this.tell({ kind: 'step', side: this.going }); }
      return;
    }
    if (Math.abs(v) < 0.15) { // standing: forget the way here little by little
      const f = follow(0.2, dt);
      this.left += f * (x - this.left);
      this.right += f * (x - this.right);
      if (x - this.left < 0.05) { this.leftAt = t; this.feetAt(body, 'left'); }
      if (this.right - x < 0.05) { this.rightAt = t; this.feetAt(body, 'right'); }
    }
    if (x <= this.left) { this.left = x; this.leftAt = t; this.feetAt(body, 'left'); }
    if (x >= this.right) { this.right = x; this.rightAt = t; this.feetAt(body, 'right'); }
    const r = -body.p[28].x / this.size, l = -body.p[27].x / this.size, feet = this.feet;
    const toRight = x - this.left > k.far && x - this.left > (k.pace * (t - this.leftAt)) / 1000 && (!feet || Math.max(r - this.leftR, l - this.leftL) > k.foot);
    const toLeft = this.right - x > k.far && this.right - x > (k.pace * (t - this.rightAt)) / 1000 && (!feet || Math.max(this.rightR - r, this.rightL - l) > k.foot);
    if (!(toRight && v > 0) && !(toLeft && v < 0)) return;
    this.going = v > 0 ? 1 : -1;
    this.fastest = Math.abs(v);
    this.from = x;
    this.tell({ kind: 'step', side: this.going });
  }

  // The legs of a step, a jump or a lunge are no knee lifts, and no running
  noKnee(until) {
    this.kneeDue = 0;
    this.calm = until;
    this.kneeNext = Math.max(this.kneeNext, until);
  }

  // One knee well above the other while the hips stay up. Stepping into a lunge begins the same way, so wait a moment.
  lifting(t) {
    const k = TUNING.knee, high = this.kneeL.v - this.kneeR.v, side = this.lifted > 0 ? 1 : -1; // positive: the right knee is higher
    if (this.kneeDue) {
      if (-this.tall.v > 0.1) this.kneeDue = 0;
      else if (t >= this.kneeDue) { this.kneeDue = 0; this.tell({ kind: 'knee', side: this.kneeSide }); }
    }
    if (!this.lifted) { if (Math.abs(high) > 0.08) { this.lifted = high; this.clean = false; } return; }
    if (high * side > Math.abs(this.lifted)) this.lifted = high;
    if (this.leg - (side > 0 ? this.kneeR.v : this.kneeL.v) > k.own && this.foot.v * side > -0.08) this.clean = true;
    if (high * side > Math.max(0.06, 0.6 * Math.abs(this.lifted))) return;
    if (Math.abs(this.lifted) >= k.min && this.clean && !this.dip && t > this.kneeNext) {
      if (this.kneeDue) this.tell({ kind: 'knee', side: this.kneeSide }); // running fast, the other knee comes before the wait is over
      this.kneeDue = t + k.wait;
      if (side === this.kneeSide) this.kneeNext = t + k.again;
      this.kneeSide = side;
    }
    this.lifted = 0;
  }

  // Down and up again on bent legs: both the same is a squat, one in front or to the side is a lunge. Down and staying there is sitting.
  dipping(t) {
    const down = -this.tall.v, d = this.dip;
    if (!d) {
      if (down < 0.05) this.sat = false;
      if (down > 0.08 && !this.sat) this.dip = { from: t, low: down, at: t, uneven: 0, aside: 0, bent: 0, lost: false, near: 0, rest: 0, last: t, feet: this.feet, jump: t - this.landed < 300 };
      return;
    }
    if (down > d.low) { d.low = down; d.at = t; }
    if (!this.state.knees) d.lost = true;
    d.near = Math.max(d.near, this.walk);
    if (down > 0.8 * d.low) {
      d.rest += t - d.last;
      // Positive: the right leg leads. In front, its knee is higher and its foot is lower in the picture. To the side, the hips are over it
      d.uneven += 0.35 * (2 * (this.kneeL.v - this.kneeR.v) - (d.feet ? this.foot.v : 0) - d.uneven);
      d.aside += this.aside * (t - d.last);
      d.bent = Math.max(d.bent, this.leg - Math.min(this.kneeR.v, this.kneeL.v));
    }
    d.last = t;
    if (down > 0.4 * d.low) return;
    this.dip = null;
    const { squat, lunge } = TUNING, ms = t - d.from;
    this.sat = d.rest > squat.rest || ms > 2 * squat.rest; // perhaps still down there, and only the standing height has come closer: getting up is no squat either
    if (this.air || ms < (d.jump ? 900 : squat.ms) || this.sat) return;
    if (d.lost ? d.near > 0.12 : d.bent < 0.2 * d.low) return; // straight legs: they walked. Knees out of the picture: only if they came no closer
    this.noKnee(t + 600);
    const wide = Math.abs(d.aside) > lunge.aside;
    if (wide || Math.abs(d.uneven) >= lunge.uneven[d.feet ? 0 : 1]) { if (d.low >= lunge.min) this.tell({ kind: 'lunge', side: (wide ? d.aside : d.uneven) > 0 ? 1 : -1 }); }
    else if (d.low >= squat.min[d.feet ? 0 : 1]) this.tell({ kind: 'squat' });
  }

  // Running on the spot: the knees or feet take turns or, when the knees can't be seen, the body bounces
  running(t, dt) {
    const s = this.state;
    let rate = 0;
    if (s.knees) {
      if (this.dip || t < this.calm) { this.beatK.reset(); this.beatF.reset(); this.bounce.reset(); }
      this.beatK.next(this.kneeL.v - this.kneeR.v, t);
      if (this.feet) this.beatF.next(this.foot.v, t);
      const high = this.kneeL.v - this.kneeR.v; // a knee on its way up already counts as stirring, not only when it comes down again
      this.kneeRest = this.kneeRest === null ? high : this.kneeRest + follow(0.4, dt) * (high - this.kneeRest);
      if (Math.abs(high - this.kneeRest) > 0.1 && !this.dip) this.stirred = t;
      rate = Math.max(this.beatK.rate(t, 3), this.beatF.rate(t, 4)); // one lifted foot can go up and down twice in the picture
    }
    if (!s.knees || !this.feet) { // low steps hardly move the knees, but the whole body still bounces
      this.bounce.next((this.hipLevel + this.topLevel - (this.body.hips.y + this.body.shoulders.y) / this.size) / 2, t);
      if (this.walk < 0.06 && !this.going && Math.abs(this.hipX.speed) < 0.4) rate = Math.max(rate, this.bounce.rate(t, 3));
    }
    // One small beat alone may be a deep breath or a trembling picture, so it takes two
    if (this.beatK.count) this.stirred = Math.max(this.stirred, this.beatK.at);
    if (this.beatF.count) this.stirred = Math.max(this.stirred, this.beatF.at);
    if (this.bounce.count) this.stirred = Math.max(this.stirred, this.bounce.at);
    s.stir = t - this.stirred < STIR;
    const want = Math.min(1, rate / TUNING.run.full);
    s.run += follow(want > s.run ? 0.12 : 0.2, dt) * (want - s.run);
    if (s.run < 0.01) s.run = 0;
  }
}
