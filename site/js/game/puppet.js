// Turns the 13 body points that the camera sends into what an athlete needs: where they stand, arms, lean, the whole body with
// its legs, and whether the playing hand is held up.
// Points are in picture heights, x to the player's left, y down (see KEY in ../body.js).
const AHEAD = 60;       // ms: pictures are a little old when they arrive, so carry the place on at its last speed
// The same for the points: ms for their age when they come, and ms after that, but never longer than until the next picture is due.
// Elbows and wrists go on that long, the others less: the back would sway with every tremble, and a foot on the floor would slide
const ARMS = { old: 40, on: 120 }, OTHERS = { old: 20, on: 40 };
const CARRY = Array.from({ length: 13 }, (_, i) => (i > 2 && i < 7 ? ARMS : OTHERS));
const SLOW = 0.0005;    // torsos in a ms: slower than this is nearly standing still
const FAST = 0.003;     // metres in a ms: nobody steps faster
const ARM = 1.16;       // a straight arm, in torsos
const HOLD = 2000;      // ms the hand must stay up
const TOP = -0.42;      // near the upper edge of the picture
const OUT = 6000;       // ms a hand that went out there is still believed to be up
const GONE = 600;       // ms without a picture until nobody is there
const NOSE = 0, R = { shoulder: 2, elbow: 4, wrist: 6 }, L = { shoulder: 1, elbow: 3, wrist: 5 };

// The eight limbs from point to point: right upper arm and forearm, the same left, right thigh and shin, the same left.
// So limb i ^ 2 is the same limb on the other side.
const LIMBS = [2, 4, 4, 6, 1, 3, 3, 5, 8, 10, 10, 12, 7, 9, 9, 11];
const LONG = [0.57, 0.55, 0.57, 0.55, 0.83, 0.83, 0.83, 0.83]; // how long they are, in torsos. Everybody's own lengths are learned from here
const WAY = [-1, -1, -1, -1, -1, 1, -1, 1]; // a limb that looks short points towards the camera (-1), only shins go back from the knee

const FOCAL = 1.05;     // how strongly near things look bigger, see ../motion.js

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (f) => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
const near = (rate, dt) => 1 - Math.exp(-rate * dt); // share of the way to go in this time
const newBody = () => ({ seg: new Float64Array(24), ok: new Uint8Array(8), side: 0, bend: 0, hip: 0, chest: 0, narrow: 0, legs: 0, up: 0, crouch: 0, run: 0 });

export class Puppet {
  constructor() {
    this.now = new Float32Array(39);     // x, y and 1 when seen, for each point. Half seen: a hand that left the picture at the top
    this.outAt = new Float64Array(7).fill(-1e9); // when each point of the arms was last seen up there
    this.from = new Float32Array(14);    // and where it was, from the joint before it
    this.speed = new Float32Array(39);   // how fast each number changes, for looking ahead
    this.pace = new Float32Array(39);    // the same as it was measured, before the caution
    this.at = this.last = -1e9;
    this.usual = 33;                     // ms from one picture to the next
    this.drawn = -1; this.late = 0;      // the picture that was drawn last, and how old it was by then
    this.torso = 0.2;
    // Metres to the right of where they stood at first, metres towards the camera (null: unknown), metres off the floor, running on the
    // spot 0..1, and whether the legs moved just now. With mouse and keys the game writes x, z and run itself.
    this.x = 0; this.z = null; this.up = 0; this.run = 0; this.stir = false;
    this.vx = this.vz = 0;
    this.spot = { x: 0, z: null };
    this.held = 0;
    this.track = { r: { ex: 0, ey: -0.5, wx: 0, wy: -1, ok: false }, l: { ex: 0, ey: -0.5, wx: 0, wy: -1, ok: false }, lean: 0, crouch: 0, sx: -0.55, sy: 0 };

    // The whole body
    this.wide = 0.62; this.hips = 0.4;   // the shoulders and the hips of this person facing the camera, in torsos
    this.long = Float64Array.from(LONG);
    this.known = 0;                      // seconds this person has been seen standing upright
    this.roll = 0;                       // how far the camera itself leans
    this.eased = new Float64Array(39);   // the points as they are drawn
    this.deep = new Float64Array(13);    // how far each point is in front of the body, in torsos, as it was drawn last
    this.drawnAt = -1e9;
    this.legs = 0; this.legsFor = 0;     // what can be seen of the legs, and ms for which that looks different
    this.turn = 0;                       // which way they turn: 1 left, -1 right
    this.shape = newBody();              // as seen
    this.mirror = newBody();             // the same in a mirror
  }

  // points: 13 of { x, y, ok }. body: see MotionReader in ../motion.js. at: when the camera saw it, in this page's ms.
  // Everything is copied, because the sender uses the same objects again.
  feed(points, body, at) {
    const p = this.now, { speed, pace } = this, gap = at - this.at, going = gap > 0 && gap < 120, still = 1 / (SLOW * this.torso);
    this.last = this.at;
    this.at = at;
    if (gap > 5 && gap < 200) this.usual += 0.2 * (gap - this.usual);
    for (let i = 0; i < 13; i++) {
      const o = i * 3, seen = points[i].ok, joint = o - 6; // an elbow's shoulder, a wrist's elbow
      const out = !seen && i > 2 && i < 7 && at - this.outAt[i] < OUT && p[joint + 2] > 0;
      for (let k = o; k < o + 2; k++) {
        const v = out ? p[k - 6] + this.from[i * 2 + k - o] : k === o ? points[i].x : points[i].y, was = pace[k];
        pace[k] = going ? (v - p[k]) / gap : 0;
        // Slowing down or turning round: look less far ahead, or a hand shoots past the end of its swing. The same for what hardly
        // moves: that is the tracker trembling
        speed[k] = pace[k] * (was ? 0.3 + 0.7 * clamp(pace[k] / was, 0, 1) : 1) * Math.min(1, Math.abs(pace[k]) * still);
        p[k] = v;
      }
      p[o + 2] = seen ? 1 : out ? 0.5 : 0;
      if (!seen || i < 3 || i > 6) continue;
      this.outAt[i] = p[o + 1] < TOP ? at : -1e9;
      this.from[i * 2] = p[o] - p[joint]; this.from[i * 2 + 1] = p[o + 1] - p[joint + 1];
    }
    this.measure(body, gap);
    if (!body) return;
    if (going || (gap > 0 && gap < 250)) {
      const vx = clamp((body.x - this.x) / gap, -FAST, FAST), vz = body.z == null || this.z === null ? 0 : clamp((body.z - this.z) / gap, -FAST, FAST);
      this.vx = vx * this.vx < 0 ? 0.3 * vx : this.vx + 0.7 * (vx - this.vx);
      this.vz = vz * this.vz < 0 ? 0.3 * vz : this.vz + 0.7 * (vz - this.vz);
    } else this.vx = this.vz = 0;
    this.x = body.x; this.z = body.z ?? null; this.up = body.up; this.run = body.run; this.stir = !!body.stir;
    this.track.lean = body.lean; this.track.crouch = body.crouch;
  }

  // How big this person is in the picture, and their own proportions
  measure(body, gap) {
    const p = this.now, sx = (p[3] + p[6]) / 2, sy = (p[4] + p[7]) / 2, hx = (p[21] + p[24]) / 2, hy = (p[22] + p[25]) / 2;
    const back = Math.hypot(sx - hx, sy - hy), wide = Math.hypot(p[3] - p[6], p[4] - p[7]), hips = Math.hypot(p[21] - p[24], p[22] - p[25]);
    if (back < 0.02) return;
    if (gap > 1000 || gap < 0) { this.torso = back; this.known = 0; this.wide = clamp(wide / back, 0.52, 0.75); }
    // Bending shortens the back and turning narrows the shoulders, but only distance changes both. So the middle one of the three is right
    const other = wide / this.wide, size = Math.max(Math.min(back, other), Math.min(Math.max(back, other), this.torso));
    this.torso += (size - this.torso) * near(6, clamp(gap, 0, 200) / 1000);
    if (body) this.roll += 0.05 * (clamp(Math.atan2(hx - sx, Math.max(0.2 * this.torso, hy - sy)) - body.lean, -0.2, 0.2) - this.roll);
    if (!body || body.crouch > 0.05 || Math.abs(body.lean) > 0.12 || back < 0.85 * this.torso) return;
    // A little too short for long is no bending: then this person's shoulders are wider than was thought
    const learn = near(this.known < 0.8 ? 4 : back < 0.93 * this.torso ? 0.15 : 0.4, clamp(gap, 0, 200) / 1000);
    this.known += clamp(gap, 0, 200) / 1000;
    // Narrow shoulders mean turned round and not slim, so they are believed ten times more slowly
    const w = wide / back, h = hips / back;
    this.wide = clamp(this.wide + (w - this.wide) * learn * (w > 0.85 * this.wide ? 1 : 0.1), 0.45, 0.95);
    this.hips = clamp(this.hips + (h - this.hips) * learn * (w > 0.85 * this.wide ? 1 : 0), 0.22, 0.7);
    for (let i = 0; i < 8; i++) {
      const a = LIMBS[i * 2] * 3, b = LIMBS[i * 2 + 1] * 3;
      if (!p[a + 2] || !p[b + 2]) continue;
      const l = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1]) / this.torso, own = this.long[i];
      if (l > 0.93 * own) this.long[i] = clamp(own + (l - own) * (l > own ? 0.1 : 0.01), 0.8 * LONG[i], 1.25 * LONG[i]);
    }
  }

  live(now) { return now - this.at < GONE; }
  get middle() { return (this.now[3] + this.now[6]) / 2; } // between the shoulders

  // Where they stand by now: the last picture is already old when it is drawn
  ahead(now) {
    const o = this.spot, ms = this.live(now) ? clamp(now - this.at, 0, AHEAD) : 0;
    o.x = this.x + this.vx * ms;
    o.z = this.z === null ? null : this.z + this.vz * ms;
    return o;
  }

  // The arms at this moment, or null when nobody has been seen for a while
  arms(now) {
    if (!this.live(now)) return null;
    this.arm(R, this.track.r, now);
    this.arm(L, this.track.l, now);
    // The left shoulder seen from the right one: a batter's hands are together, so one arm tells where the other one ends
    const p = this.now, size = 1 / (this.torso * ARM);
    this.track.sx = (p[6] - p[3]) * size;
    this.track.sy = (p[7] - p[4]) * size;
    return this.track;
  }

  arm(ids, out, now) {
    const p = this.now;
    out.ok = p[ids.shoulder * 3 + 2] > 0 && p[ids.elbow * 3 + 2] > 0 && p[ids.wrist * 3 + 2] > 0;
    if (!out.ok) return;
    const size = 1 / (this.torso * ARM), sx = this.guess(ids.shoulder * 3, now), sy = this.guess(ids.shoulder * 3 + 1, now);
    out.ex = (sx - this.guess(ids.elbow * 3, now)) * size;
    out.ey = (sy - this.guess(ids.elbow * 3 + 1, now)) * size;
    out.wx = (sx - this.guess(ids.wrist * 3, now)) * size;
    out.wy = (sy - this.guess(ids.wrist * 3 + 1, now)) * size;
  }

  guess(k, now) { return this.now[k] + this.speed[k] * this.reach((k / 3) | 0, now); }

  // How many ms to carry point i on. Counted from when the picture came and not from when the camera saw it: through a phone it may be
  // 60 ms old by then, and with nothing left to go on, arms and legs would stop and start with a slow camera
  reach(i, now) {
    if (this.at !== this.drawn) { this.drawn = this.at; this.late = clamp(now - this.at, 0, 200); }
    return Math.min(this.late, CARRY[i].old) + clamp(now - this.at - this.late, 0, this.lasts(i));
  }
  lasts(i) { return Math.min(CARRY[i].on, 1.1 * this.usual); }

  // ---------------------------------------------------------------- the whole body

  // The body at this moment, or null when nobody is seen. flip: as in a mirror, so that a raised right hand is a raised left one.
  // seg: 8 directions of length 1, in the order of LIMBS: x to the player's right, y up, z away from the camera. ok: which of them are
  // seen now, the others stay as they were. side, bend: leaning to the right and forward, in radians. hip, chest: turning to the left,
  // the chest on top of the hips. narrow: how far the shoulders are turned, without a direction. legs: 0 no knees seen, 1 knees, 2 ankles too.
  whole(now, flip = false) {
    if (!this.live(now)) return null;
    if (now !== this.drawnAt) this.draw(now);
    if (!flip) return this.shape;
    const a = this.shape, b = this.mirror;
    for (let i = 0; i < 8; i++) {
      const from = i * 3, to = (i ^ 2) * 3;
      b.seg[to] = -a.seg[from]; b.seg[to + 1] = a.seg[from + 1]; b.seg[to + 2] = a.seg[from + 2];
      b.ok[i ^ 2] = a.ok[i];
    }
    b.side = -a.side; b.hip = -a.hip; b.chest = -a.chest;
    b.bend = a.bend; b.narrow = a.narrow; b.legs = a.legs; b.up = a.up; b.crouch = a.crouch; b.run = a.run;
    return b;
  }

  draw(now) {
    const { now: p, eased: s, speed, shape: o, torso, track } = this, gap = now - this.drawnAt, fresh = gap > GONE || gap < 0, dt = fresh ? 0 : gap / 1000;
    this.drawnAt = now;
    // First carry every point on at its own speed, then close what is left. So a steady movement isn't late at all
    this.reach(0, now); // notices a new picture
    const k = near(30, dt), since = now - this.at - this.late;
    for (let i = 0; i < 39; i++) {
      if (i % 3 === 2) continue;
      const want = this.guess(i, now), go = since < this.lasts((i / 3) | 0) ? speed[i] * gap : 0;
      if (fresh) s[i] = want; else s[i] += go + (want - s[i] - go) * k;
    }

    if (fresh) this.deep.fill(0);
    for (let i = 0; i < 8; i++) {
      const from = LIMBS[i * 2], to = LIMBS[i * 2 + 1], a = from * 3, b = to * 3, c = i * 3, { deep } = this;
      o.ok[i] = p[a + 2] && p[b + 2] ? 1 : 0;
      if (!o.ok[i]) { if (fresh) { o.seg[c] = o.seg[c + 2] = 0; o.seg[c + 1] = -1; } continue; }
      // A hand or a knee held out to the camera looks bigger, so it seems further from the middle of the picture than it is. For the
      // legs only sideways: up and down it also depends on how the camera is tilted
      const size = 1 / (this.long[i] * torso * 0.97), ka = 1 - (deep[from] * torso) / FOCAL, kb = 1 - (deep[to] * torso) / FOCAL;
      const x = (s[a] * ka - s[b] * kb) * size, y = (i < 4 ? s[a + 1] * ka - s[b + 1] * kb : s[a + 1] - s[b + 1]) * size, l = Math.sqrt(x * x + y * y);
      // How much shorter it looks says how far it points forward. A little shorter says nothing: people never hang their arms quite straight
      const short = i < 4 ? (1 - l - 0.05) / 0.25 : (1 - l - 0.02) / 0.08, z = l < 1 ? WAY[i] * Math.sqrt(1 - l * l) * smooth(short) : 0;
      const n = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      o.seg[c] = x * n; o.seg[c + 1] = y * n; o.seg[c + 2] = z * n;
      // An arm held out to the side or straight up may just as well point a little back: leave it as it looks
      const away = i > 3 ? 0 : (Math.max(i < 2 ? o.seg[c] : -o.seg[c], o.seg[c + 1]) - 0.15) / 0.4;
      deep[to] += (clamp(deep[from] - o.seg[c + 2] * this.long[i] * (1 - smooth(away)), -0.8, 1.2) - deep[to]) * (fresh ? 1 : 0.5);
    }

    // The back: leaning, bending over, and turning
    const sx = (s[3] + s[6]) / 2, sy = (s[4] + s[7]) / 2, hx = (s[21] + s[24]) / 2, hy = (s[22] + s[25]) / 2;
    const back = Math.hypot(sx - hx, sy - hy) / torso, w = Math.hypot(s[3] - s[6], s[4] - s[7]) / (torso * this.wide), h = Math.hypot(s[21] - s[24], s[22] - s[25]) / (torso * this.hips);
    const bend = Math.acos(clamp(back / 0.97, 0.3, 1)) * clamp((0.95 - back) / 0.08, 0, 1);
    const narrow = Math.acos(clamp(w / 0.94, 0.1, 1)) * smooth((0.9 - w) / 0.14), hips = Math.min(narrow, Math.acos(clamp(h / 0.9, 0.1, 1)) * smooth((0.85 - h) / 0.2));
    const f = fresh ? 1 : near(8, dt);
    o.side = Math.atan2(hx - sx, Math.max(0.2 * torso, hy - sy)) - this.roll;
    this.way(narrow, (s[0] - sx) / torso - 0.48 * (sx - hx) / torso);
    o.bend += (bend - o.bend) * f;
    o.narrow += (narrow - o.narrow) * f;
    o.hip += (this.turn * hips - o.hip) * f;
    o.chest += (this.turn * (narrow - hips) - o.chest) * f;

    // Knees and ankles come and go at the picture's edge: believe a change only after a moment
    const legs = p[9 * 3 + 2] && p[10 * 3 + 2] ? (p[11 * 3 + 2] && p[12 * 3 + 2] && Math.max(p[11 * 3 + 1], p[12 * 3 + 1]) < 0.5 ? 2 : 1) : 0; // the tracker also guesses at feet below the picture
    this.legsFor = legs === this.legs ? 0 : this.legsFor + gap;
    // Going down, the knees can leave the picture at the bottom: then the legs stay as they were last seen
    if (fresh || this.legsFor > (legs ? 250 : track.crouch > 0.12 ? 4000 : Math.max(p[9 * 3 + 1], p[10 * 3 + 1]) > 0.4 ? 1200 : 250)) { this.legs = legs; this.legsFor = 0; }
    o.legs = this.legs;
    const q = fresh ? 1 : near(45, dt);
    o.up += (Math.max(0, this.up) - o.up) * q;
    o.crouch += (track.crouch - o.crouch) * q;
    o.run += (this.run - o.run) * (fresh ? 1 : near(10, dt));
  }

  // Which way they turn. From the front a turn to the left and one to the right look nearly the same: only the nose and the longer
  // looking arm, which is nearer, give it away. If they don't, it is the other way than the last time, as in every exercise.
  way(narrow, nose) {
    if (narrow < 0.2) { if (this.turn) this.before = this.turn; this.turn = 0; return; }
    if (this.turn || narrow < 0.3) return;
    const s = this.eased, arm = (a, b) => Math.hypot(s[a * 3] - s[b * 3], s[a * 3 + 1] - s[b * 3 + 1]) / this.torso;
    const nearer = arm(R.shoulder, R.wrist) - arm(L.shoulder, L.wrist); // the right hand in front: turned to the left
    this.turn = Math.abs(nose) > 0.06 ? Math.sign(nose) : Math.abs(nearer) > 0.15 && Math.abs(nearer) < 0.5 ? Math.sign(nearer) : -(this.before || -1);
  }

  // The playing hand held above the head: 0..1, full after two seconds. ms: since the last call, or below 0 to forget
  raised(hand, now, ms) {
    const p = this.now, wrist = (hand === 'left' ? L : R).wrist * 3;
    const up = ms > 0 && this.live(now) && p[NOSE + 2] && p[wrist + 2] === 1 && p[wrist + 1] < p[NOSE + 1] - 0.25 * this.torso;
    this.held = Math.max(0, Math.min(HOLD, this.held + (up ? ms : -3 * Math.abs(ms))));
    return this.held / HOLD;
  }
}
