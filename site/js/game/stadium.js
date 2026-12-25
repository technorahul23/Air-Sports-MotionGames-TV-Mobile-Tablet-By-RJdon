// The cricket stadium: a round ground under six floodlight towers, two tiers of fans, LED boards, big screens and a night sky.
// All light is painted in or baked at the start. After that only a few shader values change each frame,
// so nothing is made, uploaded or measured during play.
// Angles run clockwise from the far end (the bowler's): 0 is far, a quarter turn is right, half a turn is behind the batter.
import {
  Mesh, Object3D, Matrix4, BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedBufferAttribute, PlaneGeometry,
  BoxGeometry, CylinderGeometry, SphereGeometry, ShaderMaterial, HemisphereLight, DirectionalLight, UniformsUtils, UniformsLib,
  AdditiveBlending, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, DoubleSide, Color, Vector2, Vector3, Vector4, Box3,
} from '../../lib/three/three.module.js';
import {
  ROW, SHEET, GLYPHS, WIDTHS, LABELS, AREAS, BOXES, HALL, FANS, DECALS, dice,
  ledTexture, groundTexture, grassTexture, decalTexture, crowdTexture, hallTexture, skyTexture, glowTexture,
} from './stadium-parts.js';

export { WORDS } from './stadium-parts.js';
export const GROUND = { rope: 60, stumps: 10.06, crease: 8.84 };

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const SPAN = 136;                     // metres across the ground's picture
const BOARDS = 64.2, WALL = 67;       // how far out the LED boards and the first row are
const LOWER = { r: 67.6, y: 2.3, rise: 0.74, rows: 8 }, UPPER = { r: 75.8, y: 10.2, rise: 0.95 };
const DEPTH = 1.25;                   // of one row
const TOWERS = [30, 90, 150, 210, 270, 330].map((d) => d * DEG), MAST = 93, HEAD = 24.3; // floodlights
const MOON = 15.2 * DEG, HEAVEN = 400;   // where the moon stands, and how far away it and the stars are
// The ring is cut like a cake, so slices behind the camera cost nothing. The batter sees one quarter of the stands and two eighths of the crowd.
const QUARTERS = 4, EIGHTHS = 8;
const SCREENS = [-17.7 * DEG, 162.3 * DEG], SCREEN = { r: 87.4, y: 16.1, w: 17.6, h: 8.4 };
const LINES = { name: [0, 12], runs: [12, 6], over: [18, 4], target: [22, 3] }, SLOTS = 25; // letters on a big screen: first and how many

const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v) => Math.min(1, Math.max(0, v));

// ---------------------------------------------------------------- Building

const LIT = 0, STRIP = 1, LAMP = 2, SELF = 8; // what a surface is lit by: the floodlights, itself, one tower (2 to 7), or always the same
const color = new Color(), v3 = new Vector3(), n3 = new Vector3(), upright = new Matrix4(), placed = new Object3D();
const strip = (name) => { const [a, b] = HALL[name]; return [1 - (b - 1) / HALL.size, 1 - (a + 1) / HALL.size]; }; // bottom and top of a picture strip
const SEATS = strip('seats'), GLASS = strip('glass'), CITY = strip('city'), LAMPS = strip('lamps');

// Cuts a mesh's place into boxes, because one ball round a whole slice is nearly always in view
function tight(mesh, boxes) {
  const list = Object.values(boxes);
  mesh.intersectsFrustum = ({ planes }) => {
    for (let i = 0; i < list.length; i++) {
      const { min, max } = list[i];
      let k = 0;
      for (; k < 4; k++) { // the four sides. The stands are drawn however far away they are.
        const { normal: n, constant } = planes[k];
        if ((n.x > 0 ? max.x : min.x) * n.x + (n.y > 0 ? max.y : min.y) * n.y + (n.z > 0 ? max.z : min.z) * n.z + constant < 0) break;
      }
      if (k === 4) return true;
    }
    return false;
  };
  return mesh;
}
const slice = (a, n, shift) => ((Math.floor(a / TAU * n + shift) % n) + n) % n;

// Collects shapes into one list, with the light painted into the colours
class Kit {
  constructor(step) {
    this.step = step; // longest piece of a curve, as an angle
    this.pos = [];
    this.look = [];
    this.uv = [];
    this.idx = [];
    this.at(0, 0);
  }

  vertex(x, y, z, c, gain, group, u = 0.5, v = 0.985) {
    this.pos.push(x, y, z);
    this.look.push(c.r * gain, c.g * gain, c.b * gain, group);
    this.uv.push(u, v); // by default a white spot of the texture
    return this.pos.length / 3 - 1;
  }

  // A strip from angle a1 to a2, from (r1, y1) up to (r2, y2). Going up or outwards it faces the middle of the ground.
  // r and y may be functions of 0..1 along the strip. gain may be [bottom, top]. tex = [picture strip, metres per repeat].
  arc(a1, a2, r1, y1, r2, y2, hex, { gain = 1, group = LIT, tex = null, step = this.step } = {}) {
    const n = Math.max(1, Math.ceil((a2 - a1) / step - 0.01)), of = (v, f) => (typeof v === 'function' ? v(f) : v), gains = Array.isArray(gain) ? gain : [gain, gain];
    for (let i = 0; i <= n; i++) {
      const f = i / n, a = lerp(a1, a2, f), sin = Math.sin(a), cos = Math.cos(a);
      for (let end = 0; end < 2; end++) {
        const r = of(end ? r2 : r1, f), y = of(end ? y2 : y1, f);
        color.set(hex);
        this.vertex(sin * r, y, -cos * r, color, gains[end], group, tex ? a * (of(r1, f) + of(r2, f)) / 2 / tex[1] : 0.5, tex ? tex[0][end] : 0.985);
      }
      const k = this.pos.length / 3;
      if (i) this.idx.push(k - 4, k - 2, k - 1, k - 4, k - 1, k - 3);
    }
  }

  // The end wall of a stand: from the ground up to a line of [r, y] points, seen from both sides
  end(a, points, hex) {
    const sin = Math.sin(a), cos = Math.cos(a), first = this.pos.length / 3;
    color.set(hex);
    for (const [r, y] of points) { this.vertex(sin * r, 0, -cos * r, color, 0.35, LIT); this.vertex(sin * r, y, -cos * r, color, 0.8, LIT); }
    for (let i = 0; i < points.length - 1; i++) {
      const k = first + i * 2;
      this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1, k, k + 3, k + 2, k, k + 1, k + 3);
    }
  }

  // The shapes below stand r metres out at angle a: x to the right as seen from the middle, z towards the middle
  at(a, r) {
    placed.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r);
    placed.rotation.set(0, -a, 0);
    placed.scale.set(1, 1, 1);
    placed.updateMatrix();
    upright.copy(placed.matrix);
    return this;
  }

  // Any three.js shape. Lit from above and from the ground's side, unless it shines itself.
  shape(geo, hex, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, group = LIT, gain = 1 } = {}) {
    const p = geo.attributes.position, n = geo.attributes.normal, first = this.pos.length / 3;
    placed.position.set(x, y, z);
    placed.rotation.set(rx, ry, rz, 'YXZ');
    placed.scale.set(...(Array.isArray(s) ? s : [s, s, s]));
    placed.updateMatrix();
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i).applyMatrix4(placed.matrix).applyMatrix4(upright);
      n3.fromBufferAttribute(n, i).transformDirection(placed.matrix);
      const light = group ? 1 : 0.36 + 0.42 * Math.max(0, n3.y) + 0.34 * Math.max(0, n3.z) + 0.14 * Math.abs(n3.x) - 0.14 * Math.max(0, -n3.y);
      color.set(hex);
      if (!group) color.b *= 1.12 - 0.12 * light; // shade is a little blue
      this.vertex(v3.x, v3.y, v3.z, color, light * gain, group);
    }
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i++) this.idx.push(first + (geo.index ? geo.index.getX(i) : i));
    geo.dispose();
  }

  box(w, h, d, hex, x, y, z, more) { this.shape(new BoxGeometry(w, h, d), hex, x, y, z, more); }

  // A bar between two points
  bar(x1, y1, z1, x2, y2, z2, r, hex, sides = 3, more = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    const geo = new CylinderGeometry(r, r, len, sides, 1, true).rotateX(Math.PI / 2);
    this.shape(geo, hex, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, { ry: Math.atan2(x2 - x1, z2 - z1), rx: -Math.asin((y2 - y1) / len), ...more });
  }

  // A flat picture facing the middle, w wide and h high, leaning by rx
  card(w, h, hex, x, y, z, { u1 = 0.5, u2 = 0.5, tex = null, rx = 0, ry = 0, group = LIT, gain = 1 } = {}) {
    placed.position.set(x, y, z);
    placed.rotation.set(rx, ry, 0, 'YXZ');
    placed.scale.set(1, 1, 1);
    placed.updateMatrix();
    const k = this.pos.length / 3;
    color.set(hex);
    for (const [cx, cy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      v3.set((cx - 0.5) * w, (cy - 0.5) * h, 0).applyMatrix4(placed.matrix).applyMatrix4(upright);
      this.vertex(v3.x, v3.y, v3.z, color, gain, group, lerp(u1, u2, cx), tex ? tex[cy] : 0.985);
    }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  // One mesh per slice of the cake, by where the middle of each triangle is
  build(material) {
    const { pos, look, uv, idx } = this, parts = Array.from({ length: QUARTERS }, () => ({ of: new Map(), idx: [], boxes: {} }));
    for (let i = 0; i < idx.length; i += 3) {
      let x = 0, z = 0;
      for (let k = 0; k < 3; k++) { x += pos[idx[i + k] * 3]; z += pos[idx[i + k] * 3 + 2]; }
      const a = Math.atan2(x, -z), part = parts[slice(a, QUARTERS, 0.5)], key = Math.round(a / TAU * 24) + (Math.hypot(x, z) > 360 ? 100 : 0);
      const box = part.boxes[key] || (part.boxes[key] = new Box3());
      for (let k = 0; k < 3; k++) {
        const v = idx[i + k];
        let n = part.of.get(v);
        if (n === undefined) { n = part.of.size; part.of.set(v, n); }
        part.idx.push(n);
        box.expandByPoint(v3.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
      }
    }
    return parts.map((part) => {
      const g = new BufferGeometry(), keys = [...part.of.keys()], take = (from, n) => new BufferAttribute(new Float32Array(keys.flatMap((v) => from.slice(v * n, v * n + n))), n);
      g.setAttribute('position', take(pos, 3));
      g.setAttribute('look', take(look, 4));
      g.setAttribute('uv', take(uv, 2));
      g.setIndex(part.idx);
      return tight(new Mesh(g, material), part.boxes);
    });
  }
}

// The stands, clockwise. rows: how many the upper tier has. roof: height of its front edge, 0 for open sky.
const HALF = [
  { from: 11, to: 24.6, rows: 3, roof: 0 }, { from: 26, to: 49, rows: 5, roof: 17 },
  { from: 50.5, to: 69, rows: 9, roof: 23.4 }, { from: 70.5, to: 109.5, rows: 5, roof: 16.8 },
  { from: 111, to: 129.5, rows: 9, roof: 23.4 }, { from: 131, to: 154, rows: 5, roof: 17 }, { from: 155.4, to: 169, rows: 3, roof: 0 },
];
const STANDS = [...HALF, ...HALF.map((s) => ({ ...s, from: s.from + 180, to: s.to + 180 })), { from: 171, to: 189, rows: 0, roof: 0 }];

// Everything that stands still, all in one kit. crowd gets one entry per card of fans, glows one per lamp.
function buildHall(high, crowd, glows, flags) {
  const kit = new Kit((high ? 2.5 : 5) * DEG), rnd = dice(321), gap = high ? 0.66 : 0.82;
  const all = (r1, y1, r2, y2, hex, more) => kit.arc(0, TAU, r1, y1, r2, y2, hex, more);

  // Behind the boards: their backs, a walkway, and the wall under the first row with a line of light
  all(BOARDS + 0.25, 1.78, BOARDS + 0.55, 1.78, '#8f7bff', { gain: 0.7 });
  all(WALL, 0, WALL, 2.05, '#33208a', { gain: [0.35, 0.95] });
  all(WALL - 0.03, 2.05, WALL - 0.03, 2.25, '#ff5fb8', { gain: 0.95, group: STRIP });

  const fans = (a1, a2, r, y, light, team, share) => {
    const cards = Math.max(1, Math.round((a2 - a1) * r / (gap * 4))), width = (a2 - a1) / cards;
    for (let i = 0; i < cards; i++) {
      const a = a1 + (i + 0.5) * width;
      color.set(team === 1 ? '#ff7d18' : team === 0 ? '#1c86f5' : '#c9c4ff').offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.1);
      crowd.push({ a, y, pos: [Math.sin(a) * r, y, -Math.cos(a) * r, width * r], look: [rnd() * 60, (a / TAU + 1) % 1, light, share], team: [color.r, color.g, color.b, team] });
      // Nobody waves a flag right in front of a big screen
      const clear = y < UPPER.y || SCREENS.every((t) => Math.cos(a - t) < 0.992);
      if (share && rnd() < (high ? 0.05 : 0.032) && clear) flags.push([Math.sin(a) * (r - 0.3), y + 0.9, -Math.cos(a) * (r - 0.3), 1.6 + rnd() * 0.8, rnd(), (team === 1 ? 2 : team === 0 ? 0 : rnd() < 0.5 ? 0 : 2) + (rnd() < 0.5 ? 1 : 0), 0, a]);
    }
  };
  // Seats, fans and steps of one tier. dark: how much of the light the roof takes away.
  const tier = (from, to, { r, y, rise }, rows, light, dark, seed) => {
    const bays = Math.max(1, Math.round((to - from) * r / 11.5)), aisle = 1.35 / r, bay = (to - from) / bays;
    for (let i = 0; i < rows; i++) {
      const r1 = r + i * DEPTH, y1 = y + i * rise, lit = light * (1 - dark * i / 9);
      if (high) {
        kit.arc(from, to, r1, y1, r1 + DEPTH, y1, '#5a46b8', { gain: lit * 0.4 });
        kit.arc(from, to, r1 + DEPTH, y1, r1 + DEPTH, y1 + rise, '#ffffff', { gain: lit * 0.7, tex: [SEATS, 4.8] });
      } else kit.arc(from, to, r1, y1, r1 + DEPTH, y1 + rise, '#ffffff', { gain: lit * 0.62, tex: [SEATS, 4.8] });
      for (let b = 0; b < bays; b++) {
        const pick = Math.sin(seed + b * 2.399) * 0.5 + 0.5, team = pick < 0.4 ? 0 : pick < 0.8 ? 1 : 2; // most bays belong to one team
        fans(from + b * bay + aisle / 2, from + (b + 1) * bay - aisle / 2, r1 + DEPTH * 0.5, y1 + rise * 0.35 + 0.05, lit, team, team === 2 ? 0 : 0.86);
      }
    }
    for (let b = 1; b < bays; b++) {
      const a = from + b * bay;
      kit.arc(a - aisle * 0.4, a + aisle * 0.4, r, y + 0.12, r + rows * DEPTH, y + rows * rise + 0.12, '#a99cf5', { gain: [light * 0.75, light * 0.45] });
      if (b % 2 && rows > 6) { // a way out, with light in it
        const r1 = r + 2.6 * DEPTH, y1 = y + 2.6 * rise, wide = 1.2 / r1;
        kit.arc(a - wide, a + wide, r1 - 0.1, y1, r1 - 0.1, y1 + 2.5, '#7a66dc', { gain: light });
        kit.arc(a - wide * 0.8, a + wide * 0.8, r1 - 0.14, y1, r1 - 0.14, y1 + 2.2, '#5a3cc8', { gain: [0.1, 0.5], group: SELF });
        kit.arc(a - wide * 0.8, a + wide * 0.8, r1 - 0.18, y1 + 1.95, r1 - 0.18, y1 + 2.2, '#ffd27a', { gain: 1, group: STRIP });
      }
    }
    // A railing in front
    kit.arc(from, to, r - 0.2, y + 0.62, r - 0.2, y + 0.78, '#cfc4ff', { gain: 0.7 });
    if (high) for (let a = from + 0.004; a < to; a += 1.9 / r) kit.at(a, r - 0.2).bar(0, y - 0.1, 0, 0, y + 0.7, 0, 0.03, '#a99af0');
  };

  for (const { from, to, rows, roof } of STANDS) {
    const a1 = from * DEG, a2 = to * DEG, low = LOWER.r + LOWER.rows * DEPTH, lowTop = LOWER.y + LOWER.rows * LOWER.rise;
    kit.arc(a1, a2, WALL, 2.3, LOWER.r, 2.3, '#6a52c8');
    tier(a1, a2, LOWER, LOWER.rows, 0.95, rows ? 0.55 : 0.3, from * 1.7);
    if (!rows) { kit.end(a1, [[WALL, 2.3], [low, lowTop], [low + 1, lowTop + 1]], '#3a2391'); kit.end(a2, [[WALL, 2.3], [low, lowTop], [low + 1, lowTop + 1]], '#3a2391'); continue; }
    // Under the balcony it is dark, with a line of lounges behind glass
    kit.arc(a1, a2, low, lowTop, low, 9, '#150c46', { gain: [0.5, 0.3] });
    kit.arc(a1 + 0.006, a2 - 0.006, low - 0.05, lowTop + 0.1, low - 0.05, 8.7, '#ffffff', { gain: 0.42, group: SELF, tex: [GLASS, 14] });
    // The balcony's front. The LED ribbon hangs on it.
    kit.arc(a1, a2, low, 8.4, 75.2, 8.4, '#2b1a78', { gain: [0.3, 0.6] });
    kit.arc(a1, a2, 75.2, 8.4, 75.2, 10.15, '#1a0f52', { gain: 0.8 });
    kit.arc(a1, a2, 75.2, 10.15, UPPER.r, 10.15, '#8d76ea');
    tier(a1, a2, UPPER, rows, roof ? 0.78 : 0.88, roof ? 0.6 : 0.3, from * 2.3 + 1);
    const r3 = UPPER.r + rows * DEPTH, y3 = UPPER.y + rows * UPPER.rise, back = Math.max(r3 + 0.6, 85), shape = [[WALL, 2.3], [low, lowTop], [75.2, 8.4], [75.2, 10.2], [r3, y3]];
    if (!roof) {
      kit.arc(a1, a2, r3, y3, r3, y3 + 1.1, '#3b2793', { gain: [0.6, 0.9] });
      kit.arc(a1, a2, r3 - 0.02, y3 + 0.9, r3 - 0.02, y3 + 1.12, '#5fd8ff', { group: STRIP, gain: 0.9 });
      shape.push([r3 + 0.3, y3 + 1.1]);
    } else {
      // The roof swings up in the middle of the stand
      const lift = (to - from) * 0.055, front = (f) => roof + lift * Math.sin(Math.PI * f), rear = (f) => roof - 1.2 + lift * 0.6 * Math.sin(Math.PI * f), lip = 74.2;
      kit.arc(a1, a2, r3, y3, back, rear, '#1f1360', { gain: [0.75, 0.3] });
      kit.arc(a1 + 0.01, a2 - 0.01, lerp(r3, back, 0.2) - 0.1, lerp(y3, roof - 1.2, 0.2), lerp(r3, back, 0.62) - 0.1, lerp(y3, roof - 1.2, 0.62), '#ffffff', { gain: 0.5, group: SELF, tex: [GLASS, 11] });
      kit.arc(a1, a2, back, rear, lip, front, '#33218c', { gain: [0.25, 0.85] });              // seen from below
      kit.arc(a1, a2, lip, (f) => front(f) + 0.75, back + 1, (f) => rear(f) + 0.9, '#4a37b0', { gain: [0.75, 0.4] }); // and from above
      kit.arc(a1, a2, lip, front, lip, (f) => front(f) + 0.75, '#efeaff', { gain: 0.62 });
      kit.arc(a1, a2, lip - 0.05, (f) => front(f) + 0.12, lip - 0.05, (f) => front(f) + 0.38, from % 3 ? '#4fd4ff' : '#ff5fb8', { group: STRIP, gain: 1.25 });
      // Ribs under the roof
      const ribs = Math.round((to - from) / (high ? 2.4 : 5.2));
      for (let i = 0; i <= ribs; i++) {
        const f = i / ribs, a = lerp(a1 + 0.004, a2 - 0.004, f);
        kit.at(a, 0).bar(0, front(f) - 0.1, -lip - 0.2, 0, rear(f) - 0.1, -back, 0.13, '#7d68e0');
        if (high && i < ribs) for (const k of [0.3, 0.65]) kit.arc(a, a + (a2 - a1) / ribs, lerp(back, lip, k) + 0.2, lerp(rear(f), front(f), k) - 0.12, lerp(back, lip, k), lerp(rear(f), front(f), k) - 0.12, '#6a55d0');
        // Small lamps on the edge of the roof
        if (i % 2 === 0) glows.push([Math.sin(a) * (lip + 0.4), front(f) - 0.25, -Math.cos(a) * (lip + 0.4), 1.5, 0.8, 0.86, 1, 5.5]);
      }
      shape.push([back, roof - 1.2], [lip, roof + 0.7]);
      for (const a of [a1 + 0.02, a2 - 0.02]) if (TOWERS.every((t) => Math.abs(t - a) > 0.1)) flags.push([Math.sin(a) * (lip + 2), roof + 0.6, -Math.cos(a) * (lip + 2), 3, rnd(), (a > Math.PI ? 2 : 0) + 1, 1, a]);
    }
    kit.end(a1, shape, '#33208a');
    kit.end(a2, shape, '#33208a');
  }

  pavilion(kit, high, fans, glows, flags);
  press(kit, high, glows);

  for (const turn of [0, Math.PI]) {
    // A dark sight screen, so the white ball stands out against it
    kit.at(turn, 62.7);
    kit.box(13, 6.1, 0.25, '#0a0a2c', 0, 3.5, 0, { gain: 0.55 });
    for (let i = -3; i <= 3; i++) kit.box(0.05, 6, 0.27, '#191748', i * 1.86, 3.5, 0, { gain: 0.8 });
    for (const [w, h, x, y] of [[13.3, 0.14, 0, 6.6], [0.14, 6.2, -6.6, 3.5], [0.14, 6.2, 6.6, 3.5], [13.3, 0.1, 0, 0.42]]) kit.box(w, h, 0.34, '#5a4cc0', x, y, 0, { gain: 0.7 });
    for (const x of [-4.4, 0, 4.4]) { kit.bar(x, 0.1, -1.4, x, 5.4, -0.2, 0.07, '#5a4cc0'); kit.shape(new CylinderGeometry(0.22, 0.22, 0.12, 8).rotateZ(Math.PI / 2), '#e8e2ff', x, 0.22, 0.15); }
    // Dugouts: the teams' benches under a glass roof
    for (const k of [-1, 1]) dugout(kit, turn + k * 32 * DEG, k > 0 ? 1 : 0, high, crowd, rnd);
  }
  for (const d of [36, 58, 90, 122, 143, 213, 237, 270, 302, 324]) reporter(kit, d * DEG, high, rnd);

  // Posts where our own boards meet the sponsors'
  for (const d of [22.5, 157.5, 202.5, 337.5]) kit.at(d * DEG, BOARDS - 0.1).box(0.34, 1.95, 0.3, '#ffffff', 0, 0.98, 0, { group: STRIP, gain: 0.95 });

  // The big screens' frames, on two legs above the low stands
  for (const a of SCREENS) {
    kit.at(a, SCREEN.r);
    const { w, h, y } = SCREEN, m = y + h / 2;
    kit.box(w + 0.9, h + 0.9, 0.7, '#1b1060', 0, m, -0.45);
    for (const [bw, bh, x, by] of [[w + 0.9, 0.22, 0, y + h + 0.32], [w + 0.9, 0.22, 0, y - 0.32], [0.22, h + 0.9, -w / 2 - 0.32, m], [0.22, h + 0.9, w / 2 + 0.32, m]]) kit.box(bw, bh, 0.8, '#5fd8ff', x, by, -0.42, { group: STRIP, gain: 1.15 });
    for (const x of [-w * 0.32, w * 0.32]) kit.bar(x, 0, -0.8, x, m, -0.8, 0.42, '#3a2a9a', 5);
  }

  TOWERS.forEach((a, i) => tower(kit, a, LAMP + i, high, glows));

  // Outside: dark streets, then the city's skyline
  all(86, -0.2, 150, -0.2, '#170f4e', { gain: [0.5, 0.8], step: 15 * DEG });
  all(150, -0.2, 330, -0.2, '#3a2090', { gain: [0.8, 1.1], step: 15 * DEG });
  for (let i = 0; i < (high ? 170 : 84); i++) {
    const a = (i + rnd() * 0.8) / (high ? 170 : 84) * TAU, far = i % 2, r = far ? 205 + rnd() * 40 : 140 + rnd() * 30, w = 9 + rnd() * 15;
    const h = (rnd() ** 2 * 34 + 15) * (far ? 1.35 : 0.85) * (Math.abs(a - MOON) < 0.16 ? 0.45 : 1), u = Math.floor(rnd() * 40) / 64, wide = Math.round(w / 1.6) / 64;
    kit.at(a, r).card(w, h, far ? '#7a6be0' : '#a99cff', 0, h / 2, 0, { u1: u, u2: u + wide, tex: [lerp(CITY[1], CITY[0], Math.min(1, h / 50)), CITY[1]], group: SELF, gain: far ? 0.62 : 0.8, ry: (rnd() - 0.5) * 0.7 });
    if (h > 34) { kit.bar(0, h, 0, 0, h + 7, 0, 0.25, '#7a6be0', 3, { group: SELF, gain: 0.7 }); glows.push([Math.sin(a) * r, h + 7, -Math.cos(a) * r, 3.4, 1, 0.12, 0.2, 5.2]); }
  }

  // Discs that mark the ring of 30 yards. They stand up a little, or they would vanish at this low angle.
  for (let i = 0; i < 40; i++) kit.at((i + 0.5) / 40 * TAU, 27.4).shape(new CylinderGeometry(0.13, 0.34, 0.13, high ? 10 : 5, 1), '#ffffff', 0, 0.065, 0, { gain: 1.25 });
  return kit;
}

// The members' pavilion behind the bowler: lounges behind warm glass, balconies, a big curved roof and a clock
function pavilion(kit, high, fans, glows, flags) {
  const a = 9.6 * DEG, arch = (f) => 14.4 + 4.6 * Math.sin(Math.PI * f) ** 0.8, step = (high ? 1 : 1.9) * DEG, r = (d, f) => d - 1.6 * Math.sin(Math.PI * f);
  for (let i = 0; i < 4; i++) { // members on wide steps, mostly hidden by the sight screen
    kit.arc(-a, a, 68 + i * 1.3, 2.3 + i * 0.75, 69.3 + i * 1.3, 3.05 + i * 0.75, '#5a46b8', { gain: 0.5, step });
    fans(-a + 0.01, a - 0.01, 68.7 + i * 1.3, 2.7 + i * 0.75, 0.55, 2, 0);
  }
  kit.arc(-a, a, WALL, 2.3, 68, 2.3, '#6a52c8');
  for (const [y, out] of [[6.2, 73], [10.3, 73.6]]) {
    kit.arc(-a, a, 76, y, (f) => r(out - 1.6, f), y, '#2b1a78', { gain: [0.2, 0.6], step });
    kit.arc(-a, a, (f) => r(out - 1.6, f), y, (f) => r(out - 1.6, f), y + 0.5, '#efeaff', { gain: 0.6, step });
    kit.arc(-a, a, (f) => r(out - 1.62, f), y + 0.08, (f) => r(out - 1.62, f), y + 0.2, '#ffb45c', { group: STRIP, gain: 0.9, step });
    kit.arc(-a, a, (f) => r(out - 1.6, f), y + 0.5, 76, y + 0.5, '#5a46b8', { gain: 0.6, step });
    kit.arc(-a, a, (f) => r(out + 0.4, f), y + 0.5, (f) => r(out + 0.4, f), y + 4.1, '#ffffff', { gain: 0.72, group: SELF, tex: [GLASS, 13], step });
    kit.arc(-a, a, (f) => r(out - 1.5, f), y + 1.3, (f) => r(out - 1.5, f), y + 1.42, '#d8ccff', { gain: 0.8, step });
    if (y > 8) fans(-a + 0.016, a - 0.016, out - 1.4, y + 0.6, 0.62, 2, 0);
  }
  // The gable under the roof carries the clock and the name
  kit.arc(-a, a, 73.4, 14.3, 73.4, (f) => arch(f) - 0.1, '#4a34b8', { gain: [0.5, 0.95], step });
  const lip = 70.4;
  kit.arc(-a - 0.012, a + 0.012, 88, (f) => arch(f) - 1.5, lip, arch, '#33218c', { gain: [0.25, 0.8], step });
  kit.arc(-a - 0.012, a + 0.012, lip, (f) => arch(f) + 1, 88, (f) => arch(f) - 0.4, '#6552d6', { gain: [0.85, 0.45], step });
  kit.arc(-a - 0.012, a + 0.012, lip, arch, lip, (f) => arch(f) + 1, '#ffffff', { gain: 0.7, step });
  kit.arc(-a - 0.012, a + 0.012, lip - 0.05, (f) => arch(f) + 0.16, lip - 0.05, (f) => arch(f) + 0.46, '#ffd27a', { group: STRIP, gain: 1.3, step });
  for (const k of [-1, 1]) {
    // Two slim towers hold it
    kit.at(k * (a + 0.004), 72);
    kit.box(1.5, 16.6, 5, '#3a2796', 0, 8.3, 0);
    kit.box(1.7, 0.5, 5.2, '#efeaff', 0, 16.8, 0);
    for (const x of [-0.45, 0.45]) kit.box(0.14, 12.6, 0.1, '#ff5fb8', x, 9, 2.55, { group: STRIP, gain: 1.05 });
    flags.push([Math.sin(k * (a + 0.004)) * 72, 17, -Math.cos(a) * 72, 3.6, k > 0 ? 0.3 : 0.7, k > 0 ? 3 : 1, 1, k * a]);
  }
  kit.at(0, 72).bar(0, 19, 0, 0, 24.5, 0, 0.09, '#ffffff', 5);
  flags.push([0, 21, -72, 3.4, 0.5, 1, 1, 0]);
  for (let i = -3; i <= 3; i++) { const b = i / 3 * a * 0.92; glows.push([Math.sin(b) * 70.6, arch(0.5 + i * 0.153) - 0.2, -Math.cos(b) * 70.6, 1.6, 1, 0.8, 0.5, 5.4]); }
}

// The press box behind the batter: a long white pod on two legs, above the near stand
function press(kit, high, glows) {
  const a = 8.4 * DEG, step = (high ? 1 : 2) * DEG, skin = [[80, 11.6], [75.4, 11.2], [73.6, 12.4], [73.2, 14], [74, 15.8], [76.5, 17], [84, 17]];
  for (let i = 1; i < skin.length; i++) {
    const [r1, y1] = skin[i - 1], [r2, y2] = skin[i], round = (r) => (f) => r + 1.6 * (2 * f - 1) ** 4, glass = i === 3 || i === 4;
    kit.arc(Math.PI - a, Math.PI + a, round(r1), y1, round(r2), y2, glass ? '#ffffff' : '#efeaff', glass ? { gain: i === 3 ? 0.95 : 0.75, group: SELF, tex: [GLASS, 12], step } : { gain: i < 3 ? 0.42 : 0.72, step });
  }
  kit.arc(Math.PI - a, Math.PI + a, 73.1, 12.3, 73.1, 12.5, '#5fd8ff', { group: STRIP, gain: 1.2, step });
  const end = skin.concat([[84, 11.6]]);
  for (const k of [-1, 1]) {
    kit.end(Math.PI + k * a, end.map(([r, y]) => [r + 1.6, y]).slice(2, 6), '#cfc6ff');
    kit.at(Math.PI + k * a * 0.62, 80).box(3, 12, 3.4, '#4a37b0', 0, 6, 0);
  }
  for (let i = -3; i <= 3; i++) glows.push([Math.sin(Math.PI + i * 0.04) * 73, 17.2, -Math.cos(Math.PI + i * 0.04) * 73, 1.5, 0.7, 0.9, 1, 5.4]);
}

function dugout(kit, a, team, high, crowd, rnd) {
  const main = team ? '#ff7d18' : '#1c86f5', wide = 9.5;
  kit.at(a, 62.7);
  kit.box(wide, 0.2, 1.9, '#241a72', 0, 0.1, -0.1);
  const roof = [[-1, 0.1], [-1.02, 1.8], [-0.6, 2.4], [0.35, 2.65]]; // from the back wall over the bench
  for (let i = 1; i < roof.length; i++) {
    const [z1, y1] = roof[i - 1], [z2, y2] = roof[i], len = Math.hypot(z2 - z1, y2 - y1), rx = Math.atan2(z2 - z1, y2 - y1);
    kit.card(wide, len, i === 1 ? '#2b1f86' : main, 0, (y1 + y2) / 2, (z1 + z2) / 2, { rx, gain: 0.95 });
  }
  kit.box(wide + 0.1, 0.16, 0.16, '#ffffff', 0, 2.66, 0.38, { group: STRIP, gain: 1 });
  for (const x of [-wide / 2, wide / 2]) { kit.box(0.12, 2.6, 0.12, '#efeaff', x, 1.3, 0.35); kit.box(0.08, 1.7, 1.3, main, x, 1, -0.35); }
  // The team: a card of sitting fans in one colour
  for (const k of high ? [-1.5, -0.5, 0.5, 1.5] : [-1, 0, 1]) {
    const w = high ? 2.2 : 2.9, r = 62.75, b = a + k * w / r;
    color.set(main);
    crowd.push({ a: b, y: 0.3, pos: [Math.sin(b) * r, 0.25, -Math.cos(b) * r, w], look: [rnd() * 60, (b / TAU + 1) % 1, 0.95, 1], team: [color.r, color.g, color.b, team] });
  }
}

// Someone with a TV camera behind the rope
function reporter(kit, a, high, rnd) {
  const n = high ? 8 : 4, vest = rnd() < 0.5 ? '#ffcf3a' : '#35e0c8';
  kit.at(a, 62.9);
  kit.shape(new CylinderGeometry(0.17, 0.2, 0.75, n), vest, 0.1, 1.15, -0.3);
  kit.shape(new CylinderGeometry(0.17, 0.13, 0.85, n), '#232a5e', 0.1, 0.42, -0.3);
  kit.shape(new SphereGeometry(0.15, n + 1, high ? 6 : 3), '#94603c', 0.1, 1.72, -0.28);
  kit.box(0.34, 0.36, 0.8, '#12103a', -0.12, 1.62, 0.25);
  kit.shape(new CylinderGeometry(0.13, 0.16, 0.34, n).rotateX(Math.PI / 2), '#2f2a78', -0.12, 1.62, 0.8);
  kit.box(0.1, 0.1, 0.05, '#ff2a4a', -0.12, 1.86, 0.6, { group: STRIP, gain: 1.4 });
  for (const [x, z] of [[-0.5, 0.6], [0.3, 0.6], [-0.12, -0.15]]) kit.bar(-0.12, 1.45, 0.25, x, 0, z, 0.03, '#a99af0');
}

// A floodlight tower: four legs that lean in, zigzag bars, and a bank of lamps
function tower(kit, a, group, high, glows) {
  kit.at(a, MAST);
  const levels = high ? 9 : 5, wide = (f) => lerp(2.3, 0.75, f), top = HEAD - 2.4, c = '#7a68d8', corner = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (const [x, z] of corner) kit.bar(x * wide(0), 0, z * wide(0), x * wide(1), top, z * wide(1), 0.17, '#8f7eea', high ? 6 : 3);
  for (let i = 0; i < levels; i++) {
    const f1 = i / levels, f2 = (i + 1) / levels, w1 = wide(f1), w2 = wide(f2), y1 = top * f1, y2 = top * f2;
    corner.forEach(([x1, z1], k) => {
      const [x2, z2] = corner[(k + 1) % 4], flip = (i + k) % 2;
      if (!high && k > 1) return;
      kit.bar((flip ? x2 : x1) * w1, y1, (flip ? z2 : z1) * w1, (flip ? x1 : x2) * w2, y2, (flip ? z1 : z2) * w2, 0.09, c);
      if (high) kit.bar(x1 * w2, y2, z1 * w2, x2 * w2, y2, z2 * w2, 0.08, c);
    });
  }
  const rx = 0.26, w = 8.6, h = 5.4;
  kit.box(w + 0.5, h + 0.4, 0.5, '#241a66', 0, HEAD, 0.6, { rx });
  kit.bar(0, top - 0.6, 0, 0, HEAD + 0.5, 0.3, 0.5, '#5140ac', 5);
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const up = (i - 1.5) * h / rows;
    kit.card(w, h / rows, '#fffaf0', 0, HEAD + up * Math.cos(rx), 0.9 + up * Math.sin(rx), { rx, u1: 0, u2: 0.75, tex: LAMPS, group, gain: high ? 1.4 : 1.25 });
  }
  const sin = Math.sin(a), cos = Math.cos(a), r = MAST - 2.4;
  glows.push([sin * r, HEAD, -cos * r, 27, 0.55, 0.64, 1, group - LAMP]);
  for (let i = -2; i <= 2; i++) for (const k of [-1.35, 1.35]) glows.push([sin * r + cos * i * 1.75, HEAD + k, -cos * r + sin * i * 1.75, 3.6, 0.62, 0.64, 0.72, group - LAMP]);
}

// Fans, four to a card, one mesh per slice. Near rows come first, so they hide the ones behind before those are drawn.
function buildCrowd(list, material) {
  const parts = Array.from({ length: EIGHTHS }, () => []), plane = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  for (const card of list) parts[slice(card.a, EIGHTHS, 0)].push(card);
  return parts.map((cards) => {
    cards.sort((a, b) => a.y - b.y);
    const boxes = {}, g = new InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    for (const [name, key] of [['iPos', 'pos'], ['iLook', 'look'], ['iTeam', 'team']]) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(cards.flatMap((c) => c[key])), 4));
    g.instanceCount = cards.length;
    for (const { a, y, pos } of cards) {
      const key = Math.round(a / TAU * 24) * 2 + (y > 9 ? 1 : 0), box = boxes[key] || (boxes[key] = new Box3());
      box.expandByPoint(v3.set(pos[0] - 2, pos[1], pos[2] - 2)).expandByPoint(v3.set(pos[0] + 2, pos[1] + 2, pos[2] + 2));
    }
    return tight(new Mesh(g, material), boxes);
  });
}

// The LED faces: boards round the rope, the ribbon on the balcony, the sponsors' wedges, clock, banners and both big screens.
// led = [kind, brightness, number]. kind: 0 boards, 1 ribbon, 2 a letter, 3 only with a target, 4 a still picture, 5 only without one,
// 6 and 7 background and letters of a big word, 8 printed cloth that the floodlights light. axis = [right x, right z, letter height].
function buildLeds(high) {
  const pos = [], uv = [], led = [], axis = [], idx = [], step = (high ? 2.5 : 5) * DEG;
  const vertex = (x, y, z, u, v, kind, gain, n, ax = 0, az = 0, h = 0) => { pos.push(x, y, z); uv.push(u, v); led.push(kind, gain, n); axis.push(ax, az, h); };
  const quad = () => { const n = pos.length / 3; idx.push(n - 4, n - 3, n - 2, n - 4, n - 2, n - 1); };
  // times: how often the band goes round
  const ring = (a1, a2, r1, y1, r2, y2, kind, times, gain, n) => {
    const count = Math.ceil((a2 - a1) / step - 0.01);
    for (let i = 0; i < count; i++) {
      const p = lerp(a1, a2, i / count), q = lerp(a1, a2, (i + 1) / count), u = times / TAU;
      vertex(Math.sin(p) * r1, y1, -Math.cos(p) * r1, p * u, 0, kind, gain, n);
      vertex(Math.sin(q) * r1, y1, -Math.cos(q) * r1, q * u, 0, kind, gain, n);
      vertex(Math.sin(q) * r2, y2, -Math.cos(q) * r2, q * u, 1, kind, gain, n);
      vertex(Math.sin(p) * r2, y2, -Math.cos(p) * r2, p * u, 1, kind, gain, n);
      quad();
    }
  };
  // A flat picture that faces the middle. (x, y) is its middle, x to the right.
  const face = (a, r, x, y, w, h, [u1, v1, u2, v2], kind, gain, n = 0) => {
    const c = Math.cos(a), s = Math.sin(a), px = (d) => s * r + c * d, pz = (d) => -c * r + s * d;
    vertex(px(x - w / 2), y - h / 2, pz(x - w / 2), u1, v1, kind, gain, n);
    vertex(px(x + w / 2), y - h / 2, pz(x + w / 2), u2, v1, kind, gain, n);
    vertex(px(x + w / 2), y + h / 2, pz(x + w / 2), u2, v2, kind, gain, n);
    vertex(px(x - w / 2), y + h / 2, pz(x - w / 2), u1, v2, kind, gain, n);
    quad();
  };
  const area = ([x, y, w, h]) => [x / SHEET.w, 1 - (y + h) / SHEET.h, (x + w) / SHEET.w, 1 - y / SHEET.h];

  // The far and near ends show our own name, the sides the sponsors
  for (let i = 0; i < 8; i++) ring((i - 0.5) * TAU / 8, (i + 0.5) * TAU / 8, BOARDS, 0.12, BOARDS + 0.12, 1.78, 0, 16, high ? 1.12 : 1.05, i % 4 ? 1 : 0);
  for (let i = 0; i < 4; i++) { // dark in front of the sight screens, where the ball comes out of the hand
    const calm = i % 2 === 0, a1 = (i >> 1) * Math.PI + (calm ? -7 : 7) * DEG, a2 = (i >> 1) * Math.PI + (calm ? 7 : 173) * DEG;
    ring(a1, a2, 60.12, 0.02, 60.5, 0.5, 8, 22, calm ? 0.16 : 0.95, 3);
    ring(a1, a2, 60.5, 0.5, 61, 0.02, 8, 22, calm ? 0.1 : 0.5, 3);
  }
  for (const { from, to, rows } of STANDS) if (rows) ring(from * DEG + 0.003, to * DEG - 0.003, 75.14, 8.6, 75.14, 9.95, 1, 20, 0.95, 2);

  // The pavilion's clock and name, and team banners on the ends of the low stands
  face(0, 73, 0, 17, 2.9, 2.9, area(AREAS.clock), 4, 0.95);
  face(0, 72.3, 0, 14.95, 13.5, 0.95, area(AREAS.sign), 4, 1.05);
  for (const turn of [0, Math.PI]) for (const k of [-1, 1]) face(turn + k * 10.3 * DEG, 66.9, 0, 5.6, 1.9, 4.4, area(AREAS[k > 0 ? 'orange' : 'blue']), 4, 0.72);

  for (const turn of [0, Math.PI]) face(turn, 62.5, 0, 5.7, 8.6, 0.62, area(AREAS.sign), 4, 0.2);

  // The big screens
  const { r, y, w, h } = SCREEN, letter = (a, at, x, ly, size, gain) => {
    const c = Math.cos(a), s = Math.sin(a), ox = s * (r - 0.04) + c * x, oz = -c * (r - 0.04) + s * x;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) vertex(ox, ly, oz, u, v, 2, gain, at, c, s, size);
    quad();
  };
  const label = (a, name, x, ly, lh, kind) => { const [lx, lw] = LABELS[name], lwide = lw / 64 * lh; face(a, r - 0.03, x + lwide / 2, ly, lwide, lh, area([lx, SHEET.labels, lw, 64]), kind, 1.1); };
  for (const a of SCREENS) {
    face(a, r, 0, y + h / 2, w, h, area(AREAS.face), 4, 1);
    const put = ([at, n], x, ly, size, gain) => { for (let i = 0; i < n; i++) letter(a, at + i, x, ly, size, gain); };
    put(LINES.name, -w / 2 + 0.6, y + 6.72, 1.3, 1.1);
    label(a, 'live', w / 2 - 3, y + 7.4, 1.15, 4);
    put(LINES.runs, 0, y + 2.25, 4, 1.25);
    label(a, 'over', -w / 2 + 0.4, y + 0.92, 1.05, 4);
    put(LINES.over, -w / 2 + 3.2, y + 0.34, 1.2, 1.1);
    label(a, 'target', 0.8, y + 0.92, 1.05, 3);
    label(a, 'first', 2.6, y + 0.92, 1.0, 5);
    put(LINES.target, 4.7, y + 0.34, 1.2, 1.1);
    face(a, r - 0.08, 0, y + h / 2, w, h, [0, 0, 1, 1], 6, 1.05);
    face(a, r - 0.1, 0, y + h / 2, w, h, [0, 0, 1, 1], 7, 1.2);
    for (const k of [0, 3]) for (let i = 0; i < 4; i++) { const n = axis.length - 12 * (k ? 1 : 2) + i * 3; axis[n] = Math.cos(a); axis[n + 1] = Math.sin(a); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('led', new BufferAttribute(new Float32Array(led), 3));
  g.setAttribute('axis', new BufferAttribute(new Float32Array(axis), 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- The ground

function flat(pos, uv, idx) {
  const g = new BufferGeometry(), up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(up, 3));
  if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}
function buildGround(high) {
  const pos = [0, 0, 0], idx = [], n = high ? 72 : 36;
  [10, 20, 30, 42, 54, SPAN / 2 - 0.5].forEach((r, k) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, at = pos.length / 3, next = i === n - 1 ? at + 1 - n : at + 1;
      pos.push(Math.sin(a) * r, 0, -Math.cos(a) * r);
      if (k) idx.push(at, at - n, next - n, at, next - n, next); else idx.push(0, next, at);
    }
  });
  return flat(pos, null, idx);
}
// The pitch, and lettering that seems to stand up when it is seen from the batter's end
function buildDecals() {
  const pos = [], uv = [], idx = [], { size, pitch, words, wide, tall } = DECALS;
  const quad = (corners, [x, y, w, h]) => {
    const n = pos.length / 3;
    for (const [px, pz] of corners) pos.push(px, 0, pz);
    uv.push(x / size, 1 - (y + h) / size, (x + w) / size, 1 - (y + h) / size, (x + w) / size, 1 - y / size, x / size, 1 - y / size);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  quad([[-1.85, 12], [1.85, 12], [1.85, -12], [-1.85, -12]], pitch);
  // Painted wider at the far side, against the perspective of someone at (0.5, 15.6). Cut in slices, because a lone trapezium bends the picture.
  const line = (turn, x, z1, z2, width, row) => {
    const cuts = 14, eye = 15.6, near = eye - z1;
    for (let i = 0; i < cuts; i++) {
      const at = (f) => { const z = lerp(z1, z2, f), k = turn * lerp(1, (eye - z) / near, 0.62); return [(x - width / 2) * k, (x + width / 2) * k, z * turn]; };
      const [l1, r1, a] = at(i / cuts), [l2, r2, b] = at((i + 1) / cuts), h = tall / cuts;
      quad([[l1, a], [r1, a], [r2, b], [l2, b]], [words, row * (tall + 6) + tall - (i + 1) * h, wide, h]);
    }
  };
  line(1, -7.7, -2.5, -13.5, 9.6, 0);
  line(1, 7.7, -2.5, -13.5, 9.6, 1);
  line(-1, 0, -19, -30, 17, 0); // behind the batter, for the camera that follows the ball that way
  return flat(pos, uv, idx);
}

// ---------------------------------------------------------------- Stumps

// Ten loose parts in one mesh: for each end three stumps and two bails, each round its own middle
const PARTS = 10, TALL = 0.74, STUMP = 0.37, BAIL = 0.066, WIDE = 0.114;
function buildStumps(high) {
  const pos = [], normal = [], look = [], part = [], idx = [];
  const turned = (n, list, id, lying) => { // a list of rings [height, radius, colour, glow], turned on a lathe
    const first = pos.length / 3;
    list.forEach(([y, r, hex, glow], k) => {
      color.set(hex);
      for (let i = 0; i <= n; i++) {
        const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), up = y > 0 && k === list.length - 1 ? 1 : 0;
        if (lying) pos.push(y, c * r, s * r); else pos.push(c * r, y, s * r);
        if (lying) normal.push(0, c, s); else normal.push(c * (1 - up), up, s * (1 - up));
        look.push(color.r, color.g, color.b, glow);
        part.push(id);
        if (k && i) { const m = first + k * (n + 1) + i; idx.push(m, m - 1, m - n - 2, m, m - n - 2, m - n - 1); }
      }
    });
  };
  const n = high ? 14 : 6, W = '#f7f3ff', B = '#ff3d8f', G = '#8fe8ff', D = '#c9b8f0';
  const post = [[-STUMP, 0.021, D, 0], [-0.2, 0.024, W, 0], [0.07, 0.024, W, 0],
    [0.07, 0.0245, B, 0.35], [0.2, 0.0245, B, 0.35], [0.2, 0.025, G, 1],
    [0.225, 0.025, G, 1], [0.225, 0.024, W, 0], [0.33, 0.024, W, 0.1], [0.33, 0.025, G, 1], [0.355, 0.025, G, 1], [STUMP, 0.006, W, 0.3]];
  const peg = [[-BAIL, 0.006, W, 0.4], [-0.045, 0.012, W, 0.4], [-0.024, 0.019, G, 0.9], [0.024, 0.019, G, 0.9], [0.045, 0.012, W, 0.4], [BAIL, 0.006, W, 0.4]];
  for (let end = 0; end < 2; end++) for (let i = 0; i < 5; i++) turned(i < 3 ? n : Math.max(5, n / 2), i < 3 ? post : peg, end * 5 + i, i > 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('look', new BufferAttribute(new Float32Array(look), 4));
  g.setAttribute('part', new BufferAttribute(new Float32Array(part), 1));
  g.setIndex(idx);
  return g;
}

const STANDING = 0, FLYING = 1, LEANING = 2, LYING = 3;
class Stumps {
  constructor() {
    this.at = new Float32Array(PARTS * 4);   // place, and how brightly it flashes
    this.turn = new Float32Array(PARTS * 4); // which way up, as a quaternion
    this.v = new Float32Array(PARTS * 3);
    this.w = new Float32Array(PARTS * 3);    // spin
    this.state = new Uint8Array(PARTS);
    this.lean = new Float32Array(PARTS * 3); // axis x and z of a leaning stump, and how far it will go
    this.age = new Float32Array(2);
    this.reset();
  }

  reset() {
    this.at.fill(0); this.turn.fill(0); this.v.fill(0); this.w.fill(0); this.state.fill(STANDING); this.age.fill(99);
    for (let i = 0; i < PARTS; i++) {
      const end = i < 5 ? 1 : -1, k = i % 5;
      this.at[i * 4] = k < 3 ? (k - 1) * WIDE : (k - 3.5) * WIDE;
      this.at[i * 4 + 1] = k < 3 ? STUMP : TALL + 0.012;
      this.at[i * 4 + 2] = end * GROUND.stumps;
      this.turn[i * 4 + 3] = 1;
    }
  }

  hit(end, vx, vy, vz) {
    const speed = Math.hypot(vx, vz) || 0.01, dx = vx / speed, dz = vz / speed, power = clamp(speed / 24), first = end * 5;
    const struck = Math.abs(dx) > 0.35 ? (dx > 0 ? 0 : 2) : Math.random() < 0.6 ? 1 : Math.random() < 0.5 ? 0 : 2; // from the side, the nearest one takes it
    this.age[end] = 0;
    for (let k = 0; k < 5; k++) {
      const i = first + k, a = i * 3;
      if (this.state[i] !== STANDING && k < 3) continue;
      const hard = k === struck ? 1 : 0.35 + Math.random() * 0.35;
      if (k < 3 && (power < 0.18 || hard * power < 0.33)) { // it only leans, away from the ball and from the one that was hit
        this.state[i] = LEANING;
        const side = (k - struck) * 0.5;
        this.lean[a] = dz + side * 0.2;
        this.lean[a + 1] = -dx - side;
        this.lean[a + 2] = 0.16 + hard * (0.25 + power * 0.5);
        continue;
      }
      this.state[i] = FLYING;
      const push = k < 3 ? speed * 0.2 * hard : speed * (0.1 + Math.random() * 0.12), spin = k < 3 ? (5 + 11 * power) * hard : 14 + Math.random() * 16;
      this.v[a] = dx * push + (Math.random() - 0.5) * 1.6 + (k < 3 ? (k - struck) * 0.6 : 0);
      this.v[a + 1] = k < 3 ? (1.4 + 2.6 * power) * hard + vy * 0.05 : 2.6 + power * 2.2 + Math.random();
      this.v[a + 2] = dz * push + (Math.random() - 0.5) * 1.2;
      this.w[a] = dz * spin;
      this.w[a + 1] = (Math.random() - 0.5) * (k < 3 ? 4 : 30);
      this.w[a + 2] = -dx * spin + (Math.random() - 0.5) * (k < 3 ? 3 : 16);
    }
  }

  update(dt) {
    for (let end = 0; end < 2; end++) {
      const age = this.age[end] += dt, flash = age > 6 ? 0 : (0.72 + 0.28 * Math.cos(age * 14)) * clamp((6 - age) / 1.5); // about two pulses a second
      for (let i = end * 5; i < end * 5 + 5; i++) this.at[i * 4 + 3] = flash;
    }
    const steps = Math.min(4, Math.ceil(dt * 120)), h = dt / Math.max(1, steps);
    for (let i = 0; i < PARTS; i++) {
      if (this.state[i] === LEANING) this.tilt(i, this.age[i < 5 ? 0 : 1]);
      else if (this.state[i] === FLYING) for (let s = 0; s < steps; s++) this.fly(i, h);
    }
  }

  // Leans over its own foot, with a short shiver
  tilt(i, age) {
    const { at, turn, lean } = this, a = lean[i * 3 + 2] * (1 - Math.exp(-age * 7) * Math.cos(age * 22)), n = Math.hypot(lean[i * 3], lean[i * 3 + 1]) || 1;
    const x = lean[i * 3] / n, z = lean[i * 3 + 1] / n, s = Math.sin(a / 2), base = ((i % 5) - 1) * WIDE;
    turn[i * 4] = x * s; turn[i * 4 + 1] = 0; turn[i * 4 + 2] = z * s; turn[i * 4 + 3] = Math.cos(a / 2);
    at[i * 4] = base - z * Math.sin(a) * STUMP;
    at[i * 4 + 1] = Math.cos(a) * STUMP;
    at[i * 4 + 2] = (i < 5 ? 1 : -1) * GROUND.stumps + x * Math.sin(a) * STUMP;
    if (age > 3) this.state[i] = LYING;
  }

  // A stick in the air that bounces on its ends
  fly(i, h) {
    const { at, turn, v, w } = this, p = i * 4, a = i * 3, stump = i % 5 < 3, half = stump ? STUMP : BAIL, thick = stump ? 0.024 : 0.014;
    v[a + 1] -= 9.8 * h;
    at[p] += v[a] * h; at[p + 1] += v[a + 1] * h; at[p + 2] += v[a + 2] * h;
    // Turn by the spin
    let x = turn[p], y = turn[p + 1], z = turn[p + 2], q = turn[p + 3];
    const wx = w[a] * h / 2, wy = w[a + 1] * h / 2, wz = w[a + 2] * h / 2;
    const nx = x + wx * q + wy * z - wz * y, ny = y + wy * q + wz * x - wx * z, nz = z + wz * q + wx * y - wy * x, nq = q - wx * x - wy * y - wz * z, n = 1 / Math.hypot(nx, ny, nz, nq);
    x = turn[p] = nx * n; y = turn[p + 1] = ny * n; z = turn[p + 2] = nz * n; q = turn[p + 3] = nq * n;
    // Which way its long side points: up for a stump, sideways for a bail
    let ax, ay, az;
    if (stump) { ax = 2 * (x * y - q * z); ay = 1 - 2 * (x * x + z * z); az = 2 * (y * z + q * x); }
    else { ax = 1 - 2 * (y * y + z * z); ay = 2 * (x * y + q * z); az = 2 * (x * z - q * y); }
    const low = at[p + 1] - Math.abs(ay) * half - thick;
    if (low > 0) return;
    at[p + 1] -= low;
    // The lower end touches the ground: push it up there, which also changes the spin
    const arm = ay > 0 ? -half : half, rx = ax * arm, rz = az * arm, down = v[a + 1] + w[a + 2] * rx - w[a] * rz, inertia = half * half / 3;
    if (down < 0) {
      const push = -down * (down < -0.6 ? 1.38 : 1) / (1 + (rx * rx + rz * rz) / inertia);
      v[a + 1] += push;
      w[a] -= rz * push / inertia;
      w[a + 2] += rx * push / inertia;
    }
    const drag = Math.exp(-h * 5);
    v[a] *= drag; v[a + 2] *= drag; w[a + 1] *= drag; w[a] *= Math.exp(-h * 2.5); w[a + 2] *= Math.exp(-h * 2.5);
    if (Math.abs(ay) < 0.06 && Math.abs(v[a]) + Math.abs(v[a + 1]) + Math.abs(v[a + 2]) < 0.35) this.state[i] = LYING;
  }
}

// ---------------------------------------------------------------- Shaders

const OUT = '\n#include <colorspace_fragment>\n';
// The ground is 300 m deep with the city, more than most cameras see. Depths past the camera's end are squeezed in just before it,
// in the right order, so nothing is ever cut off.
const CLIP = `
void clip() {
  float end = -projectionMatrix[2][2], from = 1. - .031 * (end - 1.), z = gl_Position.z / gl_Position.w;
  if (gl_Position.w > 0. && z > from) gl_Position.z = (from + (z - from) * .029) * gl_Position.w;
}`;
// Far things take on the colour of the night air
const HAZE = `${CLIP}
uniform float uLight;
vec4 haze(vec3 at) { float f = smoothstep(45., 260., distance(at, cameraPosition)) * .62; return vec4(vec3(.105, .06, .38) * f * (.3 + .7 * uLight), 1. - f); }
`;

const hallShader = {
  vertexShader: `
attribute vec4 look; uniform float uLamp[6]; uniform float uStrip; varying vec4 vColor; varying vec3 vHaze; varying vec2 vUv;
${HAZE}
void main() {
  vUv = uv;
  vec4 air = haze(position);
  float g = look.a;
  vHaze = air.rgb;
  vColor = vec4(look.rgb * (g < .5 ? uLight * .86 : g < 1.5 ? uStrip : g < 7.5 ? uLamp[int(clamp(g - 1.5, 0., 5.))] : 1.) * air.a, 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec4 vColor; varying vec3 vHaze; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * vColor.rgb + vHaze, 1.);${OUT}}`,
};

// Each tower lights its own side of the ground a little more. Together they make 1 everywhere.
const FLOOD = `
uniform float uLamp[6]; uniform float uLight;
float flood(vec2 p) {
  float sum = 0.;
  for (int i = 0; i < 6; i++) { float a = (float(i) + .5) * 1.0471976; sum += uLamp[i] * (1. + .016 * dot(p, vec2(sin(a), -cos(a)))); }
  return mix(uLight, .04 + .96 * sum / 6., .7);
}`;
const SHADOW_V = `
#ifdef SHADOWS
#include <common>
#include <shadowmap_pars_vertex>
#endif`;
const SHADOW_SET = `
  #ifdef SHADOWS
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
  #endif`;
const SHADOW_F = `
#ifdef SHADOWS
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#endif`;

const groundShader = {
  vertexShader: `
varying vec3 vAt; varying float vLit;
${CLIP}${FLOOD}${SHADOW_V}
void main() {
  vAt = position;
  vLit = flood(position.xz);
  ${SHADOW_SET}
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; uniform sampler2D tGrass; varying vec3 vAt; varying float vLit;
${SHADOW_F}
// Bands of -1 and 1 with soft edges, that melt into grey where they get thinner than a pixel
float bands(float x, float soft) { return clamp((abs(fract(x * .5) * 2. - 1.) - .5) / max(soft, fwidth(x)), -1., 1.); }
void main() {
  vec2 p = vAt.xz;
  float r = length(p), pixel = fwidth(r);
  vec3 c = texture2D(tMap, p / ${SPAN}. * vec2(1., -1.) + .5).rgb;
  float blades = texture2D(tGrass, p * .53).g + texture2D(tGrass, p.yx * .083 + .4).g;
  // Mown lanes along the pitch inside the ring, rings outside it
  float mow = r < 27.4 ? bands(p.x / 3.05 + .5, .03) * .75 + bands(p.y / 5.2, .03) * .34 : bands((r - 27.4) / 4.1, .03);
  #ifdef SHADOWS
    vec2 look = normalize(p - cameraPosition.xz), lane = r < 27.4 ? vec2(0., 1.) : vec2(-p.y, p.x) / r;
    mow *= .82 + .5 * abs(dot(look, lane));
  #endif
  mow *= smoothstep(61.4, 60.8, r);
  c *= (1. + mow * vec3(.2, .135, .06)) * (.24 + .76 * blades);
  // The rope. From far away it is never thinner than about a pixel, so it doesn't flicker.
  c = mix(c, vec3(.92, .95, 1.), clamp((max(.07, pixel * .45) - abs(r - 60.)) / pixel + .5, 0., 1.));
  float light = vLit;
  #ifdef SHADOWS
    light *= mix(.36, 1., getShadowMask());
  #endif
  gl_FragColor = vec4(c * light, 1.);${OUT}}`,
};

const decalShader = {
  vertexShader: `
varying vec3 vAt; varying float vLit; varying vec2 vUv;
${CLIP}${FLOOD}${SHADOW_V}
void main() {
  vAt = position;
  vUv = uv;
  vLit = flood(position.xz);
  ${SHADOW_SET}
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; uniform sampler2D tGrass; varying vec3 vAt; varying float vLit; varying vec2 vUv;
${SHADOW_F}
float line(float d, float half_, float pixel) { float w = max(half_, pixel * .42); return clamp((w - abs(d)) / pixel + .5, 0., 1.); }
float upto(float d, float end, float pixel) { return clamp((end - d) / pixel + .5, 0., 1.); }
void main() {
  vec4 t = texture2D(tMap, vUv);
  vec2 p = abs(vAt.xz), px = max(fwidth(vAt.xz), vec2(.0005));
  float grain = texture2D(tGrass, vAt.xz * vec2(.9, .55)).g;
  vec3 c = t.rgb * (.72 + .56 * grain);
  float a = t.a;
  if (p.x < 1.85 && p.y < 12.) {
    // Creases: popping, bowling, and the two that run back
    float paint = line(p.y - 8.84, .032, px.y) * upto(p.x, 1.83, px.x);
    paint = max(paint, line(p.y - 10.06, .032, px.y) * upto(p.x, 1.32, px.x));
    paint = max(paint, line(p.x - 1.32, .032, px.x) * upto(p.y, 11.3, px.y) * upto(-p.y, -8.84, px.y));
    paint *= .74 + .5 * grain - .2 * smoothstep(.55, .2, t.g);
    c = mix(c, vec3(1.02, 1., .97), clamp(paint, 0., 1.));
    a = max(a, clamp(paint, 0., 1.));
  } else a *= .9;
  float light = vLit;
  #ifdef SHADOWS
    light *= mix(.4, 1., getShadowMask());
  #endif
  gl_FragColor = vec4(c * light, a);${OUT}}`,
};

const ledShader = {
  vertexShader: `
attribute vec3 led, axis; varying vec2 vUv; varying float vGain;
uniform vec2 uScroll; uniform vec3 uWord; uniform vec4 uBox; uniform vec4 uGlyph[${SLOTS}]; uniform vec2 uRope; uniform float uLight, uTarget, uPop;
${CLIP}
const float BAND = ${SHEET.band}. / ${SHEET.h}.;
float row(float n, float v) { return 1. - (n + .985 - v * .97) * BAND; }
void main() {
  vUv = uv;
  vGain = led.y;
  vec3 at = position;
  bool word = uWord.x >= 0.;
  if (led.x < 1.5) {
    vUv = vec2(uv.x + (led.x < .5 ? uScroll.x : uScroll.y), row(word ? uWord.x : led.z, uv.y));
    // The boards near the place where the ball crossed the rope light up
    float away = abs(fract(atan(position.x, -position.z) / 6.2831853 - uRope.x + .5) - .5);
    vGain *= uWord.y * (1. + .55 * uRope.y * smoothstep(.09, .01, away));
  } else if (led.x < 2.5) {
    vec4 g = uGlyph[int(led.z + .5)];
    float high = axis.z * (led.z > 11.5 && led.z < 17.5 ? 1. + .16 * (uPop - 1.) : 1.) * g.z;
    at += vec3(axis.x, 0., axis.y) * (g.y + (uv.x - .5) * high * ${SHEET.cw}. / ${SHEET.ch}.);
    at.y += (uv.y - .14) * high;
    vUv = vec2((mod(g.x, 16.) + uv.x) * ${SHEET.cw}. / ${SHEET.w}., 1. - (${SHEET.cells}. + ${SHEET.ch}. * (floor(g.x / 16.) + 1. - uv.y)) / ${SHEET.h}.);
    vGain *= g.w * (led.z > 11.5 && led.z < 17.5 ? uPop : 1.);
  } else if (led.x > 5.5 && led.x < 7.5) {
    if (!word) at.y = -9.;
    else if (led.x < 6.5) vUv = vec2(uBox.x * .96 - uv.x * .002, row(uWord.x, .12 + uv.y * .7));
    else {
      vUv = vec2(mix(uBox.x, uBox.y, uv.x), row(uWord.x, .12 + uv.y * .72));
      at += vec3(axis.x, 0., axis.y) * (uv.x - .5) * (uBox.z - 1.) * ${SCREEN.w};
      at.y += (uv.y - .5) * (uBox.w - 1.) * ${SCREEN.h.toFixed(1)};
    }
    vGain *= uWord.y;
  } else if (led.x > 7.5) { vUv.y = row(led.z, uv.y); vGain *= uLight; }
  else if (led.x > 2.5 && (led.x < 3.5 ? uTarget < .5 : led.x > 4.5 && uTarget > .5)) at.y = -9.;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying float vGain;
void main() {
  vec4 t = texture2D(tMap, vUv, -.5);
  gl_FragColor = vec4(t.rgb * vGain, t.a);${OUT}}`,
};

const FAN = `${FANS.people}.`, ATLAS = FANS.h * FANS.poses + FANS.flags;
const crowdShader = {
  vertexShader: `
attribute vec4 iPos, iLook, iTeam;
uniform float uTime, uExcite; uniform vec4 uCheer; uniform vec2 uWave, uRope; uniform vec3 uWash;
varying vec4 vSeat; varying vec3 vTeam, vLight, vHaze; varying vec4 vMood;
${HAZE}
void main() {
  float team = iTeam.a;
  // The cheer starts at one place and runs round the ground. Fans of the other team barely move.
  float mine = uCheer.z < 0. || team == uCheer.z ? 1. : team > 1.5 ? .75 : .25;
  float age = uCheer.x - abs(fract(iLook.y - uCheer.w + .5) - .5) * 1.7;
  float joy = uCheer.y * mine * step(0., age) * exp(-max(age, 0.) * .45);
  // A wave that travels round when the ground is loud, and the fans where the ball went over the rope
  float crest = uWave.y * smoothstep(.06, .0, abs(fract(iLook.y - uWave.x + .5) - .5));
  crest = max(crest, uRope.y * smoothstep(.075, .02, abs(fract(iLook.y - uRope.x + .5) - .5)));
  float up = position.y * ${(1.6 * 1.25).toFixed(3)};
  vec2 side = normalize(vec2(-iPos.z, iPos.x));
  float sway = sin(uTime * (.9 + fract(iLook.x) * .5) + iLook.x) * (.02 + uExcite * .06) * up;
  vec3 at = iPos.xyz + vec3(side.x, 0., side.y) * (position.x * iPos.w + sway) + vec3(0., up + crest * .3, 0.);
  vSeat = vec4((position.x + .5) * 4., position.y * 1.25, iLook.x * 7., iLook.a);
  vMood = vec4(joy, age, crest, uExcite);
  vec4 air = haze(iPos.xyz);
  vHaze = air.rgb;
  vLight = iLook.z * uLight * air.a * (vec3(.96) + uWash * (.55 + .6 * joy));
  vTeam = iTeam.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; uniform float uTime; varying vec4 vSeat; varying vec3 vTeam, vLight, vHaze; varying vec4 vMood;
float luck(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
void main() {
  // Four fans share a card. Each gets a number, and from that a face, a shirt and a temper.
  float n = floor(vSeat.x), h = luck(n + floor(vSeat.z) * 4.), h2 = fract(h * 57.31), h3 = fract(h * 113.7), h4 = fract(h * 331.9);
  float age = vMood.y - h * .3, joy = vMood.x * step(0., age);
  float hop = joy * .2 * abs(sin(age * (5.5 + h * 2.) + h2 * 3.)) + vMood.w * .03 * abs(sin(uTime * (4.5 + h * 2.) + h * 20.));
  // Livelier grounds have more people clapping, and a few with their arms up
  float mood = fract(h3 * 7.7 + floor(uTime * .35 + h * 9.) * .377), pose = 0.;
  if (max(joy, vMood.z) > .22 + h2 * .4 || mood < vMood.w * vMood.w * .3) pose = 2.;
  else if (mood < .12 + vMood.w * .75) pose = step(.5, fract(uTime * (1.9 + h * .9) + h * 7.));
  float x = fract(vSeat.x), y = clamp(vSeat.y - hop, .02, .985);
  x = h4 < .5 ? x : 1. - x;
  vec2 at = vec2((floor(h2 * ${FAN}) + .02 + x * .96) / ${FAN}, 1. - (pose + 1. - y) * ${FANS.h}. / ${ATLAS}.);
  float level = log2(max(fwidth(vSeat.x) * ${FANS.w * 0.9}, fwidth(vSeat.y) * ${FANS.h}.) * SCALE) - .55;
  vec4 t = textureLod(tMap, at, max(level, 0.));
  float a = (t.a - .5) / max(fwidth(t.a), .05) + .5;
  if (a < .05) discard;
  // Magenta paint is the shirt, cyan paint the trim
  vec3 shirt = h3 < vSeat.w ? vTeam * (.72 + h4 * .6) : (.5 + .5 * cos(6.28 * (h4 + vec3(.0, .36, .68)))) * .9 + step(.72, fract(h4 * 9.)) * .5;
  vec3 trim = h < .22 ? vec3(1.) : h < .72 ? vTeam * 1.15 + .06 : vec3(1., .78, .1); // caps, scarves and the signs they hold up
  float s = max(min(t.r, t.b) - t.g, 0.), m = max(min(t.g, t.b) - t.r, 0.);
  vec3 c = t.rgb - vec3(s, m, s + m) + s * shirt + m * trim;
  gl_FragColor = vec4(c * vLight * (.8 + h * .35) + vHaze, clamp(a, 0., 1.));${OUT}}`,
};

const flagShader = {
  vertexShader: `
attribute vec4 iPos, iLook; uniform float uTime, uExcite; uniform vec4 uCheer; varying vec2 vUv; varying vec4 vColor; varying vec3 vHaze;
${HAZE}
void main() {
  // iLook: luck, picture, 0 in the crowd or 1 on a roof, angle
  float p = iLook.x * 6.28, pole = position.z, roof = iLook.z, size = iPos.w, joy = uCheer.y * exp(-uCheer.x * .4);
  float x = position.x, speed = roof > .5 ? 3.2 : 5., wave = sin(x * 5. - uTime * speed + p) * x * .16 + sin(x * 9. - uTime * speed * 1.4 + p) * x * .05;
  vec2 q = pole > .5 ? vec2((position.x - .5) * .035, position.y * 1.75) : vec2(x * (1.45 - .2 * abs(wave)), 1.1 + position.y * .62 + wave * .5 - x * .08);
  // Fans swing theirs from side to side, wider when they are happy
  float swing = roof > .5 ? 0. : sin(uTime * (2. + iLook.x) + p) * (.22 + .25 * uExcite + .3 * joy);
  q = mat2(cos(swing), -sin(swing), sin(swing), cos(swing)) * q * size;
  vec3 at = iPos.xyz + vec3(cos(iLook.w) * q.x, q.y, sin(iLook.w) * q.x);
  vUv = vec2((iLook.y + clamp(x, .01, .99)) * .25, clamp(position.y, .02, .98) * ${FANS.flags}. / ${ATLAS}.);
  vec4 air = haze(at);
  vHaze = air.rgb;
  float light = (.92 + cos(x * 5. - uTime * speed + p) * .28) * (.25 + .75 * uLight) * air.a;
  vColor = vec4(light, light, light, pole);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying vec4 vColor; varying vec3 vHaze;
void main() { gl_FragColor = vec4(mix(texture2D(tMap, vUv).rgb, vec3(.75, .72, .95), step(.5, vColor.a)) * vColor.rgb + vHaze, 1.);${OUT}}`,
};

// Glows and beams are only ever added to the picture, so they stay in linear light on both levels
const glowShader = {
  vertexShader: `
attribute vec4 iPos, iLook; uniform float uTime, uFlash, uGlow, uLight, uLamp[6]; uniform vec2 uRope, uFire; uniform vec3 uWash; varying vec2 vUv; varying vec3 vColor;
${CLIP}
void main() {
  vUv = vec2(uv.x * .5, uv.y);
  // iLook.a: 0 to 5 a tower's lamps, 5.x small steady lamps, 6.x stars, 7.x camera flashes, 8.x phone lights, 9 the moon, from 10 fireworks
  float on = 1., size = iPos.w, code = iLook.a, p = fract(code);
  vec3 at = iPos.xyz, tint = iLook.rgb;
  if (code < 5.05) { on = uLamp[int(code + .5)] * uGlow; tint = mix(tint, uWash * 1.3, min(.7, dot(uWash, vec3(.6)))); }
  else if (code < 6.) on = .8;
  else if (code < 7.) { on = .7 + .4 * sin(uTime * (1. + p * 3.) + p * 90.); at += cameraPosition * vec3(1., 0., 1.); }
  else if (code < 8.) {
    // Each camera goes off now and then, more often when something happens, and nearly always where the ball lands
    float slot = uTime * 1.3 + p * 17., n = floor(slot), close = uRope.y * smoothstep(.08, .02, abs(fract(atan(at.x, -at.z) / 6.2831853 - uRope.x + .5) - .5));
    on = step(fract(sin(n * 12.9 + p * 78.2) * 43758.5), uFlash + close) * pow(max(0., 1. - fract(slot) * 4.), 2.) * 1.7;
  } else if (code < 8.99) { on = max(0., 1.3 - uLight * 1.7) * (.75 + .25 * sin(uTime * 2. + p * 60.)); at.x += sin(uTime * 1.6 + p * 40.) * .25; }
  else if (code < 9.5) { vUv.x += .5; at += cameraPosition * vec3(1., 0., 1.); }
  else {
    // A shell bursts every two seconds or so, each time somewhere else. rgb is where this spark flies.
    float id = floor(code - 10.), clock = uFire.x * .5 + id * .37, n = floor(clock), t = fract(clock) * 2.;
    float where = fract(sin(id * 7.1 + n * 31.7) * 4375.5), fly = 1. - exp(-t * 2.6);
    at.x += (where - .5) * 24.; at.z += (fract(where * 17.) - .5) * 24.; at.y += where * 10.;
    at += tint * (12. + where * 6.) * fly - vec3(0., 3. * t * t, 0.);
    tint = .6 + .7 * cos(6.2831853 * (where * 3. + vec3(0., .33, .67)));
    on = uFire.y * step(clock * 2., uFire.x + id * .74 + .001) * smoothstep(1.9, .7, t) * step(.02, t) * (t < .12 ? 2.6 : 1.5);
    size *= 1. - .3 * t;
  }
  vColor = tint * on;
  vec4 eye = viewMatrix * vec4(at, 1.);
  vec2 corner = position.xy;
  if (code > 9.5) { // sparks are streaks along the way they fly
    vec2 way = (viewMatrix * vec4(iLook.rgb, 0.)).xy + vec2(0., .001);
    corner = normalize(way) * corner.x * (.4 + 1.5 * length(way) * exp(-fract(uFire.x * .5 + floor(code - 10.) * .37) * 2.4)) + normalize(vec2(-way.y, way.x)) * corner.y * .55;
  }
  eye.xy += corner * size * step(.015, on);
  gl_Position = projectionMatrix * eye;
  clip();
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor * texture2D(tMap, vUv).a, 1.); }`,
};

const beamShader = {
  vertexShader: `
attribute vec4 iPos, iEnd, iLook; uniform float uTime, uSway, uBeam, uShow, uLamp[6]; uniform vec3 uWash; varying vec2 vUv; varying vec3 vColor;
${CLIP}
void main() {
  float p = fract(iLook.a) * 6.28;
  vec3 a = iPos.xyz, b = iEnd.xyz;
  b.xz += vec2(sin(uTime * 1.3 + p * 3.), cos(uTime * 1.1 + p * 5.)) * uSway * 15. + sin(uTime * .25 + p) * 1.5;
  vec3 axis = b - a, side = cross(axis, cameraPosition - mix(a, b, .5));
  float open = length(side);
  side /= max(open, .001);
  float f = position.y + .5;
  vec3 at = mix(a, b, f) + side * position.x * 2. * mix(iPos.w, iEnd.w, f);
  vUv = vec2(position.x * 2., f);
  // Seen end on, a beam would be a bright blob: fade it instead
  vec3 tint = mix(iLook.rgb, uWash * .5 + iLook.rgb * .3, min(.8, dot(uWash, vec3(.7))));
  if (uShow > .01) tint = mix(iLook.rgb, mod(iLook.a, 2.) < 1. ? vec3(.02, .16, .42) : vec3(.42, .13, .02), min(1., uShow * 1.2));
  vColor = tint * uLamp[int(iLook.a)] * uBeam * smoothstep(.05, .45, open / dot(axis, axis));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  clip();
}`,
  fragmentShader: `
varying vec2 vUv; varying vec3 vColor;
void main() {
  float x = 1. - vUv.x * vUv.x, y = 1. - vUv.y;
  gl_FragColor = vec4(vColor * x * x * y * y, 1.);
}`,
};

const skyShader = {
  vertexShader: `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition * vec3(1., 0., 1.), 1.); gl_Position.z = gl_Position.w; }`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.);${OUT}
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 128.; // hides the steps in the gradient
}`,
};

const SPIN = `
attribute float part; uniform vec4 uAt[${PARTS}]; uniform vec4 uTurn[${PARTS}];
vec3 spin(vec3 v, vec4 q) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
const stumpShader = {
  vertexShader: `
attribute vec4 look; uniform float uLight, uTime; varying vec3 vColor;
${SPIN}
void main() {
  int i = int(part + .5);
  vec4 at = uAt[i];
  vec3 n = spin(normal, uTurn[i]);
  float light = (.52 + .38 * max(0., n.y) + .3 * max(0., dot(n, vec3(.35, .3, .88)))) * uLight;
  // They glow a little by themselves, and turn red when they are hit
  float glow = look.a * (.55 + .12 * sin(uTime * 1.6));
  vColor = look.rgb * (light * 1.1 + glow) + vec3(1., .1, .12) * at.w * (.25 + 1.5 * look.a);
  gl_Position = projectionMatrix * viewMatrix * vec4(spin(position, uTurn[i]) + at.xyz, 1.);
}`,
  fragmentShader: `varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.);${OUT}}`,
};
const stumpShadow = {
  vertexShader: `${SPIN} void main() { int i = int(part + .5); gl_Position = projectionMatrix * viewMatrix * vec4(spin(position, uTurn[i]) + uAt[i].xyz, 1.); }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
};

// Light on the ground and round the stumps: the bounce marker, pools of show light, and glows that follow stumps and bails
const markShader = {
  vertexShader: `
attribute vec2 mark; uniform vec4 uSpot; uniform vec3 uSpotColor; uniform float uTime, uShow, uLight; uniform vec4 uAt[${PARTS}]; varying vec2 vUv; varying vec4 vColor;
void main() {
  // mark.x: 0 marker, 1 pool, 2 glow of a set of stumps, 3 glow of one bail
  float id = mark.y;
  vUv = position.xy * 2.;
  vec3 at = vec3(0., -9., 0.);
  vColor = vec4(0.);
  vec4 eye;
  if (mark.x < 1.5) {
    if (mark.x < .5) {
      if (uSpot.w > .01) at = vec3(uSpot.x + position.x * 2.1, .02, uSpot.z - position.y * 3.);
      vColor = vec4(uSpotColor * uSpot.w, 1.);
    } else if (uShow > .01) {
      vec2 mid = vec2(sin(uTime * (.5 + id * .07) + id * 2.1), cos(uTime * (.43 + id * .05) + id * 1.7)) * (9. + id * 3.);
      at = vec3(mid.x + position.x * 17., .02, mid.y - position.y * 17.);
      vColor = vec4((mod(id, 2.) < .5 ? vec3(.04, .3, .95) : vec3(1., .3, .03)) * uShow, 0.);
    }
    eye = viewMatrix * vec4(at, 1.);
  } else {
    vec4 stump = uAt[int(id + .5)];
    float size = mark.x < 2.5 ? 1.7 : .55 * step(.02, stump.w);
    eye = viewMatrix * vec4(mark.x < 2.5 ? vec3(0., .55, sign(stump.z) * ${GROUND.stumps}) : stump.xyz, 1.);
    eye.xy += position.xy * size;
    eye.z += .12;
    float home = distance(stump.xz, vec2(0., sign(stump.z) * ${GROUND.stumps}));
    vColor = vec4(mark.x < 2.5 ? mix(vec3(.05, .13, .2), vec3(1., .1, .14) * .8, stump.w) * smoothstep(1.3, .2, home) : vec3(1., .25, .25) * stump.w * 1.4, 0.);
  }
  gl_Position = projectionMatrix * eye;
}`,
  fragmentShader: `
uniform float uTime; varying vec2 vUv; varying vec4 vColor;
void main() {
  float r = length(vUv), soft = max(0., 1. - r), a = soft * soft;
  if (vColor.a > .5) {
    float pixel = fwidth(r) + .02, turn = atan(vUv.y, vUv.x);
    a = a * a * 1.1 + smoothstep(pixel, 0., abs(r - .62) - .045) * .95 + smoothstep(pixel, 0., abs(r - .84) - .02) * step(.35, fract(turn * 1.2732 + uTime * .35)) * .8;
  }
  gl_FragColor = vec4(vColor.rgb * a, 1.);
}`,
};

// ---------------------------------------------------------------- Small parts

// Many flat cards in one draw call. Each list entry holds the numbers of its attributes, four at a time.
function cards(list, names, base = new PlaneGeometry(1, 1)) {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  if (base.attributes.uv) g.setAttribute('uv', base.attributes.uv);
  names.forEach((name, k) => g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(list.flatMap((a) => a.slice(k * 4, k * 4 + 4))), 4)));
  g.instanceCount = list.length;
  return g;
}
// A cloth of a few strips, and its pole (z = 1)
function flagShape(high) {
  const pos = [], idx = [], n = high ? 10 : 5;
  for (let i = 0; i <= n; i++) { pos.push(i / n, 0, 0, i / n, 1, 0); if (i) { const k = i * 2; idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); } }
  const k = pos.length / 3;
  pos.push(0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1);
  idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return g;
}
function buildSky() {
  const pos = [], uv = [], idx = [], n = 24, ups = [-8, 0, 3, 8, 16, 30, 52, 90];
  ups.forEach((d, k) => {
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU + MOON, flatR = Math.cos(d * DEG) * 80;
      pos.push(Math.sin(a) * flatR, Math.sin(d * DEG) * 80, -Math.cos(a) * flatR);
      uv.push(i / n, Math.max(0.004, Math.min(0.996, Math.max(0, d / 90) ** 0.6))); // more of the picture near the horizon, where people look
      if (k && i) { const at = pos.length / 3 - 1; idx.push(at - n - 2, at - n - 1, at, at - n - 2, at, at - 1); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}
function buildMarks() {
  const plane = new PlaneGeometry(1, 1), list = [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [2, 1], [2, 6], [3, 3], [3, 4], [3, 8], [3, 9]];
  const g = new InstancedBufferGeometry();
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('mark', new InstancedBufferAttribute(new Float32Array(list.flat()), 2));
  g.instanceCount = list.length;
  return g;
}

// ---------------------------------------------------------------- The stadium

const TEAM = [new Color('#1f8dff'), new Color('#ff7a1a'), new Color('#b08cff')];
const SKY = 1.5, SUN = 2.5;
const ORDER = [4, 2, 0, 1, 3, 5]; // the towers come on from behind the batter to the far end
const GLYPH = new Uint8Array(128).fill(255); // letter code to its place in the picture
for (let i = 0; i < GLYPHS.length; i++) GLYPH[GLYPHS.charCodeAt(i)] = i;
const sunWay = new Vector3(9, 20, 8).normalize(), HALF_SHADOW = 13, SHADOW = 2048;

export class Stadium {
  constructor(stage) {
    this.stage = stage;
    const { scene, high } = stage;
    this.root = new Object3D();
    this.textures = [];
    this.time = 0;
    this.kind = 'match';
    this.since = 99; // seconds since show()
    this.mood = 0.2;
    this.wash = 0; // how strongly the lights take the cheering team's colour
    this.washTeam = TEAM[2];
    this.sweep = 0;
    this.fire = 0; // seconds of fireworks left
    this.waveIn = 14; // seconds to the next wave
    this.wickets = new Stumps();
    this.shown = { name: '', runs: -1, wickets: -1, over: '', target: -1 };
    const u = this.u = {
      uTime: { value: 0 }, uLight: { value: 1 }, uLamp: { value: new Float32Array(6).fill(1) }, uStrip: { value: 1 },
      uExcite: { value: 0.2 }, uCheer: { value: new Vector4(99, 0, -1, 0) }, uWave: { value: new Vector2() }, uRope: { value: new Vector2() }, uWash: { value: new Vector3() },
      uFlash: { value: 0.1 }, uGlow: { value: high ? 0.7 : 1 }, uSway: { value: 0 }, uBeam: { value: 1 }, uFire: { value: new Vector2(0, 0) }, uShow: { value: 0 },
      uScroll: { value: new Vector2() }, uWord: { value: new Vector3(-1, 1, 0) }, uBox: { value: new Vector4(0, 1, 1, 1) }, uGlyph: { value: new Float32Array(SLOTS * 4) }, uTarget: { value: 0 }, uPop: { value: 1 },
      uSpot: { value: new Vector4(0, 0, 0, 0) }, uSpotColor: { value: new Color(0xffe45c) }, uAt: { value: this.wickets.at }, uTurn: { value: this.wickets.turn },
    };
    const map = (t) => { this.textures.push(t); return { value: t }; };
    const pick = (names, more) => names.split(' ').reduce((o, n) => { o[n] = u[n]; return o; }, more || {});
    const make = (shader, uniforms, more) => new ShaderMaterial({ ...shader, uniforms, toneMapped: false, ...more });
    const add = (geometry, material, order = 0) => {
      const mesh = geometry.isMesh ? geometry : new Mesh(geometry, material);
      if (!geometry.isMesh) mesh.frustumCulled = false; // these are always at least partly in view
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      this.root.add(mesh);
      return mesh;
    };
    const shine = { transparent: true, blending: AdditiveBlending, depthWrite: false };

    // The ground goes first, then the pitch and the lettering are laid on it before anything stands there
    const grass = map(grassTexture(high)), shaded = high ? { lights: true, defines: { SHADOWS: '' } } : {};
    const lights = () => (high ? UniformsUtils.clone(UniformsLib.lights) : {});
    this.grass = add(buildGround(high), make(groundShader, pick('uLamp uLight', { ...lights(), tMap: map(groundTexture(high, SPAN)), tGrass: grass }), shaded), -3);
    this.paint = add(buildDecals(), make(decalShader, pick('uLamp uLight', { ...lights(), tMap: map(decalTexture(high)), tGrass: grass }), {
      ...shaded, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false,
    }), -2);
    this.grass.receiveShadow = this.paint.receiveShadow = high;

    const stumps = add(buildStumps(high), make(stumpShader, pick('uLight uTime uAt uTurn')), -1);
    stumps.castShadow = high;
    stumps.customDepthMaterial = make(stumpShadow, pick('uAt uTurn'));

    // The LED picture must be painted before the boards are built, because it measures its own words and letters
    const leds = map(ledTexture(high));
    add(buildLeds(high), make(ledShader, pick('uScroll uWord uBox uGlyph uRope uLight uTarget uPop', { tMap: leds }), { transparent: true, premultipliedAlpha: true }), 0);

    const crowd = [], glows = [], flags = [], kit = buildHall(high, crowd, glows, flags);
    this.stands = kit.build(make(hallShader, pick('uLight uLamp uStrip', { tMap: map(hallTexture()) })));
    this.crowd = buildCrowd(crowd, make(crowdShader, pick('uTime uExcite uLight uCheer uWave uRope uWash', { tMap: map(crowdTexture(high)) }), {
      alphaToCoverage: true, side: DoubleSide, forceSinglePass: true, defines: { SCALE: high ? '2.' : '1.' },
    }));
    for (const mesh of this.crowd) add(mesh, null, 0);
    for (const mesh of this.stands) add(mesh, null, 1);
    add(cards(flags, ['iPos', 'iLook'], flagShape(high)), make(flagShader, pick('uTime uExcite uLight uCheer', { tMap: { value: this.textures[this.textures.length - 1] } }), { side: DoubleSide }), 1);
    add(buildSky(), make(skyShader, { tMap: map(skyTexture()) }, { side: DoubleSide, depthWrite: false }), 2);

    this.addLights(glows, crowd, high);
    add(cards(glows, ['iPos', 'iLook']), make(glowShader, pick('uTime uFlash uGlow uLight uLamp uRope uFire uWash', { tMap: map(glowTexture()) }), shine), 4);

    // Beams from the lamp banks down to the grass
    const beams = [], rnd = dice(17);
    TOWERS.forEach((a, i) => {
      const x = Math.sin(a), z = -Math.cos(a), n = high ? 3 : 2;
      for (let k = 0; k < n; k++) {
        // They cross each other over the outfield, so from the middle they are seen from the side
        const across = k - (n - 1) / 2, to = a + Math.PI + across * 2.1, far = across ? 48 : 20;
        const sx = x * (MAST - 2.5) - z * across * 4, sz = z * (MAST - 2.5) + x * across * 4, part = 0.56;
        // They fade out high above the grass: a beam near the camera would cover the whole picture for nothing
        beams.push([sx, HEAD + 0.6, sz, 1.5, lerp(sx, Math.sin(to) * far, part), HEAD * (1 - part), lerp(sz, -Math.cos(to) * far, part), 5, 0.16, 0.18, 0.27, i + rnd() * 0.9]);
      }
    });
    add(cards(beams, ['iPos', 'iEnd', 'iLook']), make(beamShader, pick('uTime uSway uBeam uShow uWash uLamp'), { ...shine, side: DoubleSide, forceSinglePass: true }), 5);
    add(buildMarks(), make(markShader, pick('uTime uSpot uSpotColor uShow uLight uAt'), { ...shine, side: DoubleSide, forceSinglePass: true }), 3);

    // The only two real lights, for the players
    this.sky = new HemisphereLight(0xe4ecff, 0x4f9f5c, SKY);
    this.sun = new DirectionalLight(0xfff3df, SUN);
    if (high) {
      const { shadow } = this.sun, { camera } = shadow;
      this.sun.castShadow = true;
      shadow.mapSize.set(SHADOW, SHADOW);
      camera.left = camera.bottom = -HALF_SHADOW; camera.right = camera.top = HALF_SHADOW; camera.near = 10; camera.far = 60;
      shadow.radius = 2.4;
      shadow.bias = -0.0006;
      shadow.normalBias = 0.02;
    }
    this.focus(0, 6);
    this.root.add(this.sky, this.sun, this.sun.target);
    scene.add(this.root);
    this.score({ name: 'AIR SPORTS', runs: 0, wickets: 0, over: '0.0', target: null });
  }

  // Lights that share the lamps' draw call: camera flashes, phones in the dark, stars, the moon and fireworks
  addLights(glows, crowd, high) {
    const rnd = dice(99);
    for (let i = 0; i < (high ? 420 : 200); i++) {
      const { pos } = crowd[Math.floor(rnd() * crowd.length)], phone = i % 2, k = (rnd() - 0.5) * pos[3] / Math.hypot(pos[0], pos[2]);
      glows.push([pos[0] - pos[2] * k, pos[1] + 1.35, pos[2] + pos[0] * k, phone ? 1.5 : 2.2 + rnd() * 1.6, 0.85, 0.92, 1, (phone ? 8 : 7) + rnd() * 0.98]);
    }
    for (let i = 0; i < (high ? 420 : 170); i++) {
      const a = rnd() * TAU, up = 0.1 + rnd() * 0.88, across = Math.sqrt(1 - up * up), big = rnd() ** 6;
      glows.push([Math.sin(a) * across * HEAVEN, up * HEAVEN, -Math.cos(a) * across * HEAVEN, 2.8 + big * 9, 0.75 + rnd() * 0.25, 0.8, 1, 6 + rnd() * 0.98]);
    }
    const up = 10.4 * DEG;
    glows.push([Math.sin(MOON) * Math.cos(up) * HEAVEN, Math.sin(up) * HEAVEN, -Math.cos(MOON) * Math.cos(up) * HEAVEN, 44, 0.6, 0.58, 0.7, 9]);
    const shells = high ? 12 : 8, sparks = high ? 54 : 30;
    for (let s = 0; s < shells; s++) for (let i = 0; i < sparks; i++) {
      const a = (s + 0.5) / shells * TAU, y = 1 - 2 * (i + 0.5) / sparks, turn = i * 2.39996, flatR = Math.sqrt(1 - y * y);
      glows.push([Math.sin(a) * 104, 28, -Math.cos(a) * 104, 5.5, Math.cos(turn) * flatR, y, Math.sin(turn) * flatR, 10 + s]);
    }
  }

  update(dt, t, excitement) {
    const { u, stage } = this, win = this.kind === 'win';
    this.time += dt;
    this.since += dt;
    const { time, since } = this, ease = Math.min(1, dt * 2.5);
    u.uTime.value = time;
    this.mood += (clamp(excitement) - this.mood) * ease;
    u.uExcite.value = win ? Math.max(this.mood, 0.9) : this.mood;

    // The towers come on one after another at the start, and take turns in the win show
    const lamps = u.uLamp.value;
    let sum = 0;
    for (let i = 0; i < 6; i++) {
      let want = 1, speed = 3;
      if (this.kind === 'intro') { want = since > 0.6 + ORDER[i] * 0.42 ? 1 : 0; speed = 10; }
      if (win) want = 0.66 + 0.34 * Math.sin(time * 2.4 + i * 2.1);
      lamps[i] += (want - lamps[i]) * Math.min(1, dt * speed);
      sum += lamps[i];
    }
    const light = win ? 0.8 : 0.05 + 0.158 * sum;
    u.uLight.value += (light - u.uLight.value) * Math.min(1, dt * 6);
    this.sky.intensity = SKY * (0.25 + 0.75 * u.uLight.value);
    this.sun.intensity = SUN * u.uLight.value;

    // Cheering: the crowd jumps, and the lights lean to the team's colour and swing about
    u.uCheer.value.x += dt;
    this.wash = Math.max(0, this.wash - dt * 0.5);
    this.sweep = Math.max(win ? 1 : 0, this.sweep - dt * 0.4);
    u.uSway.value += (Math.min(1, this.sweep) - u.uSway.value) * ease;
    u.uBeam.value = (stage.high ? 1 : 1.7) * (1 + 1.5 * u.uSway.value);
    const tint = win ? TEAM[Math.floor(time * 0.7) % 2] : this.washTeam, much = win ? 0.5 : Math.min(1, this.wash * 1.6) * 0.45, wash = u.uWash.value;
    wash.x += (tint.r * much - wash.x) * ease;
    wash.y += (tint.g * much - wash.y) * ease;
    wash.z += (tint.b * much - wash.z) * ease;
    u.uFlash.value = 0.05 + this.mood * 0.12 + Math.min(0.5, this.sweep * 0.45) + (this.kind === 'intro' && since < 4 ? 0.35 : 0);
    u.uShow.value += ((win ? 0.85 : 0) - u.uShow.value) * ease;
    u.uRope.value.y = Math.max(0, u.uRope.value.y - dt * 0.4);

    // Fireworks after a win, and for a few seconds after the biggest hits
    const fire = u.uFire.value;
    this.fire = win ? 3 : Math.max(0, this.fire - dt);
    fire.y = Math.min(1, this.fire);
    if (this.fire > 0) fire.x += dt;

    // Now and then a wave runs round a loud ground
    const wave = u.uWave.value;
    this.waveIn -= dt * (win ? 2 : this.mood > 0.5 ? 1 : 0.25);
    if (this.waveIn < 0) { this.waveIn = 30; wave.x = 0.7; }
    const running = this.waveIn > 30 - 12 * (win ? 2 : 1);
    wave.x = (wave.x + dt * 0.12) % 1;
    wave.y += ((running && this.mood > 0.35 ? 1 : 0) - wave.y) * ease;

    // Boards and screens
    const scroll = u.uScroll.value, word = u.uWord.value;
    scroll.x = (scroll.x + dt * (word.x < 0 ? 0.03 : 0.085)) % 1;
    scroll.y = (scroll.y + 1 - dt * 0.045) % 1;
    word.y += (1 - word.y) * Math.min(1, dt * 4);
    u.uPop.value += (1 - u.uPop.value) * ease;
    u.uStrip.value = 0.84 + 0.16 * Math.sin(time * 1.7) + this.wash * 0.3;
    this.wickets.update(dt);
  }

  cheer(size, team = -1) {
    const { value } = this.u.uCheer, left = value.y * Math.exp(-value.x * 0.45), rope = this.u.uRope.value;
    if (size >= left * 0.8) value.set(0, size, team, rope.y > 0.5 ? rope.x : team === 0 ? 0.56 : 0.06);
    this.wash = Math.max(this.wash, size);
    this.washTeam = TEAM[team < 0 ? 2 : team];
    this.sweep = Math.max(this.sweep, size);
    if (size > 0.85) {
      this.fire = Math.max(this.fire, 4);
      if (this.waveIn < 17) this.waveIn = Math.min(this.waveIn, 3);
    }
  }

  board(text) {
    const row = text ? ROW[text.toUpperCase()] : -1, word = this.u.uWord.value;
    if (row === undefined || row === word.x) return;
    word.x = row;
    word.y = row < 0 ? 0.6 : 1.4; // comes on brighter, then settles
    if (row < 0) return;
    // On the big screens the word fills the width, but is never stretched to more than twice its height
    const [u1, u2, shape] = BOXES[row], wide = 0.92, high = Math.min(0.8, wide * SCREEN.w / SCREEN.h / shape * 1.9);
    this.u.uBox.value.set(u1, u2, Math.min(wide, high * SCREEN.h * shape * 1.25 / SCREEN.w), high);
  }

  score({ name = '', runs = 0, wickets = 0, over = '0.0', target = null }) {
    const { shown, u } = this;
    if (name !== shown.name) { shown.name = name; this.letters(LINES.name, name, 1.3, 0, 11.6); }
    if (runs !== shown.runs || wickets !== shown.wickets) {
      if (shown.runs >= 0) u.uPop.value = 1.9;
      shown.runs = runs;
      shown.wickets = wickets;
      this.letters(LINES.runs, `${runs}/${wickets}`, 4, 1, 15);
    }
    if (over !== shown.over) { shown.over = over; this.letters(LINES.over, String(over), 1.2, 0, 4); }
    if (target !== shown.target) {
      shown.target = target;
      u.uTarget.value = target === null ? 0 : 1;
      this.letters(LINES.target, target === null ? '' : String(target), 1.2, 0, 4);
    }
  }

  // Lays out one line of ready-made letters. align 0 = from the left, 1 = round the middle.
  letters([first, count], text, size, align, most) {
    const g = this.u.uGlyph.value, n = Math.min(count, text.length);
    let wide = 0;
    for (let i = 0; i < n; i++) { const at = GLYPH[text.toUpperCase().charCodeAt(i) & 127]; wide += (at < 255 ? WIDTHS[at] : 0.4) * size; }
    const fit = Math.min(1, most / Math.max(wide, 0.01));
    let x = align ? -wide * fit / 2 : 0;
    for (let i = 0; i < count; i++) {
      const at = i < n ? GLYPH[text.toUpperCase().charCodeAt(i) & 127] : 255, w = (at < 255 ? WIDTHS[at] : 0.4) * size * fit, k = (first + i) * 4;
      g[k] = at < 255 ? at : 0;
      g[k + 1] = x + w / 2;
      g[k + 2] = at < 255 ? fit * 1.37 : 0; // the letter is 70 of its cell's 96 high
      g[k + 3] = 1;
      x += w;
    }
  }

  spot(x, z, hex = 0xffe45c, strength = 1) {
    const { uSpot, uSpotColor } = this.u;
    if (x === null || x === undefined) { uSpot.value.w = 0; return; }
    uSpot.value.set(x, 0, z, clamp(strength));
    uSpotColor.value.setHex(hex);
  }

  stumps(end, vx, vy, vz) { this.wickets.hit(end, vx, vy, vz); }

  reset() { this.wickets.reset(); }

  rope(angle) {
    this.u.uRope.value.set((angle / TAU + 1) % 1, 1.4);
    this.sweep = Math.max(this.sweep, 0.5);
  }

  // Moves in whole shadow pixels, or the edges of shadows would crawl
  focus(x, z) {
    const { sun } = this, flatWay = Math.hypot(sunWay.x, sunWay.z), hx = sunWay.x / flatWay, hz = sunWay.z / flatWay, pixel = HALF_SHADOW * 2 / SHADOW;
    const a = Math.round((x * hz - z * hx) / pixel) * pixel, b = Math.round((x * hx + z * hz) * sunWay.y / pixel) * pixel / sunWay.y;
    sun.target.position.set(a * hz + b * hx, 0, b * hz - a * hx);
    sun.position.copy(sun.target.position).addScaledVector(sunWay, 32);
  }

  show(kind) {
    this.kind = kind;
    this.since = 0;
    if (kind !== 'intro') return;
    this.u.uLamp.value.fill(0);
    this.u.uLight.value = 0.05;
  }

  dispose() {
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.material.dispose();
      if (o.customDepthMaterial) o.customDepthMaterial.dispose();
    });
    for (const t of this.textures) t.dispose();
    this.sun.dispose();
    this.sky.dispose();
    this.root.removeFromParent();
  }
}
