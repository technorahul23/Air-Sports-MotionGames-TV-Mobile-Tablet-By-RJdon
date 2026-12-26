// Every picture the cricket stadium needs, painted once at the start. The shapes are in stadium.js.
import { CanvasTexture, SRGBColorSpace, NoColorSpace, RepeatWrapping } from '../../lib/three/three.module.js';
import { FACE, PLATE, inkOn } from './look.js';

const TAU = Math.PI * 2;
const WHITE = PLATE.white;

// Every word the LED boards can show, one band of the same texture each: [words, plate for each word]
// The boards slide past corners that cut the names anywhere, so half of one name can stand beside half of another: tests/look.mjs reads all those halves
const { navy: N, light: P, grey: G, gold: A } = PLATE;
const BANDS = [
  ['AIR SPORTS TV|MATCH DAY', N, G], ['VOLTA|KITE COLA|NIMBUS AIR|PIXELPEAK', N, P, G, P], ['AIR SPORTS TV|CRICKET LIVE', N, G], ['KITE COLA|VOLTA|PIXELPEAK|NIMBUS AIR', P, N, G, N],
  ['FOUR!', A], ['SIX!', A], ['OUT!', G], ['BOWLED!', G], ['CAUGHT!', G], ['RUN OUT!', G], ['HOWZAT!', N], ['PERFECT!', A], ['RUN!', N], ['1 RUN', N], ['2 RUNS', N], ['3 RUNS', N],
  ['LAST BALL', A], ['OVER', N], ['YOU WIN!', A], ['REPLAY', G], ['WELL PLAYED', N],
];
export const ROW = {};
BANDS.forEach((b, i) => { ROW[b[0]] = i; });
export const ADS = BANDS.slice(0, 4).map((b) => b[0]);
export const WORDS = BANDS.slice(4).map((b) => b[0]);

// The LED texture in design pixels: 21 bands of words, 40 letters and digits, labels, then pictures
export const SHEET = { w: 1024, h: 2048, band: 64, cells: 1344, cw: 64, ch: 96, labels: 1632, art: 1696 };
export const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/.-&';
export const LABELS = { over: [0, 170], target: [170, 230], first: [400, 330], live: [730, 120] }; // left edge and width
export const AREAS = { face: [0, 1696, 512, 256], clock: [528, 1700, 240, 240], blue: [784, 1700, 110, 240], orange: [904, 1700, 110, 240], sign: [0, 1960, 1024, 80] };
// The first word of each band, for the big screens: left edge, right edge, width over height. Filled while painting.
export const BOXES = BANDS.map(() => [0, 1, 4]);
export const WIDTHS = new Float32Array(GLYPHS.length); // of each letter, in letter heights

export const HALL = { size: 512, seats: [36, 160], glass: [164, 288], city: [292, 416], lamps: [420, 484] };
export const FANS = { people: 8, poses: 3, w: 64, h: 88, flags: 64 }; // cells in design pixels, twice that on High
export const DECALS = { size: 1024, pitch: [4, 2, 300, 1020], words: 316, wide: 700, tall: 200 };

// The same "random" numbers every time, so the ground always looks the same
export function dice(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// ---------------------------------------------------------------- Tools

function paint(w, h, draw, { soft = 4, color = true, wrap = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.anisotropy = soft;
  if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
const font = (px) => `800 ${px}px ${FACE}`;
function ramp(f, stops) {
  stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c));
  return f;
}
const fade = (g, x0, y0, x1, y1, stops) => ramp(g.createLinearGradient(x0, y0, x1, y1), stops);
const pool = (g, x, y, r, stops) => ramp(g.createRadialGradient(x, y, 0, x, y, r), stops);
// Text squeezed or stretched into a box, so every device's font gives the same picture
function write(g, text, x, y, w, h, stretch = 1) {
  g.save();
  g.font = font(100);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const wide = g.measureText(text).width, tall = 72, k = Math.min(w / wide, h / tall * stretch);
  g.translate(x, y + h / 2);
  g.scale(k, h / tall);
  g.fillText(text, 0, 0);
  g.restore();
}
function shape(g, color, ...p) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.fill();
}
function oval(g, color, x, y, rx, ry = rx, turn = 0) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TAU);
  g.fill();
}
function limb(g, color, w, ...p) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
}
// A box with round corners (roundRect needs Chrome 99)
function round(g, color, x, y, w, h, r) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.fill();
}
// A box without hard edges, made of four thin layers
function haze(g, color, alpha, x, y, w, h, edge) {
  g.fillStyle = `rgba(${color},${alpha / 4})`;
  for (let i = 0; i < 4; i++) { const e = edge * (i / 3 - 0.5); g.fillRect(x - e, y - e, w + 2 * e, h + 2 * e); }
}
// Our sign: a ball with a seam, flying
function ball(g, x, y, s, ink, seam) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.5);
  g.scale(s, s);
  oval(g, ink, 0.14, 0, 0.34);
  g.strokeStyle = seam;
  g.lineWidth = 0.07;
  g.beginPath(); g.arc(-0.2, 0, 0.42, -0.62, 0.62); g.stroke();
  g.strokeStyle = ink;
  g.lineWidth = 0.09;
  g.lineCap = 'round';
  for (const [dy, len] of [[-0.24, 0.26], [0, 0.4], [0.24, 0.26]]) { g.beginPath(); g.moveTo(-0.3 - (dy ? 0 : 0.03), dy); g.lineTo(-0.3 - len, dy); g.stroke(); }
  g.restore();
}

// ---------------------------------------------------------------- Boards and screens

export function ledTexture(high) {
  const k = high ? 2 : 1, { w, h, band, cells, cw, ch, labels } = SHEET;
  const t = paint(w * k, h * k, (g) => {
    g.scale(k, k);
    BANDS.forEach(([text, ...plates], i) => {
      const y = i * band;
      g.save();
      g.beginPath();
      g.rect(0, y, w, band);
      g.clip();
      const words = text.split('|');
      g.font = font(100);
      const size = (s) => Math.min(400, g.measureText(s).width * 0.5);
      const once = words.reduce((sum, s) => sum + size(s) + 96, 0);
      const times = Math.max(1, Math.round(w / once)), stretch = w / (once * times);
      let x = 0;
      for (let n = 0; n < times; n++) words.forEach((s, k) => {
        // Each name has its own plate, with our small sign in front of it
        const wide = size(s) * stretch, gap = 96 * stretch, back = plates[k % plates.length], ink = inkOn(back);
        g.fillStyle = back;
        g.fillRect(x, y, wide + gap + 1, band);
        g.globalAlpha = 0.85;
        ball(g, x + gap * 0.42, y + 32, 26, ink, back);
        g.globalAlpha = 1;
        g.fillStyle = ink;
        write(g, s, x + gap * 0.74 + wide / 2, y + 32, wide, 34, 3);
        if (!x) BOXES[i] = [(gap * 0.74 - 2) / w, (gap * 0.74 + wide + 2) / w, (wide + 4) / 44];
        x += wide + gap;
      });
      g.restore();
    });

    // Letters and digits, each in the middle of its own cell
    g.textAlign = 'center';
    for (let i = 0; i < GLYPHS.length; i++) {
      const x = (i % 16 + 0.5) * cw, y = cells + (Math.floor(i / 16) + 0.5) * ch, s = GLYPHS[i];
      g.font = font(100);
      const wide = Math.min(56, g.measureText(s).width * 0.72);
      WIDTHS[i] = (wide + 3) / 70;
      g.fillStyle = WHITE;
      if (s === '.') oval(g, WHITE, x, y + 27, 9);
      else if (s === '-') g.fillRect(x - 14, y - 6, 28, 12);
      else write(g, s, x, y, wide, 70, 3);
    }
    WIDTHS[GLYPHS.indexOf('.')] = 0.34;
    g.fillStyle = '#9fb0c2';
    write(g, 'OVER', LABELS.over[0] + 85, labels + 32, 150, 40, 2);
    write(g, 'TARGET', LABELS.target[0] + 115, labels + 32, 210, 40, 2);
    write(g, 'FIRST INNINGS', LABELS.first[0] + 165, labels + 32, 310, 40, 2);
    round(g, '#b3392f', LABELS.live[0] + 4, labels + 6, 112, 52, 12);
    g.fillStyle = WHITE;
    write(g, 'LIVE', LABELS.live[0] + 60, labels + 32, 86, 32, 2);

    // The face of the big screens
    const [fx, fy, fw, fh] = AREAS.face;
    g.save();
    g.beginPath(); g.rect(fx, fy, fw, fh); g.clip();
    g.fillStyle = '#12253f';
    g.fillRect(fx, fy, fw, fh);
    g.fillStyle = '#0d1826';
    g.fillRect(fx, fy + 58, fw, 138);
    g.fillStyle = '#0a121c';
    g.fillRect(fx, fy + 200, fw, 56);
    g.fillStyle = '#5b6b7c';
    g.fillRect(fx, fy + 197, fw, 2);
    g.restore();

    // The pavilion's clock
    const [cx, cy, cs] = AREAS.clock, mx = cx + cs / 2, my = cy + cs / 2;
    oval(g, '#39434d', mx, my, 118);
    oval(g, '#e9e6dc', mx, my, 108);
    g.lineCap = 'butt';
    for (let i = 0; i < 12; i++) limb(g, '#1b2129', i % 3 ? 8 : 15, mx + Math.sin(i * TAU / 12) * 98, my + Math.cos(i * TAU / 12) * 98, mx + Math.sin(i * TAU / 12) * (i % 3 ? 82 : 74), my + Math.cos(i * TAU / 12) * (i % 3 ? 82 : 74));
    g.lineCap = 'round';
    limb(g, '#1b2129', 15, mx, my, mx + 34, my + 46);
    limb(g, '#1b2129', 10, mx, my, mx - 62, my - 48);
    oval(g, '#1b2129', mx, my, 12);
    // Hanging banners
    for (const [name, colors] of [['blue', ['#16325a', '#2b5b9b', '#16325a']], ['orange', ['#6f2f1d', '#b0543a', '#6f2f1d']]]) {
      const [x, y, bw, bh] = AREAS[name];
      g.fillStyle = fade(g, 0, y, 0, y + bh, colors);
      g.fillRect(x, y, bw, bh);
      g.save(); g.translate(x + 56, y + bh / 2); g.rotate(-Math.PI / 2); g.fillStyle = WHITE; write(g, name.toUpperCase(), 0, 0, 200, 66, 2); g.restore();
    }
    // The pavilion's name
    const [sx, sy, sw, sh] = AREAS.sign;
    g.fillStyle = '#ffffff';
    write(g, 'AIR SPORTS TV STADIUM', sx + sw / 2, sy + sh / 2, sw - 24, 54, 2);
  }, { soft: high ? 8 : 4 });
  t.wrapS = RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- The ground

// The whole ground from above, 136 m wide: colour, wear and floodlight. Stripes and grass blades are added by the shader.
export function groundTexture(high, span) {
  const n = high ? 2048 : 1024, s = n / span;
  return paint(n, n, (g) => {
    const rnd = dice(11), all = () => g.fillRect(-span / 2, -span / 2, span, span);
    g.translate(n / 2, n / 2);
    g.scale(s, s);
    g.fillStyle = '#476c3b';
    all();
    // Big quiet patches, so no two places are the same green
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 62, tone = rnd(), size = 3 + rnd() * 9;
      const c = tone < 0.4 ? '48,88,40' : tone < 0.75 ? '98,124,66' : '64,98,58';
      g.fillStyle = pool(g, Math.cos(a) * r, Math.sin(a) * r, size, [`rgba(${c},.20)`, `rgba(${c},.10)`, `rgba(${c},0)`]);
      all();
    }
    // The square: shorter, paler grass with last week's pitches beside today's
    haze(g, '126,144,88', 0.24, -15.5, -12.6, 31, 25.2, 2);
    for (let i = -4; i <= 4; i++) if (i) {
      const old = [0, 0.34, 0.16, 0.26, 0.1][Math.abs(i)] + (i > 0 ? 0.06 : 0);
      haze(g, '188,172,118', old, i * 3.3 - 1.35, -10.8, 2.7, 21.6, 0.7);
      for (const e of [-1, 1]) {
        g.fillStyle = pool(g, i * 3.3, e * 8.9, 1.4, [`rgba(158,128,76,${old * 1.4})`, 'rgba(158,128,76,0)']);
        g.fillRect(i * 3.3 - 1.4, e * 8.9 - 1.4, 2.8, 2.8);
      }
    }
    // Worn grass: the bowlers' run-ups, and where the keeper and slips stand
    for (const e of [-1, 1]) {
      for (let i = 0; i < 46; i++) {
        const z = 11 + rnd() ** 1.5 * 15, x = (rnd() + rnd() - 1) * 1.1 - 0.9 * e;
        g.fillStyle = pool(g, x, z * e, 0.5 + rnd() * 1.2, ['rgba(176,158,92,.30)', 'rgba(176,158,92,.12)', 'rgba(176,158,92,0)']);
        g.fillRect(x - 2, z * e - 2, 4, 4);
      }
      g.fillStyle = pool(g, 0.3, 13.4 * e, 2.4, ['rgba(186,170,100,.32)', 'rgba(186,170,100,0)']);
      g.fillRect(-4, 13.4 * e - 4, 8, 8);
    }

    // Floodlight: a wide soft pool, six more where the towers aim, and dark towards the rope
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = pool(g, 0, 0, 68, ['#ffffff', '#ffffff', '#f3f5ee', '#dfe3da', '#b4bbb4', '#7f8a88', '#5c6868']);
    all();
    g.globalCompositeOperation = 'soft-light';
    for (let i = 0; i < 7; i++) {
      const a = (i + 0.5) * TAU / 6, far = i < 6 ? 27 : 0, r = i < 6 ? 19 : 24;
      const x = Math.sin(a) * far, z = -Math.cos(a) * far;
      g.fillStyle = pool(g, x, z, r, ['rgba(255,253,240,.22)', 'rgba(255,253,240,.13)', 'rgba(255,253,240,.04)', 'rgba(255,253,240,0)']);
      all();
    }

    // Outside the rope: a dark track
    g.globalCompositeOperation = 'source-over';
    const ring = (r1, r2, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r2, 0, TAU); g.arc(0, 0, r1, 0, TAU, true); g.fill(); };
    ring(61.4, 90, '#1c2a24');
    ring(66.2, 90, '#0e1418');
    g.globalCompositeOperation = 'screen';
    const spill = g.createRadialGradient(0, 0, 57.5, 0, 0, 64.2);
    ramp(spill, ['rgba(120,140,160,0)', 'rgba(120,140,160,.04)', 'rgba(130,150,170,.14)']);
    ring(57.5, 64.2, spill);
  }, { soft: high ? 8 : 2 });
}

// Short grass from above in greys, 128 in the middle. It repeats, and the shader lays it over itself in two sizes.
export const grassTexture = (high) => paint(256, 256, (g) => {
  const rnd = dice(5);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  const stroke = (x, y, dx, dy, w, c) => {
    g.strokeStyle = c;
    g.lineWidth = w;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      if (x + ox < -12 || x + ox > 268 || y + oy < -12 || y + oy > 268) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke();
    }
  };
  for (let i = 0; i < 5200; i++) {
    const v = Math.round(34 + rnd() * 210), a = -Math.PI / 2 + (rnd() - 0.5) * 2.2, len = 3 + rnd() * 6;
    stroke(rnd() * 256, rnd() * 256, Math.cos(a) * len, Math.sin(a) * len, 0.8 + rnd() * 1.2, `rgba(${v},${v},${v},.5)`);
  }
}, { soft: high ? 8 : 4, color: false, wrap: true });

// The pitch, and the lettering on the grass. Lines are drawn by the shader.
export function decalTexture(high) {
  const n = high ? 2048 : 1024, k = n / DECALS.size;
  return paint(n, n, (g) => {
    const rnd = dice(23), [px, py, pw, ph] = DECALS.pitch;
    g.scale(k, k);
    // From here on in metres: 3.7 m wide, 24 m long, with the middle of the pitch at 0, 0
    const mw = 3.7, ml = 24;
    g.save();
    g.beginPath(); g.rect(px, py, pw, ph); g.clip();
    g.translate(px + pw / 2, py + ph / 2);
    g.scale(pw / mw, ph / ml);
    g.fillStyle = fade(g, -1.6, 0, 1.6, 0, ['#b59d6e', '#c4ad80', '#cdb78c', '#cab487', '#c0a97b', '#b0986a']);
    g.fillRect(-1.56, -11.35, 3.12, 22.7);
    // Rough edges, where straw turns into grass
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1500; i++) {
      const z = (rnd() - 0.5) * 23, e = rnd() < 0.5 ? -1 : 1, deep = rnd();
      oval(g, `rgba(0,0,0,${0.08 + (1 - deep) * 0.3})`, e * (1.57 - deep * 0.13), z, 0.02 + rnd() * 0.03, 0.05 + rnd() * 0.16);
    }
    for (let i = 0; i < 160; i++) oval(g, `rgba(0,0,0,${0.2 + rnd() * 0.5})`, (rnd() - 0.5) * 3.2, (rnd() < 0.5 ? -1 : 1) * (11.3 + rnd() * 0.12), 0.05 + rnd() * 0.2, 0.05 + rnd() * 0.12);
    g.globalCompositeOperation = 'source-atop';
    // Blotches: some green left in the middle, some baked paler
    for (let i = 0; i < 150; i++) {
      const z = (rnd() - 0.5) * 22, x = (rnd() - 0.5) * 3, r = 0.25 + rnd() * 0.8, green = Math.abs(z) < 5.5 && rnd() < 0.55;
      const c = green ? '150,168,84' : rnd() < 0.55 ? '250,232,186' : '166,130,76';
      g.save(); g.translate(x, z); g.scale(0.55, 1.7);
      g.fillStyle = pool(g, 0, 0, r, [`rgba(${c},.26)`, `rgba(${c},.11)`, `rgba(${c},0)`]);
      g.fillRect(-2, -2, 4, 4);
      g.restore();
    }
    // The roller's and the broom's long streaks
    for (let i = 0; i < 260; i++) {
      const x = (rnd() - 0.5) * 3.1, z = (rnd() - 0.5) * 20;
      g.fillStyle = rnd() < 0.5 ? `rgba(255,244,212,${0.05 + rnd() * 0.1})` : `rgba(130,96,50,${0.03 + rnd() * 0.08})`;
      g.fillRect(x, z, 0.008 + rnd() * 0.03, 0.8 + rnd() * 4);
    }
    // Cracks: thin, dark, branching
    g.lineCap = 'round';
    const crack = (x, z, a, len, w) => {
      while (len > 0) {
        const step = 0.05 + rnd() * 0.12, nx = x + Math.sin(a) * step * 0.7, nz = z + Math.cos(a) * step * 1.5;
        g.strokeStyle = 'rgba(240,226,196,.28)'; g.lineWidth = w; g.beginPath(); g.moveTo(x + 0.012, z); g.lineTo(nx + 0.012, nz); g.stroke();
        g.strokeStyle = 'rgba(96,72,44,.5)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, z); g.lineTo(nx, nz); g.stroke();
        if (rnd() < 0.13 && len > 0.5) crack(nx, nz, a + (rnd() < 0.5 ? 1 : -1) * (0.7 + rnd() * 0.7), len * 0.4, w * 0.7);
        x = nx; z = nz; len -= step * 1.4; a += (rnd() - 0.5) * 1.1; w *= 0.985;
      }
    };
    for (let i = 0; i < 15; i++) crack((rnd() - 0.5) * 2.7, (rnd() - 0.5) * 17, rnd() * TAU, 0.4 + rnd() * 0.9, 0.007 + rnd() * 0.006);
    for (const e of [-1, 1]) {
      // Footmarks: the batter's guard, the bowler's landing, and the rough outside the stumps
      for (const [x, z, rx, rz, a] of [[0.28, 8.95, 0.42, 0.5, 0.42], [-0.1, 9.35, 0.5, 0.4, 0.26], [-0.78 * e, 8.55, 0.4, 0.8, 0.44], [0.62 * e, 7.4, 0.3, 0.8, 0.26], [0, 10.1, 0.75, 0.3, 0.3]]) {
        g.save(); g.translate(x, z * e); g.scale(rx, rz);
        g.fillStyle = pool(g, 0, 0, 1, [`rgba(120,84,44,${a})`, `rgba(132,96,52,${a * 0.6})`, 'rgba(132,96,52,0)']);
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
      for (let i = 0; i < 300; i++) {
        const x = (rnd() + rnd() - 1) * 1.3, z = (6.2 + rnd() * 4.4) * e;
        g.save(); g.translate(x, z); g.rotate((rnd() - 0.5) * 1.6);
        oval(g, rnd() < 0.5 ? `rgba(116,82,44,${0.05 + rnd() * 0.16})` : `rgba(255,242,210,${0.08 + rnd() * 0.24})`, 0, 0, 0.012 + rnd() * 0.022, 0.03 + rnd() * 0.09);
        g.restore();
      }
      // The stumps' soft shadow
      g.save(); g.translate(0, 10.06 * e); g.scale(0.34, 0.2);
      g.fillStyle = pool(g, 0, 0, 1, ['rgba(60,38,20,.7)', 'rgba(60,38,20,0)']);
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    // Ball marks
    for (let i = 0; i < 90; i++) oval(g, `rgba(${rnd() < 0.5 ? '150,60,40' : '96,66,34'},${0.16 + rnd() * 0.3})`, (rnd() + rnd() - 1) * 0.8, (2 + rnd() * 6) * (rnd() < 0.5 ? -1 : 1), 0.016, 0.03 + rnd() * 0.03);
    g.restore();

    // Lettering, one line each. Grass shows through the paint.
    const { words, wide, tall } = DECALS;
    const line = (row, draw) => { g.save(); g.beginPath(); g.rect(words, row * (tall + 6), wide, tall); g.clip(); g.translate(words + wide / 2, row * (tall + 6) + tall / 2); draw(); g.restore(); };
    line(0, () => { g.fillStyle = WHITE; write(g, 'AIR SPORTS TV', 0, 0, wide - 16, 176, 3); });
    line(1, () => { g.fillStyle = WHITE; write(g, 'MATCH DAY', 0, 0, wide - 16, 176, 3); });
    line(2, () => { g.fillStyle = WHITE; write(g, 'KITE COLA', 0, 0, wide - 16, 176, 3); });
    // Paint wears thin in small spots
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) oval(g, `rgba(0,0,0,${rnd() * 0.5})`, words + rnd() * wide, rnd() * 3 * (tall + 6), 1 + rnd() * 3, 1 + rnd() * 5);
    g.globalCompositeOperation = 'source-over';
    // A disc for the ring of 30 yards
    oval(g, WHITE, words + 40, 700, 30);
  }, { soft: high ? 8 : 4 });
}

// ---------------------------------------------------------------- The crowd

const SKIN = ['#d9b08f', '#c4936f', '#a3714f', '#7c553c', '#563b2b'];
// skin, hair, style, extra
const PEOPLE = [
  [0, '#2a1d16', 'short', ''], [3, '#15110f', 'long', ''], [1, '#4a3222', 'cap', ''], [4, '#15110f', 'short', 'jacket'],
  [2, '#15110f', 'cap', 'scarf'], [0, '#8a6a48', 'long', 'jacket'], [3, '#15110f', 'short', ''], [1, '#6b3f2a', 'bun', ''],
];
// People in 3 poses (sitting, clapping, arms up), then four flags. Shirts are painted in magenta and trims in cyan;
// the shader swaps those two for each fan's own colours. They are seen from far away in half light, so they are plain shapes of grown-ups, without faces.
// A person's cell is 0.82 m wide and 1.6 m high.
export function crowdTexture(high) {
  const k = high ? 2 : 1, { w, h, people, poses, flags } = FANS;
  return paint(w * people * k, (h * poses + flags) * k, (g) => {
    g.scale(k, k);
    g.lineCap = g.lineJoin = 'round';
    PEOPLE.forEach((p, i) => {
      for (let pose = 0; pose < poses; pose++) {
        g.save();
        g.beginPath(); g.rect(i * w + 1, pose * h + 2, w - 2, h - 2); g.clip();
        g.translate(i * w, pose * h);
        person(g, p, pose);
        g.restore();
      }
    });
    // Flags: two of the blue team, two of the orange one
    for (let i = 0; i < 4; i++) {
      const x = i * 128, y = h * poses, blue = i < 2;
      g.fillStyle = blue ? '#2b5b9b' : '#b0543a';
      g.fillRect(x, y, 128, flags);
      if (i % 2) {
        shape(g, WHITE, x, y, x + 58, y, x + 22, y + flags, x, y + flags);
        ball(g, x + 86, y + 32, 52, WHITE, blue ? '#2b5b9b' : '#b0543a');
      } else {
        g.fillStyle = blue ? '#16325a' : '#6f2f1d';
        g.fillRect(x, y, 128, 13); g.fillRect(x, y + flags - 13, 128, 13);
        g.fillStyle = WHITE;
        write(g, blue ? 'BLUE' : 'ORANGE', x + 64, y + 32, 112, 28, 3);
      }
    }
  }, { soft: 1 });
}
function person(g, [tone, hair, style, extra], pose) {
  const skin = SKIN[tone], dark = SKIN[Math.min(4, tone + 1)], up = pose === 2, clap = pose === 1, x = 32 + (tone - 2), hy = 39 + (tone % 2);
  const O = (c, px, py, rx, ry, a) => oval(g, c, px, py, rx, ry, a), L = (c, lw, ...p) => limb(g, c, lw, ...p);
  if (style === 'long') O(hair, x, hy + 4, 8, 11);
  L(dark, 6, x, hy + 5, x, 53);
  // Shoulders and chest
  g.fillStyle = fade(g, 0, 50, 0, 88, ['#ff00ff', '#e000e0', '#6a006a']);
  g.beginPath(); g.moveTo(13, 92); g.lineTo(14, 62); g.quadraticCurveTo(15, 53, 26, 51); g.lineTo(38, 51); g.quadraticCurveTo(49, 53, 50, 62); g.lineTo(51, 92); g.fill();
  if (extra === 'jacket') { g.fillStyle = 'rgba(214,218,222,.7)'; shape(g, 'rgba(214,218,222,.7)', 28, 51, 37, 51, 35, 90, 30, 90); }
  O('rgba(0,0,0,.28)', x, 52, 6.5, 2.4);
  // Head
  O(dark, x, hy, 6.4, 7.4);
  O(skin, x, hy - 1, 6, 6.6);
  O('rgba(30,14,10,.22)', x, hy + 0.5, 4.6, 1.5);
  g.fillStyle = hair;
  g.beginPath(); g.moveTo(x - 6.8, hy + 0.5); g.bezierCurveTo(x - 8, hy - 11, x + 8, hy - 11, x + 6.8, hy + 0.5); g.quadraticCurveTo(x + 5, hy - 4.4, x, hy - 4.6); g.quadraticCurveTo(x - 5, hy - 4.4, x - 6.8, hy + 0.5); g.fill();
  if (style === 'bun') O(hair, x, hy - 9, 3.2);
  if (style === 'cap') { g.fillStyle = '#00d8d8'; g.beginPath(); g.ellipse(x, hy - 3, 7.4, 6, 0, Math.PI, TAU); g.fill(); O('#007c7c', x, hy - 3, 8, 1.6); }
  if (extra === 'scarf') { L('#00d0d0', 5, x - 6, 51, x, 54, x + 6, 51); L('#00a8a8', 4.5, x + 4, 54, x + 5, 74); }
  // Arms last, in front of everything
  if (up) for (const [a, b, c] of [[17, 11, 13], [47, 53, 51]]) { L('#cc00cc', 8, a, 59, b, 43); L(skin, 5, b, 42, c, 24); O(skin, c, 21, 3.2, 3.6); }
  else if (clap) { L('#cc00cc', 8, 17, 62, 14, 75); L('#cc00cc', 8, 47, 62, 50, 75); L(dark, 5, 15, 77, 29, 68); L(dark, 5, 49, 77, 35, 68); O(skin, 32, 66, 4.4, 4.4); }
  else { L('#a800a8', 8, 17, 62, 15, 84); L('#a800a8', 8, 47, 62, 49, 84); }
  // Darker towards the seat, so each row stands out from the one in front
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = fade(g, 0, 58, 0, 88, ['rgba(3,5,9,0)', 'rgba(3,5,9,.45)', 'rgba(3,5,9,.92)']);
  g.fillRect(0, 58, 64, 30);
}

// ---------------------------------------------------------------- Buildings and sky

// Strips that repeat sideways: plain white, seats, lit glass, city windows, floodlights
export const hallTexture = () => paint(HALL.size, HALL.size, (g, w) => {
  const rnd = dice(77);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, w);
  // A row of seats seen from the front, with the floor below it
  let y = HALL.seats[0];
  g.fillStyle = '#07090c'; g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 8; i++) {
    round(g, fade(g, 0, y, 0, y + 74, ['#42505f', '#252f3a', '#0e1319']), i * 64 + 4, y + 2, 56, 90, 14);
  }
  g.fillStyle = fade(g, 0, y + 80, 0, y + 126, ['#0a0d11', '#1c232b', '#38434e']);
  g.fillRect(0, y + 80, w, 46);
  // Warm rooms behind glass, with a few guests
  y = HALL.glass[0];
  g.fillStyle = fade(g, 0, y, 0, y + 124, ['#ffeccb', '#e2bd84', '#9a7348', '#33281f']);
  g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, s = 0.8 + rnd() * 0.4, c = ['#1f1b1a', '#2c2420', '#171619'][i % 3];
    oval(g, c, x, y + 124 - 52 * s, 8 * s, 10 * s);
    round(g, c, x - 13 * s, y + 124 - 40 * s, 26 * s, 60, 9);
  }
  for (let i = 0; i < 9; i++) oval(g, '#fffbe6', i * 57 + 28, y + 12, 7, 4);
  g.fillStyle = '#14181d';
  for (let i = 0; i < 8; i++) g.fillRect(i * 64 - 3, y - 2, 6, 128);
  g.fillRect(0, y - 2, w, 5); g.fillRect(0, y + 118, w, 8);
  shape(g, 'rgba(255,255,255,.16)', 40, y, 86, y, 46, y + 118, 0, y + 118);
  shape(g, 'rgba(255,255,255,.12)', 300, y, 380, y, 340, y + 118, 260, y + 118);
  // City windows
  y = HALL.city[0];
  g.fillStyle = '#0b0f15'; g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 64; i++) for (let j = 0; j < 12; j++) {
    const lit = rnd();
    g.fillStyle = lit < 0.14 ? '#e8c48c' : lit < 0.2 ? '#c9d6e2' : '#10161e';
    g.globalAlpha = lit < 0.2 ? 0.3 + rnd() * 0.5 : 0.7;
    g.fillRect(i * 8 + 1.5, y + j * 10 + 3, 5, 5.5);
  }
  g.globalAlpha = 1;
  // Floodlights, one row
  y = HALL.lamps[0];
  g.fillStyle = '#2b323a'; g.fillRect(0, y - 2, w, 68);
  for (let i = 0; i < 8; i++) { oval(g, '#12161b', i * 64 + 32, y + 32, 31); g.fillStyle = pool(g, i * 64 + 32, y + 32, 29, ['#ffffff', '#ffffff', '#fff6dc', '#cfd6ff']); g.beginPath(); g.arc(i * 64 + 32, y + 32, 28, 0, TAU); g.fill(); }
}, { soft: 4, wrap: true });

// The night sky from the horizon (bottom) to straight up: a faint glow of the city, thin cloud, then black.
export const skyTexture = () => paint(1024, 256, (g, w, h) => {
  const rnd = dice(42);
  g.fillStyle = fade(g, 0, h, 0, 0, ['#1d2732', '#17202a', '#111922', '#0c121a', '#090e14', '#070a0f', '#05070b', '#040508']);
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    const x = rnd() * w, y = h - 14 - rnd() ** 1.3 * 130, long = 30 + rnd() * 90, thick = 3 + rnd() * 9, c = rnd() < 0.5 ? '120,132,146' : '84,98,114', a = 0.025 + rnd() * 0.05;
    for (const ox of [-w, 0, w]) {
      g.save(); g.translate(x + ox, y); g.scale(long, thick);
      g.fillStyle = pool(g, 0, 0, 1, [`rgba(${c},${a})`, `rgba(${c},${a * 0.6})`, `rgba(${c},0)`]);
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }
}, { soft: 1 });

// A soft round light, for lamps, phones and camera flashes. Only the left half is used.
export const glowTexture = () => paint(256, 128, (g) => {
  g.fillStyle = pool(g, 64, 64, 62, ['rgba(255,255,255,1)', 'rgba(255,255,255,.36)', 'rgba(255,255,255,.1)', 'rgba(255,255,255,.02)', 'rgba(255,255,255,0)']);
  g.fillRect(0, 0, 128, 128);
}, { soft: 1 });
