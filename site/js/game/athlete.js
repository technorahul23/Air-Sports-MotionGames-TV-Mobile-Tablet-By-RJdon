// A player on the court: one skinned mesh (body, clothes and racket), plus one see-through mesh for the strings, the
// glow, the swing's swoosh and the soft shadow. So two draw calls each.
// Every frame: a pose is mixed from tracks (athlete-moves.js), the real player's arms and the current swing, then the
// feet, body, arms and legs are solved from it. All maths is for a right-hander and mirrored at the very end.
import {
  Color, DetachedBindMode, DoubleSide, CustomBlending, Mesh, Object3D, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, Vector3, Vector4,
} from '../../lib/three/three.module.js';
import { TRAIL, bodyMaterial, glowFragment, glowShape, glowVertex } from './athlete-skin.js';
import { B, BAT, BONES, FACES, KITS, LEFT, LOOKS, RACKET, buildBody, measure, paintSkin } from './athlete-body.js';
import { BAT_MOODS, CH, MOODS, MOVES, SIZE, pick, sample } from './athlete-moves.js';

export { addMoves } from './athlete-moves.js';
export { KITS, LOOKS } from './athlete-body.js';

export const POSE = BONES * 7 + 8; // numbers per saved pose: root 4, face, flash, 2 spare, then 7 per bone

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// How far a shin nobody sees points sideways. It goes on in the line of its thigh when both lean the same way, because the body sways over
// its feet, and when the legs are wide apart. Standing normally, knees point out a little and shins don't.
const goesOn = (x, both, down) => both + Math.sign(x - both) * Math.max(0, Math.abs(x - both) - 0.12) * 1.25 * clamp((down - 0.75) / 0.2, 0, 1);
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is slow, and makes garbage every frame
const ease = (f) => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
const near = (rate, dt) => 1 - Math.exp(-rate * dt); // share of the way to go this frame

// ---------------------------------------------------------------- small maths on flat arrays (p = 3 numbers, q = 4 per bone)

const v = new Float64Array(3);

// Turn about up first, then lean: to the side and forward, seen from the court and not from the turned body
function lean(q, i, fwd, side, yaw) {
  const sf = Math.sin(-fwd / 2), cf = Math.cos(fwd / 2), ss = Math.sin(-side / 2), cs = Math.cos(side / 2), sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
  const x = sf * cs, y = -sf * ss, z = cf * ss, w = cf * cs;
  i *= 4;
  q[i] = x * cy - z * sy; q[i + 1] = w * sy + y * cy; q[i + 2] = z * cy + x * sy; q[i + 3] = w * cy - y * sy;
}

// Look left (yaw), up (pitch), and tilt (roll)
function euler(q, i, yaw, pitch, roll) {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sx = Math.sin(pitch / 2), cx = Math.cos(pitch / 2), sz = Math.sin(roll / 2), cz = Math.cos(roll / 2);
  const x = cy * sx, y = sy * cx, z = -sy * sx, w = cy * cx;
  i *= 4;
  q[i] = x * cz + y * sz; q[i + 1] = y * cz - x * sz; q[i + 2] = w * sz + z * cz; q[i + 3] = w * cz - z * sz;
}

function multiply(o, i, a, j, b, k) {
  i *= 4; j *= 4; k *= 4;
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by;
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

function between(q, i, a, b, f) {
  i *= 4; a *= 4; b *= 4;
  const g = q[a] * q[b] + q[a + 1] * q[b + 1] + q[a + 2] * q[b + 2] + q[a + 3] * q[b + 3] < 0 ? -f : f, e = 1 - f;
  const x = q[a] * e + q[b] * g, y = q[a + 1] * e + q[b + 1] * g, z = q[a + 2] * e + q[b + 2] * g, w = q[a + 3] * e + q[b + 3] * g;
  const l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  q[i] = x * l; q[i + 1] = y * l; q[i + 2] = z * l; q[i + 3] = w * l;
}

// p[to] = p[from] + the offset between the two bones' rest places, turned by q[turn]
function hang(p, q, to, from, turn, rest) {
  const x = rest[to * 3] - rest[from * 3], y = rest[to * 3 + 1] - rest[from * 3 + 1], z = rest[to * 3 + 2] - rest[from * 3 + 2];
  turn *= 4; to *= 3; from *= 3;
  const qx = q[turn], qy = q[turn + 1], qz = q[turn + 2], qw = q[turn + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  p[to] = p[from] + x + qw * tx + qy * tz - qz * ty;
  p[to + 1] = p[from + 1] + y + qw * ty + qz * tx - qx * tz;
  p[to + 2] = p[from + 2] + z + qw * tz + qx * ty - qy * tx;
}

// A turn whose y axis is (yx, yy, yz), a unit vector, and whose x axis is as near as possible to (xx, xy, xz)
function frame(q, i, yx, yy, yz, xx, xy, xz) {
  let d = xx * yx + xy * yy + xz * yz;
  xx -= d * yx; xy -= d * yy; xz -= d * yz;
  d = Math.sqrt(xx * xx + xy * xy + xz * xz);
  if (d < 1e-5) { xx = 1 - yx * yx; xy = -yx * yy; xz = -yx * yz; d = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1; }
  xx /= d; xy /= d; xz /= d;
  const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, trace = xx + yy + zz;
  i *= 4;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q[i] = (yz - zy) * s; q[i + 1] = (zx - xz) * s; q[i + 2] = (xy - yx) * s; q[i + 3] = 0.25 / s;
  } else if (xx > yy && xx > zz) {
    const s = 2 * Math.sqrt(1 + xx - yy - zz);
    q[i] = 0.25 * s; q[i + 1] = (yx + xy) / s; q[i + 2] = (zx + xz) / s; q[i + 3] = (yz - zy) / s;
  } else if (yy > zz) {
    const s = 2 * Math.sqrt(1 + yy - xx - zz);
    q[i] = (yx + xy) / s; q[i + 1] = 0.25 * s; q[i + 2] = (zy + yz) / s; q[i + 3] = (zx - xz) / s;
  } else {
    const s = 2 * Math.sqrt(1 + zz - xx - yy);
    q[i] = (zx + xz) / s; q[i + 1] = (zy + yz) / s; q[i + 2] = 0.25 * s; q[i + 3] = (xy - yx) / s;
  }
}

// Two-bone reach. up, joint, low = bones; p[up] is set already. Bends towards (px, py, pz) and ends at (tx, ty, tz).
// side = 1 for arms and -1 for legs, because elbows and knees bend opposite ways. (rx, ry, rz) turns the lower half.
const hinge = new Float64Array(3);
function reach(p, q, up, joint, low, tx, ty, tz, a, b, px, py, pz, side) {
  const u = up * 3, j = joint * 3, w = low * 3, sx = p[u], sy = p[u + 1], sz = p[u + 2];
  let dx = tx - sx, dy = ty - sy, dz = tz - sz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  dx /= d; dy /= d; dz /= d;
  const long = (a + b) * 0.9995;
  let stretch = 1;
  if (d > long) { stretch = Math.min(1.1, d / long); d = Math.min(d, long * 1.1); a *= stretch; b *= stretch; }
  d = Math.max(d, Math.abs(a - b) + 0.02);
  let e = px * dx + py * dy + pz * dz;
  px -= e * dx; py -= e * dy; pz -= e * dz;
  e = Math.sqrt(px * px + py * py + pz * pz);
  if (e < 1e-4) { px = dy; py = -dx; pz = 0; e = Math.sqrt(px * px + py * py) || 1; }
  px /= e; py /= e; pz /= e;
  const along = clamp((a * a - b * b + d * d) / (2 * d), -a, a), out = Math.sqrt(Math.max(0, a * a - along * along));
  const ex = sx + dx * along + px * out, ey = sy + dy * along + py * out, ez = sz + dz * along + pz * out;
  p[j] = p[w] = ex; p[j + 1] = p[w + 1] = ey; p[j + 2] = p[w + 2] = ez;
  // The hinge: which way the joint folds. The same for both halves, so the limb never twists at the joint.
  hinge[0] = side * (py * dz - pz * dy); hinge[1] = side * (pz * dx - px * dz); hinge[2] = side * (px * dy - py * dx);
  frame(q, up, (sx - ex) / a, (sy - ey) / a, (sz - ez) / a, hinge[0], hinge[1], hinge[2]);
  v[0] = sx + dx * d; v[1] = sy + dy * d; v[2] = sz + dz * d; // where it really ended
}

// The lower half points from its joint to (tx, ty, tz)
function aim(p, q, low, joint, up, tx, ty, tz, hx, hy, hz) {
  const w = low * 3;
  let x = p[w] - tx, y = p[w + 1] - ty, z = p[w + 2] - tz;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  frame(q, low, x / l, y / l, z / l, hx, hy, hz);
  between(q, joint, up, low, 0.5);
}

// The bones' matrices are filled in by the athlete, so three's own bone objects are not needed.
class Rig extends Skeleton {
  constructor() { super(new Array(BONES).fill(null)); this.fresh = true; }
  update() { if (this.fresh && this.boneTexture) { this.boneTexture.needsUpdate = true; this.fresh = false; } }
}

// ---------------------------------------------------------------- the athlete

let born = 0; // gives every athlete another rhythm
const scratchP = new Float64Array(BONES * 3), scratchQ = new Float64Array(BONES * 4);
const swingPose = new Float64Array(SIZE);
const spot = new Float64Array(3);
const hands = new Float64Array(6); // where both hands are going, this frame

const angle = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2; // the short way round

// Between two points, going round a centre instead of straight
function arc(out, k, ax, ay, az, bx, by, bz, cx, cy, cz, f) {
  ax -= cx; ay -= cy; az -= cz; bx -= cx; by -= cy; bz -= cz;
  const la = Math.sqrt(ax * ax + ay * ay + az * az) || 1, lb = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
  const x = (ax / la) * (1 - f) + (bx / lb) * f, y = (ay / la) * (1 - f) + (by / lb) * f, z = (az / la) * (1 - f) + (bz / lb) * f;
  const l = (la * (1 - f) + lb * f) / (Math.sqrt(x * x + y * y + z * z) || 1);
  out[k] = cx + x * l; out[k + 1] = cy + y * l; out[k + 2] = cz + z * l;
}

export class Athlete {
  constructor({ detail = 1, kit = 'blue', look = 0, name = '', number = 1, hand = 'right', gear = 'racket' } = {}) {
    const style = LOOKS[look % LOOKS.length], colors = KITS[kit] || KITS.blue;
    this.detail = detail;
    this.gear = gear;
    this.m = hand === 'left' ? -1 : 1;
    this.size = measure(style);
    this.arm = this.size.upper + this.size.fore + this.size.grip;
    this.sweet = gear === 'bat' ? BAT.sweet : gear === 'racket' ? RACKET.sweet : 0;
    this.stand = this.size.bind[1]; // height of the hips
    this.seed = (born++ * 0.37) % 1;

    this.uniforms = { uRim: { value: new Color(colors.glow).multiplyScalar(detail > 1 ? 0.95 : 0.85) }, uFace: { value: -2 }, uGlow: { value: detail > 1 ? 1.9 : 1.25 } };
    this.map = paintSkin(style, colors, { name, number, detail });
    this.body = new SkinnedMesh(buildBody(style, colors, { detail, gear, hand }), bodyMaterial(this.map, detail, this.uniforms));
    this.rig = new Rig();
    this.body.bindMode = DetachedBindMode;
    this.body.skeleton = this.rig;
    this.body.boundingSphere = new Sphere(new Vector3(0, 1.2, 0), 2.6);
    this.body.castShadow = this.body.receiveShadow = detail > 1;

    const blob = () => new Vector4(0, 0, 0.3, 0);
    this.glow = new Mesh(glowShape(gear === 'racket'), new ShaderMaterial({
      vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: {
        uTip: { value: new Vector3() }, uAxis: { value: new Vector3(0, 1, 0) }, uSide: { value: new Vector3(1, 0, 0) },
        uBlob: { value: [blob(), blob(), blob()] }, uTrail: { value: Array.from({ length: TRAIL }, () => new Vector4()) }, uEdge: { value: Array.from({ length: TRAIL }, () => new Vector3()) },
        uColor: { value: new Color(colors.glow) }, uFlash: { value: 0 }, uBright: { value: detail > 1 ? 1.35 : 1 },
      },
    }));
    this.glow.renderOrder = 2;
    this.root = new Object3D();
    this.root.add(this.body, this.glow);

    // The pose, for a right-hander, seen from the spot on the floor under the athlete
    this.p = new Float64Array(BONES * 3);
    this.q = new Float64Array(BONES * 4);
    for (let i = 0; i < BONES; i++) this.q[i * 4 + 3] = 1;
    this.pose = new Float64Array(SIZE);     // this frame's mix
    this.before = new Float64Array(SIZE);   // what we are easing away from after a change of mood
    this.frozen = new Float64Array(SIZE);   // the pose when a new swing cut into the old one
    this.contact = new Float64Array(SIZE);  // the swing's pose at the hit

    this.x = this.y = this.z = this.yaw = 0;
    this.oldX = this.oldZ = 0;
    this.vx = this.vz = 0;                  // in the world
    this.go = this.ahead = this.pace = 0;   // the same for the athlete: sideways, forward, and in all
    this.placed = false;
    this.clock = this.seed * 10;
    this.speed = 0.92 + this.seed * 0.16;
    this.fade = 1;
    this.moodName = '';
    this.loop = null;
    this.mood('ready');
    this.fade = 1;

    this.track = new Float64Array(12);      // both arms: hand x y z, elbow direction x y z, eased
    this.real = new Float64Array(10);       // what the tracker says: r elbow, r wrist, l elbow, l wrist, lean, crouch
    this.seen = new Uint8Array(2);
    this.tracked = false;
    this.follow = new Float64Array(2);      // how much each arm follows the real one
    this.bend = 0;
    this.wearing = false;                   // the whole body follows a real one (see Puppet.whole)
    this.limb = new Float64Array(24);       // its eight limbs, for a right-hander
    this.limbSeen = new Uint8Array(8);
    this.guide = new Float64Array(7);       // side, bend, hip, chest, crouch, run, and how much body and legs follow
    this.worn = 0;                          // the same, but coming and going softly
    this.sees = 0;                          // of the real legs: 0 nothing, 1 the knees, 2 the ankles too
    this.leg = 0;                           // 1 = the feet stand where the real ones do, 0 = they step by themselves
    this.saw = 0;                           // what the last picture saw of them, and seconds since that changed
    this.legFor = 1;
    this.jog = 0;
    this.stance = { hip: this.stand, z: 0, feet: [0, 1].map(() => ({ x: 0, y: 0, z: 0, up: 0, rise: 0, yaw: 0, down: true, go: false })) };
    this.lift = 0;                          // the bat: 0 in guard, 1 in the backlift
    this.stride = 0;                        // a batter's feet, 0..1 of the way into the stroke
    this.again = 1;                         // 0..1 through a change of the follow-through
    this.tip3 = new Float64Array([0, 1, 0]);

    this.move = null;                       // the swing's track
    this.from = new Float64Array(3);        // the hit's place in the world
    this.at = this.start = this.lead = 0;
    this.hit = true;
    this.cut = 0;
    this.shift = new Float64Array(3);       // how far the body goes to reach it
    this.off = new Float64Array(3);
    this.axis = new Float64Array(3);
    this.goal = new Float64Array(3);
    this.extra = 0;
    this.lunge = new Float64Array(2);
    this.lungeFoot = 0;

    this.feet = [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, up: 0, pitch: 0, u: 1, dur: 0.25, fx: 0, fz: 0, fyaw: 0, tx: 0, tz: 0, tyaw: 0, air: false, high: 0.05, lx: 0, lz: 0, lyaw: 0 }));
    this.home = new Float64Array(3);
    this.jump = this.wasJump = 0;
    this.hipY = this.stand;
    this.land = 0;
    this.landV = 0;
    this.hopping = 1;
    this.gait = 0;
    this.headYaw = this.headPitch = 0;
    this.target = new Float64Array([0, 1.4, -6]);
    this.looking = false;
    this.hair = new Float64Array(4);        // two springs: angle and speed, back and forth, and sideways
    this.oldHead = new Float64Array(3);
    this.flash = 0;
    this.face = 0;
    this.ribbon = new Float64Array(TRAIL * 8); // each point: inner edge, outer edge, when, how strong
    this.ribbonOld = new Float64Array(6);
    this.fresh = true;
    this.now = 0;
    this.tipNow = new Vector3();
    this.reset();
  }

  // ---------------------------------------------------------------- what the game calls

  place(x, y, z, yaw) { this.x = x; this.y = Math.max(0, y); this.z = z; this.yaw = yaw; }

  arms(track) {
    this.tracked = !!track;
    if (!track) return;
    // A left-hander's racket arm is the left one; it is handled as the right one, in a mirror
    const a = this.m > 0 ? track.r : track.l, b = this.m > 0 ? track.l : track.r, r = this.real, m = this.m;
    this.seen[0] = a && a.ok ? 1 : 0;
    this.seen[1] = b && b.ok ? 1 : 0;
    if (this.seen[0]) { r[0] = a.ex * m; r[1] = a.ey; r[2] = a.wx * m; r[3] = a.wy; }
    if (this.seen[1]) { r[4] = b.ex * m; r[5] = b.ey; r[6] = b.wx * m; r[7] = b.wy; }
    // A batter stands side-on, so one arm hides the other. Both hands hold the bat: the one that is seen shows where the other one is
    if (this.gear === 'bat' && !this.seen[0] && this.seen[1] && track.sx !== undefined) {
      this.seen[0] = 1;
      r[2] = r[6] + track.sx; r[3] = r[7] + track.sy * m;
      r[0] = r[2] * 0.5 + 0.08; r[1] = r[3] * 0.5 - 0.1;
    }
    r[8] = (track.lean || 0) * m;
    r[9] = track.crouch || 0;
  }

  // Wears a real player's whole body, from Puppet.whole(), or null to be itself again. share: how much the body and the legs
  // follow, 0..1; the arms always do. The numbers are copied. Put the athlete at y = track.up, or it never jumps.
  whole(track, share = 1) {
    this.wearing = !!track;
    if (!track) return;
    const { limb, limbSeen, m, guide: r } = this, { seg, ok } = track;
    for (let i = 0; i < 8; i++) {
      const from = (m > 0 ? i : i ^ 2) * 3, o = i * 3;
      limbSeen[i] = ok[from / 3];
      limb[o] = seg[from] * m; limb[o + 1] = seg[from + 1]; limb[o + 2] = seg[from + 2];
    }
    r[0] = track.side * m; r[1] = track.bend; r[2] = track.hip * m; r[3] = track.chest * m; r[4] = track.crouch; r[5] = track.run; r[6] = share;
    this.sees = track.legs;
  }

  // The arm with the racket or the bat follows a real one right now
  get copying() { return this.follow[0] > 0.5; }

  // A batter widens the stance while the ball comes, 0..1, so that the feet are nearly in place when the stroke starts
  brace(f) { this.stride = clamp(f, 0, 1); }

  // After the hit the kind of shot can turn out to be another one: change over to its follow-through. Only when both strokes meet the
  // ball in nearly the same way, or the arms would jump. Returns whether it did.
  restyle(kind) {
    if (!this.move || !this.hit) return false;
    this.toLocal(this.from[0], this.from[2]);
    const s = this.size.s, move = MOVES[this.pointed ? pick(kind, spot[0] / s, (this.from[1] - this.y * 0.5) / s) : kind];
    if (!move || move === this.move || move.loop) return false;
    sample(move, 0, swingPose);
    for (let c = 0; c < SIZE; c++) if (!move.used[c]) swingPose[c] = this.contact[c];
    const c = this.contact, h = CH.hand, a = CH.axis, off = CH.both;
    const apart = hypot(swingPose[h] - c[h], swingPose[h + 1] - c[h + 1], swingPose[h + 2] - c[h + 2]);
    const same = (swingPose[a] * c[a] + swingPose[a + 1] * c[a + 1] + swingPose[a + 2] * c[a + 2]) / ((hypot(swingPose[a], swingPose[a + 1], swingPose[a + 2]) * hypot(c[a], c[a + 1], c[a + 2])) || 1);
    if (apart > 0.35 || same < 0.75 || Math.abs(swingPose[off] - c[off]) > 0.5) return false;
    // What differs right now melts away while the new one goes on: holding the old pose instead would stop a fast arm for a moment
    sample(move, this.t, swingPose);
    for (let i = 0; i < SIZE; i++) this.frozen[i] = move.used[i] && i !== CH.mood ? this.pose[i] - swingPose[i] : 0;
    this.again = 0;
    this.move = move;
    return true;
  }

  // kind: 'smash' 'clear' 'drive' 'drop' 'serve', or the name of any track in MOVES. at and now in seconds.
  // Calling it again with the same kind before the hit only moves the point and time.
  swing(kind, { at, now, point = null, power = 0.7 } = {}) {
    this.now = now;
    if (point) { this.from[0] = point.x; this.from[1] = point.y; this.from[2] = point.z; }
    this.power = power;
    this.pointed = !!point;
    this.toLocal(this.from[0], this.from[2]);
    const s = this.size.s, name = point ? pick(kind, spot[0] / s, (this.from[1] - this.y * 0.5) / s) : kind, move = MOVES[name] || MOVES.drive;
    if (this.move === move && !this.hit) { this.at = at; return; }
    if (this.move) { this.frozen.set(this.pose); this.cut = 1; } else this.cut = 0;
    this.move = move;
    this.at = at;
    this.lead = Math.max(0.016, at - now);
    this.start = at - Math.min(move.pre, this.lead);
    this.rush = Math.min(0.16, Math.min(move.pre, this.lead) * 0.75);
    this.hit = false;
    sample(move, 0, this.contact);
    // Parts the track leaves out stay as they are
    for (let c = 0; c < SIZE; c++) if (!move.used[c]) this.contact[c] = this.pose[c];
  }

  get swinging() { return !!this.move; }

  stop() { if (this.move) { this.before.set(this.pose); this.fade = 0; this.move = null; } }

  mood(name) {
    const list = (this.gear === 'bat' && BAT_MOODS[name]) || MOODS[name] || MOODS.ready;
    if (name === this.moodName) return;
    this.moodName = name;
    this.before.set(this.pose);
    this.fade = 0;
    this.turnTaken = (this.turnTaken || 0) + 1;
    this.loop = MOVES[list[Math.floor(this.seed * 97 + this.turnTaken * 0.99) % list.length]];
    this.clock = name === 'ready' || name === 'idle' ? this.seed * 5 : 0; // a cheer starts at its start
  }

  // Any point in the world, usually the shuttle. null = straight ahead.
  look(point) {
    this.looking = !!point;
    if (point) { this.target[0] = point.x; this.target[1] = point.y; this.target[2] = point.z; }
  }

  // A small hop onto both feet, when the opponent hits
  split() { if (this.hopping >= 1 && !this.move) this.hopping = 0; }

  tip(out) { return out.copy(this.tipNow); }

  // ---------------------------------------------------------------- every frame

  update(dt, now) {
    dt = Math.min(dt, 0.1);
    this.now = now;
    this.travel(dt);
    const s = this.pose;
    this.clock += dt * this.speed;
    sample(this.loop, this.clock, s);
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / 0.32);
      const f = ease(this.fade), old = this.before;
      for (let c = 0; c < SIZE; c++) if (c !== CH.mood) s[c] = old[c] + (s[c] - old[c]) * f;
    }
    if (this.wearing || this.worn > 0) this.followBody(dt, s); else this.leg = 0;
    this.followArms(dt, s);
    if (this.worn < 0.5) this.runArms(dt, s);
    if (this.stride) { s[CH.width] += 1.3 * this.stride; s[CH.crouch] += 0.14 * this.stride; s[CH.stepL] += 0.12 * this.stride; }
    const swing = this.swingPose(dt, now, s);
    this.bodyAndLegs(dt, s, swing);
    this.armsAndHead(dt, s, swing);
    this.flash *= Math.exp(-dt * 11);
    this.face = s[CH.mood] === 1 ? 1 : s[CH.mood] === 2 ? 2 : (now * 0.23 + this.seed * 7) % 1 < 0.028 ? 3 : 0;
    this.finish(dt);
  }

  // How the root moves
  travel(dt) {
    if (!this.placed || hypot(this.x - this.oldX, this.z - this.oldZ) > 1.2) this.reset();
    else if (dt > 0) {
      const k = near(18, dt);
      this.vx += ((this.x - this.oldX) / dt - this.vx) * k;
      this.vz += ((this.z - this.oldZ) / dt - this.vz) * k;
    }
    this.oldX = this.x; this.oldZ = this.z;
    this.sin = Math.sin(this.yaw);
    this.cos = Math.cos(this.yaw);
    // the same, seen by the athlete: to the racket side, and forward
    this.go = this.m * (this.vx * this.cos - this.vz * this.sin);
    this.ahead = -(this.vx * this.sin + this.vz * this.cos);
    this.pace = hypot(this.go, this.ahead);
  }

  // Put both feet under the body at once: at the start, and after a jump to another place
  reset() {
    this.placed = true;
    this.vx = this.vz = this.go = this.ahead = this.pace = 0;
    this.sin = Math.sin(this.yaw);
    this.cos = Math.cos(this.yaw);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      this.homeOf(i, this.pose);
      f.x = this.home[0]; f.z = this.home[1]; f.yaw = this.home[2];
      f.u = 1; f.up = f.pitch = 0; f.air = false;
    }
    this.clearSwoosh();
  }

  toLocal(x, z) {
    x -= this.x; z -= this.z;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    spot[0] = this.m * (x * c - z * s);
    spot[2] = x * s + z * c;
  }

  // The real player's arms. Seen from the front they have no depth, so it is filled in: an arm that looks short points forward
  followArms(dt, s) {
    const r = this.real, t = this.track, unit = (this.size.upper + this.size.fore) / this.arm, bat = this.gear === 'bat', { limb, wearing } = this;
    const a = this.size.upper / this.arm, b = this.size.fore / this.arm, g = this.size.grip / this.arm;
    const soft = near(70, dt), slow = near(20, dt);
    for (let i = 0; i < 2; i++) {
      const on = wearing ? this.limbSeen[i * 2] && this.limbSeen[i * 2 + 1] : this.tracked && this.seen[i], o = i * 4, k = i * 6, u = i * 6;
      this.follow[i] = clamp(this.follow[i] + (on ? dt / 0.16 : -dt / 0.3), 0, 1);
      if (on) {
        const side = i ? -1 : 1;
        let ex, ey, ez, fx, fy, fz;
        if (wearing) { // the puppet has done the depth and the smoothing
          ex = limb[u] * a; ey = limb[u + 1] * a; ez = limb[u + 2] * a;
          fx = limb[u + 3] * b; fy = limb[u + 4] * b; fz = limb[u + 5] * b;
        } else {
          ex = r[o] * unit; ey = r[o + 1] * unit;
          fx = r[o + 2] * unit - ex; fy = r[o + 3] * unit - ey;
          let l = hypot(ex, ey);
          if (l > a) { ex *= a / l; ey *= a / l; l = a; }
          ez = -Math.sqrt(Math.max(0, (a * 0.96) ** 2 - l * l)) * ease((1 - l / a - 0.05) / 0.25); // a relaxed arm is never quite straight: that isn't pointing forward
          l = hypot(fx, fy);
          if (l > b) { fx *= b / l; fy *= b / l; l = b; }
          fz = -Math.sqrt(Math.max(0, (b * 0.96) ** 2 - l * l)) * ease((1 - l / b - 0.05) / 0.25);
        }
        const long = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
        let x = ex + fx * (1 + g / long), y = ey + fy * (1 + g / long), z = ez + fz * (1 + g / long);
        if (bat) { // the hands go past the body: a little in front in guard, a little behind in the backlift
          const up = clamp((y + 0.64) / 0.55, 0, 1), most = Math.sqrt(Math.max(0, 0.94 - x * x - y * y));
          z = clamp(-0.16 + up * 0.3, -most, most);
        } else {
          // Never through the chest or the head
          const inX = x * side + 0.32, chest = clamp((0.36 - Math.abs(inX)) / 0.14, 0, 1) * clamp((0.25 - y) / 0.2, 0, 1);
          if (chest > 0) z = Math.min(z, -0.36 * chest);
          const hx = x + side * 0.32, hy = y - 0.4, head = hypot(hx, hy);
          if (head < 0.3) z = Math.min(z, -Math.sqrt(0.09 - head * head) - 0.05);
        }
        const start = this.follow[i] * 0.16 <= dt * 1.01, fresh = start || wearing ? 1 : soft, depth = start ? 1 : slow;
        t[k] += (x - t[k]) * fresh; t[k + 1] += (y - t[k + 1]) * fresh; t[k + 2] += (z - t[k + 2]) * depth;
        // The elbow points from the shoulder-to-hand line towards the real elbow; straight arms borrow a natural direction
        const px = ex + side * 0.12, py = ey - 0.1, pz = ez + 0.12;
        t[k + 3] += (px - t[k + 3]) * fresh; t[k + 4] += (py - t[k + 4]) * fresh; t[k + 5] += (pz - t[k + 5]) * depth;
        if (!i && !bat) {
          const c = this.tip3, n = near(45, dt);
          let ax = fx / b * 0.7, ay = fy / b * 0.72 + 0.55, az = fz / b * 0.7 - 0.42; // the wrist holds the racket's head up and forward
          const q = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
          ax /= q; ay /= q; az /= q;
          c[0] += (ax - c[0]) * n; c[1] += (ay - c[1]) * n; c[2] += (az - c[2]) * n;
        }
      }
      const w = ease(this.follow[i]);
      if (!w) continue;
      const h = i ? CH.off : CH.hand, e = i ? CH.offElbow : CH.elbow;
      for (let c = 0; c < 3; c++) { s[h + c] += (t[k + c] - s[h + c]) * w; s[e + c] += (t[k + 3 + c] * 2 - s[e + c]) * w; }
      if (i) continue;
      if (bat) this.holdBat(dt, s, w);
      else {
        for (let c = 0; c < 3; c++) s[CH.axis + c] += (this.tip3[c] - s[CH.axis + c]) * w;
        s[CH.face] += (0.25 - s[CH.face]) * w; s[CH.face + 1] += (0.1 - s[CH.face + 1]) * w; s[CH.face + 2] += (-0.95 - s[CH.face + 2]) * w;
        if (!wearing) s[CH.chest] += (clamp(-t[0] * 0.4 + 0.08, -0.4, 0.4) - s[CH.chest]) * w; // the chest turns with the racket arm
      }
    }
    if (wearing || this.worn > 0) return;
    const w = Math.max(this.follow[0], this.follow[1]);
    this.bend += ((this.tracked ? r[9] : 0) - this.bend) * near(20, dt);
    s[CH.side] += r[8] * 0.8 * w;
    s[CH.crouch] = Math.max(s[CH.crouch], Math.min(1, 0.3 + this.bend * 0.7) * w);
  }

  // The camera sees the hands but not the bat. Low hands hold it down and back in guard, high hands up and back in the backlift.
  // It lags a little behind the hands, as something heavy does.
  holdBat(dt, s, w) {
    const h = clamp((this.track[1] + 0.64) / 0.55, 0, 1);
    this.lift += (h - this.lift) * (this.follow[0] < 0.2 ? 1 : near(16, dt));
    const f = this.lift, turn = -0.94 + 2.07 * f;
    s[CH.axis] += (0.1 - s[CH.axis]) * w; s[CH.axis + 1] += (Math.sin(turn) - s[CH.axis + 1]) * w; s[CH.axis + 2] += (Math.cos(turn) - s[CH.axis + 2]) * w;
    s[CH.face] += (0.1 + 0.45 * f - s[CH.face]) * w; s[CH.face + 1] += (-0.5 + f - s[CH.face + 1]) * w; s[CH.face + 2] += (-0.85 + 0.35 * f - s[CH.face + 2]) * w;
  }

  // The real player's back and legs, see whole()
  followBody(dt, s) {
    const { limb, guide: r, stance, size } = this, k = size.s;
    this.worn = clamp(this.worn + (this.wearing ? dt / 0.2 : -dt / 0.3), 0, 1);
    const w = ease(this.worn) * r[6], keep = 1 - w;
    const sees = this.wearing && r[6] > 0.5 ? this.sees : 0;
    if (sees !== this.saw) { this.saw = sees; this.legFor = 0; }
    this.leg = sees ? 1 : 0;
    this.legFor += dt;
    // The spine passes on 88% of these two
    s[CH.fwd] = s[CH.fwd] * keep + 1.14 * r[1] * w; s[CH.side] = s[CH.side] * keep + 1.2 * r[0] * w;
    s[CH.hip] = s[CH.hip] * keep + r[2] * w; s[CH.chest] = s[CH.chest] * keep + r[3] * w;
    s[CH.turn] *= keep; s[CH.sway] *= keep; s[CH.sway + 1] *= keep; s[CH.lift] *= keep; s[CH.hop] *= keep; s[CH.heel] *= keep; s[CH.kneeR] *= keep; s[CH.kneeL] *= keep;
    s[CH.headTurn] *= keep; s[CH.tilt] *= keep; s[CH.nod] *= keep;
    let low = 0.04 * ease(r[4] / 0.1) + 0.28 * r[4]; // metres, see TUNING.crouch in ../motion.js
    if (!sees) { // no knees in the picture: bend as deep as the hips say, and jog when the body bounces
      s[CH.crouch] = s[CH.crouch] * keep + Math.max(0.03, low / 0.25) * w;
      this.jog += dt * Math.PI * 3 * r[5];
      const up = r[5] > 0.1 ? Math.sin(this.jog) * 0.2 * ease(r[5] * 2) * w : 0;
      s[CH.kneeR] += Math.max(0, up); s[CH.kneeL] += Math.max(0, -up);
      stance.z -= stance.z * near(12, dt);
      s[CH.sway + 1] += stance.z * w;
      return;
    }
    const LT = size.thigh, LS = size.shin, all = LT + LS;
    let hipY = 0, both = 0;
    if (sees === 1) {
      // The normal case, because a camera near the TV rarely sees the feet. How high the hips are says how much the shins fold.
      // The steeper thigh says it too: sideways its shin goes on in the same line, and it leans forward a little when the thigh does,
      // but never far, or people would fall over
      const o = limb[13] < limb[19] ? 12 : 18, front = Math.max(limb[13], limb[19]);
      // One thigh up and the hips down is a lunge, and no knee lift: then the front foot is on the floor, under its knee
      low = Math.max(low, (LT * (1 + front) + 0.02) * ease((r[4] - 0.05) / 0.35));
      both = ((limb[12] + limb[18]) / 2) * clamp((-front - 0.85) / 0.1, 0, 1);
      const lean = Math.min(0.6, 0.75 * Math.abs(limb[o + 2])), out = goesOn(limb[o], both, -limb[o + 1]);
      hipY = Math.min(LT * clamp(-limb[o + 1], 0, 1) + LS * Math.sqrt(1 - lean * lean - out * out), 0.985 * all - (low * all) / 0.86);
    }
    for (let i = 0; i < 2; i++) {
      const o = 12 + i * 6, f = stance.feet[i], tx = limb[o], ty = limb[o + 1], tz = limb[o + 2];
      let sx = limb[o + 3], sy = limb[o + 4], sz = limb[o + 5];
      if (sees === 1) {
        const need = (hipY + ty * LT) / LS; // how much of the shin fits between the knee and the floor
        if (need >= 1.08) { sx = 0; sy = -0.97; sz = 0.24; } // more than all of it: this foot is in the air
        else {
          sy = -clamp(need, -0.2, 1);
          const rest = 1 - sy * sy, most = Math.sqrt(rest);
          sx = clamp(goesOn(tx, both, -ty), -most, most);
          sz = Math.sqrt(Math.max(0, rest - sx * sx)) * ease((1 - need) / 0.12); // a nearly straight leg stands under the hips
        }
      }
      f.x = tx * LT + sx * LS; f.y = ty * LT + sy * LS; f.z = tz * LT + sz * LS;
      f.yaw = clamp(Math.atan2(-tx, 0.9 - tz) * 0.8, -0.4, 0.4) - (i ? -1 : 1) * 0.08; // toes point nearly the way of the knee
    }
    const long = Math.max(-stance.feet[0].y, -stance.feet[1].y); // the leg that carries them
    let z = 0, n = 0;
    for (let i = 0; i < 2; i++) {
      const f = stance.feet[i], high = long + f.y;
      f.down = high < (f.down ? 0.12 : 0.07) * k; // the farther foot looks a little higher in the picture
      f.up = f.down ? 0 : high;
      f.x += (i ? -1 : 1) * size.hx;
      if (f.down) { z += f.z; n++; }
    }
    stance.hip = long + size.ankle + 0.045 * k; // the hip bone is a little above the legs' joints
    stance.z += (clamp(n ? -z / n : 0, -0.45, 0.45) - stance.z) * near(12, dt); // sitting back in a squat
    s[CH.sway + 1] += stance.z * w;
  }

  // A foot where the real one is. On the floor it stays put until the real one is clearly somewhere else: feet don't slide
  realFoot(i, dt, jump) {
    const f = this.feet[i], r = this.stance.feet[i], x = r.x, z = r.z + this.stance.z;
    const wx = this.x + this.m * x * this.cos + z * this.sin, wz = this.z - this.m * x * this.sin + z * this.cos, off = hypot(wx - f.x, wz - f.z);
    if (r.down) r.go = off > (r.go ? 0.015 : 0.045); else r.go = true;
    if (r.go) { const n = near(22, dt); f.x += (wx - f.x) * n; f.z += (wz - f.z) * n; f.yaw += angle(this.yaw + this.m * r.yaw - f.yaw) * near(12, dt); }
    r.rise += (r.up + (r.down && r.go ? Math.min(0.06, off * 0.3) : 0) - r.rise) * near(30, dt);
    f.up = r.rise + jump; // hips and feet leave the floor together
    f.pitch += ((r.down ? 0 : Math.min(0.6, r.up * 2.5)) - f.pitch) * near(20, dt);
    f.u = 1;
    f.air = false;
  }

  // Running: opposite arm and leg, and leaning into the movement
  runArms(dt, s) {
    const run = ease((this.pace - 0.6) / 1.8), f = this.feet;
    this.gait += ((f[1].lz - f[0].lz) - this.gait) * near(20, dt);
    const w = run * clamp(this.gait * 1.1, -0.45, 0.45);
    s[CH.hand + 2] += w * 0.7 * (1 - this.follow[0]);
    s[CH.off + 2] -= w * 1.5 * (1 - this.follow[1]);
    s[CH.off] += Math.abs(w) * 0.2 * (1 - this.follow[1]);
    s[CH.fwd] += clamp(this.ahead * 0.055, -0.1, 0.2);
    s[CH.side] += clamp(this.go * 0.04, -0.14, 0.14);
    s[CH.chest] += this.gait * run * 0.35;
    s[CH.lift] += Math.sin(this.now * 1.9 * this.speed + this.seed * 9) * 0.004; // breathing
    s[CH.fwd] += Math.sin(this.now * 1.9 * this.speed + this.seed * 9 + 1) * 0.006;
  }

  // Mixes the swing into the pose. Returns how strong the reach towards the hit is (0..1).
  swingPose(dt, now, s) {
    const e = this;
    e.lunge[0] = e.lunge[1] = 0;
    if (!e.move) return 0;
    const move = e.move;
    let t = now - e.at;
    if (!e.hit && t >= 0) { // one frame always shows the exact moment of the hit
      if (t < 0.035) t = 0;
      e.hit = true;
      if (e.pointed) e.flash = 0.5 + 0.5 * e.power;
    }
    e.t = t;
    if (now < e.start) return 0;
    const soft = Math.max(e.follow[0], e.follow[1]) > 0.5, from = soft ? 0.2 : move.post * 0.62, end = soft ? 0.46 : move.post;
    if (t >= end && t > 0.5 * move.post) { e.move = null; return 0; }
    const inn = e.rush > 0 && t < 0 ? ease((now - e.start) / e.rush) : 1, w = inn * (1 - ease((t - from) / (end - from)));
    if (e.cut) {
      if (inn >= 1) e.cut = 0;
      else for (let c = 0; c < SIZE; c++) s[c] = e.frozen[c] + (s[c] - e.frozen[c]) * ease((now - e.start) * 2);
    }
    sample(move, t, swingPose);
    for (let c = 0; c < SIZE; c++) if (move.used[c]) s[c] = c === CH.mood ? (w > 0.5 ? swingPose[c] : s[c]) : s[c] + (swingPose[c] - s[c]) * w;
    if (e.again < 1) { // another follow-through: see restyle()
      e.again = Math.min(1, e.again + dt / 0.12);
      const f = 1 - ease(e.again);
      for (let c = 0; c < SIZE; c++) s[c] += e.frozen[c] * f;
    }
    if (!e.pointed) return 0;
    const early = Math.max(-0.3, e.start - e.at);
    const reachOut = t < 0 ? ease(1 - t / Math.min(-0.016, early)) : 1 - ease((t - 0.07) / 0.4);
    if (t <= 0.12) e.plan(t);
    s[CH.fwd] += e.extra * reachOut;
    s[CH.side] += e.extraSide * reachOut;
    if (t > -0.34 && t < 0.2) { e.lunge[0] = e.shift[0]; e.lunge[1] = e.shift[2]; }
    return reachOut;
  }

  // Works out how to meet the shuttle: which way the racket points, where the hand must be, and how far the body must
  // go, by leaning, stepping, stretching, bending or jumping.
  plan(t) {
    const e = this, c = e.contact, size = e.size, arm = e.arm, L = e.sweet;
    const soon = Math.max(0, -t) * 0.9;
    e.toLocal(e.from[0] - e.vx * soon, e.from[2] - e.vz * soon);
    const x = spot[0], y = e.from[1] - e.y, z = spot[2], s = size.s;
    const over = c[CH.axis + 1] > 0.5;
    e.extra = over ? clamp((-z / s - 0.55) * 0.25, -0.12, 0.2) : clamp((0.95 - y / s) * 0.5, 0, 0.4);
    e.extraSide = clamp((x / s - (over ? 0.25 : 0.5 * Math.sign(c[CH.axis]))) * 0.22, -0.22, 0.22);
    const fwd = c[CH.fwd], side = c[CH.side];
    c[CH.fwd] += e.extra;
    c[CH.side] += e.extraSide;
    scratchP[0] = c[CH.sway];
    const spring = (e.move.jump || 0) * (0.4 + 0.6 * e.power) * s; // a smash is a jump, even when the shuttle isn't that high
    scratchP[1] = e.hipHeight(c) + (over ? 0.03 * s : 0) + spring;
    scratchP[2] = c[CH.sway + 1];
    e.spine(c, scratchP, scratchQ);
    c[CH.fwd] = fwd;
    c[CH.side] = side;
    e.shoulder(0, scratchP, scratchQ, x, y, z);
    const S = B.armR * 3, sx = scratchP[S], sy = scratchP[S + 1], sz = scratchP[S + 2];
    const dx = x - sx, dy = y - sy, dz = z - sz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const kx = c[CH.axis], ky = c[CH.axis + 1], kz = c[CH.axis + 2], kl = Math.sqrt(kx * kx + ky * ky + kz * kz) || 1;
    const longest = arm * (over ? 0.965 : 0.94), shortest = arm * 0.42;
    let ax = 0, ay = 0, az = 0, hx = 0, hy = 0, hz = 0, h = 0;
    for (let k = 0.3; k <= 1.01; k += 0.175) { // from the racket's own direction towards a straight line from the shoulder
      ax = (kx / kl) * (1 - k) + (dx / d) * k; ay = (ky / kl) * (1 - k) + (dy / d) * k; az = (kz / kl) * (1 - k) + (dz / d) * k;
      const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      ax /= l; ay /= l; az /= l;
      hx = dx - ax * L; hy = dy - ay * L; hz = dz - az * L;
      h = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1e-6;
      if (h <= longest) break;
    }
    const want = clamp(h, shortest, longest), missing = h - want;
    let mx = (hx / h) * missing, my = (hy / h) * missing, mz = (hz / h) * missing;
    const flat = hypot(mx, mz), most = 0.95 * s;
    if (flat > most) { mx *= most / flat; mz *= most / flat; }
    my = clamp(my, -0.42 * s, 0.6 * s);
    e.shift[0] = mx; e.shift[1] = my + spring; e.shift[2] = mz;
    e.off[0] = (hx - mx) - c[CH.hand] * arm; e.off[1] = (hy - my) - c[CH.hand + 1] * arm; e.off[2] = (hz - mz) - c[CH.hand + 2] * arm;
    e.axis[0] = ax - kx / kl; e.axis[1] = ay - ky / kl; e.axis[2] = az - kz / kl;
    e.goal[0] = x - ax * L; e.goal[1] = y + e.y - ay * L; e.goal[2] = z - az * L;
    // The racket foot goes out, except when the shuttle is far round on the other side overhead
    e.lungeFoot = e.gear === 'bat' || (over && mx < -0.1 && -mx > Math.abs(mz)) ? 1 : 0; // a batter steps with the front foot
  }

  hipHeight(s) { return this.leg ? this.stance.hip : this.stand - (0.012 + s[CH.crouch] * 0.25) * this.size.s + s[CH.lift] * this.size.s; }

  // Hips (already placed) up to the neck
  spine(s, p, q) {
    const rest = this.size.bind, turn = s[CH.turn] + s[CH.hip];
    lean(q, B.hips, s[CH.fwd] * 0.45, s[CH.side] * 0.4, turn);
    lean(q, B.chest, s[CH.fwd] * 1.15, s[CH.side] * 1.1, turn + s[CH.chest]);
    between(q, B.waist, B.hips, B.chest, 0.5);
    hang(p, q, B.waist, B.hips, B.hips, rest);
    hang(p, q, B.chest, B.waist, B.waist, rest);
    hang(p, q, B.neck, B.chest, B.chest, rest);
  }

  // The shoulder rises and comes forward a little with the arm. (tx, ty, tz) = where the hand is going.
  shoulder(i, p, q, tx, ty, tz) {
    const o = i * LEFT, clav = B.clavR + o, arm = B.armR + o, rest = this.size.bind, side = i ? -1 : 1, c = B.chest * 4;
    hang(p, q, clav, B.chest, B.chest, rest);
    q[clav * 4] = q[c]; q[clav * 4 + 1] = q[c + 1]; q[clav * 4 + 2] = q[c + 2]; q[clav * 4 + 3] = q[c + 3];
    hang(p, q, arm, clav, clav, rest);
    const a = arm * 3, up = clamp((ty - p[a + 1]) / this.arm, -1, 1);
    // forward, as the chest sees it
    const cx = q[c], cy = q[c + 1], cz = q[c + 2], cw = q[c + 3];
    const fx = -2 * (cx * cz + cw * cy), fz = -(1 - 2 * (cx * cx + cy * cy));
    const reachF = clamp(((tx - p[a]) * fx + (tz - p[a + 2]) * fz) / this.arm, -0.6, 1);
    euler(scratchQ, B.gear, side * reachF * 0.26, 0, side * clamp(up * 0.42 - 0.02, -0.12, 0.42));
    multiply(q, clav, q, B.chest, scratchQ, B.gear);
    hang(p, q, arm, clav, clav, rest);
  }

  // ---------------------------------------------------------------- feet

  // Where a foot wants to be, in the world
  homeOf(i, s) {
    const side = i ? -1 : 1, k = this.size.s, run = ease((this.pace - 1.6) / 2);
    // Turning into a sideways run looks more natural than sliding along
    const turn = s[CH.turn] - run * clamp(this.go * 0.22, -0.65, 0.65) * (this.ahead < -0.4 ? 1.1 : 0.75);
    const w = this.size.hx * s[CH.width] * (1 - 0.35 * run) * (1 + (this.hopping < 1 ? 0.45 : 0)), f = -(i ? s[CH.stepL] : s[CH.stepR]) * k;
    const c = Math.cos(turn), n = Math.sin(turn);
    let x = side * w * c + f * n + s[CH.sway] * 0.3, z = -side * w * n + f * c;
    if (i === this.lungeFoot) { x += this.lunge[0] * 1.45; z += this.lunge[1] * 1.45; }
    this.home[0] = this.x + this.m * x * this.cos + z * this.sin;
    this.home[1] = this.z - this.m * x * this.sin + z * this.cos;
    this.home[2] = this.yaw + this.m * (turn - side * 0.2 * (1 - run));
  }

  step(i, dt, jump, s) {
    if (this.leg) { this.realFoot(i, dt, jump); return; }
    const f = this.feet[i], other = this.feet[1 - i], k = this.size.s, h = this.home;
    this.homeOf(i, s);
    if (jump > 0.03 * k) { // in the air: legs trail behind the body
      if (!f.air) { f.air = true; f.u = 1; }
      const n = near(16, dt), back = (i ? 0.05 : 0.24) * Math.min(1, jump * 3) * k;
      f.x += (h[0] + this.sin * back - f.x) * n;
      f.z += (h[1] + this.cos * back - f.z) * n;
      f.yaw += angle(h[2] - f.yaw) * n;
      f.up = jump + (i ? 0.03 : 0.16) * Math.min(1, jump * 3) * k;
      f.pitch += ((i ? 0.7 : 1.1) - f.pitch) * n;
      return;
    }
    if (f.air) { f.air = false; f.up = 0; f.u = 1; }
    const pace = this.pace, fast = ease((pace - 3) / 3); // a real run: longer strides, heels higher
    if (f.u < 1) {
      f.u = Math.min(1, f.u + dt / f.dur);
      const u = f.u, go = u * u * (3 - 2 * u), lead = f.dur * (1 - u) + (pace > 0.4 ? Math.min(f.dur * 0.62, (0.34 * k) / pace) : 0); // land a little ahead of the body
      f.tx = h[0] + this.vx * lead; f.tz = h[1] + this.vz * lead; f.tyaw = h[2];
      f.x = f.fx + (f.tx - f.fx) * go;
      f.z = f.fz + (f.tz - f.fz) * go;
      f.yaw = f.fyaw + angle(f.tyaw - f.fyaw) * go;
      f.up = Math.sin(Math.PI * Math.min(1, u * 1.04)) * f.high;
      f.pitch = u < 0.55 ? (0.75 + fast * 0.55) * Math.sin((u / 0.55) * Math.PI) * Math.min(1, 0.35 + pace * 0.3) : -0.3 * Math.sin(((u - 0.55) / 0.45) * Math.PI) * Math.min(1, pace * 0.4);
      if (u >= 1) f.up = f.pitch = 0;
      return;
    }
    let dx = h[0] + this.vx * 0.05 - f.x, dz = h[1] + this.vz * 0.05 - f.z;
    if (pace > 0.5) { // a foot that is still ahead of the body has time
      const along = (dx * this.vx + dz * this.vz) / (pace * pace);
      if (along < 0) { dx -= along * this.vx; dz -= along * this.vz; }
    }
    const miss = hypot(dx, dz), spin = Math.abs(angle(h[2] - f.yaw));
    const lunging = i === this.lungeFoot && Math.abs(this.lunge[0]) + Math.abs(this.lunge[1]) > 0.1;
    const free = other.u >= 1 || (pace > 1.9 && other.u > 0.55) || (lunging && other.u > 0.3);
    if (!free || (miss < (0.09 + Math.min(0.24, pace * 0.065) + fast * 0.36) * k && spin < 0.42)) return;
    // Side-steps start with the foot on that side, so the feet never cross
    const mine = dx * this.cos * this.m - dz * this.sin * this.m, out = (i ? -1 : 1) * mine;
    if (other.u >= 1 && pace > 0.3 && Math.abs(this.go) > Math.abs(this.ahead) && out < -0.02 && this.gap(1 - i, s) > miss * 0.75) return;
    f.u = 0;
    f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw;
    f.dur = clamp(0.29 - pace * 0.03, 0.17, 0.29) + fast * 0.09;
    if (lunging && !this.hit) f.dur = clamp(this.at - this.now, 0.06, 0.24);
    f.high = (0.035 + Math.min(0.09, pace * 0.024) + Math.min(0.05, miss * 0.08) + fast * 0.14) * k;
  }

  gap(i, s) {
    const x = this.home[0], z = this.home[1], y = this.home[2], f = this.feet[i];
    this.homeOf(i, s);
    const d = hypot(this.home[0] - f.x, this.home[1] - f.z);
    this.home[0] = x; this.home[1] = z; this.home[2] = y;
    return d;
  }

  bodyAndLegs(dt, s, out) {
    const { p, q, size, feet, shift } = this, k = size.s, rest = size.bind;
    const long = (size.thigh + size.shin) * 0.997;
    if (this.hopping < 1) this.hopping = Math.min(1, this.hopping + dt / 0.34);
    const hop = Math.sin(Math.PI * Math.min(1, this.hopping * 1.15)) * (this.hopping < 0.87 ? 0.07 : 0) * k;
    // Reaching up: first onto the toes, then a jump that is highest at the hit
    let rise = 0, leap = 0;
    if (out > 0 && shift[1] > 0) {
      rise = Math.min(shift[1], 0.07 * k) * out;
      const high = shift[1] - Math.min(shift[1], 0.07 * k), t = this.t;
      if (high > 0.015) leap = high * Math.max(0, 1 - (t < 0 ? (t / Math.max(0.016, Math.min(0.3, this.at - this.start))) ** 2 : (t / 0.3) ** 2));
    } else if (out > 0) rise = shift[1] * out;
    const jump = this.y + leap + hop + Math.max(0, s[CH.hop]) * k;
    for (let i = 0; i < 2; i++) this.step(i, dt, jump, s);

    // Landing: the knees give way and come back
    const fall = this.wasJump > 0.03 && jump <= 0.03 ? Math.min(2.6, (this.wasJump - jump) / Math.max(0.004, dt)) : 0;
    this.wasJump = jump;
    if (this.leg) this.landV = 0; // real knees give way by themselves
    else if (fall) this.landV = Math.max(this.landV, 0.55 + fall * 0.45);
    for (let n = Math.ceil(dt / 0.02), d = dt / n; n > 0; n--) { // small steps, or slow pictures would blow the spring up
      this.landV += (-this.land * 260 - this.landV * 24) * d;
      this.land = Math.max(0, this.land + this.landV * d);
    }

    // The ready bounce lives in the knees, very small. It stops when the feet have work to do.
    const still = 1 - ease((this.pace - 0.5) / 1.2), beat = Math.sin(this.now * 11.5 * this.speed + this.seed * 20);
    const bounce = beat * 0.006 * s[CH.heel] * still * (1 - out) * k;
    const stepping = Math.sin(Math.PI * feet[0].u) + Math.sin(Math.PI * feet[1].u);
    const want = this.hipHeight(s) - Math.min(0.2, this.land) * k + bounce + stepping * Math.min(0.03, this.pace * 0.009) * k;
    const hx = s[CH.sway] + shift[0] * out, hz = s[CH.sway + 1] + shift[2] * out;

    for (let i = 0; i < 2; i++) {
      const f = feet[i];
      const dx = f.x - this.x, dz = f.z - this.z;
      f.lx = this.m * (dx * this.cos - dz * this.sin);
      f.lz = dx * this.sin + dz * this.cos;
      f.lyaw = angle(f.yaw - this.yaw) * this.m;
    }
    p[0] = hx; p[1] = want + rise; p[2] = hz;
    this.spine(s, p, q);
    // Legs can't be longer than they are: a wide lunge brings the hips down
    let low = want + rise;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], hip = (B.thighR + i * LEFT) * 3;
      if (f.air || f.u < 1) continue;
      hang(p, q, B.thighR + i * LEFT, B.hips, B.hips, rest);
      const flat = Math.min(long * 0.97, hypot(f.lx - p[hip], f.lz - p[hip + 2]) - 0.09 * k);
      low = Math.min(low, p[1] - p[hip + 1] + size.ankle + 0.1 * k + Math.sqrt(long * long - Math.max(0, flat) ** 2));
    }
    if (!(this.hipY > 0)) this.hipY = low;
    this.hipY += (low - this.hipY) * near(this.leg ? 8 + 32 * ease(this.legFor / 0.3) : out > 0.02 ? 30 : 20, dt); // real legs that have just come into the picture may be somewhere else
    p[1] = this.hipY + jump;
    this.jump = jump;
    this.spine(s, p, q);
    this.shoulders(s, p, q);
    if (out > 0.999 || (this.move && this.pointed && Math.abs(this.t) < 0.03)) this.stretch(p, q);
    this.legs(s, p, q);
  }

  // Aims both shoulders at where their hands are going, and leaves those places in hands
  shoulders(s, p, q) {
    const a = this.arm;
    for (let i = 0; i < 2; i++) {
      const c = i ? CH.off : CH.hand, b = (B.armR + i * LEFT) * 3;
      hang(p, q, B.clavR + i * LEFT, B.chest, B.chest, this.size.bind);
      const cx = p[(B.clavR + i * LEFT) * 3] + (i ? -1 : 1) * 0.14 * this.size.s, cy = p[(B.clavR + i * LEFT) * 3 + 1], cz = p[(B.clavR + i * LEFT) * 3 + 2];
      if (!i && this.move && this.pointed && Math.abs(this.t) < 0.05) this.shoulder(0, p, q, this.goal[0], this.goal[1], this.goal[2]);
      else this.shoulder(i, p, q, cx + s[c] * a, cy + s[c + 1] * a, cz + s[c + 2] * a);
      hands[i * 3] = p[b] + s[c] * a; hands[i * 3 + 1] = p[b + 1] + s[c + 1] * a; hands[i * 3 + 2] = p[b + 2] + s[c + 2] * a;
    }
  }

  // At the hit itself, whatever is still missing is made up by the whole body, so the strings always meet the shuttle
  stretch(p, q) {
    const t = Math.abs(this.t), w = 1 - ease(t / 0.03), b = B.armR * 3, g = this.goal;
    if (w <= 0) return;
    const dx = g[0] - p[b], dy = g[1] - p[b + 1], dz = g[2] - p[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), long = this.arm * 0.999;
    if (d <= long) return;
    const f = (Math.min(d - long, 0.3) / d) * w;
    for (let i = 0; i < BONES; i++) { p[i * 3] += dx * f; p[i * 3 + 1] += dy * f; p[i * 3 + 2] += dz * f; }
  }

  legs(s, p, q) {
    const { size, feet } = this, k = size.s, rest = size.bind, long = (size.thigh + size.shin) * 0.997, ball = size.ball, high = size.ankle - 0.022 * k;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], o = i * LEFT, side = i ? -1 : 1, hip = (B.thighR + o) * 3;
      hang(p, q, B.thighR + o, B.hips, B.hips, rest);
      const lift = Math.max(0, i ? s[CH.kneeL] : s[CH.kneeR]) * k;
      const nx = -Math.sin(f.lyaw), nz = -Math.cos(f.lyaw); // where the toes point
      let pitch = f.pitch, ax = f.lx, ay = size.ankle + f.up, az = f.lz;
      if (!f.air && f.u >= 1 && !this.leg) { // a real foot brings its own pitch
        pitch = s[CH.heel] * 0.22 + lift * 4;
        ay += lift;
      }
      // Too far away for the leg: the heel comes up first
      for (let n = 0; n < 3; n++) {
        if (pitch > 0) {
          const c = Math.cos(pitch), z = Math.sin(pitch), back = ball * c - high * z;
          ax = f.lx + nx * (ball - back); az = f.lz + nz * (ball - back); ay = f.up + lift + 0.022 * k + high * c + ball * z;
        }
        const dx = ax - p[hip], dy = ay - p[hip + 1], dz = az - p[hip + 2], miss = Math.sqrt(dx * dx + dy * dy + dz * dz) - long;
        if (miss <= 0 || pitch < 0) break;
        pitch = Math.min(1.25, pitch + miss / (0.11 * k));
      }
      const spread = side * 0.18;
      reach(p, q, B.thighR + o, B.kneeR + o, B.shinR + o, ax, ay, az, size.thigh, size.shin, nx - nz * spread, 0.05, nz + nx * spread, -1);
      const fx = v[0], fy = v[1], fz = v[2], b = (B.footR + o) * 3;
      aim(p, q, B.shinR + o, B.kneeR + o, B.thighR + o, fx, fy, fz, hinge[0], hinge[1], hinge[2]);
      p[b] = fx; p[b + 1] = fy; p[b + 2] = fz;
      euler(q, B.footR + o, f.lyaw, -pitch, 0);
      hang(p, q, B.toeR + o, B.footR + o, B.footR + o, rest);
      euler(q, B.toeR + o, f.lyaw, f.air ? -pitch * 0.9 : f.u < 1 ? -pitch * 0.55 : 0, 0);
    }
  }

  // ---------------------------------------------------------------- arms, racket and head

  armsAndHead(dt, s, out) {
    const { p, q, size } = this, lower = size.fore + size.grip;
    let ax = s[CH.axis], ay = s[CH.axis + 1], az = s[CH.axis + 2], l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    ax /= l; ay /= l; az /= l;
    if (this.move && this.pointed) { // bend the hand-made path so that it goes through the real point
      const t = this.t, w = t < 0 ? ease(1 + t / Math.min(0.2, Math.max(0.03, this.at - this.start))) : 1 - ease(t / 0.17);
      if (w > 0) {
        hands[0] += this.off[0] * w; hands[1] += this.off[1] * w; hands[2] += this.off[2] * w;
        ax += this.axis[0] * w; ay += this.axis[1] * w; az += this.axis[2] * w;
        const n = 1 - ease(Math.abs(t) / 0.04);
        for (let c = 0; c < 3; c++) hands[c] += (this.goal[c] - hands[c]) * n;
        l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
        ax /= l; ay /= l; az /= l;
      }
    }
    const fx = s[CH.face], fy = s[CH.face + 1], fz = s[CH.face + 2], both = s[CH.both];
    for (let i = 0; i < 2; i++) {
      const o = i * LEFT, e = i ? CH.offElbow : CH.elbow, H = (B.handR + o) * 3, E = (B.elbowR + o) * 3;
      let tx = hands[i * 3], ty = hands[i * 3 + 1], tz = hands[i * 3 + 2];
      if (i && both > 0) {
        const g = B.gear * 3;
        tx += (p[g] - ax * BAT.second - tx) * both; ty += (p[g + 1] - ay * BAT.second - ty) * both; tz += (p[g + 2] - az * BAT.second - tz) * both;
      }
      reach(p, q, B.armR + o, B.elbowR + o, B.foreR + o, tx, ty, tz, size.upper, lower, s[e], s[e + 1], s[e + 2], 1);
      const gx = v[0], gy = v[1], gz = v[2]; // the middle of the fist
      let dx = gx - p[E], dy = gy - p[E + 1], dz = gz - p[E + 2];
      l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const grips = !i ? (this.sweet ? 1 : 0) : both, ux = hinge[0], uy = hinge[1], uz = hinge[2];
      // A gripping hand turns part of the way towards the racket, and its palm goes with the strings
      if (grips > 0) { dx += ax * 0.42 * grips; dy += ay * 0.42 * grips; dz += az * 0.42 * grips; l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l; }
      p[H] = gx - dx * size.grip; p[H + 1] = gy - dy * size.grip; p[H + 2] = gz - dz * size.grip;
      let rx = ux, ry = uy, rz = uz;
      if (grips > 0.5) { // x of the hand = its y axis crossed with the palm's direction
        rx = -(dy * -fz - dz * -fy); ry = -(dz * -fx - dx * -fz); rz = -(dx * -fy - dy * -fx);
        l = Math.sqrt(rx * rx + ry * ry + rz * rz);
        if (l > 0.15) { rx = rx / l + ux * 0.25; ry = ry / l + uy * 0.25; rz = rz / l + uz * 0.25; } else { rx = ux; ry = uy; rz = uz; }
      }
      // The forearm takes on part of the hand's twist, so the wrist never wrings
      const agree = rx * ux + ry * uy + rz * uz, share = agree > -0.2 ? 0.8 : 0.25;
      aim(p, q, B.foreR + o, B.elbowR + o, B.armR + o, p[H], p[H + 1], p[H + 2], ux + rx * share, uy + ry * share, uz + rz * share);
      frame(q, B.handR + o, -dx, -dy, -dz, rx, ry, rz);
      if (!i) {
        const g = B.gear * 3;
        p[g] = gx; p[g + 1] = gy; p[g + 2] = gz;
        // The strings look along face: z of the racket is the other way
        frame(q, B.gear, ax, ay, az, ay * -fz - az * -fy, az * -fx - ax * -fz, ax * -fy - ay * -fx);
      }
    }
    this.headAndHair(dt, s);
  }

  headAndHair(dt, s) {
    const { p, q, size } = this, n = B.neck * 3, rest = size.bind;
    let yaw = 0, pitch = -0.04;
    if (this.looking) {
      this.toLocal(this.target[0], this.target[2]);
      const dx = spot[0] - p[n], dy = this.target[1] - p[n + 1] - 0.155 * size.s, dz = spot[2] - p[n + 2];
      yaw = Math.atan2(-dx, -dz);
      if (Math.abs(yaw) > 2.4) yaw = this.headYaw; // right behind: don't whip the head round
      pitch = Math.atan2(dy, hypot(dx, dz));
    }
    const chest = s[CH.turn] + s[CH.hip] + s[CH.chest], k = near(11, dt);
    this.headYaw += (yaw - this.headYaw) * k;
    this.headPitch += (clamp(pitch, -0.6, 0.75) - this.headPitch) * k;
    const w = s[CH.look], side = clamp(this.headYaw - chest, -1.15, 1.15);
    euler(q, B.head, chest + side * w + s[CH.headTurn], this.headPitch * w - s[CH.nod] - s[CH.fwd] * 0.25 * (1 - w), -s[CH.tilt] - s[CH.side] * 0.35);
    between(q, B.neck, B.chest, B.head, 0.5);
    hang(p, q, B.head, B.neck, B.neck, rest);
    hang(p, q, B.hair, B.head, B.head, rest);

    // Hair lags behind the head and swings back
    const h = B.head * 3, a = this.hair, o = this.oldHead;
    const wx = this.x + this.m * p[h] * this.cos + p[h + 2] * this.sin, wz = this.z - this.m * p[h] * this.sin + p[h + 2] * this.cos, wy = p[h + 1];
    if (dt > 0) {
      const ix = clamp((wx - o[0]) / dt, -6, 6), iy = clamp((wy - o[1]) / dt, -5, 5), iz = clamp((wz - o[2]) / dt, -6, 6);
      const go = this.m * (ix * this.cos - iz * this.sin), back = ix * this.sin + iz * this.cos;
      const step = Math.min(dt, 0.033);
      a[1] += ((clamp(back * 0.16 + iy * 0.2, -0.75, 0.9) * -1 - a[0]) * 150 - a[1] * 11) * step;
      a[0] = clamp(a[0] + a[1] * step, -1.1, 0.35);
      a[3] += ((clamp(go * 0.16, -0.7, 0.7) - a[2]) * 150 - a[3] * 11) * step;
      a[2] = clamp(a[2] + a[3] * step, -0.8, 0.8);
    }
    o[0] = wx; o[1] = wy; o[2] = wz;
    euler(scratchQ, B.gear, 0, a[0] - this.headPitch * w * 0.6, a[2] * -1);
    multiply(q, B.hair, q, B.head, scratchQ, B.gear);
  }

  // ---------------------------------------------------------------- to the graphics chip

  finish(dt) {
    const { p, q, m, rig } = this, rest = this.size.bind, out = rig.boneMatrices;
    this.sin = Math.sin(this.yaw);
    this.cos = Math.cos(this.yaw);
    for (let bone = 0; bone < BONES; bone++) {
      // In the mirror, right and left limbs change places
      const from = m > 0 || bone < B.clavR || bone > B.toeL ? bone : (bone - B.clavR) % 10 < LEFT ? bone + LEFT : bone - LEFT;
      const i = bone * 16, j = from * 4, k = from * 3, r = bone * 3;
      const x = q[j], y = q[j + 1] * m, z = q[j + 2] * m, w = q[j + 3];
      const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
      const a = 1 - yy - zz, b = xy + wz, c = xz - wy, d = xy - wz, e = 1 - xx - zz, f = yz + wx, g = xz + wy, h = yz - wx, n = 1 - xx - yy;
      const bx = rest[r], by = rest[r + 1], bz = rest[r + 2];
      out[i] = a; out[i + 1] = b; out[i + 2] = c;
      out[i + 4] = d; out[i + 5] = e; out[i + 6] = f;
      out[i + 8] = g; out[i + 9] = h; out[i + 10] = n;
      out[i + 12] = p[k] * m - (a * bx + d * by + g * bz);
      out[i + 13] = p[k + 1] - (b * bx + e * by + h * bz);
      out[i + 14] = p[k + 2] - (c * bx + f * by + n * bz);
      out[i + 15] = 1;
    }
    rig.fresh = true;
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;
    this.uniforms.uFace.value = -2 + Math.min(FACES - 1, this.face) * 0.25;

    // Racket: its place and directions in the world
    const u = this.glow.material.uniforms, g = B.gear * 16, sn = this.sin, cs = this.cos, L = this.sweet;
    const ax = out[g + 4], ay = out[g + 5], az = out[g + 6], sx = out[g], sy = out[g + 1], sz = out[g + 2];
    const px = p[B.gear * 3] * m + ax * L, py = p[B.gear * 3 + 1] + ay * L, pz = p[B.gear * 3 + 2] + az * L;
    this.tipNow.set(this.x + px * cs + pz * sn, py, this.z - px * sn + pz * cs);
    u.uTip.value.copy(this.tipNow);
    u.uAxis.value.set(ax * cs + az * sn, ay, az * cs - ax * sn);
    u.uSide.value.set(sx * cs + sz * sn, sy, sz * cs - sx * sn);
    u.uFlash.value = this.flash;
    if (dt > 0) this.swoosh(dt, u);
    this.shadows(u.uBlob.value);
  }

  // The bright ribbon behind a fast racket. Point 0 is the newest. Three points per frame, bent round the shoulder:
  // a straight line between two frames would cut the corner of the arc.
  swoosh(dt, u) {
    const tip = this.tipNow, axis = u.uAxis.value, half = this.gear === 'bat' ? 0.24 : RACKET.b, o = this.ribbonOld, rib = this.ribbon, S = B.armR * 3, p = this.p;
    const ax = tip.x - axis.x * half * 0.7, ay = tip.y - axis.y * half * 0.7, az = tip.z - axis.z * half * 0.7;
    const bx = tip.x + axis.x * half, by = tip.y + axis.y * half, bz = tip.z + axis.z * half;
    const cx = this.x + this.m * p[S] * this.cos + p[S + 2] * this.sin, cy = p[S + 1], cz = this.z - this.m * p[S] * this.sin + p[S + 2] * this.cos;
    const moved = this.fresh ? 0 : hypot(bx - o[3], by - o[4], bz - o[5]);
    const power = this.sweet && moved < 2.5 ? ease((moved / dt - 7) / 14) : 0;
    rib.copyWithin(24, 0);
    for (let i = 0; i < 3; i++) {
      const f = this.fresh ? 1 : 1 - i / 3, k = i * 8;
      arc(rib, k, o[0], o[1], o[2], ax, ay, az, cx, cy, cz, f);
      arc(rib, k + 3, o[3], o[4], o[5], bx, by, bz, cx, cy, cz, f);
      rib[k + 6] = this.now - dt * (1 - f);
      rib[k + 7] = power;
    }
    o[0] = ax; o[1] = ay; o[2] = az; o[3] = bx; o[4] = by; o[5] = bz;
    this.fresh = false;
    for (let i = 0; i < TRAIL; i++) {
      const k = i * 8, age = this.now - rib[k + 6];
      u.uTrail.value[i].set(rib[k], rib[k + 1], rib[k + 2], clamp(1 - age / 0.14, 0, 1) * rib[k + 7]);
      u.uEdge.value[i].set(rib[k + 3], rib[k + 4], rib[k + 5]);
    }
  }

  clearSwoosh() { this.ribbon.fill(0); this.fresh = true; }

  // Soft spots on the floor: under the body, and under each foot
  shadows(blobs) {
    const { p } = this, k = this.size.s;
    this.blob(blobs[0], p[0] * 0.8, p[1] - this.stand * 0.9, p[2] * 0.8, 0.52 * k, 0.5);
    for (let i = 0; i < 2; i++) {
      const f = (B.footR + i * LEFT) * 3, t = (B.toeR + i * LEFT) * 3;
      this.blob(blobs[i + 1], (p[f] + p[t]) / 2, p[t + 1] - 0.022, (p[f + 2] + p[t + 2]) / 2, 0.21 * k, 0.62);
    }
  }

  // Higher up, a shadow is wider and weaker. With real shadows (High) it is only a hint.
  blob(out, x, y, z, r, dark) {
    const f = 1 / (1 + Math.max(0, y) * 2.2), m = this.m;
    out.set(this.x + m * x * this.cos + z * this.sin, this.z - m * x * this.sin + z * this.cos, r * (1.15 - 0.15 * f), dark * f * (this.detail > 1 ? 0.6 : 1));
  }

  // ---------------------------------------------------------------- replay

  save(a, o) {
    a[o] = this.x; a[o + 1] = this.z; a[o + 2] = Math.sin(this.yaw); a[o + 3] = Math.cos(this.yaw); a[o + 4] = this.face; a[o + 5] = this.flash; a[o + 6] = this.now; a[o + 7] = 0;
    o += 8;
    for (let i = 0; i < BONES * 3; i++) a[o + i] = this.p[i];
    o += BONES * 3;
    for (let i = 0; i < BONES * 4; i++) a[o + i] = this.q[i];
  }

  // Shows the pose between two saved ones: from a at ia (f = 0) to b at ib (f = 1)
  load(a, ia, b, ib, f) {
    const e = 1 - f, before = this.now;
    this.x = a[ia] * e + b[ib] * f;
    this.z = a[ia + 1] * e + b[ib + 1] * f;
    this.yaw = Math.atan2(a[ia + 2] * e + b[ib + 2] * f, a[ia + 3] * e + b[ib + 3] * f);
    this.face = f < 0.5 ? a[ia + 4] : b[ib + 4];
    this.flash = a[ia + 5] * e + b[ib + 5] * f;
    this.now = a[ia + 6] * e + b[ib + 6] * f;
    const { p, q } = this, P = ia + 8, R = ib + 8, n = BONES * 3;
    for (let i = 0; i < n; i++) p[i] = a[P + i] * e + b[R + i] * f;
    for (let i = 0; i < BONES; i++) {
      const j = P + n + i * 4, k = R + n + i * 4;
      const g = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3] < 0 ? -f : f;
      const x = a[j] * e + b[k] * g, y = a[j + 1] * e + b[k + 1] * g, z = a[j + 2] * e + b[k + 2] * g, w = a[j + 3] * e + b[k + 3] * g, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
      q[i * 4] = x * l; q[i * 4 + 1] = y * l; q[i * 4 + 2] = z * l; q[i * 4 + 3] = w * l;
    }
    const dt = this.now - before;
    if (dt < 0 || dt > 0.2) this.clearSwoosh();
    this.placed = false; // the feet start afresh when play goes on
    this.finish(dt > 0 && dt <= 0.2 ? dt : 0);
  }

  dispose() {
    this.root.removeFromParent();
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.map.dispose();
    this.rig.dispose();
    this.glow.material.dispose();
  }
}

