// The athletes' shapes: one skinned mesh per athlete, lofted ring by ring along the bones, and one small texture
// with the jersey, the number and the faces. Built once when an athlete is made, never during play.
// Everything is in metres, standing straight with the arms hanging down, facing -z, +x is the athlete's right.
// Grown-ups, 7.5 heads tall. The joints are where a real skeleton has them: nothing here may move them.
import { BufferGeometry, BufferAttribute, CanvasTexture, Color, SRGBColorSpace } from '../../lib/three/three.module.js';
import { FACE as LETTERS } from './look.js';

export const B = {
  hips: 0, waist: 1, chest: 2, neck: 3, head: 4, hair: 5,
  clavR: 6, armR: 7, elbowR: 8, foreR: 9, handR: 10, clavL: 11, armL: 12, elbowL: 13, foreL: 14, handL: 15,
  thighR: 16, kneeR: 17, shinR: 18, footR: 19, toeR: 20, thighL: 21, kneeL: 22, shinL: 23, footL: 24, toeL: 25, gear: 26,
};
export const BONES = 27;
export const LEFT = 5; // a left arm or leg bone is always 5 after the right one

// Calm team clothes. glow only colours the faint streak behind a fast racket. long = trousers, for cricket.
export const KITS = {
  blue: { main: '#2b5b9b', deep: '#16325a', accent: '#f4f6f8', trim: '#dfe6ee', shorts: '#1a2a47', glow: 0xa9c8ee },
  orange: { main: '#bd5a3a', deep: '#6f2f1d', accent: '#f6f2ec', trim: '#ecdccb', shorts: '#1b1d24', glow: 0xf0c09c },
  violet: { main: '#c9a24a', deep: '#234a3d', accent: '#14352a', trim: '#1c4a3a', shorts: '#143328', glow: 0xe8d8a8 }, // the rivals: gold and dark green
  lime: { main: '#3f7d4f', deep: '#1d4329', accent: '#f4f6f2', trim: '#dfe8dc', shorts: '#16271c', glow: 0xc4e0c4 },
  white: { main: '#e6eaee', deep: '#a9b4c0', accent: '#16305a', trim: '#16305a', shorts: '#16305a', glow: 0xe4ecf4 },
  dark: { main: '#2a313b', deep: '#171c23', accent: '#eef1f4', trim: '#c9d1da', shorts: '#14181e', glow: 0xd4dce4 },
  umpire: { main: '#e9e7e0', deep: '#c3c0b6', accent: '#1e242c', trim: '#1e242c', shorts: '#1b2027', trousers: '#1b2027', glow: 0xe8e6dc, point: true, long: true, plain: true },
  coach: { main: '#dfe4e8', deep: '#2c3540', accent: '#1d2834', trim: '#2c3540', shorts: '#1d2632', glow: 0xe4ecf4 },
};
// Trousers must never have the colour of skin: from the sofa that is a player without them
for (const [team, trousers] of [['blue', '#173a72'], ['orange', '#2b2e36'], ['violet', '#1c4a3a'], ['lime', '#1d4329']]) {
  const kit = KITS[team + 'Cricket'] = { ...KITS[team], long: true, trousers, shorts: trousers };
  // The wicketkeeper wears the team's colours with leg pads and big gloves. gear 'bat' brings its own pads and gloves.
  KITS[team + 'Keeper'] = KITS[team + 'CricketKeeper'] = { ...kit, pads: true, gloves: '#d9c27a' };
}
KITS.keeper = KITS.violetKeeper;

// s = size, head = size of the head for that body, the others widen or narrow parts. band = headband, woman = a woman's figure.
export const LOOKS = [
  { skin: '#cf9f84', hair: '#33231a', style: 'short', eyes: '#5d7386', s: 1.04, shoulder: 1, waist: 1, hip: 1, limb: 1, head: 1 },
  { skin: '#a07256', hair: '#1a1412', style: 'ponytail', eyes: '#3a2a20', s: 0.98, shoulder: 0.9, waist: 0.9, hip: 1.02, limb: 0.9, head: 1, skirt: true, woman: true },
  { skin: '#6d4c3a', hair: '#161110', style: 'curly', eyes: '#2a1c14', s: 1.05, shoulder: 1.03, waist: 0.98, hip: 0.98, limb: 1.02, head: 0.98 },
  { skin: '#d9b39b', hair: '#5a3423', style: 'bun', eyes: '#54705c', s: 0.98, shoulder: 0.9, waist: 0.9, hip: 1.02, limb: 0.91, head: 1, woman: true },
  { skin: '#b88a6c', hair: '#2a1c15', style: 'crop', eyes: '#3d2c1f', s: 1.03, shoulder: 1.02, waist: 0.97, hip: 0.98, limb: 1, head: 1, band: true },
  { skin: '#8a614a', hair: '#17110f', style: 'bald', eyes: '#2f2018', s: 1.02, shoulder: 1.06, waist: 1.1, hip: 1.04, limb: 1.08, head: 1, beard: true },
  { skin: '#d6af99', hair: '#8f6c45', style: 'long', eyes: '#5b7a8c', s: 0.98, shoulder: 0.9, waist: 0.9, hip: 1.02, limb: 0.9, head: 1, woman: true, skirt: true, band: true },
  { skin: '#79543f', hair: '#181211', style: 'crop', eyes: '#2a1c14', s: 0.99, shoulder: 1, waist: 0.96, hip: 0.98, limb: 0.97, head: 1 },
];

const CHIN = 1.5; // height of the chin
// Joint places and lengths for one look. The movement code uses the same numbers.
export function measure(look) {
  const { s } = look, hs = s * look.head * 0.775; // the head's own unit of size: it is 0.3 of these high
  const p = new Float32Array(BONES * 3);
  const put = (bone, x, y, z) => { p[bone * 3] = x; p[bone * 3 + 1] = y; p[bone * 3 + 2] = z; };
  put(B.hips, 0, 0.95 * s, 0);
  put(B.waist, 0, 1.07 * s, 0);
  put(B.chest, 0, 1.2 * s, 0);
  put(B.neck, 0, 1.43 * s, 0.012 * s);
  put(B.head, 0, (CHIN + 0.03) * s, 0.012 * s);
  put(B.hair, 0, CHIN * s + 0.225 * hs, 0.12 * hs);
  const sx = 0.188 * s * look.shoulder, hx = 0.09 * s * look.hip;
  for (const m of [1, -1]) {
    const o = m > 0 ? 0 : LEFT;
    put(B.clavR + o, m * 0.05 * s, 1.36 * s, 0.004 * s);
    put(B.armR + o, m * sx, 1.35 * s, 0.006 * s);
    put(B.elbowR + o, m * sx, 1.085 * s, 0.006 * s);
    put(B.foreR + o, m * sx, 1.085 * s, 0.006 * s);
    put(B.handR + o, m * sx, 0.84 * s, 0.006 * s);
    put(B.thighR + o, m * hx, 0.905 * s, 0);
    put(B.kneeR + o, m * hx, 0.49 * s, 0);
    put(B.shinR + o, m * hx, 0.49 * s, 0);
    put(B.footR + o, m * hx, 0.085 * s, 0);
    put(B.toeR + o, m * hx, 0.022 * s, -0.125 * s);
  }
  return { bind: p, s, hs, wide: 0.8 * hs, upper: 0.265 * s, fore: 0.245 * s, grip: 0.075 * s, thigh: 0.415 * s, shin: 0.405 * s, ankle: 0.085 * s, ball: 0.125 * s, sx, hx };
}

export const RACKET = { sweet: 0.53, a: 0.12, b: 0.15 }; // grip to the middle of the strings, and the head's half sizes
export const BAT = { sweet: 0.47, second: 0.115 };        // grip to the sweet spot, and from the lower hand up to the upper hand

// How finely a body is cut. detail 0.7 = far away, 1 = a TV, 1.5 = a laptop's near player, 2 = High.
// The numbers are points round a ring. twice = an extra ring between two, fine = keeps the rings marked "fine".
const CUTS = {
  far: { torso: 10, head: 8, hair: 8, rows: 5, arm: 6, leg: 7, hand: 5, thumb: 3, frame: 14, tube: 3, twice: 1, fine: false, fingers: false },
  tv: { torso: 14, head: 12, hair: 12, rows: 7, arm: 8, leg: 9, hand: 6, thumb: 4, frame: 20, tube: 3, twice: 1, fine: false, fingers: false },
  near: { torso: 20, head: 16, hair: 18, rows: 9, arm: 12, leg: 14, hand: 8, thumb: 6, frame: 28, tube: 4, twice: 1, fine: true, fingers: true },
  high: { torso: 26, head: 24, hair: 26, rows: 13, arm: 16, leg: 18, hand: 12, thumb: 8, frame: 40, tube: 6, twice: 2, fine: true, fingers: true },
};
const cutOf = (detail) => (detail >= 2 ? CUTS.high : detail > 1 ? CUTS.near : detail < 1 ? CUTS.far : CUTS.tv);

// What a surface is made of, kept in the 4th colour number and read by the material: how it shines, and how soft its shade is
export const CLOTH = 1, SKIN = 0.75, HAIR = 0.5, SHINY = 0.25;

// Texture places in a 512 square: x, y, w, h
const CELL = { back: [0, 0, 256, 256], front: [256, 0, 256, 256], face: [0, 256, 128, 128], white: [448, 448, 64, 64] };
export const FACES = 4; // calm, effort, sad, eyes shut: four squares next to each other
const at = (cell, u, v) => [(cell[0] + u * cell[2]) / 512, 1 - (cell[1] + (1 - v) * cell[3]) / 512];
const WHITE = at(CELL.white, 0.5, 0.5);

const rgb = (hex) => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const mixed = (a, b, f) => { const c = new Color(a).lerp(new Color(b), f); return '#' + c.getHexString(); };
const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const f = clamp((v - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };
const bell = (v, mid, wide) => Math.exp(-(((v - mid) / wide) ** 2)); // 1 at mid, fading to both sides

// Collects faces, then welds equal corners and works out smooth normals per part.
class Shape {
  constructor() { this.corners = []; this.part = 0; }

  tri(a, b, c, group) {
    const p = a.p, q = b.p, r = c.p;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (Math.hypot(...n) < 1e-9) return;
    for (const v of [a, b, c]) this.corners.push({ ...v, n, key: `${group}|${v.p.map((x) => Math.round(x * 2e4)).join()}` });
  }

  build() {
    const sums = new Map();
    for (const c of this.corners) {
      const s = sums.get(c.key) || [0, 0, 0];
      for (let i = 0; i < 3; i++) s[i] += c.n[i];
      sums.set(c.key, s);
    }
    const seen = new Map(), idx = [], pos = [], nor = [], col = [], uv = [], bone = [], weight = [];
    for (const c of this.corners) {
      const key = `${c.key}|${c.c.map((x) => Math.round(x * 500)).join()}|${c.uv.map((x) => Math.round(x * 4096)).join()}`;
      let i = seen.get(key);
      if (i === undefined) {
        i = pos.length / 3;
        seen.set(key, i);
        const n = sums.get(c.key), l = Math.hypot(...n) || 1;
        pos.push(...c.p);
        nor.push(n[0] / l, n[1] / l, n[2] / l);
        col.push(...c.c);
        uv.push(...c.uv);
        const w = c.w.filter((x) => x[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4);
        const total = w.reduce((s, x) => s + x[1], 0);
        for (let k = 0; k < 4; k++) { bone.push(w[k] ? w[k][0] : 0); weight.push(w[k] ? w[k][1] / total : 0); }
      }
      idx.push(i);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4)); // the 4th number says what it is made of
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bone), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(weight), 4));
    g.setIndex(idx);
    return g;
  }
}

// Points round a ring. pow 2 = ellipse, higher = boxier.
const oval = (segs, pow = 2, spin = 0) => (rx, rz) => Array.from({ length: segs }, (_, j) => {
  const a = ((j + spin) / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 2 / pow;
  return [Math.sign(c) * Math.abs(c) ** k * rx, Math.sign(s) * Math.abs(s) ** k * rz];
});

// High gets extra rings between the given ones, on a curve that never overshoots. A "hard" ring keeps a sharp edge.
// TV gets none, and also drops the rings marked "fine".
function refine(rings, cut) {
  if (cut.twice < 2) return cut.fine ? rings : rings.filter((r) => !r.fine);
  const keys = ['x', 'y', 'z', 'rx', 'rz'], out = [], times = cut.twice;
  const val = (r, k) => r[k] || 0;
  const slope = (i, k) => {
    const a = rings[i - 1], b = rings[i], c = rings[i + 1];
    if (!a || !c || b.hard) return null;
    const d1 = val(b, k) - val(a, k), d2 = val(c, k) - val(b, k);
    return d1 * d2 <= 0 ? 0 : (2 * d1 * d2) / (d1 + d2);
  };
  rings.forEach((r, i) => {
    out.push(r);
    const n = rings[i + 1];
    if (!n || r.once) return;
    for (let t = 1; t < times; t++) {
      const f = t / times, mid = { c: r.c, of: r.of };
      for (const k of keys) {
        const d = val(n, k) - val(r, k), m0 = slope(i, k) ?? d, m1 = slope(i + 1, k) ?? d;
        const f2 = f * f, f3 = f2 * f;
        mid[k] = val(r, k) * (2 * f3 - 3 * f2 + 1) + m0 * (f3 - 2 * f2 + f) + val(n, k) * (3 * f2 - 2 * f3) + m1 * (f3 - f2);
      }
      out.push(mid);
    }
  });
  return out;
}

// Joins rings into a skin. Each ring: { x, y, z, rx, rz, c: colour and of: material of the band after it, hard, once }.
// o: outline(rx, rz, ring) gives the ring's points, place(u, v, ring) turns them into space, weight(p), tone(p),
// paint(mid, i, j, ring) may return { c, of, uv(p), skip } for one face, caps closes the ends.
function loft(shape, rings, o) {
  const part = ++shape.part;
  const place = o.place || ((u, v, r) => [(r.x || 0) + u, r.y, (r.z || 0) + v]);
  const grid = rings.map((r) => o.outline(r.rx, r.rz, r).map(([u, v], j) => {
    const p = place(u, v, r, j);
    return { p, w: o.weight(p), t: o.tone ? o.tone(p) : 1 };
  }));
  const segs = grid[0].length;
  // Which side is outside: found from the volume, so rings may run in any direction
  const c = [0, 1, 2].map((k) => grid.reduce((s, g) => s + g.reduce((q, x) => q + x.p[k], 0), 0) / (segs * grid.length));
  let volume = 0;
  for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j < segs; j++) {
    const [p, q, r] = [grid[i][j], grid[i + 1][j], grid[i + 1][(j + 1) % segs]].map((x) => x.p.map((n, k) => n - c[k]));
    volume += p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
  }
  let group = 0;
  const face = (list, i, j, ring) => {
    const mid = [0, 1, 2].map((k) => list.reduce((s, v) => s + v.p[k], 0) / list.length);
    const own = (o.paint && o.paint(mid, i, j, ring)) || {};
    if (own.skip) return;
    const tint = rgb(own.c || ring.c || o.c), of = own.of ?? ring.of ?? o.of ?? CLOTH;
    const pts = list.map((v) => ({ p: v.p, w: v.w, c: [tint[0] * v.t, tint[1] * v.t, tint[2] * v.t, of], uv: own.uv ? own.uv(v.p) : WHITE }));
    if (volume < 0) pts.reverse();
    const key = `${part}.${group}`;
    shape.tri(pts[0], pts[1], pts[2], key);
    if (pts[3]) shape.tri(pts[0], pts[2], pts[3], key);
  };
  for (let i = 0; i + 1 < grid.length; i++) {
    if (rings[i].hard) group++;
    for (let j = 0; j < segs; j++) {
      const k = (j + 1) % segs;
      face([grid[i][j], grid[i + 1][j], grid[i + 1][k], grid[i][k]], i, j, rings[i]);
    }
  }
  if (o.caps) {
    for (const i of [0, grid.length - 1]) {
      group++;
      const list = i ? [...grid[i]].reverse() : grid[i];
      for (let j = 1; j + 1 < segs; j++) face([list[0], list[j], list[j + 1]], i, j, rings[i]);
    }
  }
}

// ---------------------------------------------------------------- the head

// The head without hair: height above the chin, half widths, and how far back its middle is. For a head 0.3 high;
// all widths to the side are 0.8 of what stands here. The face is nearly upright, the skull goes far back above the neck.
const HEAD = [
  { y: -0.004, rx: 0.004, rz: 0.006, z: -0.062 }, { y: 0.004, rx: 0.044, rz: 0.042, z: -0.056 }, { y: 0.03, rx: 0.08, rz: 0.078, z: -0.032 },
  { y: 0.06, rx: 0.1, rz: 0.1, z: -0.016, fine: true }, { y: 0.1, rx: 0.114, rz: 0.117, z: -0.004 }, { y: 0.145, rx: 0.121, rz: 0.126, z: 0 }, { y: 0.2, rx: 0.121, rz: 0.128, z: 0.004 },
  { y: 0.25, rx: 0.1, rz: 0.109, z: 0.006 }, { y: 0.285, rx: 0.059, rz: 0.067, z: 0.008 }, { y: 0.298, rx: 0.004, rz: 0.004, z: 0.008 },
];
function headAt(y) {
  let k = 0;
  while (k < HEAD.length - 2 && HEAD[k + 1].y < y - 1e-6) k++;
  const a = HEAD[k], b = HEAD[k + 1], f = clamp((y - a.y) / (b.y - a.y), 0, 1);
  return { y, z: lerp(a.z, b.z, f), rx: lerp(a.rx, b.rx, f), rz: lerp(a.rz, b.rz, f) };
}
// Brow, eye sockets, cheekbones and chin, on bodies with enough points to show them. Units of the head.
const relief = (x, y, z) => {
  if (z > -0.03) return 0;
  const side = Math.abs(x);
  return 0.005 * bell(y, 0.174, 0.014) * (side < 0.085 ? 1 : 0) - 0.011 * bell(side, 0.05, 0.026) * bell(y, 0.148, 0.018) + 0.005 * bell(side, 0.076, 0.028) * bell(y, 0.112, 0.022)
    + 0.007 * bell(x, 0, 0.034) * bell(y, 0.014, 0.018) - 0.004 * bell(x, 0, 0.05) * bell(y, 0.044, 0.01) + 0.004 * bell(x, 0, 0.034) * bell(y, 0.068, 0.014);
};

function buildHead(shape, look, d, cut) {
  const h = d.hs, w = d.wide, base = CHIN * d.s, segs = cut.head, detailed = segs > 14;
  const weight = () => [[B.head, 1]];
  const jaw = (y) => (look.woman ? 1 - 0.09 * smooth(0.13, 0.03, y) : 1);
  const place = (u, v, r) => [u * w * jaw(r.y), base + r.y * h, ((r.z || 0) + v - (detailed ? relief(u, r.y, v) : 0)) * h];
  const map = (p) => at(CELL.face, clamp(0.5 - p[0] / w / 0.26, 0.02, 0.98), clamp((p[1] - base) / h / 0.26, 0.02, 0.98));
  const inFace = (mid) => mid[2] < -0.022 * h && mid[1] - base < 0.25 * h;
  const bare = look.style === 'bald', helmet = look.style === 'helmet';
  const hidden = (mid) => !bare && (mid[1] - base > 0.25 * h || (mid[2] > 0.03 * h && mid[1] - base > 0.15 * h));
  loft(shape, refine(HEAD, cut), {
    outline: oval(segs, 2.2, 0.5), place, weight, c: look.skin, of: SKIN,
    tone: (p) => 1 - 0.22 * smooth(0.05, 0.0, (p[1] - base) / h) * smooth(-0.09, -0.02, p[2] / h),
    paint: (mid) => (hidden(mid) ? { skip: true } : inFace(mid) ? { c: '#ffffff', uv: (p) => { const m = map(p); return [m[0] + 2, m[1]]; } } : null), // +2 marks the face, so its picture can change
  });
  if (segs > 9) {
    // The nose: narrow between the eyes, widest at the nostrils
    const nose = [{ y: 0.156, rx: 0.008, rz: 0.004 }, { y: 0.128, rx: 0.011, rz: 0.013, fine: true }, { y: 0.106, rx: 0.0155, rz: 0.024 }, { y: 0.096, rx: 0.019, rz: 0.023 }, { y: 0.089, rx: 0.012, rz: 0.006 }];
    loft(shape, cut.fine ? nose : nose.filter((r) => !r.fine), {
      outline: oval(detailed ? 8 : 5, 2, detailed ? 0 : 0.25), weight, c: look.skin, of: SKIN, tone: (p) => 1 - 0.2 * smooth(0.1, 0.088, (p[1] - base) / h),
      place: (u, v, r) => { const f = headAt(r.y); return [u * w, base + r.y * h, (f.z - f.rz + 0.006 + v) * h]; },
    });
    if (!helmet && (cut.fine || bare || look.style !== 'long')) for (const m of [1, -1]) {
      loft(shape, [{ y: -0.004, rx: 0.012, rz: 0.024 }, { y: 0.012, rx: 0.019, rz: 0.033 }, { y: 0.019, rx: 0.013, rz: 0.024 }, { y: 0.01, rx: 0.003, rz: 0.006 }], {
        outline: oval(detailed ? 9 : 5), weight, c: look.skin, of: SKIN,
        place: (u, v, r) => [m * (0.117 + r.y) * w, base + (0.128 + v) * h, (0.008 + u + r.y * 0.7 + v * 0.18) * h],
        paint: (mid, i) => (i > 1 ? { c: mixed(look.skin, '#5a2a20', 0.35) } : null),
      });
    }
  }
  buildHair(shape, look, d, cut, base);
}

function buildHair(shape, look, d, cut, base) {
  const h = d.hs, w = d.wide, { style, hair } = look, { kit } = d, many = cut.hair > 14;
  const weight = () => [[B.head, 1]];
  // A second skin round the head. It begins exactly at the line edge(front) and goes over the top, so a hairline has no teeth.
  // thick(front, y, a, k): how far it stands off the head. front is 1 at the face and -1 at the back, k goes from 0 at the edge to 1.
  const shell = (edge, thick, color, o = {}) => {
    const segs = o.segs || cut.hair, rows = o.rows || cut.rows;
    loft(shape, Array.from({ length: rows + 1 }, (_, i) => ({ k: i / rows })), {
      outline: () => oval(segs, 2.1, 0.5)(1, 1), weight, c: color, of: o.of ?? HAIR,
      tone: o.tone || ((p) => 0.72 + 0.28 * smooth(0.06, 0.24, (p[1] - base) / h)),
      place: (u, v, r, j) => {
        const a = ((j + 0.5) / segs) * Math.PI * 2, front = -Math.sin(a), top = lerp(edge(front), 0.298, 1 - (1 - r.k) ** 1.4), q = headAt(top), t = thick(front, top, a, r.k);
        const x = u * q.rx, y = top - 0.14, z = v * q.rz + q.z, l = Math.hypot(x, y, z) || 1;
        return [(x + (x / l) * t) * w, base + (0.14 + y + (y / l) * t) * h, (z + (z / l) * t) * h];
      },
    });
  };
  // Where the hair starts, going round from the forehead over the ears to the neck
  const line = (forehead, ear, nape) => (front) => (front > 0.35 ? lerp(ear, forehead, smooth(0.35, 0.8, front)) : lerp(nape, ear, smooth(-0.55, 0.35, front)));
  const grow = (k, size) => -0.004 + (size + 0.004) * smooth(-0.1, 0.3, k);
  const strands = (a, y) => (many ? Math.sin(a * 7 + y * 40) * 0.002 * smooth(0.235, 0.26, y) : 0);
  const ball = (x, y, z, r, color, bone = B.hair, squash = 1) => {
    const rows = cut.fine ? 6 : 3;
    loft(shape, Array.from({ length: rows + 1 }, (_, i) => { const a = (i / rows) * Math.PI; return { y: -Math.cos(a) * r * squash, rx: Math.max(0.002, Math.sin(a) * r), rz: Math.max(0.002, Math.sin(a) * r) }; }), {
      outline: oval(cut.fine ? 10 : r < 0.04 ? 5 : 7), weight: () => [[bone, 1]], c: color, of: HAIR,
      place: (u, v, q) => [(x + u) * w, base + (y + q.y) * h, (z + v) * h],
    });
  };
  // Hair that hangs or swings: rings along a path, moving with the hair bone more and more
  const tail = (path, color, hold = 0.35, segs = 5) => loft(shape, refine(path, cut), {
    outline: oval(cut.fine ? 10 : segs), c: color, of: HAIR,
    place: (u, v, r) => [(r.x + u) * w, base + (r.y + v * (r.up ?? 0.35)) * h, (r.z + v) * h],
    weight: (p) => { const f = clamp(hold + (path[0].y * h + base - p[1]) * 5, 0, 1); return [[B.hair, f], [B.head, 1 - f]]; },
    tone: (p) => 0.78 + 0.22 * smooth(-0.05, 0.2, (p[1] - base) / h),
  });

  if (style === 'short') {
    shell(line(0.236, 0.13, 0.05), (f, y, a, k) => grow(k, 0.012) + smooth(0.17, 0.27, y) * (0.008 + 0.014 * smooth(-0.3, 0.9, f)) + strands(a, y), hair);
  } else if (style === 'crop') {
    shell(line(0.234, 0.132, 0.055), (f, y, a, k) => grow(k, 0.006) + smooth(0.19, 0.28, y) * 0.006 + strands(a, y) * 0.5, hair);
  } else if (style === 'ponytail') {
    shell(line(0.242, 0.134, 0.07), (f, y, a, k) => grow(k, 0.009) + smooth(0.2, 0.29, y) * 0.005 + strands(a, y) * 0.6, hair);
    ball(0, 0.226, 0.134, 0.021, kit.main, B.head);
    tail([{ x: 0, y: 0.23, z: 0.138, rx: 0.016, rz: 0.015 }, { x: 0, y: 0.224, z: 0.17, rx: 0.032, rz: 0.024 }, { x: 0, y: 0.16, z: 0.2, rx: 0.036, rz: 0.027 },
      { x: 0, y: 0.06, z: 0.204, rx: 0.033, rz: 0.025 }, { x: 0, y: -0.03, z: 0.188, rx: 0.022, rz: 0.018 }, { x: 0, y: -0.09, z: 0.172, rx: 0.003, rz: 0.003 }], hair);
  } else if (style === 'curly') {
    shell(line(0.23, 0.124, 0.045), (f, y, a, k) => grow(k, 0.016) + Math.sin(clamp((y - 0.05) / 0.25, 0, 1) * Math.PI * 0.62) * 0.014 * smooth(0, 0.3, k) + Math.sin(a * 6 + y * 45) * Math.sin(y * 60 + a) * (many ? 0.004 : 0.002) * k, hair);
  } else if (style === 'bun') {
    shell(line(0.242, 0.13, 0.05), (f, y, a, k) => grow(k, 0.01) + smooth(0.2, 0.29, y) * 0.005 + strands(a, y) * 0.6, hair);
    ball(0, 0.322, 0.052, 0.042, hair, B.head, 0.85); // a knot on top of the head
  } else if (style === 'long') { // tied loosely at the neck
    shell(line(0.24, 0.1, 0.03), (f, y, a, k) => grow(k, 0.012) + smooth(0.2, 0.29, y) * 0.007 + strands(a, y) * 0.6, hair);
    tail([{ x: 0, y: 0.12, z: 0.118, rx: 0.07, rz: 0.024 }, { x: 0, y: 0.05, z: 0.112, rx: 0.052, rz: 0.03 }, { x: 0, y: -0.02, z: 0.118, rx: 0.03, rz: 0.026 },
      { x: 0, y: -0.1, z: 0.13, rx: 0.034, rz: 0.024 }, { x: 0, y: -0.18, z: 0.124, rx: 0.022, rz: 0.016 }, { x: 0, y: -0.23, z: 0.118, rx: 0.003, rz: 0.003 }], hair, 0, 6);
  } else if (style === 'cap') {
    if (cut.head > 9) shell(line(0.24, 0.13, 0.05), (f, y, a, k) => grow(k, 0.008) - 0.02 * smooth(0.2, 0.25, y), hair, { rows: cut.fine ? 6 : 4 });
    shell((f) => 0.19 - 0.012 * f, (f, y) => 0.012 + smooth(0.2, 0.27, y) * 0.012, kit.deep, { of: CLOTH, rows: cut.fine ? 7 : 4, tone: (p) => 0.8 + 0.2 * smooth(0.17, 0.28, (p[1] - base) / h) });
    peak(0.092, 0.204, kit.deep);
  } else if (style === 'helmet') {
    // Down over the ears and the neck, open at the face, with a peak and steel bars
    const rim = (f) => (f > 0.12 ? lerp(0.04, 0.2, smooth(0.12, 0.48, f)) : lerp(0.03, 0.04, smooth(-0.6, 0.12, f)));
    shell(rim, (f, y, a, k) => 0.022 + 0.008 * smooth(0, 0.4, k), kit.deep, { of: SHINY, rows: cut.fine ? 10 : 6, tone: (p) => 0.82 + 0.18 * smooth(0.05, 0.25, (p[1] - base) / h) });
    peak(0.066, 0.212, kit.deep);
    if (cut.head > 9) for (const y of cut.fine ? [0.022, 0.052, 0.082, 0.112] : [0.03, 0.07, 0.11]) {
      const n = cut.fine ? 10 : 6, reach = 1.5;
      loft(shape, Array.from({ length: n + 1 }, (_, i) => ({ y: lerp(-reach, reach, i / n), rx: 0.0042, rz: 0.0042 })), {
        outline: oval(3), weight, c: '#b9c0c8', of: SHINY,
        place: (u, v, r) => { const a = r.y, k = 0.162 + u - 0.012 * (1 - Math.cos(a)); return [Math.sin(a) * k * w, base + (y + v - 0.012 * Math.cos(a)) * h, (-Math.cos(a) * k + 0.004) * h]; },
      });
    }
  }
  // A cap's or helmet's peak: a curved flat shape in front, light on top and dark below
  function peak(long, height, color) {
    const n = cut.fine ? 12 : 5, rows = cut.fine ? [0, 0.5, 1] : [0, 1];
    const point = (side, k, drop) => {
      const a = lerp(-1.15, 1.15, side), reach = 0.13 + k * long * Math.cos(a) ** 0.6;
      return [Math.sin(a) * reach * w, base + (height - k * 0.028 - Math.abs(Math.sin(a)) * 0.02 * k - drop) * h, -Math.cos(a) * reach * 1.02 * h];
    };
    for (const under of [false, true]) {
      const list = rows.map((k) => ({ k, drop: under ? 0.007 : 0 })), c = [...rgb(under ? mixed(color, '#000000', 0.5) : color), CLOTH];
      shape.part++;
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) {
        const q = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]].map(([a, b]) => ({ p: point(a / n, list[b].k, list[b].drop), w: [[B.head, 1]], c, uv: WHITE }));
        if (!under) q.reverse();
        shape.tri(q[0], q[1], q[2], shape.part);
        shape.tri(q[0], q[2], q[3], shape.part);
      }
    }
  }
  if (look.band && !['cap', 'helmet'].includes(style)) {
    const t = style === 'bald' ? 0.005 : 0.013;
    const ring = (y, k) => { const r = headAt(y); return { y, rx: r.rx + k, rz: r.rz + k, z: r.z }; };
    loft(shape, [ring(0.204, t), ring(0.226, t + 0.002), ring(0.229, t - 0.01)], {
      outline: oval(cut.hair, 2.1, 0.5), weight, c: kit.trim,
      place: (u, v, r) => [u * w, base + (r.y + (v < 0 ? 0.006 : -0.012)) * h, (v + r.z) * h],
    });
  }
}

// ---------------------------------------------------------------- the body

function buildTorso(shape, look, d, cut) {
  const { s } = d, kit = d.kit, segs = cut.torso, half = 0.16 * s, skirt = d.skirt;
  const wide = (y) => { const f = smooth(1.05, 1.3, y); return lerp(lerp(look.hip, look.waist, smooth(0.9, 1.05, y)), lerp(look.waist, look.shoulder, 0.75), f); };
  const weight = (p) => {
    const y = p[1] / s, x = Math.abs(p[0]) / s;
    const low = 1 - smooth(0.93, 1.06, y), high = smooth(1.07, 1.22, y), mid = Math.max(0, 1 - low - high);
    const collar = smooth(1.41, 1.47, y) * 0.5 * high;
    const pull = smooth(0.09, 0.17, x) * smooth(1.24, 1.37, y) * 0.75;
    // the hem goes along with the thighs, or they would poke through it
    const drape = smooth(0.95, 0.86, y) * smooth(0.04 * s, -0.05 * s, p[2]) * 0.42 * low, right = clamp(0.5 + p[0] / half, 0, 1);
    return [[B.hips, low - drape], [B.thighR, drape * right], [B.thighL, drape * (1 - right)], [B.waist, mid], [B.chest, (high - collar) * (1 - pull)], [B.neck, collar], [p[0] > 0 ? B.clavR : B.clavL, (high - collar) * pull]];
  };
  const tuck = (y) => (skirt ? 1 - 0.16 * smooth(1, 0.94, y) - 0.16 * smooth(0.94, 0.87, y) : 1); // the jersey goes into a skirt, but hangs over shorts
  // Shoulder blades with the spine between them, the hollow of the back, and the chest
  const form = (x, y, v) => {
    const side = Math.abs(x);
    if (v > 0) return 0.011 * bell(side, 0.085, 0.045) * bell(y, 1.3, 0.07) - 0.008 * bell(x, 0, 0.022) * bell(y, 1.22, 0.13) + 0.012 * bell(side, 0.07, 0.05) * bell(y, 0.89, 0.05);
    return look.woman ? -0.026 * bell(side, 0.068, 0.042) * bell(y, 1.235, 0.05) : -0.01 * bell(side, 0.075, 0.05) * bell(y, 1.27, 0.055);
  };
  const tilt = (y) => 0.32 * smooth(1.38, 1.45, y); // a collar sits higher at the back than at the throat
  const place = (u, v, r) => {
    const x = u * wide(r.y) * tuck(r.y);
    return [x * s, (r.y + v * tilt(r.y)) * s, ((r.z || 0) + v * lerp(1, look.waist, 0.6) * tuck(r.y) + form(x, r.y, v)) * s];
  };
  // The pattern is stretched to this body, so numbers and seams sit in the same places on everyone
  const flat = (p, cell, mirror) => at(cell, clamp(0.5 + (mirror * p[0]) / (0.4 * s * wide(1.3)), 0.01, 0.99), clamp((p[1] / s - 0.87) / 0.6, 0.01, 0.99));
  const uvBack = (p) => flat(p, CELL.back, 1), uvFront = (p) => flat(p, CELL.front, -1);
  const tone = (p) => { const y = p[1] / s, x = Math.abs(p[0]) / s; return 1 - 0.3 * smooth(0.11, 0.17, x) * smooth(1.05, 1.22, y) * (1 - smooth(1.3, 1.38, y)) - 0.1 * smooth(1, 0.9, y); };
  const lining = mixed(kit.main, '#000000', 0.7);
  loft(shape, refine([
    { y: 0.875, rx: 0.13, rz: 0.1, z: 0.006, c: lining }, { y: 0.848, rx: 0.174, rz: 0.14, z: 0.008, hard: true }, { y: 0.95, rx: 0.163, rz: 0.125, z: 0.006 },
    { y: 1.07, rx: 0.15, rz: 0.106, z: 0.002 }, { y: 1.18, rx: 0.163, rz: 0.114, z: -0.001, fine: true }, { y: 1.28, rx: 0.18, rz: 0.12, z: -0.002 },
    { y: 1.35, rx: 0.18, rz: 0.113, z: 0.003 }, { y: 1.396, rx: 0.158, rz: 0.097, z: 0.008 }, { y: 1.43, rx: 0.108, rz: 0.083, z: 0.012, fine: true },
    { y: 1.455, rx: 0.073, rz: 0.069, z: 0.014, hard: true, c: kit.plain ? kit.main : kit.deep }, { y: 1.469, rx: 0.067, rz: 0.064, z: 0.014, hard: true, c: lining }, { y: 1.45, rx: 0.05, rz: 0.05, z: 0.014 },
  ], cut), {
    outline: oval(segs, 2.4, 0), place, weight, tone,
    paint: (mid, i, j, ring) => {
      if (ring.c) return null;
      const side = Math.min((j + 0.5) / segs, Math.abs((j + 0.5) / segs - 0.5), 1 - (j + 0.5) / segs) < 0.75 / 14;
      if (side && mid[1] < 1.33 * s) return { c: kit.plain ? kit.main : kit.deep };
      return { c: '#ffffff', uv: mid[2] > 0.004 * s ? uvBack : uvFront };
    },
  });
  // Neck
  loft(shape, refine([{ y: 1.4, rx: 0.062, rz: 0.06, z: 0.018 }, { y: 1.47, rx: 0.051, rz: 0.053, z: 0.016 }, { y: 1.555, rx: 0.049, rz: 0.054, z: 0.02 }], cut), {
    outline: oval(Math.max(8, Math.round(cut.torso * 0.7))), place: (u, v, r) => [u * lerp(1, look.limb, 0.9) * s, r.y * s, (r.z + v * lerp(1, look.limb, 0.7)) * s],
    weight: (p) => { const f = smooth(1.45, 1.52, p[1] / s); return [[B.neck, 1 - f], [B.head, f]]; },
    c: look.skin, of: SKIN, tone: (p) => 1 - 0.34 * smooth(1.44, 1.515, p[1] / s),
  });
  // Seat of the shorts, or the skirt
  const cloth = skirt ? mixed(kit.main, kit.deep, 0.6) : kit.shorts; // under a skirt in its own colour, so nothing dark peeps out
  const seat = look.hip * s, slim = skirt ? 0.88 : 1;
  loft(shape, refine([{ y: 0.96, rx: 0.14, rz: 0.1, z: 0.01 }, { y: 0.89, rx: 0.155, rz: 0.115, z: 0.012, fine: true }, { y: 0.835, rx: 0.14, rz: 0.112, z: 0.012 }, { y: 0.8, rx: 0.06, rz: 0.06, z: 0.01, fine: true }, { y: 0.795, rx: 0.004, rz: 0.004, z: 0.01 }], cut), {
    outline: oval(Math.max(8, Math.round(segs * 0.7)), 2.3, 0.5), place: (u, v, r) => [u * seat * slim, r.y * s, (r.z + v * slim) * s],
    weight: () => [[B.hips, 1]], c: cloth, tone: (p) => 1 - 0.3 * smooth(0.86, 0.8, p[1] / s),
  });
  if (skirt) {
    const n = cut.fine ? 24 : 14;
    const swing = (p) => {
      const f = smooth(0.92, 0.76, p[1] / s) * lerp(0.62, 0.78, smooth(0.06, -0.08, p[2] / s)), side = clamp(0.5 + p[0] / (0.13 * s), 0, 1);
      return [[B.hips, 1 - f], [B.thighR, f * side], [B.thighL, f * (1 - side)]];
    };
    loft(shape, refine([{ y: 0.945, rx: 0.158, rz: 0.122, c: kit.deep, once: true, hard: true }, { y: 0.93, rx: 0.162, rz: 0.128, fine: true }, { y: 0.905, rx: 0.174, rz: 0.142 }, { y: 0.82, rx: 0.2, rz: 0.17, fine: true }, { y: 0.745, rx: 0.218, rz: 0.184, c: kit.deep, once: true, hard: true }, { y: 0.734, rx: 0.22, rz: 0.186, c: lining, once: true, hard: true }, { y: 0.76, rx: 0.19, rz: 0.158 }], cut), {
      outline: (rx, rz, r) => oval(n)(rx, rz).map(([u, v], j) => { const f = 1 + (j % 2 ? -1 : 1) * 0.03 * smooth(0.92, 0.78, r.y); return [u * f, v * f]; }),
      place: (u, v, r) => [u * seat, r.y * s, (0.012 + v) * s], weight: swing, c: kit.shorts,
      tone: (p) => 1 - 0.12 * smooth(0.86, 0.76, p[1] / s),
    });
  }
}

function buildArm(shape, look, d, cut, m, fist, glove) {
  const { s } = d, kit = d.kit, o = m > 0 ? 0 : LEFT, l = look.limb;
  const x0 = m * d.sx, y0 = d.bind[B.armR * 3 + 1], z0 = 0.006 * s;
  const arm = B.armR + o, elbow = B.elbowR + o, fore = B.foreR + o, hand = B.handR + o;
  const weight = (p) => {
    const y = (p[1] - y0) / s, e = -0.265, w = -0.51;
    if (y > e) { const f = smooth(e + 0.062, e, y); return [[arm, 1 - f], [elbow, f]]; }
    if (y > w + 0.05) { const f = smooth(e, e - 0.062, y); return [[elbow, 1 - f], [fore, f]]; }
    const f = smooth(w + 0.035, w - 0.02, y);
    return [[fore, 1 - f], [hand, f]];
  };
  const place = (u, v, r) => [x0 + m * ((r.x || 0) + u) * s, y0 + r.y * s, z0 + ((r.z || 0) + v) * s];
  const cloth = lerp(1, l, 0.6);
  const shoulder = (r) => ({ ...r, rx: r.rx * cloth, rz: r.rz * cloth });
  const lining = mixed(kit.main, '#000000', 0.7);
  // Sleeve: a ball in the shoulder, so the arm can point anywhere without a gap. It hangs a little open at the elbow end.
  loft(shape, refine([
    { y: 0.05, x: -0.018, rx: 0.004, rz: 0.004 }, { y: 0.041, x: -0.016, rx: 0.04, rz: 0.046, fine: true }, { y: 0.013, x: -0.01, rx: 0.059, rz: 0.067 }, { y: -0.035, x: -0.004, rx: 0.062, rz: 0.071 }, { y: -0.1, rx: 0.058, rz: 0.066, fine: true },
    { y: -0.178, rx: 0.06, rz: 0.067, c: kit.plain ? kit.main : kit.deep, once: true, hard: true }, { y: -0.19, rx: 0.0605, rz: 0.0675, c: lining, once: true, hard: true }, { y: -0.17, rx: 0.044, rz: 0.048 },
  ].map(shoulder), cut), {
    outline: oval(cut.arm, 2.1), place, weight: () => [[arm, 1]], c: kit.main,
    tone: (p) => { const y = (p[1] - y0) / s, u = (m * (p[0] - x0)) / s; return 1 - 0.12 * smooth(-0.02, -0.14, y) - 0.22 * smooth(-0.02, -0.055, u) * smooth(0, -0.06, y); }, // darker towards the body
  });
  loft(shape, refine([
    { y: -0.13, rx: 0.048, rz: 0.053 }, { y: -0.2, rx: 0.045, rz: 0.051, fine: true }, { y: -0.24, rx: 0.041, rz: 0.044 }, { y: -0.268, rx: 0.04, rz: 0.043, z: 0.003 }, { y: -0.31, rx: 0.044, rz: 0.044 },
    { y: -0.36, rx: 0.042, rz: 0.041, fine: true }, { y: -0.42, rx: 0.034, rz: 0.034 }, { y: -0.49, rx: 0.0265, rz: 0.0295 }, { y: -0.52, rx: 0.0255, rz: 0.03 },
  ].map((r) => ({ ...r, rx: r.rx * l, rz: r.rz * l })), cut), {
    outline: oval(cut.arm, 2.1), place, weight, c: look.skin, of: SKIN,
    tone: (p) => 1 - 0.42 * smooth(-0.24, -0.17, (p[1] - y0) / s),
  });
  // Hand: a closed fist round the handle, or an open hand. Both with a thumb.
  const size = lerp(1, l, 0.6) * (glove ? (fist ? 1.28 : 1.6) : 1), skin = glove || look.skin, of = glove ? CLOTH : SKIN, held = () => [[hand, 1]];
  const sized = (u, v, r) => place(u * size, v * size, r);
  if (cut.fingers && !glove) {
    if (fist) {
      // Four rolled fingers side by side, from the wrist's end of the hand
      loft(shape, [{ y: -0.5, rx: 0.025, rz: 0.028 }, { y: -0.528, rx: 0.029, rz: 0.036 }, { y: -0.56, rx: 0.031, rz: 0.04 }, { y: -0.59, rx: 0.03, rz: 0.039 }, { y: -0.598, rx: 0.02, rz: 0.03 }], { outline: oval(cut.hand, 2.4), place: sized, weight, c: skin, of });
      for (let k = 0; k < 4; k++) loft(shape, [[-0.031, -0.566, 0.009], [-0.036, -0.59, 0.0095], [-0.016, -0.612, 0.0105], [0.013, -0.609, 0.011], [0.029, -0.586, 0.0105], [0.026, -0.562, 0.008]].map(([x, y, r]) => ({ x, y, z: -0.03 + k * 0.0195, rx: r, rz: 0.0102 })), {
        outline: oval(5), weight: held, c: skin, of, caps: true, tone: () => 0.94,
        place: (u, v, r) => { const nx = r.x + 0.004, ny = r.y + 0.585, l = Math.hypot(nx, ny) || 1; return place(0, v * size, { x: (r.x + (u * nx) / l) * size, y: r.y + (u * ny) / l, z: r.z * size }); },
      });
    } else {
      loft(shape, [{ y: -0.5, rx: 0.0245, rz: 0.028 }, { y: -0.53, rx: 0.022, rz: 0.036 }, { y: -0.565, x: -0.003, rx: 0.019, rz: 0.04 }, { y: -0.598, x: -0.006, rx: 0.015, rz: 0.039 }, { y: -0.604, x: -0.006, rx: 0.008, rz: 0.034 }], { outline: oval(cut.hand, 2.6), place: sized, weight, c: skin, of });
      [[-0.029, 0.062], [-0.0095, 0.071], [0.01, 0.067], [0.029, 0.053]].forEach(([z, long], k) => loft(shape, [[0, 0.0092], [0.45, 0.0092], [0.85, 0.0076], [1, 0.003]].map(([f, r]) => ({ x: -0.006 - 0.016 * f * f, y: -0.594 - long * f, z: z * (1 - 0.12 * f) + (k === 0 ? -0.004 * f : 0), rx: r, rz: r })), {
        outline: oval(5), place: sized, weight: held, c: skin, of, tone: (p) => 1 - 0.1 * smooth(-0.62, -0.6, (p[1] - y0) / s),
      }));
    }
  } else {
    const palm = fist
      ? [{ y: -0.5, rx: 0.026, rz: 0.028 }, { y: -0.53, rx: 0.034, rz: 0.035 }, { y: -0.562, rx: 0.039, rz: 0.041, fine: true }, { y: -0.6, rx: 0.039, rz: 0.042 }, { y: -0.625, rx: 0.03, rz: 0.033 }, { y: -0.633, rx: 0.004, rz: 0.004 }]
      : [{ y: -0.5, rx: 0.0245, rz: 0.028 }, { y: -0.535, rx: 0.022, rz: 0.037 }, { y: -0.575, x: -0.003, rx: 0.02, rz: 0.041, fine: true }, { y: -0.62, x: -0.01, rx: 0.016, rz: 0.037 }, { y: -0.655, x: -0.02, rx: 0.011, rz: 0.026 }, { y: -0.668, x: -0.025, rx: 0.003, rz: 0.004 }];
    loft(shape, refine(palm, cut), {
      outline: oval(cut.hand, 2.5), place: sized, weight, c: skin, of,
      tone: (p) => { const y = (p[1] - y0) / s; return fist ? 1 - 0.14 * smooth(-0.585, -0.61, y) : 1 - 0.08 * smooth(-0.6, -0.65, y); },
      paint: glove && fist ? (mid, i, j) => ({ c: i % 2 ? glove : mixed(glove, '#7d8794', 0.25) }) : null, // the rolls of a batting glove
    });
  }
  if (kit.point) loft(shape, refine([{ y: -0.6, rx: 0.011, rz: 0.011 }, { y: -0.68, rx: 0.01, rz: 0.01 }, { y: -0.69, rx: 0.003, rz: 0.003 }], cut), { // an umpire's finger
    outline: oval(5), place: (u, v, r) => place(u - 0.02, v - 0.03, r), weight: held, c: skin, of,
  });
  if (cut.thumb < 4) return;
  const thumb = fist
    ? [{ x: -0.026, y: -0.525, z: -0.02, rx: 0.012, rz: 0.012 }, { x: -0.031, y: -0.556, z: -0.04, rx: 0.0125, rz: 0.012 }, { x: -0.014, y: -0.584, z: -0.05, rx: 0.0115, rz: 0.0105 }, { x: 0.002, y: -0.594, z: -0.047, rx: 0.003, rz: 0.003 }]
    : [{ x: 0, y: -0.522, z: -0.024, rx: 0.012, rz: 0.013 }, { x: -0.006, y: -0.555, z: -0.05, rx: 0.0118, rz: 0.012 }, { x: -0.014, y: -0.588, z: -0.062, rx: 0.0098, rz: 0.01 }, { x: -0.018, y: -0.604, z: -0.063, rx: 0.003, rz: 0.003 }];
  loft(shape, refine(thumb, cut), { outline: oval(cut.thumb), place: glove ? (u, v, r) => place(u * 1.5, v * 1.5, r) : place, weight: held, c: skin, of });
}

// A shoe's outline: flat sole, then up and over. Heights are parts of the ring's height, except the sole's.
// sole = how many faces belong to it on one side, tail = on the other.
const SHOES = {
  few: { pts: [[-0.72, 0], [0.72, 0], [1, 0.24], [0.97, 0.5], [0.68, 0.87], [0, 1], [-0.68, 0.87], [-0.97, 0.5], [-1, 0.24]], sole: 2, tail: 1 },
  some: { pts: [[-0.8, 0], [0.8, 0], [0.96, 0.06], [1, 0.26], [0.93, 0.6], [0.6, 0.9], [0, 1], [-0.6, 0.9], [-0.93, 0.6], [-1, 0.26], [-0.96, 0.06]], sole: 3, tail: 2 },
  many: { pts: [[-0.8, 0], [0, 0], [0.8, 0], [0.96, 0.06], [1.02, 0.16], [1, 0.26], [0.99, 0.42], [0.93, 0.6], [0.8, 0.78], [0.55, 0.92], [0.25, 0.99], [0, 1], [-0.25, 0.99], [-0.55, 0.92], [-0.8, 0.78], [-0.93, 0.6], [-0.99, 0.42], [-1, 0.26], [-1.02, 0.16], [-0.96, 0.06]], sole: 5, tail: 3 },
};

function buildLeg(shape, look, d, cut, m, pads) {
  const { s, skirt } = d, kit = d.kit, o = m > 0 ? 0 : LEFT, l = look.limb, long = kit.long;
  const x0 = m * d.hx, y0 = 0.905 * s;
  const thigh = B.thighR + o, knee = B.kneeR + o, shin = B.shinR + o, foot = B.footR + o, toe = B.toeR + o;
  const weight = (p) => {
    const y = (p[1] - y0) / s, e = -0.415;
    if (y > e) { const f = smooth(e + 0.085, e, y); return [[thigh, 1 - f], [knee, f]]; }
    if (y > -0.76) { const f = smooth(e, e - 0.085, y); return [[knee, 1 - f], [shin, f]]; }
    const f = smooth(-0.78, -0.835, y);
    return [[shin, 1 - f], [foot, f]];
  };
  const place = (u, v, r) => [x0 + m * ((r.x || 0) + u) * s, y0 + r.y * s, ((r.z || 0) + v) * s];
  const fit = (mul) => (r) => ({ ...r, rx: r.rx * mul, rz: r.rz * mul });
  const lining = mixed(kit.shorts, '#000000', 0.6), trousers = kit.trousers || kit.shorts;
  const top = [{ y: 0.082, rx: 0.004, rz: 0.004, z: 0.016 }, { y: 0.062, rx: 0.052, rz: 0.058, z: 0.016, fine: true }, { y: 0.02, rx: 0.083, rz: 0.088, z: 0.016 }];
  const leg = skirt
    ? [{ y: 0.06, rx: 0.004, rz: 0.004, z: 0.02 }, { y: 0.045, rx: 0.045, rz: 0.05, z: 0.02, fine: true }, { y: 0, rx: 0.074, rz: 0.076, z: 0.018 }, { y: -0.15, rx: 0.08, rz: 0.085, z: 0.004, c: lining, once: true, hard: true }, { y: -0.13, rx: 0.06, rz: 0.06 }]
    : long ? [...top, { y: -0.08, rx: 0.092, rz: 0.1, z: 0.008 }, { y: -0.2, rx: 0.086, rz: 0.092, z: 0.004 }, { y: -0.3, rx: 0.077, rz: 0.081, z: 0.002 }]
      : [...top, { y: -0.08, rx: 0.094, rz: 0.103, z: 0.008 }, { y: -0.18, rx: 0.097, rz: 0.104, z: 0.004, fine: true }, { y: -0.272, rx: 0.099, rz: 0.105, z: 0.002, c: kit.main, once: true, hard: true }, { y: -0.284, rx: 0.099, rz: 0.105, z: 0.002, c: lining, once: true, hard: true }, { y: -0.255, rx: 0.07, rz: 0.074, z: 0.002 }];
  loft(shape, refine(leg.map(fit(lerp(1, l, 0.7))), cut), {
    outline: oval(cut.leg, 2.1), place, weight: () => [[thigh, 1]], c: long ? trousers : kit.shorts,
    tone: (p) => 1 - 0.28 * smooth(0.03, -0.05, (m * (p[0] - x0)) / s),
  });
  if (long) {
    loft(shape, refine([
      { y: -0.25, rx: 0.078, rz: 0.083 }, { y: -0.33, rx: 0.074, rz: 0.078, fine: true }, { y: -0.4, rx: 0.067, rz: 0.073, z: -0.003 }, { y: -0.47, rx: 0.064, rz: 0.069, z: 0.004 }, { y: -0.56, rx: 0.063, rz: 0.069, z: 0.01, fine: true },
      { y: -0.68, rx: 0.058, rz: 0.065, z: 0.006 }, { y: -0.8, rx: 0.057, rz: 0.068, z: 0, c: lining, once: true, hard: true }, { y: -0.78, rx: 0.04, rz: 0.045 },
    ].map(fit(lerp(1, l, 0.7))), cut), {
      outline: oval(cut.leg, 2.2), place, weight, c: trousers,
      tone: (p) => 1 - 0.16 * bell((p[1] - y0) / s, -0.44, 0.03) - 0.12 * smooth(-0.7, -0.8, (p[1] - y0) / s),
    });
    loft(shape, [{ y: -0.76, rx: 0.034, rz: 0.04 }, { y: -0.84, rx: 0.036, rz: 0.044 }], { outline: oval(cut.leg > 8 ? 8 : 5), place, weight, c: '#e8ebee' });
  } else {
    const sock = '#eceff2';
    loft(shape, refine([
      { y: skirt ? -0.1 : -0.2, rx: skirt ? 0.077 : 0.072, rz: skirt ? 0.081 : 0.077 }, { y: -0.27, rx: 0.067, rz: 0.072, fine: !skirt }, { y: -0.345, rx: 0.057, rz: 0.062 }, { y: -0.4, rx: 0.053, rz: 0.058, z: -0.005 }, { y: -0.455, rx: 0.048, rz: 0.053, z: 0.004 },
      { y: -0.525, rx: 0.054, rz: 0.06, z: 0.017 }, { y: -0.59, rx: 0.052, rz: 0.057, z: 0.016, fine: true }, { y: -0.655, rx: 0.042, rz: 0.046, z: 0.01, c: sock, of: CLOTH, hard: true }, { y: -0.66, rx: 0.045, rz: 0.049, z: 0.01, c: sock, of: CLOTH, fine: true }, { y: -0.75, rx: 0.034, rz: 0.039, z: 0.004, c: sock, of: CLOTH }, { y: -0.82, rx: 0.035, rz: 0.042, c: sock, of: CLOTH },
    ].map(fit(l)), cut), {
      outline: oval(cut.leg, 2.1), place, weight, c: look.skin, of: SKIN,
      tone: (p) => 1 - 0.42 * smooth(skirt ? -0.27 : -0.34, skirt ? -0.15 : -0.26, (p[1] - y0) / s),
    });
  }
  if (pads) loft(shape, refine([
    { y: -0.32, rx: 0.062, rz: 0.068, z: -0.006 }, { y: -0.345, rx: 0.084, rz: 0.096, z: -0.016 }, { y: -0.43, rx: 0.085, rz: 0.1, z: -0.014, hard: true }, { y: -0.45, rx: 0.077, rz: 0.086, z: -0.006, fine: true }, { y: -0.56, rx: 0.077, rz: 0.086, z: 0.002 },
    { y: -0.7, rx: 0.073, rz: 0.083, z: -0.002 }, { y: -0.79, rx: 0.069, rz: 0.082, z: -0.002 }, { y: -0.795, rx: 0.04, rz: 0.044 },
  ].map(fit(lerp(1, l, 0.6))), cut), {
    outline: oval(cut.leg, 2.8), place, weight, c: '#e9edf0', tone: (p) => 1 - 0.12 * smooth(-0.6, -0.8, (p[1] - y0) / s),
    paint: (mid, i, j) => (cut.fine && mid[2] < 0 && j % 2 && mid[1] - y0 < -0.45 * s ? { c: '#cfd6dc' } : null), // canes
  });
  // Shoe, from heel to toe
  const w = lerp(1, l, 0.4) * 1.04, { pts, sole, tail } = cut.leg > 16 ? SHOES.many : cut.fine ? SHOES.some : SHOES.few, n = pts.length;
  loft(shape, [
    { y: 0.086, rx: 0.026, rz: 0.06 }, { y: 0.072, rx: 0.037, rz: 0.082 }, { y: 0.03, rx: 0.042, rz: 0.104, fine: true }, { y: -0.018, rx: 0.042, rz: 0.112 },
    { y: -0.07, rx: 0.047, rz: 0.086 }, { y: -0.125, rx: 0.052, rz: 0.064 }, { y: -0.18, rx: 0.048, rz: 0.052 }, { y: -0.212, rx: 0.031, rz: 0.041 },
  ].filter((r) => cut.fine || !r.fine), {
    outline: (rx, rz) => pts.map(([u, v], j) => [u * rx * w, (j > 1 && j <= sole) || j >= n - tail ? Math.min(v * rz, 0.026) : v * rz]),
    place: (u, v, r) => [x0 + m * (u - 0.004 - smooth(-0.05, -0.2, r.y) * 0.006) * s, (v + smooth(-0.16, -0.21, r.y) * 0.008) * s, r.y * s * 0.98],
    weight: (p) => { const f = smooth(-0.095, -0.15, p[2] / s); return [[foot, 1 - f], [toe, f]]; },
    caps: true, c: '#e6eaee', of: SHINY,
    paint: (mid, i, j) => {
      if (j < sole || j >= n - tail) return { c: j < (pts.length > 12 ? 2 : 1) ? '#6d7680' : '#f2f4f6' };
      const z = mid[2] / s, y = mid[1] / s;
      if (y > 0.08) return { c: '#2a3038' }; // the opening
      if (z > 0.05) return { c: kit.deep };
      return z < 0.01 && z > -0.075 && y < 0.07 && Math.abs(mid[0] - x0) > 0.02 * s ? { c: kit.main } : null;
    },
    tone: (p) => 0.84 + 0.16 * smooth(0, 0.03, p[1] / s),
  });
}

// ---------------------------------------------------------------- racket and bat

function buildRacket(shape, d, cut) {
  const kit = d.kit, weight = () => [[B.gear, 1]], frame = '#eef1f4', dark = '#23282f';
  const { sweet, a, b } = RACKET, neck = sweet - b;
  loft(shape, [
    { y: -0.078, rx: 0.0175, rz: 0.0175, c: dark }, { y: -0.066, rx: 0.0145, rz: 0.0145, c: dark, hard: true, of: CLOTH }, { y: 0.075, rx: 0.0138, rz: 0.0138, c: kit.deep, hard: true, of: CLOTH },
    { y: 0.088, rx: 0.0125, rz: 0.0125, c: frame, hard: true }, { y: 0.112, rx: 0.0062, rz: 0.0062, c: dark }, { y: neck - 0.05, rx: 0.0052, rz: 0.0052, c: frame }, { y: neck + 0.004, rx: 0.012, rz: 0.007 },
  ], { outline: oval(cut.fine ? 8 : 4, 2, 0.5), weight, of: SHINY });
  // The frame round the strings: thin and white, dark where the head begins
  const n = cut.frame, rings = Array.from({ length: n + 1 }, (_, i) => ({ y: (i / n) * Math.PI * 2, rx: 0.0078, rz: 0.0088 }));
  loft(shape, rings, {
    outline: oval(cut.tube, 2, 0), weight, of: SHINY,
    place: (u, v, r) => { const q = r.y, sx = Math.sin(q), sy = -Math.cos(q); return [sx * (a + u), sweet + sy * (b + u), v]; },
    paint: (mid) => { const y = (mid[1] - sweet) / b; return { c: y < -0.62 ? kit.main : frame }; },
  });
}

function buildBat(shape, d, cut) {
  const kit = d.kit, weight = () => [[B.gear, 1]], wood = '#c9a878';
  loft(shape, [
    { y: -0.215, rx: 0.014, rz: 0.014, c: kit.deep }, { y: -0.21, rx: 0.0185, rz: 0.0185, c: kit.deep }, { y: -0.196, rx: 0.017, rz: 0.017, c: kit.deep }, { y: 0.075, rx: 0.0155, rz: 0.0165, c: wood, hard: true }, { y: 0.11, rx: 0.014, rz: 0.014 },
  ], { outline: oval(cut.fine ? 10 : 6), weight });
  // Blade: flat face at -z, a ridge down the back
  const pts = cut.fine ? [[1, -0.75], [1.02, -0.3], [0.96, 0.05], [0.6, 0.55], [0.18, 0.98], [-0.18, 0.98], [-0.6, 0.55], [-0.96, 0.05], [-1.02, -0.3], [-1, -0.75], [-0.9, -1], [0, -1.04], [0.9, -1]] : [[1, -0.6], [0.96, 0.05], [0.18, 1], [-0.18, 1], [-0.96, 0.05], [-1, -0.6], [-0.88, -1], [0.88, -1]];
  loft(shape, refine([
    { y: 0.075, rx: 0.02, rz: 0.016 }, { y: 0.115, rx: 0.05, rz: 0.018 }, { y: 0.15, rx: 0.054, rz: 0.022 }, { y: 0.27, rx: 0.0545, rz: 0.028 }, { y: 0.36, rx: 0.0545, rz: 0.034 }, { y: 0.5, rx: 0.0545, rz: 0.036 }, { y: 0.6, rx: 0.054, rz: 0.026 }, { y: 0.632, rx: 0.045, rz: 0.018 },
  ], cut), {
    outline: (rx, rz) => pts.map(([u, v]) => [u * rx, v * rz]), weight, caps: true, c: wood, of: SHINY,
    paint: (mid) => {
      if (mid[1] > 0.15 && mid[1] < 0.27) return { c: mixed(kit.main, '#ffffff', 0.12) }; // the maker's sticker
      return mid[1] > 0.6 ? { c: '#a8875a' } : null;
    },
  });
}

export function buildBody(look, kit, { detail, gear, hand }) {
  const cut = cutOf(detail), batting = gear === 'bat', d = { ...measure(look), kit, skirt: look.skirt && !kit.long }, shape = new Shape();
  // In cricket the batters wear helmets, and those with short hair play in the team's cap
  const style = batting ? 'helmet' : kit.long && ['short', 'crop', 'bald'].includes(look.style) ? 'cap' : look.style;
  buildTorso(shape, look, d, cut);
  buildHead(shape, { ...look, style }, d, cut);
  const racketSide = hand === 'left' ? -1 : 1, glove = batting ? '#eef1f3' : kit.gloves;
  for (const m of [1, -1]) {
    buildArm(shape, look, d, cut, m, batting || kit.point || (gear === 'racket' && m === racketSide), glove);
    buildLeg(shape, look, d, cut, m, batting || kit.pads);
  }
  if (gear === 'racket') buildRacket(shape, d, cut);
  if (batting) buildBat(shape, d, cut);
  return shape.build();
}

// ---------------------------------------------------------------- texture

// The shirt: one calm colour, a darker yoke, name and number, and painted folds and seams so the cloth has weight.
function paintJersey(g, x0, back, kit, name, number, fine) {
  g.save();
  g.beginPath();
  g.rect(x0, 0, 256, 256);
  g.clip();
  g.translate(x0 + 128, 0);
  g.scale(256 / 40, 256 / 60); // centimetres now: x -20..20, y 0 (collar) .. 60 (hem)
  g.lineCap = g.lineJoin = 'round';
  g.fillStyle = kit.main;
  g.fillRect(-20, 0, 40, 60);
  const word = (t, x, y, size, width, fill) => {
    g.save();
    g.translate(x, y);
    g.scale(0.1, 0.1); // big font numbers, because browsers round small ones
    g.font = `700 ${size * 10}px ${LETTERS}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const w = g.measureText(t).width;
    if (w > width * 10) g.scale((width * 10) / w, 1);
    g.fillStyle = fill;
    g.fillText(t, 0, size * 3.6);
    g.restore();
  };
  const text = String(number ?? '').slice(0, 2), label = String(name || '').toUpperCase().slice(0, 12);
  if (back) {
    word(label, 0, 12.5, 5.6, 21, kit.accent);
    word(text, 0, 27.5, 26, 22, kit.accent);
  } else if (!kit.plain) {
    word(text, -5.6, 17, 6.5, 7, kit.accent);
    g.fillStyle = kit.accent; // a small badge
    g.beginPath(); g.moveTo(4, 14.4); g.lineTo(8, 14.4); g.lineTo(8, 17.4); g.lineTo(6, 19.4); g.lineTo(4, 17.4); g.fill();
  }

  // Folds. Each is a dark valley with a lighter ridge beside it, drawn in layers so its edges are soft.
  const layers = fine ? 6 : 4;
  const fold = (pts, wide, deep, lift = 0.5) => {
    const dark = deep * 0.75;
    const draw = (color, dx, dy, width) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(pts[0] + dx, pts[1] + dy);
      g.quadraticCurveTo(pts[2] + dx, pts[3] + dy, pts[4] + dx, pts[5] + dy);
      g.stroke();
    };
    const flat = Math.abs(pts[4] - pts[0]) > Math.abs(pts[5] - pts[1]);
    for (let i = 1; i <= layers; i++) {
      const w = (wide * i) / layers;
      draw(`rgba(4,8,18,${dark / layers})`, 0, 0, w);
      draw(`rgba(255,255,255,${(dark * lift) / layers})`, flat ? 0 : wide * 0.8, flat ? -wide * 0.8 : 0, w * 0.8);
    }
  };
  if (back) {
    fold([-17.5, 14, -12, 18.5, -6.5, 19.5], 1.5, 0.2); fold([17.5, 15, 12.5, 20, 7.5, 20.5], 1.7, 0.2); // from the armpits towards the spine
    fold([-18, 19, -13.5, 26, -9, 28.5], 2.2, 0.22); fold([18, 20.5, 14, 26, 8, 30], 1.9, 0.24);
    fold([-17, 29, -14.5, 34, -11, 37.5], 1.8, 0.18); fold([17.5, 28, 14.5, 35, 12, 38], 2, 0.2);
    fold([-15.5, 37, -11, 42, -5.5, 43.4], 2.3, 0.25); fold([16, 39, 10, 42.6, 4, 42.8], 2.1, 0.23);    // gathering in the small of the back
    fold([-14, 44, -9, 46.4, -1.5, 45.8], 1.7, 0.2); fold([12.5, 45, 8, 47.6, 3.4, 47.2], 1.6, 0.18);
    fold([-12.5, 49, -10.8, 53, -12, 59], 2.4, 0.16); fold([9, 50, 8, 55, 9.4, 60], 2.6, 0.15); fold([-3, 51, -2, 55, -3.6, 60], 1.9, 0.12);
    fold([0, 9, 0.5, 20, 0, 40], 3.4, 0.12, 0.2); // the spine
  } else {
    fold([-17.5, 15, -13, 18.4, -9, 19], 1.6, 0.18); fold([17.5, 14, 12.6, 17.6, 9.5, 17.8], 1.5, 0.18);
    fold([-17.5, 21, -14, 28, -10.5, 31.5], 2.1, 0.21); fold([17.5, 22.5, 13.6, 29, 9, 33.5], 2, 0.22);
    fold([-16, 34, -12, 39.6, -7, 41.6], 2.1, 0.21); fold([15.5, 36, 10, 40.8, 5.6, 41.6], 1.9, 0.2);
    fold([-12, 45, -11, 52, -12.6, 59], 2.5, 0.15); fold([7.5, 47, 8.4, 53, 7.6, 60], 2.3, 0.14); fold([-2.6, 50, -3.6, 55, -2.4, 60], 1.8, 0.11);
  }
  // Seams: down the sides, and a double hem
  g.strokeStyle = 'rgba(4,8,18,.28)';
  g.lineWidth = 0.22;
  for (const y of [57.4, 58.2]) { g.beginPath(); g.moveTo(-20, y); g.lineTo(20, y); g.stroke(); }
  // Light falls from above, so the shirt gets darker towards the waist
  const fall = g.createLinearGradient(0, 8, 0, 60);
  fall.addColorStop(0, 'rgba(255,255,255,.05)');
  fall.addColorStop(0.45, 'rgba(0,0,0,0)');
  fall.addColorStop(1, 'rgba(4,8,18,.2)');
  g.fillStyle = fall;
  g.fillRect(-20, 0, 40, 60);
  g.restore();
}

// One plain, quiet face. mood: 0 calm, 1 effort, 2 disappointed, 3 eyes shut. Units: thousandths of the 0.26 the square covers.
function paintFace(g, x0, look, mood) {
  g.save();
  g.beginPath();
  g.rect(x0, 256, 128, 128);
  g.clip();
  g.translate(x0 + 64, 256 + 128);
  g.scale(128 / 260, -128 / 260); // y up from the chin
  g.fillStyle = look.skin;
  g.fillRect(-130, 0, 260, 260);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const css = (color, alpha) => { const c = new Color(color).getHex(SRGBColorSpace); return `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${alpha})`; };
  const ellipse = (x, y, a, b, fill, tilt = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, a, b, tilt, 0, 7); g.fill(); };
  // A soft patch, wider than high when k < 1
  const soft = (x, y, r, color, alpha, k = 1) => {
    g.save();
    g.translate(x, y);
    g.scale(1, k);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, r);
    q.addColorStop(0, css(color, alpha));
    q.addColorStop(0.5, css(color, alpha * 0.45));
    q.addColorStop(1, css(color, 0));
    g.fillStyle = q;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  };
  const line = (color, width, draw) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); draw(); g.stroke(); };
  const shade = mixed(look.skin, '#2a1210', 0.55), light = mixed(look.skin, '#ffffff', 0.3), ink = '#1c1412', hair = mixed(look.hair, '#120c0a', 0.3);
  // The bones of the face: deep under the brow, along the nose and cheek, under the lower lip
  for (const m of [-1, 1]) {
    soft(m * 48, 160, 46, shade, 0.5, 0.42);
    soft(m * 22, 142, 22, shade, 0.4, 1.3);
    soft(m * 19, 104, 17, shade, 0.4, 0.9);
    soft(m * 98, 88, 52, shade, 0.34, 1.15);
    soft(m * 70, 118, 34, light, 0.32, 0.55);
    soft(m * 40, 86, 22, shade, 0.16, 1.2);
    soft(m * 66, 100, 40, '#b2503c', 0.1); // a little warmth in the cheeks
  }
  soft(0, 214, 70, light, 0.2, 0.55);
  soft(0, 130, 13, light, 0.34, 2.4);     // the bridge of the nose
  soft(0, 90, 22, shade, 0.5, 0.45);      // under it
  soft(0, 48, 34, shade, 0.4, 0.4);       // under the lower lip
  soft(0, 20, 30, light, 0.16, 0.6);
  if (look.beard) {
    // A short beard: dense on the jaw, thin on the cheeks
    g.globalAlpha = 0.8;
    for (const m of [-1, 1]) { soft(m * 96, 62, 48, hair, 0.7, 1.2); soft(m * 56, 36, 44, hair, 0.75, 0.9); soft(m * 24, 83, 24, hair, 0.7, 0.4); }
    soft(0, 20, 54, hair, 0.8, 0.7);
    g.globalAlpha = 1;
  } else if (!look.woman) soft(0, 40, 96, hair, 0.14, 0.6);

  for (const m of [-1, 1]) {
    const x = m * 51, y = 150, a = look.woman ? 25 : 24, b = [7.2, 5.6, 6, 0][mood] * (look.woman ? 1.12 : 1);
    if (b) {
      const lid = (up, down) => { g.beginPath(); g.moveTo(x - a, y - m * 1); g.quadraticCurveTo(x, y + up, x + a, y + m * 1); g.quadraticCurveTo(x, y - down, x - a, y - m * 1); };
      g.fillStyle = mixed('#e8e2dc', look.skin, 0.2);
      lid(b * 1.9, b * 1.5);
      g.fill();
      g.save();
      g.clip();
      ellipse(x, y + 0.5, 10.5, 10, look.eyes);
      ellipse(x, y + 0.5, 5.2, 5, '#0e0b0a');
      ellipse(x + 3, y + 4, 2, 1.8, 'rgba(255,255,255,.75)');
      g.fillStyle = 'rgba(20,12,10,.34)'; // the lid's shadow
      g.fillRect(x - a, y + b * 0.35, 2 * a, 14);
      g.restore();
      line(css(ink, 0.9), look.woman ? 4.4 : 3.4, () => { g.moveTo(x - a, y - m); g.quadraticCurveTo(x, y + b * 1.95, x + a, y + m); });
      line(css(shade, 0.55), 2, () => { g.moveTo(x - a * 0.8, y - b * 0.7); g.quadraticCurveTo(x, y - b * 1.5, x + a * 0.8, y - b * 0.7); });
      line(css(shade, 0.6), 2.2, () => { g.moveTo(x - a, y + 5); g.quadraticCurveTo(x, y + b * 1.9 + 7, x + a, y + 6); }); // the fold above the lid
    } else line(css(ink, 0.85), 4, () => { g.moveTo(x - a, y); g.quadraticCurveTo(x, y - 9, x + a, y); });
    // Brows
    const drop = [0, -6, 1, 0][mood], inner = [0, -5, 6, 0][mood], thick = look.woman ? 5 : 8;
    for (const [w, al] of [[thick * 1.5, 0.3], [thick, 0.75]]) line(css(hair, al), w, () => { g.moveTo(x - m * 25, 173 + drop + inner); g.quadraticCurveTo(x + m * 2, 183 + drop, x + m * 29, 173 + drop); });
  }
  // Mouth: the natural colour of the lips, never a drawn smile
  const lip = mixed(look.skin, '#8a3a3a', look.woman ? 0.42 : 0.3), dark = mixed(look.skin, '#2c0f0e', 0.75);
  if (mood === 1) {
    g.fillStyle = '#2a100f';
    g.beginPath(); g.moveTo(-34, 72); g.quadraticCurveTo(0, 82, 34, 72); g.quadraticCurveTo(26, 52, 0, 51); g.quadraticCurveTo(-26, 52, -34, 72); g.fill();
    g.save(); g.clip(); g.fillStyle = '#d9d3cc'; g.fillRect(-26, 70, 52, 7); g.restore();
    line(lip, 6, () => { g.moveTo(-36, 72); g.quadraticCurveTo(0, 85, 36, 72); });
    line(lip, 7, () => { g.moveTo(-32, 66); g.quadraticCurveTo(-24, 50, 0, 48); g.quadraticCurveTo(24, 50, 32, 66); });
  } else {
    const down = mood === 2 ? 5 : 0;
    g.fillStyle = lip;
    g.beginPath(); g.moveTo(-40, 70 - down); g.quadraticCurveTo(-16, 81, 0, 77); g.quadraticCurveTo(16, 81, 40, 70 - down); g.quadraticCurveTo(20, 57, 0, 57); g.quadraticCurveTo(-20, 57, -40, 70 - down); g.fill();
    line(dark, 3.2, () => { g.moveTo(-41, 70 - down); g.quadraticCurveTo(-14, 72, 0, 70); g.quadraticCurveTo(14, 72, 41, 70 - down); });
    soft(0, 62, 18, light, 0.3, 0.35);
  }
  g.restore();
}

export function paintSkin(look, kit, { name, number, detail }) {
  const c = document.createElement('canvas'), size = detail > 1 ? 1024 : 512;
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.scale(size / 512, size / 512);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 512);
  paintJersey(g, 0, true, kit, name, number, detail > 1);
  paintJersey(g, 256, false, kit, name, number, detail > 1);
  for (let i = 0; i < FACES; i++) paintFace(g, i * 128, look, i);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = detail > 1 ? 8 : 4;
  return t;
}
