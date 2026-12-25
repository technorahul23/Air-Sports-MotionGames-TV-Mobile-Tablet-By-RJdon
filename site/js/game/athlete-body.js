// The athletes' shapes: one skinned mesh per athlete, lofted ring by ring along the bones, and one small texture
// with the jersey, the number and the faces. Built once when an athlete is made, never during play.
// Everything is in metres, standing straight with the arms hanging down, facing -z, +x is the athlete's right.
import { BufferGeometry, BufferAttribute, CanvasTexture, Color, SRGBColorSpace } from '../../lib/three/three.module.js';

export const B = {
  hips: 0, waist: 1, chest: 2, neck: 3, head: 4, hair: 5,
  clavR: 6, armR: 7, elbowR: 8, foreR: 9, handR: 10, clavL: 11, armL: 12, elbowL: 13, foreL: 14, handL: 15,
  thighR: 16, kneeR: 17, shinR: 18, footR: 19, toeR: 20, thighL: 21, kneeL: 22, shinL: 23, footL: 24, toeL: 25, gear: 26,
};
export const BONES = 27;
export const LEFT = 5; // a left arm or leg bone is always 5 after the right one

export const KITS = {
  blue: { main: '#1c8cf5', deep: '#0b3fae', accent: '#ffffff', trim: '#7fe4ff', shorts: '#0d2467', glow: 0x2aa8ff },
  orange: { main: '#ff7a12', deep: '#cf3d08', accent: '#ffffff', trim: '#ffd63c', shorts: '#43154a', glow: 0xff8a1f },
  violet: { main: '#8d4bff', deep: '#4c1cb4', accent: '#ffffff', trim: '#ff8ae2', shorts: '#22104c', glow: 0xb07bff },
  lime: { main: '#86d826', deep: '#2f8a1c', accent: '#ffffff', trim: '#f8ff8c', shorts: '#12381f', glow: 0xb6ff3c },
  white: { main: '#eef2ff', deep: '#9fb2ea', accent: '#1d3b9c', trim: '#ff4f6a', shorts: '#1d3b9c', glow: 0xcfe6ff },
  dark: { main: '#2b3156', deep: '#14172e', accent: '#ffe45c', trim: '#ffe45c', shorts: '#0f1124', glow: 0xffe45c },
  umpire: { main: '#fbf6e8', deep: '#d8ccb0', accent: '#27305e', trim: '#27305e', shorts: '#1b2146', glow: 0xffe9c0, point: true },
  coach: { main: '#12c7a6', deep: '#0a7f8c', accent: '#ffffff', trim: '#ffe45c', shorts: '#10305a', glow: 0x35e09a },
};
// The wicketkeeper wears the team's colours with leg pads and big gloves. gear 'bat' brings its own pads and gloves.
for (const team of ['blue', 'orange', 'violet', 'lime']) KITS[team + 'Keeper'] = { ...KITS[team], pads: true, gloves: '#ffe45c' };

// s = size, head = size of the head for that body, the others widen or narrow parts. band = headband.
export const LOOKS = [
  { skin: '#eab088', hair: '#4a2a17', style: 'short', eyes: '#3f7fd0', s: 1, shoulder: 1, waist: 1, hip: 1, limb: 1, head: 1 },
  { skin: '#b9744a', hair: '#1d1210', style: 'ponytail', eyes: '#4a2c1a', s: 0.96, shoulder: 0.9, waist: 0.9, hip: 1.02, limb: 0.9, head: 1.02, skirt: true, lashes: true },
  { skin: '#7a4527', hair: '#1a1110', style: 'curly', eyes: '#2f1a10', s: 1.02, shoulder: 1.04, waist: 0.98, hip: 0.98, limb: 1.02, head: 0.98 },
  { skin: '#f6c7a4', hair: '#b04a1e', style: 'bun', eyes: '#2f8f62', s: 0.97, shoulder: 0.91, waist: 0.91, hip: 1.02, limb: 0.92, head: 1.02, band: true, lashes: true, freckles: true },
  { skin: '#d8996a', hair: '#6b3d1c', style: 'cap', eyes: '#5a3a20', s: 0.82, shoulder: 0.94, waist: 1.02, hip: 1, limb: 1, head: 1.2, kid: true },
  { skin: '#a9683f', hair: '#17100e', style: 'bald', eyes: '#3a2415', s: 0.99, shoulder: 1.09, waist: 1.17, hip: 1.08, limb: 1.14, head: 1, beard: true, band: true },
  { skin: '#f0bd97', hair: '#e8b44c', style: 'long', eyes: '#3a86c8', s: 0.98, shoulder: 0.91, waist: 0.9, hip: 1.02, limb: 0.91, head: 1.02, lashes: true, skirt: true },
  { skin: '#8d5230', hair: '#20120f', style: 'puffs', eyes: '#2f1a10', s: 0.8, shoulder: 0.9, waist: 0.98, hip: 1.02, limb: 0.94, head: 1.22, kid: true, lashes: true },
];

// Joint places and lengths for one look. The movement code uses the same numbers.
export function measure(look) {
  const { s } = look, hs = s * look.head * 1.14;
  const p = new Float32Array(BONES * 3);
  const put = (bone, x, y, z) => { p[bone * 3] = x; p[bone * 3 + 1] = y; p[bone * 3 + 2] = z; };
  put(B.hips, 0, 0.95 * s, 0);
  put(B.waist, 0, 1.07 * s, 0);
  put(B.chest, 0, 1.2 * s, 0);
  put(B.neck, 0, 1.43 * s, 0.012 * s);
  put(B.head, 0, 1.5 * s, 0.004 * s);
  put(B.hair, 0, 1.47 * s + 0.225 * hs, 0.12 * hs);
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
  return { bind: p, s, hs, upper: 0.265 * s, fore: 0.245 * s, grip: 0.075 * s, thigh: 0.415 * s, shin: 0.405 * s, ankle: 0.085 * s, ball: 0.125 * s, sx, hx };
}

export const RACKET = { sweet: 0.53, a: 0.12, b: 0.15 }; // grip to the middle of the strings, and the head's half sizes
export const BAT = { sweet: 0.47, second: 0.115 };        // grip to the sweet spot, and from the lower hand up to the upper hand

// Texture places, in 128ths of a 512 square: x, y, w, h
const CELL = { back: [0, 0, 256, 256], front: [256, 0, 256, 256], face: [0, 256, 128, 128], white: [448, 448, 64, 64] };
export const FACES = 4; // calm, shout, sad, eyes shut: four squares next to each other
const at = (cell, u, v) => [(cell[0] + u * cell[2]) / 512, 1 - (cell[1] + (1 - v) * cell[3]) / 512];
const WHITE = at(CELL.white, 0.5, 0.5);

const rgb = (hex) => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const mixed = (a, b, f) => { const c = new Color(a).lerp(new Color(b), f); return '#' + c.getHexString(); };
const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const f = clamp((v - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };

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
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4)); // the 4th number is 1 - glow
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
function refine(rings, times, all = false) {
  if (all) return rings;
  if (times < 2) return rings.filter((r) => !r.fine);
  const keys = ['x', 'y', 'z', 'rx', 'rz'], out = [];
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
      const f = t / times, mid = { c: r.c, uv: r.uv };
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

// Joins rings into a skin. Each ring: { x, y, z, rx, rz, c: colour of the band after it, hard, once }.
// o: outline(rx, rz, ring) gives the ring's points, place(u, v, ring) turns them into space, weight(p), tone(p),
// paint(mid, i, j, ring) may return { c, uv(p) } for one face, caps closes the ends.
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
    const tint = rgb(own.c || ring.c || o.c), glow = 1 - (own.glow ?? o.glow ?? 0);
    const pts = list.map((v) => ({ p: v.p, w: v.w, c: [tint[0] * v.t, tint[1] * v.t, tint[2] * v.t, glow], uv: own.uv ? own.uv(v.p) : WHITE }));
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

// The head without hair: height above the chin, half widths, and how far back its middle is. For a head 0.3 high.
const HEAD = [
  { y: -0.004, rx: 0.004, rz: 0.006, z: -0.045 }, { y: 0.004, rx: 0.05, rz: 0.05, z: -0.04 }, { y: 0.035, rx: 0.087, rz: 0.086, z: -0.022 },
  { y: 0.085, rx: 0.113, rz: 0.113, z: -0.006 }, { y: 0.14, rx: 0.123, rz: 0.126, z: 0 }, { y: 0.2, rx: 0.12, rz: 0.127, z: 0.002 },
  { y: 0.25, rx: 0.098, rz: 0.108, z: 0.004 }, { y: 0.285, rx: 0.058, rz: 0.066, z: 0.006 }, { y: 0.298, rx: 0.004, rz: 0.004, z: 0.006 },
];

function buildHead(shape, look, d, hi) {
  const segs = hi ? 20 : 12, h = d.hs, base = 1.47 * d.s;
  const weight = () => [[B.head, 1]];
  const place = (u, v, r) => [u * h, base + r.y * h, ((r.z || 0) + v) * h];
  const outline = oval(segs, 2.15, 0.5);
  const map = (p) => at(CELL.face, clamp(0.5 - p[0] / h / 0.26, 0.02, 0.98), clamp((p[1] - base) / h / 0.26, 0.02, 0.98));
  const inFace = (mid) => mid[2] < -0.022 * h && mid[1] - base < 0.25 * h;
  const hidden = (mid) => look.style !== 'bald' && (mid[1] - base > 0.25 * h || (mid[2] > 0.03 * h && mid[1] - base > 0.15 * h));
  loft(shape, refine(HEAD, hi ? 2 : 1), {
    outline, place, weight, c: look.skin,
    paint: (mid) => (hidden(mid) ? { skip: true } : inFace(mid) ? { c: '#ffffff', uv: (p) => { const m = map(p); return [m[0] + 2, m[1]]; } } : null), // +2 marks the face, so its picture can change
  });

  const skin = look.skin;
  loft(shape, [{ y: 0, rx: 0.016, rz: 0.019 }, { y: 0.012, rx: 0.0115, rz: 0.012 }, { y: 0.017, rx: 0.002, rz: 0.002 }], {
    outline: oval(hi ? 10 : 5), weight, c: mixed(skin, '#ff9a80', 0.08),
    place: (u, v, r) => [u * h, base + (0.094 + v + r.y * 0.25) * h, (-0.113 - r.y * 1.25) * h],
  });
  for (const m of [1, -1]) {
    loft(shape, [{ y: 0, rx: 0.012, rz: 0.018 }, { y: 0.012, rx: 0.02, rz: 0.028 }, { y: 0.02, rx: 0.012, rz: 0.016 }, { y: 0.013, rx: 0.002, rz: 0.002 }], {
      outline: oval(hi ? 10 : 5), weight, c: mixed(skin, '#d86a50', 0.12), caps: false,
      place: (u, v, r) => [m * (0.112 + r.y) * h, base + (0.118 + v) * h, (0.012 + u + r.y * 0.5) * h],
      paint: (mid, i) => (i ? { c: mixed(skin, i > 1 ? '#8a3a2a' : '#a84a38', 0.32) } : null),
    });
  }
  buildHair(shape, look, d, hi, base);
}

function buildHair(shape, look, d, hi, base) {
  const h = d.hs, { style } = look;
  const weight = () => [[B.head, 1]];
  const kit = d.kit;
  // A second skin round the head. thick(front, y, a) in metres: above 0 it shows, below 0 it hides inside the head,
  // so the hairline is simply where it crosses. front is 1 at the face and -1 at the back.
  const shell = (thick, color, o = {}) => {
    const segs = o.segs || (hi ? 24 : 12), rows = o.rows || (hi ? 13 : 7), from = o.from || 0;
    const rings = [];
    for (let i = 0; i <= rows; i++) {
      const y = lerp(from, 0.298, 1 - (1 - i / rows) ** 1.25);
      let k = 0;
      while (HEAD[k + 1].y < y - 1e-6) k++;
      const a = HEAD[k], b = HEAD[k + 1], f = (y - a.y) / (b.y - a.y), bow = Math.sin(f * Math.PI) * 0.004;
      rings.push({ y, z: lerp(a.z, b.z, f), rx: lerp(a.rx, b.rx, f) + bow, rz: lerp(a.rz, b.rz, f) + bow });
    }
    const dark = mixed(color, '#000000', 0.15), light = mixed(color, '#c08a60', 0.06);
    loft(shape, rings, {
      outline: oval(segs, 2.1, 0.5), weight: o.weight || weight, tone: o.tone,
      place: (u, v, r, j) => {
        const a = ((j + 0.5) / segs) * Math.PI * 2, front = -Math.sin(a);
        const t = thick(front, r.y, a);
        const x = u, y = r.y - 0.14, z = v + r.z, l = Math.hypot(x, y, z) || 1;
        return [(x + (x / l) * t) * h, base + (0.14 + y + (y / l) * t) * h, (z + (z / l) * t) * h];
      },
      paint: (mid, i, j) => {
        const x = mid[0] / h, y = (mid[1] - base) / h - 0.14, z = mid[2] / h;
        const inside = (x / 0.119) ** 2 + (y / 0.152) ** 2 + (z / 0.122) ** 2;
        if (inside < 0.9 || (style === 'long' && z > 0.05 && y < 0.03)) return { skip: true };
        return { c: o.plain ? color : j % 3 === 0 ? dark : j % 3 === 1 ? color : light };
      },
    });
  };
  // Where the hair starts, going round from the forehead over the ears to the neck
  const line = (front, forehead, ear, nape) => (front > 0.35 ? lerp(ear, forehead, smooth(0.35, 0.8, front)) : lerp(nape, ear, smooth(-0.55, 0.35, front)));
  const grow = (y, from, size) => (y < from - 0.03 ? -0.03 : clamp((y - from) / 0.022, -1, 1) * size);
  const ball = (x, y, z, r, color, bone = B.hair, squash = 1) => {
    const rows = hi ? 8 : 3;
    const rings = Array.from({ length: rows + 1 }, (_, i) => { const a = (i / rows) * Math.PI; return { y: -Math.cos(a) * r * squash, rx: Math.max(0.002, Math.sin(a) * r), rz: Math.max(0.002, Math.sin(a) * r) }; });
    loft(shape, rings, {
      outline: oval(hi ? 12 : r < 0.04 ? 5 : 7), weight: () => [[bone, 1]],
      place: (u, v, q) => [(x + u) * h, base + (y + q.y) * h, (z + v) * h],
      paint: (mid, i, j) => ({ c: j % 2 ? color : mixed(color, '#000000', 0.2) }),
    });
  };
  // Hair that hangs or swings: rings along a path, moving with the hair bone more and more
  const tail = (path, color, hold = 0.35, segs = 5) => loft(shape, refine(path, hi ? 2 : 1), {
    outline: oval(hi ? 12 : segs),
    place: (u, v, r) => [(r.x + u) * h, base + (r.y + v * (r.up ?? 0.35)) * h, (r.z + v) * h],
    weight: (p) => { const f = clamp(hold + (path[0].y * h + base - p[1]) * 5, 0, 1); return [[B.hair, f], [B.head, 1 - f]]; },
    paint: (mid, i, j) => ({ c: j % 3 === 0 ? mixed(color, '#000000', 0.25) : j % 3 === 1 ? color : mixed(color, '#c08a60', 0.12) }),
  });
  const { hair } = look;

  if (style === 'short') {
    shell((f, y, a) => grow(y, line(f, 0.232, 0.128, 0.055), 0.017) + smooth(0.2, 0.29, y) * (0.012 + 0.03 * smooth(-0.2, 0.9, f)) + Math.sin(a * 5) * 0.003, hair);
  } else if (style === 'ponytail') {
    shell((f, y) => grow(y, line(f, 0.238, 0.14, 0.07), 0.014) + smooth(0.2, 0.29, y) * 0.008, hair);
    ball(0, 0.226, 0.135, 0.03, kit.trim, B.head);
    tail([{ x: 0, y: 0.232, z: 0.14, rx: 0.018, rz: 0.018 }, { x: 0, y: 0.232, z: 0.175, rx: 0.036, rz: 0.03 }, { x: 0, y: 0.17, z: 0.222, rx: 0.046, rz: 0.036 },
      { x: 0, y: 0.08, z: 0.228, rx: 0.042, rz: 0.034 }, { x: 0, y: 0.0, z: 0.205, rx: 0.028, rz: 0.024 }, { x: 0, y: -0.055, z: 0.185, rx: 0.003, rz: 0.003 }], hair);
  } else if (style === 'curly') {
    shell((f, y, a) => grow(y, line(f, 0.222, 0.12, 0.045), 0.04) + Math.sin(clamp((y - 0.05) / 0.25, 0, 1) * Math.PI * 0.62) * 0.03 + Math.sin(a * 6 + y * 45) * Math.sin(y * 60 + a) * (hi ? 0.007 : 0.003), hair, { segs: hi ? 26 : 13 });
  } else if (style === 'bun') {
    shell((f, y) => grow(y, line(f, 0.236, 0.135, 0.035), 0.014) + smooth(0.2, 0.29, y) * 0.01, hair);
    ball(0, 0.325, 0.055, 0.058, hair, B.head, 0.86);
    ball(0, 0.287, 0.05, 0.034, kit.trim, B.head, 0.5);
  } else if (style === 'long') {
    shell((f, y) => grow(y, line(f, 0.238, 0.1, 0.02), 0.018) + smooth(0.2, 0.29, y) * 0.012, hair);
    loft(shape, refine([{ y: 0.235, rx: 0.118, rz: 0.075 }, { y: 0.15, rx: 0.14, rz: 0.083, fine: true }, { y: 0.07, rx: 0.14, rz: 0.077, fine: true }, { y: 0, rx: 0.136, rz: 0.068 }, { y: -0.055, rx: 0.112, rz: 0.05 }, { y: -0.082, rx: 0.06, rz: 0.014 }], hi ? 2 : 1), {
      outline: oval(hi ? 18 : 8, 2.4, 0.5),
      place: (u, v, r) => [u * h, base + r.y * h, (0.082 + v * 0.95) * h],
      weight: (p) => { const f = smooth(0.12, -0.12, (p[1] - base) / h); return [[B.hair, f * 0.85], [B.head, 1 - f * 0.85]]; },
      paint: (mid, i, j) => ({ c: j % 3 === 0 ? mixed(hair, '#000000', 0.2) : j % 3 === 1 ? hair : mixed(hair, '#ffffff', 0.15) }),
    });
    for (const m of [1, -1]) tail([{ x: m * 0.112, y: 0.19, z: -0.03, rx: 0.014, rz: 0.03 }, { x: m * 0.13, y: 0.1, z: -0.03, rx: 0.018, rz: 0.034 }, { x: m * 0.122, y: 0.03, z: -0.03, rx: 0.018, rz: 0.03, fine: true }, { x: m * 0.108, y: -0.03, z: -0.035, rx: 0.004, rz: 0.006 }], hair, 0, 4);
  } else if (style === 'puffs') {
    shell((f, y) => grow(y, line(f, 0.236, 0.125, 0.06), 0.013) + smooth(0.2, 0.29, y) * 0.004, hair);
    for (const m of [1, -1]) {
      ball(m * 0.112, 0.268, 0.028, 0.068, hair, B.head, 0.95);
      ball(m * 0.082, 0.24, 0.02, 0.03, kit.trim, B.head);
    }
  } else if (style === 'cap') {
    shell((f, y) => (f > 0.3 ? -0.03 : grow(y, line(f, 0.24, 0.13, 0.05), 0.014)), hair, { rows: hi ? 10 : 5 });
    shell((f, y) => grow(y, 0.19 - 0.012 * f, 0.02) + smooth(0.22, 0.3, y) * 0.012, kit.main, { from: 0.15, rows: hi ? 10 : 6, plain: true, tone: (p) => 0.75 + 0.25 * smooth(0.17, 0.28, (p[1] - base) / h) });
    ball(0, 0.312, 0.006, 0.013, kit.trim, B.head, 0.6);
    // The peak: a curved flat shape in front, light on top and dark below
    const n = hi ? 12 : 5, rows = hi ? [0, 0.5, 1] : [0, 1];
    const point = (side, k, drop) => {
      const a = lerp(-1.15, 1.15, side), reach = 0.13 + k * 0.095 * Math.cos(a) ** 0.6;
      return [Math.sin(a) * reach * h, base + (0.2 - k * 0.028 - Math.abs(Math.sin(a)) * 0.02 * k - drop) * h, -Math.cos(a) * reach * 1.02 * h];
    };
    for (const under of [false, true]) {
      const list = rows.map((k) => ({ k, drop: under ? 0.009 : 0, c: under ? kit.deep : kit.trim }));
      shape.part++;
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) {
        const q = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]].map(([a, b]) => ({ p: point(a / n, list[b].k, list[b].drop), w: [[B.head, 1]], c: [...rgb(list[b].c), 1], uv: WHITE }));
        if (!under) q.reverse();
        shape.tri(q[0], q[1], q[2], shape.part);
        shape.tri(q[0], q[2], q[3], shape.part);
      }
    }
  }
  if (look.beard) {
    // Full round the jaw, open at the mouth, thinning out in front of the ears
    shell((f, y) => (f < -0.15 ? -0.03 : clamp((0.036 + (1 - smooth(0.45, 0.85, f)) * 0.075 - y) / 0.02, -1, 1) * 0.013), look.hair, { from: -0.004, rows: hi ? 16 : 8 });
  }
  if (look.band) {
    const t = style === 'bald' ? 0.008 : 0.02;
    const ring = (y, k) => { const f = clamp((y - 0.2) / 0.05, -1, 1); return { y, rx: (f > 0 ? lerp(0.12, 0.098, f) : lerp(0.12, 0.123, -f)) + k, rz: (f > 0 ? lerp(0.127, 0.108, f) : lerp(0.127, 0.126, -f)) + k, z: 0.002 }; };
    loft(shape, [ring(0.198, t), ring(0.226, t), ring(0.23, t - 0.014)], {
      outline: oval(hi ? 28 : 12, 2.1, 0.5), weight, c: kit.trim,
      place: (u, v, r) => [u * h, base + (r.y + (v < 0 ? 0.006 : -0.012)) * h, (v + r.z) * h],
    });
  }
}

function buildTorso(shape, look, d, hi) {
  const { s } = d, kit = d.kit, segs = hi ? 24 : 14, k = hi ? 2 : 1, half = 0.16 * s;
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
  const tuck = (y) => (look.skirt ? 1 - 0.16 * smooth(1, 0.94, y) - 0.16 * smooth(0.94, 0.87, y) : 1); // the jersey goes into a skirt, but hangs over shorts
  const place = (u, v, r) => [u * wide(r.y) * tuck(r.y) * s, r.y * s, ((r.z || 0) + v * lerp(1, look.waist, 0.6) * tuck(r.y)) * s];
  // The pattern is stretched to this body, so stripes and numbers sit in the same places on everyone
  const flat = (p, cell, mirror) => at(cell, clamp(0.5 + (mirror * p[0]) / (0.4 * s * wide(1.3)), 0.01, 0.99), clamp((p[1] / s - 0.87) / 0.6, 0.01, 0.99));
  const uvBack = (p) => flat(p, CELL.back, 1), uvFront = (p) => flat(p, CELL.front, -1);
  const tone = (p) => { const y = p[1] / s, x = Math.abs(p[0]) / s; return 1 - 0.34 * smooth(0.1, 0.17, x) * smooth(1.05, 1.22, y) * (1 - smooth(1.3, 1.39, y)) - 0.12 * smooth(1, 0.9, y); };
  loft(shape, refine([
    { y: 0.875, rx: 0.13, rz: 0.1, z: 0.006, c: '#10102a' }, { y: 0.848, rx: 0.176, rz: 0.146, z: 0.008, hard: true }, { y: 0.95, rx: 0.165, rz: 0.127, z: 0.006 },
    { y: 1.07, rx: 0.15, rz: 0.104, z: 0.002 }, { y: 1.18, rx: 0.169, rz: 0.117, z: -0.002, fine: true }, { y: 1.28, rx: 0.19, rz: 0.125, z: -0.002 },
    { y: 1.35, rx: 0.188, rz: 0.116, z: 0.002 }, { y: 1.4, rx: 0.158, rz: 0.096, z: 0.006 }, { y: 1.432, rx: 0.1, rz: 0.08, z: 0.01 },
    { y: 1.442, rx: 0.079, rz: 0.076, z: 0.01, hard: true, c: kit.trim }, { y: 1.468, rx: 0.07, rz: 0.068, z: 0.01, hard: true, c: kit.deep }, { y: 1.45, rx: 0.05, rz: 0.05, z: 0.012 },
  ], k), {
    outline: oval(segs, 2.5, 0), place, weight, tone,
    paint: (mid, i, j, ring) => {
      if (ring.c) return null;
      const side = Math.min((j + 0.5) / segs, Math.abs((j + 0.5) / segs - 0.5), 1 - (j + 0.5) / segs) < 0.75 / 14;
      if (side && mid[1] < 1.33 * s) return { c: kit.deep };
      return { c: '#ffffff', uv: mid[2] > 0.004 * s ? uvBack : uvFront };
    },
  });
  // Neck
  loft(shape, refine([{ y: 1.4, rx: 0.056, rz: 0.056, z: 0.012 }, { y: 1.47, rx: 0.05, rz: 0.053, z: 0.008, fine: true }, { y: 1.545, rx: 0.052, rz: 0.056, z: 0.004 }], k), {
    outline: oval(hi ? 18 : 8), place: (u, v, r) => [u * lerp(1, look.limb, 0.7) * s * lerp(1, look.head, 0.6), r.y * s, (r.z + v * lerp(1, look.limb, 0.6)) * s],
    weight: (p) => { const f = smooth(1.45, 1.52, p[1] / s); return [[B.neck, 1 - f], [B.head, f]]; },
    c: look.skin, tone: (p) => 1 - 0.38 * smooth(1.4, 1.5, p[1] / s),
  });
  // Seat of the shorts, or the skirt with its pleats
  const cloth = look.skirt ? mixed(kit.main, kit.deep, 0.6) : kit.shorts; // under a skirt in its own colour, so nothing dark peeps out
  const seat = look.hip * s, slim = look.skirt ? 0.88 : 1;
  loft(shape, refine([{ y: 0.96, rx: 0.14, rz: 0.1, z: 0.01 }, { y: 0.89, rx: 0.155, rz: 0.115, z: 0.012, fine: true }, { y: 0.835, rx: 0.14, rz: 0.112, z: 0.012 }, { y: 0.8, rx: 0.06, rz: 0.06, z: 0.01, fine: true }, { y: 0.795, rx: 0.004, rz: 0.004, z: 0.01 }], k), {
    outline: oval(hi ? 20 : 8, 2.3, 0.5), place: (u, v, r) => [u * seat * slim, r.y * s, (r.z + v * slim) * s],
    weight: () => [[B.hips, 1]], c: cloth, tone: (p) => 1 - 0.3 * smooth(0.86, 0.8, p[1] / s),
  });
  if (look.skirt) {
    const n = hi ? 28 : 14;
    const swing = (p) => {
      const f = smooth(0.92, 0.76, p[1] / s) * lerp(0.62, 0.78, smooth(0.06, -0.08, p[2] / s)), side = clamp(0.5 + p[0] / (0.13 * s), 0, 1);
      return [[B.hips, 1 - f], [B.thighR, f * side], [B.thighL, f * (1 - side)]];
    };
    loft(shape, refine([{ y: 0.945, rx: 0.158, rz: 0.122, c: kit.trim, once: true, hard: true }, { y: 0.93, rx: 0.162, rz: 0.128, fine: true }, { y: 0.905, rx: 0.178, rz: 0.146 }, { y: 0.83, rx: 0.21, rz: 0.178, fine: true }, { y: 0.765, rx: 0.236, rz: 0.196, c: kit.trim, once: true, hard: true }, { y: 0.748, rx: 0.241, rz: 0.201, c: kit.deep, once: true, hard: true }, { y: 0.77, rx: 0.2, rz: 0.165 }], k), {
      outline: (rx, rz, r) => oval(n)(rx, rz).map(([u, v], j) => { const f = 1 + (j % 2 ? -1 : 1) * 0.045 * smooth(0.92, 0.78, r.y); return [u * f, v * f]; }),
      place: (u, v, r) => [u * seat, r.y * s, (0.012 + v) * s], weight: swing, c: kit.main,
      paint: (mid, i, j, r) => (r.c ? null : { c: j % 2 ? kit.main : mixed(kit.main, kit.deep, 0.55) }),
    });
  }
}

function buildArm(shape, look, d, hi, m, fist, glove) {
  const { s } = d, kit = d.kit, o = m > 0 ? 0 : LEFT, k = hi ? 2 : 1, l = look.limb;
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
  const cloth = lerp(1, l, 0.5);
  const shoulder = (r) => ({ ...r, rx: r.rx * cloth, rz: r.rz * cloth });
  // Sleeve: a ball in the shoulder, so the arm can point anywhere without a gap
  loft(shape, refine([
    { y: 0.076, rx: 0.004, rz: 0.004 }, { y: 0.06, rx: 0.044, rz: 0.046, fine: true }, { y: 0.024, rx: 0.069, rz: 0.073 }, { y: -0.025, rx: 0.073, rz: 0.079 }, { y: -0.085, rx: 0.068, rz: 0.074, fine: true },
    { y: -0.135, rx: 0.069, rz: 0.075, c: kit.trim, once: true, hard: true }, { y: -0.156, rx: 0.07, rz: 0.076, c: '#14142c', once: true, hard: true }, { y: -0.135, rx: 0.046, rz: 0.048 },
  ].map(shoulder), k), {
    outline: oval(hi ? 16 : 9, 2.1), place, weight: () => [[arm, 1]], c: kit.main,
    tone: (p) => 1 - 0.18 * smooth(-0.02, -0.12, (p[1] - y0) / s),
    paint: (mid, i, j, r) => { const n = hi ? 16 : 9, q = (j + 0.5) / n; return !r.c && (q < 0.11 || q > 0.89) ? { c: kit.accent } : null; },
  });
  const band = kit.trim;
  loft(shape, refine([
    { y: -0.12, rx: 0.05, rz: 0.052 }, { y: -0.2, rx: 0.048, rz: 0.05, fine: true }, { y: -0.238, rx: 0.043, rz: 0.045 }, { y: -0.265, rx: 0.0415, rz: 0.044, z: 0.003 }, { y: -0.295, rx: 0.044, rz: 0.045 },
    { y: -0.345, rx: 0.046, rz: 0.046 }, { y: -0.42, rx: 0.038, rz: 0.037, fine: true }, { y: -0.446, rx: hi ? 0.036 : 0.041, rz: hi ? 0.035 : 0.04, c: band, once: true, hard: true }, { y: -0.45, rx: 0.041, rz: 0.04, c: band, fine: true }, { y: -0.488, rx: 0.039, rz: 0.038, c: band, once: true },
    { y: -0.492, rx: 0.03, rz: 0.03, hard: true }, { y: -0.52, rx: 0.028, rz: 0.03 },
  ].map((r) => ({ ...r, rx: r.rx * l * 1.07, rz: r.rz * l * 1.07 })), k), {
    outline: oval(hi ? 14 : 8, 2.1), place, weight, c: look.skin,
    tone: (p) => 1 - 0.4 * smooth(-0.21, -0.14, (p[1] - y0) / s),
  });
  // Hand: a closed fist round the handle, or an open mitten. Both with a thumb.
  const palm = fist
    ? [{ y: -0.5, rx: 0.028, rz: 0.028 }, { y: -0.53, rx: 0.038, rz: 0.035 }, { y: -0.562, rx: 0.044, rz: 0.042, fine: true }, { y: -0.602, rx: 0.044, rz: 0.043 }, { y: -0.63, rx: 0.034, rz: 0.034 }, { y: -0.638, rx: 0.004, rz: 0.004 }]
    : [{ y: -0.5, rx: 0.026, rz: 0.028 }, { y: -0.535, rx: 0.025, rz: 0.041 }, { y: -0.575, x: -0.003, rx: 0.024, rz: 0.046, fine: true }, { y: -0.62, x: -0.01, rx: 0.02, rz: 0.042 }, { y: -0.658, x: -0.02, rx: 0.015, rz: 0.03 }, { y: -0.672, x: -0.025, rx: 0.003, rz: 0.004 }];
  const size = lerp(1, l, 0.6) * (glove ? (fist ? 1.3 : 1.7) : 1.08), skin = glove || mixed(look.skin, '#ff8a70', 0.05);
  loft(shape, refine(palm, k), {
    outline: oval(hi ? 12 : 7, 2.5), place: (u, v, r) => place(u * size, v * size, r), weight, c: skin,
    tone: (p) => { const y = (p[1] - y0) / s; return fist ? 1 - 0.16 * smooth(-0.59, -0.61, y) : 1 - 0.1 * smooth(-0.6, -0.65, y); },
  });
  if (kit.point) loft(shape, refine([{ y: -0.6, rx: 0.017, rz: 0.017 }, { y: -0.7, rx: 0.016, rz: 0.016 }, { y: -0.715, rx: 0.003, rz: 0.003 }], k), { // an umpire's finger
    outline: oval(hi ? 10 : 5), place: (u, v, r) => place(u - 0.02, v - 0.03, r), weight: () => [[hand, 1]], c: skin,
  });
  const thumb = fist
    ? [{ x: -0.03, y: -0.528, z: -0.018, rx: 0.014, rz: 0.014 }, { x: -0.034, y: -0.56, z: -0.04, rx: 0.016, rz: 0.015 }, { x: -0.012, y: -0.59, z: -0.05, rx: 0.014, rz: 0.013 }, { x: 0.004, y: -0.6, z: -0.048, rx: 0.003, rz: 0.003 }]
    : [{ x: 0, y: -0.525, z: -0.026, rx: 0.014, rz: 0.015 }, { x: -0.006, y: -0.56, z: -0.054, rx: 0.015, rz: 0.015 }, { x: -0.014, y: -0.595, z: -0.066, rx: 0.012, rz: 0.012 }, { x: -0.018, y: -0.612, z: -0.066, rx: 0.003, rz: 0.003 }];
  loft(shape, refine(thumb, k), { outline: oval(hi ? 10 : 4), place: glove ? (u, v, r) => place(u * 1.5, v * 1.5, r) : place, weight: () => [[hand, 1]], c: skin });
}

// A shoe's outline: flat sole, then up and over. Heights are parts of the ring's height, except the sole's.
const SHOE = [[-0.72, 0], [0.72, 0], [1, 0.24], [0.97, 0.5], [0.68, 0.87], [0, 1], [-0.68, 0.87], [-0.97, 0.5], [-1, 0.24]];
const SHOE_HI = [[-0.8, 0], [0, 0], [0.8, 0], [0.96, 0.06], [1.02, 0.16], [1, 0.26], [0.99, 0.42], [0.93, 0.6], [0.8, 0.78], [0.55, 0.92], [0.25, 0.99], [0, 1], [-0.25, 0.99], [-0.55, 0.92], [-0.8, 0.78], [-0.93, 0.6], [-0.99, 0.42], [-1, 0.26], [-1.02, 0.16], [-0.96, 0.06]];

function buildLeg(shape, look, d, hi, m, pads) {
  const { s } = d, kit = d.kit, o = m > 0 ? 0 : LEFT, k = hi ? 2 : 1, l = look.limb;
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
  const leg = look.skirt
    ? [{ y: 0.06, rx: 0.004, rz: 0.004, z: 0.02 }, { y: 0.045, rx: 0.045, rz: 0.05, z: 0.02, fine: true }, { y: 0, rx: 0.074, rz: 0.076, z: 0.018 }, { y: -0.12, rx: 0.08, rz: 0.085, z: 0.004, c: kit.deep, once: true, hard: true }, { y: -0.11, rx: 0.06, rz: 0.06 }]
    : [{ y: 0.082, rx: 0.004, rz: 0.004, z: 0.016 }, { y: 0.062, rx: 0.052, rz: 0.058, z: 0.016, fine: true }, { y: 0.02, rx: 0.083, rz: 0.088, z: 0.016 }, { y: -0.08, rx: 0.095, rz: 0.106, z: 0.008 }, { y: -0.2, rx: 0.1, rz: 0.106, z: 0.004, c: kit.trim, once: true, hard: true }, { y: -0.217, rx: 0.101, rz: 0.107, z: 0.004, c: '#0c0c20', once: true, hard: true }, { y: -0.195, rx: 0.07, rz: 0.072, z: 0.002 }];
  loft(shape, refine(leg.map(fit(lerp(1, l, 0.7))), k), {
    outline: oval(hi ? 16 : 9, 2.1), place, weight: () => [[thigh, 1]], c: look.skirt ? mixed(kit.main, kit.deep, 0.6) : kit.shorts,
    tone: (p) => 1 - 0.25 * smooth(0.03, -0.05, (m * (p[0] - x0)) / s),
    paint: (mid, i, j, r) => { const n = hi ? 16 : 9, q = (j + 0.5) / n; return !look.skirt && !r.c && (q < 0.11 || q > 0.89) ? { c: kit.main } : null; },
  });
  const sock = '#f4f6ff';
  loft(shape, refine([
    { y: look.skirt ? -0.09 : -0.17, rx: 0.074, rz: 0.077 }, { y: -0.27, rx: 0.068, rz: 0.07, fine: !look.skirt }, { y: -0.36, rx: 0.056, rz: 0.057 }, { y: -0.415, rx: 0.052, rz: 0.055, z: -0.003 }, { y: -0.47, rx: 0.049, rz: 0.053, z: 0.004 },
    { y: -0.545, rx: 0.053, rz: 0.058, z: 0.013 }, { y: -0.625, rx: hi ? 0.046 : 0.05, rz: hi ? 0.049 : 0.053, z: 0.011, c: kit.main, once: true, hard: true }, { y: -0.632, rx: 0.05, rz: 0.053, z: 0.011, c: kit.main, once: true, fine: true }, { y: -0.655, rx: 0.048, rz: 0.05, z: 0.01, c: sock }, { y: -0.75, rx: 0.036, rz: 0.039, z: 0.004, c: sock }, { y: -0.82, rx: 0.037, rz: 0.042, c: sock },
  ].map(fit(l * 1.07)), k), {
    outline: oval(hi ? 14 : 8, 2.1), place, weight, c: look.skin,
    tone: (p) => 1 - 0.42 * smooth(look.skirt ? -0.24 : -0.27, look.skirt ? -0.12 : -0.2, (p[1] - y0) / s),
  });
  if (pads) loft(shape, refine([
    { y: -0.35, rx: 0.058, rz: 0.062, z: -0.006, c: kit.main }, { y: -0.375, rx: 0.078, rz: 0.088, z: -0.012, c: kit.main }, { y: -0.44, rx: 0.076, rz: 0.088, z: -0.006, hard: true }, { y: -0.55, rx: 0.076, rz: 0.088, z: 0.006 },
    { y: -0.7, rx: 0.064, rz: 0.072, z: -0.004 }, { y: -0.79, rx: 0.058, rz: 0.066, z: -0.006 }, { y: -0.795, rx: 0.04, rz: 0.044 },
  ].map(fit(lerp(1, l, 0.6))), k), { outline: oval(hi ? 14 : 8, 2.8), place, weight, c: '#f4f6ff', tone: (p) => 1 - 0.14 * smooth(-0.6, -0.8, (p[1] - y0) / s) });
  // Shoe, from heel to toe. A little big, which keeps the feet readable from far away.
  const w = 1.18 * lerp(1, l, 0.4), base = hi ? SHOE_HI : SHOE, sole = hi ? 5 : 2;
  const rings = [
    { y: 0.086, rx: 0.026, rz: 0.06 }, { y: 0.072, rx: 0.037, rz: 0.082 }, { y: 0.03, rx: 0.042, rz: 0.104, fine: true }, { y: -0.018, rx: 0.042, rz: 0.112 },
    { y: -0.07, rx: 0.047, rz: 0.088 }, { y: -0.125, rx: 0.053, rz: 0.066 }, { y: -0.18, rx: 0.049, rz: 0.054 }, { y: -0.212, rx: 0.031, rz: 0.043 },
  ];
  loft(shape, refine(rings, 1, hi), {
    outline: (rx, rz) => base.map(([u, v], j) => [u * rx * w, (j > 1 && j <= sole) || j >= base.length - (hi ? 3 : 1) ? Math.min(v * rz, 0.026) : v * rz]),
    place: (u, v, r) => [x0 + m * (u - 0.004 - smooth(-0.05, -0.2, r.y) * 0.006) * s, (v + smooth(-0.16, -0.21, r.y) * 0.008) * s, r.y * s * 1.06],
    weight: (p) => { const f = smooth(-0.095, -0.15, p[2] / s); return [[foot, 1 - f], [toe, f]]; },
    caps: true, c: kit.main,
    paint: (mid, i, j) => {
      const n = base.length;
      if (j < sole || j >= n - (hi ? 4 : 1)) return { c: j < (hi ? 2 : 1) ? '#c9cfe6' : '#ffffff' };
      const z = mid[2] / s, y = mid[1] / s;
      if (z > 0.045) return { c: kit.trim };
      if (y > 0.066 && Math.abs(mid[0] - x0) < 0.03 * s && z < 0) return { c: '#ffffff' };
      if (z < -0.005 && z > -0.062 && y < 0.075) return { c: '#ffffff' };
      return z < -0.17 ? { c: kit.deep } : null;
    },
    tone: (p) => 0.86 + 0.14 * smooth(0, 0.03, p[1] / s),
  });
}

function buildRacket(shape, d, hi) {
  const kit = d.kit, weight = () => [[B.gear, 1]], glow = '#' + new Color(kit.glow).getHexString();
  const { sweet, a, b } = RACKET, neck = sweet - b;
  loft(shape, [
    { y: -0.078, rx: 0.0205, rz: 0.0205, c: kit.main }, { y: -0.064, rx: 0.0175, rz: 0.0175, c: '#1a1c33', hard: true }, { y: 0.07, rx: 0.0165, rz: 0.0165, c: kit.trim, hard: true },
    { y: 0.09, rx: 0.0155, rz: 0.0155, c: '#eef2ff', hard: true }, { y: 0.115, rx: 0.0085, rz: 0.0085, c: '#eef2ff' }, { y: neck - 0.05, rx: 0.0075, rz: 0.0075, c: glow }, { y: neck + 0.004, rx: 0.015, rz: 0.0095 },
  ], { outline: oval(hi ? 10 : 4, 2, 0.5), weight, paint: (mid, i) => (i >= 5 ? { c: glow, glow: 0.9 } : null) });
  // The frame round the strings: a thin bright tube, white where the strings are pulled tightest
  const n = hi ? 40 : 20, ringOf = oval(hi ? 6 : 3, 2, 0);
  const rings = Array.from({ length: n + 1 }, (_, i) => ({ y: (i / n) * Math.PI * 2, rx: 0.0125, rz: 0.0115 }));
  loft(shape, rings, {
    outline: ringOf, weight,
    place: (u, v, r) => { const q = r.y, sx = Math.sin(q), sy = -Math.cos(q); return [sx * (a + u), sweet + sy * (b + u), v]; },
    paint: (mid) => { const y = (mid[1] - sweet) / b; return y > 0.72 || (Math.abs(y) < 0.16) ? { c: '#ffffff', glow: 0.75 } : { c: glow, glow: 1 }; },
  });
}

function buildBat(shape, d, hi) {
  const kit = d.kit, weight = () => [[B.gear, 1]], wood = '#e9c48c';
  loft(shape, refine([
    { y: -0.215, rx: 0.014, rz: 0.014, c: kit.main }, { y: -0.21, rx: 0.02, rz: 0.02, c: kit.main }, { y: -0.196, rx: 0.018, rz: 0.018, c: kit.main }, { y: 0.075, rx: 0.0165, rz: 0.0175, c: wood, hard: true }, { y: 0.11, rx: 0.014, rz: 0.014 },
  ], 1), { outline: oval(hi ? 12 : 7), weight, paint: (mid, i) => (i === 2 ? { c: Math.floor((mid[1] + 1) * 30) % 2 ? kit.main : kit.deep } : null) });
  // Blade: flat face at -z, a ridge down the back
  const pts = hi ? [[1, -0.75], [1.02, -0.3], [0.96, 0.05], [0.6, 0.55], [0.18, 0.98], [-0.18, 0.98], [-0.6, 0.55], [-0.96, 0.05], [-1.02, -0.3], [-1, -0.75], [-0.9, -1], [0, -1.04], [0.9, -1]] : [[1, -0.6], [0.96, 0.05], [0.18, 1], [-0.18, 1], [-0.96, 0.05], [-1, -0.6], [-0.88, -1], [0.88, -1]];
  loft(shape, refine([
    { y: 0.075, rx: 0.02, rz: 0.016 }, { y: 0.115, rx: 0.052, rz: 0.018 }, { y: 0.15, rx: 0.057, rz: 0.022 }, { y: 0.27, rx: 0.0575, rz: 0.028 }, { y: 0.36, rx: 0.0575, rz: 0.034 }, { y: 0.5, rx: 0.0575, rz: 0.036 }, { y: 0.6, rx: 0.057, rz: 0.026 }, { y: 0.632, rx: 0.045, rz: 0.018 },
  ], hi ? 2 : 1), {
    outline: (rx, rz) => pts.map(([u, v]) => [u * rx, v * rz]), weight, caps: true, c: wood,
    paint: (mid) => {
      if (mid[1] > 0.14 && mid[1] < 0.27) return { c: kit.main };
      if (mid[1] > 0.27 && mid[1] < 0.31 && mid[2] < 0) return { c: kit.trim };
      if (mid[1] > 0.36 && mid[1] < 0.5 && mid[2] > 0.004) return { c: kit.deep };
      return mid[1] > 0.6 ? { c: '#b98a52' } : null;
    },
  });
}

export function buildBody(look, kit, { detail, gear, hand }) {
  const hi = detail > 1, d = { ...measure(look), kit }, shape = new Shape();
  buildTorso(shape, look, d, hi);
  buildHead(shape, look, d, hi);
  const racketSide = hand === 'left' ? -1 : 1, batting = gear === 'bat', glove = batting ? '#f4f6ff' : kit.gloves;
  for (const m of [1, -1]) {
    buildArm(shape, look, d, hi, m, batting || kit.point || (gear === 'racket' && m === racketSide), glove);
    buildLeg(shape, look, d, hi, m, batting || kit.pads);
  }
  if (gear === 'racket') buildRacket(shape, d, hi);
  if (gear === 'bat') buildBat(shape, d, hi);
  return shape.build();
}

// ---------------------------------------------------------------- texture

const FONT = '"Arial Black", "Segoe UI Black", Roboto, "Noto Sans", system-ui, sans-serif';

function paintJersey(g, x0, back, kit, name, number) {
  g.save();
  g.beginPath();
  g.rect(x0, 0, 256, 256);
  g.clip();
  g.translate(x0 + 128, 0);
  g.scale(256 / 40, 256 / 60); // centimetres now: x -20..20, y 0 (collar) .. 60 (hem)
  const base = g.createLinearGradient(0, 4, 0, 58);
  base.addColorStop(0, mixed(kit.main, '#ffffff', 0.1));
  base.addColorStop(0.45, kit.main);
  base.addColorStop(1, mixed(kit.main, kit.deep, 0.75));
  g.fillStyle = base;
  g.fillRect(-20, 0, 40, 60);
  const band = (pts, color, alpha = 1) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  };
  // Shoulder yoke, then slanted speed stripes at the bottom, and a hem
  band([[-20, 0], [20, 0], [20, 9], [0, back ? 5.5 : 12], [-20, 9]], kit.deep);
  band([[-20, 9], [0, back ? 5.5 : 12], [20, 9], [20, 10.4], [0, back ? 6.9 : 13.6], [-20, 10.4]], kit.trim);
  for (let i = 0; i < 4; i++) band([[-20, 47 - i * 3.4], [20, 38 - i * 3.4], [20, 39.7 - i * 3.4], [-20, 48.7 - i * 3.4]], kit.deep, 0.42 - i * 0.09);
  band([[-20, 50], [20, 41], [20, 60], [-20, 60]], kit.deep, 0.75);
  band([[-20, 57.6], [20, 57.6], [20, 60], [-20, 60]], kit.trim);
  const word = (t, x, y, size, width, fill, edge, line) => {
    g.save();
    g.translate(x, y);
    g.scale(0.1, 0.1); // big font numbers, because browsers round small ones
    g.font = `900 ${size * 10}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = g.measureText(t).width;
    if (w > width * 10) g.scale((width * 10) / w, 1);
    g.lineJoin = 'round';
    g.lineWidth = line * 10;
    g.strokeStyle = edge;
    if (line) g.strokeText(t, 0, 0);
    g.fillStyle = fill;
    g.fillText(t, 0, 0);
    g.restore();
  };
  const text = String(number ?? '').slice(0, 2), label = String(name || '').toUpperCase().slice(0, 12);
  if (back) {
    word(label, 0, 14.6, 6.2, 25, kit.accent, kit.deep, 1.1);
    word(text, 0, 31.5, 25, 25, kit.accent, kit.deep, 3);
  } else {
    word(text, 0, 26, 13, 16, kit.accent, kit.deep, 2);
    word('AIR', 8.6, 16.6, 3.4, 7, kit.accent, kit.deep, 0);
    band([[-11.5, 15], [-6, 15], [-7.4, 18.2], [-9.4, 18.2]], kit.trim); // a small badge
  }
  // A soft crease down the spine or chest, so big flat areas have some form
  const crease = g.createLinearGradient(-5, 0, 5, 0);
  crease.addColorStop(0, 'rgba(0,0,30,0)');
  crease.addColorStop(0.5, `rgba(0,0,30,${back ? 0.13 : 0.08})`);
  crease.addColorStop(1, 'rgba(0,0,30,0)');
  g.fillStyle = crease;
  g.fillRect(-5, 9, 10, 48);
  g.restore();
}

// One face. mood: 0 calm, 1 shout, 2 sad, 3 eyes shut. Units: thousandths of the 0.26 m the square covers.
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
  const ellipse = (x, y, a, b, fill, tilt = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, a, b, tilt, 0, 7); g.fill(); };
  const soft = (x, y, r, color, alpha) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r), c = new Color(color);
    const s = `${Math.round(c.getHex() >> 16)},${(c.getHex() >> 8) & 255},${c.getHex() & 255}`;
    q.addColorStop(0, `rgba(${s},${alpha})`);
    q.addColorStop(1, `rgba(${s},0)`);
    g.fillStyle = q;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const line = (color, width, draw) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); draw(); g.stroke(); };
  const shade = mixed(look.skin, '#5a1a18', 0.45), ink = '#1a1020', brow = look.style === 'bald' ? '#17100e' : mixed(look.hair, '#120808', 0.45);
  soft(0, 262, 90, shade, 0.4);
  for (const m of [-1, 1]) soft(m * 72, 80, 34, '#ff5a4a', look.kid || look.lashes ? 0.3 : 0.18);
  soft(0, 78, 20, shade, 0.45); // under the nose
  if (look.freckles) for (const [x, y] of [[-66, 92], [-54, 84], [-76, 82], [66, 92], [54, 84], [76, 82]]) ellipse(x, y, 2.6, 2.6, mixed(look.skin, '#a8522a', 0.6));
  if (look.beard) {
    g.fillStyle = look.hair;
    g.beginPath();
    g.moveTo(-130, 128); g.quadraticCurveTo(-98, 100, -78, 60); g.quadraticCurveTo(-50, 84, -14, 84); g.quadraticCurveTo(0, 78, 14, 84); g.quadraticCurveTo(50, 84, 78, 60); g.quadraticCurveTo(98, 100, 130, 128);
    g.lineTo(130, 0); g.lineTo(-130, 0);
    g.fill();
  }
  const big = look.kid ? 1.14 : look.lashes ? 1.08 : 1;
  for (const m of [-1, 1]) {
    const x = m * 47, y = 131;
    if (mood === 3) {
      line(ink, 7, () => { g.moveTo(x - 23, y - 2); g.quadraticCurveTo(x, y - 17, x + 23, y - 2); });
    } else {
      const open = (mood === 1 ? 1.06 : mood === 2 ? 0.82 : 0.96) * big, a = 23 * big, b = 28 * open;
      soft(x, y + 2, 42, shade, 0.4);
      ellipse(x, y, a, b, '#ffffff');
      g.save();
      g.beginPath();
      g.ellipse(x, y, a, b, 0, 0, 7);
      g.clip();
      const ix = x - m * 3, iy = y - (mood === 2 ? 6 : 1);
      ellipse(ix, iy, 17 * big, 20 * big, mixed(look.eyes, '#000000', 0.45));
      ellipse(ix, iy - 3, 13.5 * big, 15 * big, look.eyes);
      ellipse(ix, iy, 9 * big, 11.5 * big, '#0c0a14');
      ellipse(ix + 6, iy + 8, 5.6 * big, 6 * big, '#ffffff');
      g.fillStyle = 'rgba(20,10,40,.28)';
      g.fillRect(x - 40, y + b * 0.62, 80, 30);
      g.restore();
      line(ink, 6.5, () => { g.moveTo(x - a, y + b * 0.3); g.quadraticCurveTo(x, y + b * 1.62, x + a, y + b * 0.3); });
      if (look.lashes) line(ink, 5.5, () => { g.moveTo(x + m * a * 0.95, y + b * 0.36); g.lineTo(x + m * (a + 10), y + b * 0.72); });
    }
    // Brows do most of the acting: down and in for effort, up in the middle for sad
    const lift = mood === 1 ? 6 : mood === 2 ? 2 : 0, inner = mood === 1 ? -9 : mood === 2 ? 13 : -3, outer = mood === 1 ? 5 : mood === 2 ? -8 : -1;
    line(brow, look.lashes ? 8.5 : 12.5, () => {
      const by = 180 * (look.kid ? 1.015 : 1) + lift;
      g.moveTo(x - m * 25, by + inner);
      g.quadraticCurveTo(x + m * 4, by + 11, x + m * 27, by + outer);
    });
  }
  const lip = look.beard ? '#c8705c' : mixed(look.skin, '#a01c2c', look.lashes ? 0.62 : 0.42);
  if (mood === 1) { // a big open smile that also works as an effort shout
    g.fillStyle = '#5c1020';
    g.beginPath();
    g.moveTo(-35, 66); g.quadraticCurveTo(0, 60, 35, 66); g.quadraticCurveTo(30, 24, 0, 23); g.quadraticCurveTo(-30, 24, -35, 66);
    g.fill();
    g.save();
    g.clip();
    ellipse(0, 28, 20, 12, '#e8606a');
    g.fillStyle = '#ffffff';
    g.fillRect(-40, 54, 80, 14);
    g.restore();
    line(lip, 5, () => { g.moveTo(-35, 66); g.quadraticCurveTo(0, 60, 35, 66); g.quadraticCurveTo(30, 24, 0, 23); g.quadraticCurveTo(-30, 24, -35, 66); });
  } else if (mood === 2) {
    line(mixed(lip, '#300818', 0.4), 7, () => { g.moveTo(-22, 44); g.quadraticCurveTo(0, 62, 22, 44); });
  } else {
    // A grin with teeth: a thin line would disappear at 12 m
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(-30, 62); g.quadraticCurveTo(0, 52, 30, 62); g.quadraticCurveTo(20, 38, 0, 38); g.quadraticCurveTo(-20, 38, -30, 62);
    g.fill();
    line(mixed(lip, '#300818', 0.35), 5, () => { g.moveTo(-33, 65); g.quadraticCurveTo(0, 52, 33, 65); });
    line(lip, 5, () => { g.moveTo(-30, 60); g.quadraticCurveTo(-20, 37, 0, 37); g.quadraticCurveTo(20, 37, 30, 60); });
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
  paintJersey(g, 0, true, kit, name, number);
  paintJersey(g, 256, false, kit, name, number);
  for (let i = 0; i < FACES; i++) paintFace(g, i * 128, look, i);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
