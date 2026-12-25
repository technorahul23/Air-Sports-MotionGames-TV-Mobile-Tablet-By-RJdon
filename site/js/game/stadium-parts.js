// Every picture the cricket stadium needs, painted once at the start. The shapes are in stadium.js.
import { CanvasTexture, SRGBColorSpace, NoColorSpace, RepeatWrapping } from '../../lib/three/three.module.js';

const TAU = Math.PI * 2;
const YELLOW = '#ffe45c', WHITE = '#ffffff';

// Every word the LED boards can show, one band of the same texture each: [words, letters, background, stripe]
const BANDS = [
  ['AIR SPORTS TV|NIGHT MATCH', WHITE, '#2c1c9c', '#ff4fb0'], ['VOLTA|KITE COLA|NIMBUS AIR|PIXELPEAK', WHITE, '#10246e', '#35e0c8'],
  ['SWING|RUN|SMILE', YELLOW, '#1a1260', '#7d5bff'], ['KITE COLA|VOLTA|PIXELPEAK|NIMBUS AIR', '#1c1260', '#f2efff', '#ff4fb0'],
  ['FOUR!', WHITE, '#0f6fd0', '#8fe0ff'], ['SIX!', '#fff2a8', '#c2280c', '#ffb01f'], ['OUT!', WHITE, '#a3143a', '#ff7b95'],
  ['BOWLED!', WHITE, '#a3143a', '#ffb01f'], ['CAUGHT!', WHITE, '#8a1470', '#ff9ad0'], ['RUN OUT!', WHITE, '#a3143a', '#ffe45c'],
  ['HOWZAT!', '#fff2a8', '#7a10a8', '#ff5fd0'], ['PERFECT!', '#06303a', '#3fe6e0', '#ffffff'], ['RUN!', '#083a2a', '#35e09a', '#eafff5'],
  ['1 RUN', WHITE, '#0c7a5a', '#a8ffd8'], ['2 RUNS', WHITE, '#0c7a5a', '#a8ffd8'], ['3 RUNS', WHITE, '#0c7a5a', '#ffe45c'],
  ['LAST BALL', '#fff2a8', '#7a10a8', '#ff5fd0'], ['OVER', WHITE, '#3a22a8', '#35e0c8'], ['YOU WIN!', '#3b2600', '#ffd23c', '#ffffff'],
  ['REPLAY', WHITE, '#3a22a8', '#35e0c8'], ['WELL PLAYED', WHITE, '#0c7a5a', '#a8ffd8'],
];
const CLOTH = ['#ff4fb0', '#ffe45c', '#35e0c8', '#f2efff'];
export const ROW = {};
BANDS.forEach((b, i) => { ROW[b[0]] = i; });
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
const font = (px) => `italic 900 ${px}px "Arial Black", "Segoe UI Black", Roboto, system-ui, sans-serif`;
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
    BANDS.forEach(([text, ink, back, line], i) => {
      const y = i * band;
      g.save();
      g.beginPath();
      g.rect(0, y, w, band);
      g.clip();
      g.fillStyle = i === 3 ? back : fade(g, 0, y, 0, y + band, [back, back, '#0a0630']);
      g.fillRect(0, y, w, band);
      const words = text.split('|');
      g.font = font(100);
      const size = (s) => Math.min(400, g.measureText(s).width * 0.5);
      const once = words.reduce((sum, s) => sum + size(s) + 78, 0);
      const times = Math.max(1, Math.round(w / once)), stretch = w / (once * times);
      let x = 0;
      for (let n = 0; n < times; n++) for (const s of words) {
        const wide = size(s) * stretch, gap = 78 * stretch;
        if (i === 3) { // each sponsor's cushion has its own colour
          g.fillStyle = CLOTH[words.indexOf(s)];
          g.fillRect(x, y, wide + gap, band);
        }
        for (const d of i === 3 ? [0] : [0, gap - 17]) shape(g, line, x + d + 11, y + 6, x + d + 18, y + 6, x + d + 7, y + 58, x + d, y + 58);
        ball(g, x + gap / 2, y + 32, 30, i === 3 ? ink : WHITE, back);
        g.fillStyle = 'rgba(0,0,30,.45)';
        if (i !== 3) write(g, s, x + gap + wide / 2 + 2, y + 34, wide, 38, 3);
        g.fillStyle = ink;
        write(g, s, x + gap + wide / 2, y + 31, wide, 38, 3);
        if (!x) BOXES[i] = [(gap - 1) / w, (gap + wide + 3) / w, (wide + 4) / 44];
        x += wide + gap;
      }
      g.fillStyle = line;
      g.fillRect(0, y + 1, w, 3);
      g.fillRect(0, y + band - 4, w, 3);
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
    g.fillStyle = '#a9c8ff';
    write(g, 'OVER', LABELS.over[0] + 85, labels + 32, 150, 40, 2);
    write(g, 'TARGET', LABELS.target[0] + 115, labels + 32, 210, 40, 2);
    write(g, 'FIRST INNINGS', LABELS.first[0] + 165, labels + 32, 310, 40, 2);
    round(g, '#ff3d64', LABELS.live[0] + 4, labels + 6, 112, 52, 12);
    g.fillStyle = WHITE;
    write(g, 'LIVE', LABELS.live[0] + 60, labels + 32, 86, 32, 2);

    // The face of the big screens
    const [fx, fy, fw, fh] = AREAS.face;
    g.save();
    g.beginPath(); g.rect(fx, fy, fw, fh); g.clip();
    g.fillStyle = fade(g, fx, fy, fx + fw, fy + fh, ['#1b62e0', '#3a22b4', '#6a1f9c', '#c4460e']);
    g.fillRect(fx, fy, fw, fh);
    g.fillStyle = 'rgba(255,255,255,.07)';
    for (let i = 0; i < 8; i++) shape(g, 'rgba(255,255,255,.07)', fx + i * 76, fy, fx + i * 76 + 26, fy, fx + i * 76 - 90, fy + fh, fx + i * 76 - 116, fy + fh);
    g.fillStyle = fade(g, 0, fy + 60, 0, fy + 200, ['rgba(5,8,40,.55)', 'rgba(5,8,40,.28)']);
    g.fillRect(fx, fy + 58, fw, 138);
    g.fillStyle = 'rgba(5,8,40,.82)';
    g.fillRect(fx, fy + 200, fw, 56);
    g.fillStyle = YELLOW;
    g.fillRect(fx, fy + 196, fw, 5);
    g.restore();

    // The pavilion's clock
    const [cx, cy, cs] = AREAS.clock, mx = cx + cs / 2, my = cy + cs / 2;
    oval(g, '#ffd98a', mx, my, 118);
    oval(g, '#fff8e6', mx, my, 104);
    g.lineCap = 'butt';
    for (let i = 0; i < 12; i++) limb(g, '#241563', i % 3 ? 8 : 15, mx + Math.sin(i * TAU / 12) * 98, my + Math.cos(i * TAU / 12) * 98, mx + Math.sin(i * TAU / 12) * (i % 3 ? 82 : 74), my + Math.cos(i * TAU / 12) * (i % 3 ? 82 : 74));
    g.lineCap = 'round';
    limb(g, '#241563', 15, mx, my, mx + 34, my + 46);
    limb(g, '#241563', 10, mx, my, mx - 62, my - 48);
    oval(g, '#ff4f7b', mx, my, 12);
    // Hanging banners
    for (const [name, colors] of [['blue', ['#0d4fc0', '#2aa8ff', '#0d3a9a']], ['orange', ['#c04a08', '#ff9a2f', '#a83206']]]) {
      const [x, y, bw, bh] = AREAS[name];
      g.fillStyle = fade(g, 0, y, 0, y + bh, colors);
      g.fillRect(x, y, bw, bh);
      shape(g, 'rgba(255,255,255,.16)', x, y + 170, x + bw, y + 96, x + bw, y + 150, x, y + 224);
      g.save(); g.translate(x + 56, y + bh / 2); g.rotate(-Math.PI / 2); g.fillStyle = WHITE; write(g, name.toUpperCase(), 0, 0, 200, 66, 2); g.restore();
      g.fillStyle = YELLOW;
      g.fillRect(x, y + bh - 10, bw, 10);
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
    g.fillStyle = '#1d9c40';
    all();
    // Big quiet patches, so no two places are the same green
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 62, tone = rnd(), size = 3 + rnd() * 9;
      const c = tone < 0.4 ? '12,110,52' : tone < 0.75 ? '92,196,64' : '20,140,96';
      g.fillStyle = pool(g, Math.cos(a) * r, Math.sin(a) * r, size, [`rgba(${c},.20)`, `rgba(${c},.10)`, `rgba(${c},0)`]);
      all();
    }
    // The square: shorter, paler grass with last week's pitches beside today's
    haze(g, '140,200,78', 0.24, -15.5, -12.6, 31, 25.2, 2);
    for (let i = -4; i <= 4; i++) if (i) {
      const old = [0, 0.34, 0.16, 0.26, 0.1][Math.abs(i)] + (i > 0 ? 0.06 : 0);
      haze(g, '205,186,112', old, i * 3.3 - 1.35, -10.8, 2.7, 21.6, 0.7);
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
    g.fillStyle = pool(g, 0, 0, 68, ['#ffffff', '#fbfff4', '#e4f4e8', '#b4d2ca', '#6f94a6', '#4f6f92', '#4a6490']);
    all();
    g.globalCompositeOperation = 'soft-light';
    for (let i = 0; i < 7; i++) {
      const a = (i + 0.5) * TAU / 6, far = i < 6 ? 27 : 0, r = i < 6 ? 19 : 24;
      const x = Math.sin(a) * far, z = -Math.cos(a) * far;
      g.fillStyle = pool(g, x, z, r, ['rgba(255,255,225,.5)', 'rgba(255,255,225,.3)', 'rgba(255,255,225,.09)', 'rgba(255,255,225,0)']);
      all();
    }

    // Outside the rope: a deep violet track that takes the colour of the boards
    g.globalCompositeOperation = 'source-over';
    const ring = (r1, r2, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r2, 0, TAU); g.arc(0, 0, r1, 0, TAU, true); g.fill(); };
    ring(61.4, 90, '#241a72');
    ring(61.4, 61.65, '#8f7bff');
    ring(66.2, 90, '#140d48');
    g.globalCompositeOperation = 'screen';
    const spill = g.createRadialGradient(0, 0, 57.5, 0, 0, 64.2);
    ramp(spill, ['rgba(60,40,200,0)', 'rgba(70,60,210,.16)', 'rgba(110,90,255,.5)']);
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
    g.fillStyle = fade(g, -1.6, 0, 1.6, 0, ['#c9aa6c', '#dabd82', '#e2c890', '#dfc48a', '#d6b87c', '#c6a668']);
    g.fillRect(-1.56, -11.35, 3.12, 22.7);
    // Rough edges, where straw turns into grass
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 520; i++) {
      const z = (rnd() - 0.5) * 23, e = rnd() < 0.5 ? -1 : 1;
      oval(g, `rgba(0,0,0,${0.2 + rnd() * 0.5})`, e * (1.52 + rnd() * 0.09), z, 0.02 + rnd() * 0.05, 0.06 + rnd() * 0.3);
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
        g.strokeStyle = 'rgba(255,240,205,.5)'; g.lineWidth = w; g.beginPath(); g.moveTo(x + 0.012, z); g.lineTo(nx + 0.012, nz); g.stroke();
        g.strokeStyle = 'rgba(92,62,30,.72)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, z); g.lineTo(nx, nz); g.stroke();
        if (rnd() < 0.13 && len > 0.5) crack(nx, nz, a + (rnd() < 0.5 ? 1 : -1) * (0.7 + rnd() * 0.7), len * 0.4, w * 0.7);
        x = nx; z = nz; len -= step * 1.4; a += (rnd() - 0.5) * 1.1; w *= 0.985;
      }
    };
    for (let i = 0; i < 26; i++) crack((rnd() - 0.5) * 2.7, (rnd() - 0.5) * 17, rnd() * TAU, 0.6 + rnd() * 1.5, 0.012 + rnd() * 0.012);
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
    line(1, () => { g.fillStyle = YELLOW; write(g, 'NIGHT MATCH', 0, 0, wide - 16, 176, 3); });
    line(2, () => { g.fillStyle = WHITE; write(g, 'KITE COLA', 0, 0, wide - 16, 176, 3); });
    // Paint wears thin in small spots
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) oval(g, `rgba(0,0,0,${rnd() * 0.42})`, words + rnd() * wide, rnd() * 3 * (tall + 6), 1 + rnd() * 3, 1 + rnd() * 5);
    g.globalCompositeOperation = 'source-over';
    // A disc for the ring of 30 yards
    oval(g, WHITE, words + 40, 700, 30);
  }, { soft: high ? 8 : 4 });
}

// ---------------------------------------------------------------- The crowd

const SKIN = ['#f6cba8', '#e5a97e', '#c58657', '#94603c', '#6a4129'];
// skin, hair, style, extra, sign
const PEOPLE = [
  [0, '#3d2718', 'short', 'scarf', ''], [3, '#1d1412', 'long', '', ''], [1, '#7a4824', 'cap', 'finger', ''], [4, '#1d1412', 'afro', '', '6'],
  [2, '#1d1412', 'cap', 'scarf', ''], [0, '#d39a45', 'long', '', ''], [3, '#1d1412', 'short', 'finger', ''], [1, '#b84a2c', 'bun', '', '4'],
];
// People in 3 poses (sitting, clapping, arms up), then four flags. Shirts are painted in magenta and trims in cyan;
// the shader swaps those two for each fan's own colours. They are seen from far away, so shapes are big and simple.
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
      g.fillStyle = blue ? '#1c86ff' : '#ff7a14';
      g.fillRect(x, y, 128, flags);
      if (i % 2) {
        shape(g, WHITE, x, y, x + 58, y, x + 22, y + flags, x, y + flags);
        ball(g, x + 86, y + 32, 52, WHITE, blue ? '#1c86ff' : '#ff7a14');
      } else {
        g.fillStyle = blue ? '#0b3fae' : '#cf3d08';
        g.fillRect(x, y, 128, 13); g.fillRect(x, y + flags - 13, 128, 13);
        g.fillStyle = WHITE;
        write(g, blue ? 'BLUE' : 'ORANGE', x + 64, y + 32, 112, 28, 3);
      }
    }
  }, { soft: 1 });
}
function person(g, [tone, hair, style, extra, sign], pose) {
  const skin = SKIN[tone], dark = SKIN[Math.min(4, tone + 1)], up = pose === 2, clap = pose === 1, hy = 34;
  const O = (c, x, y, rx, ry, a) => oval(g, c, x, y, rx, ry, a), L = (c, lw, ...p) => limb(g, c, lw, ...p);
  if (style === 'long') round(g, hair, 15, 26, 34, 36, 12);
  if (up && sign) {
    round(g, '#00f0f0', 14, 1, 36, 22, 3);
    g.fillStyle = WHITE; write(g, sign, 32, 12, 28, 18, 2);
  }
  // Body
  g.fillStyle = fade(g, 0, 46, 0, 88, ['#ff00ff', '#f000f0', '#8a008a']);
  g.beginPath(); g.moveTo(6, 92); g.quadraticCurveTo(5, 50, 23, 47); g.lineTo(41, 47); g.quadraticCurveTo(59, 50, 58, 92); g.fill();
  if (tone % 2) { g.fillStyle = '#00d8d8'; g.fillRect(7, 62, 50, 7); } else { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(27, 58, 10, 14); }
  O('rgba(0,0,0,.3)', 32, 48.5, 10, 3.5);
  if (up && extra === 'scarf') { L('#00e0e0', 8, 8, 14, 32, 18, 56, 14); g.fillStyle = 'rgba(255,255,255,.9)'; for (const x of [15, 29, 43]) g.fillRect(x, 11, 5, 9); }
  // Head
  O(skin, 32, hy, 12.5, 14.5);
  O(dark, 32, hy + 8, 8.5, 6);
  O(skin, 32, hy + 3, 10.5, 9.5);
  g.fillStyle = hair;
  g.beginPath(); g.moveTo(18.5, hy + 1); g.bezierCurveTo(15, hy - 22, 49, hy - 22, 45.5, hy + 1); g.quadraticCurveTo(41, hy - 8, 32, hy - 8); g.quadraticCurveTo(23, hy - 8, 18.5, hy + 1); g.fill();
  if (style === 'afro') for (let a = -3.4; a < 0.4; a += 0.5) O(hair, 32 + Math.cos(a) * 14, hy - 7 + Math.sin(a) * 11, 7);
  if (style === 'bun') O(hair, 32, hy - 20, 7);
  if (style === 'cap') { g.fillStyle = '#00e8e8'; g.beginPath(); g.ellipse(32, hy - 6, 16.5, 13, 0, Math.PI, TAU); g.fill(); O('#008c8c', 32, hy - 6, 18, 4); }
  g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 3; // floodlight on the hair
  g.beginPath(); g.arc(32, hy - 1, 15, -2.3, -0.9); g.stroke();
  for (const x of [26, 38]) O('#1c1020', x, hy + 1, 2.4, up ? 1.3 : 3);
  if (up || clap) { g.fillStyle = '#6b1022'; g.beginPath(); g.ellipse(32, hy + 6, up ? 6.5 : 5, up ? 8 : 5, 0, 0, Math.PI); g.fill(); g.fillStyle = '#fff'; g.fillRect(27, hy + 6, 10, 2.4); }
  else limb(g, '#6b2420', 2.2, 28, hy + 8, 32, hy + 9.5, 36, hy + 8);
  if (!up && extra === 'scarf') { L('#00e0e0', 9, 21, 50, 32, 54, 43, 50); L('#00c8c8', 8, 38, 54, 39, 76); }
  // Arms last, in front of everything
  if (up) {
    for (const [x, tx] of [[13, 9], [51, 55]]) { L('#d800d8', 11, x, 66, tx, 44); L(skin, 8, tx, 42, tx + (sign ? (32 - tx) * 0.5 : 0), 16); O(skin, tx + (sign ? (32 - tx) * 0.5 : 0), 14, 5.5); }
    if (extra === 'finger') { round(g, '#00f0f0', 46, 10, 16, 17, 4); round(g, '#00f0f0', 50, 1, 7, 14, 3); }
  } else if (clap) {
    L('#d800d8', 11, 14, 68, 12, 78); L('#d800d8', 11, 50, 68, 52, 78);
    L(dark, 8, 13, 80, 28, 68); L(dark, 8, 51, 80, 36, 68); O(skin, 32, 65, 6.5, 7.5);
  } else { L('#c800c8', 11, 13, 68, 12, 86); L('#c800c8', 11, 51, 68, 52, 86); }
  // Darker towards the seat, so each row stands out from the one in front
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = fade(g, 0, 62, 0, 88, ['rgba(4,2,30,0)', 'rgba(4,2,30,.3)', 'rgba(4,2,30,.85)']);
  g.fillRect(0, 62, 64, 26);
}

// ---------------------------------------------------------------- Buildings and sky

// Strips that repeat sideways: plain white, seats, lit glass, city windows, floodlights
export const hallTexture = () => paint(HALL.size, HALL.size, (g, w) => {
  const rnd = dice(77);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, w);
  // A row of seats seen from the front, with the floor below it
  let y = HALL.seats[0];
  g.fillStyle = '#0c0730'; g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 8; i++) {
    round(g, fade(g, 0, y, 0, y + 74, ['#8f6bff', '#4a2ab8', '#1c0f5e']), i * 64 + 4, y + 2, 56, 90, 14);
  }
  g.fillStyle = fade(g, 0, y + 80, 0, y + 126, ['#0d0836', '#2a1c78', '#5a46b8']);
  g.fillRect(0, y + 80, w, 46);
  // Warm rooms behind glass, with a few guests
  y = HALL.glass[0];
  g.fillStyle = fade(g, 0, y, 0, y + 124, ['#fff1c4', '#ffc766', '#c9722c', '#4b2140']);
  g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, s = 0.8 + rnd() * 0.4, c = ['#2b1540', '#3a1c34', '#1d1238'][i % 3];
    oval(g, c, x, y + 124 - 52 * s, 8 * s, 10 * s);
    round(g, c, x - 13 * s, y + 124 - 40 * s, 26 * s, 60, 9);
  }
  for (let i = 0; i < 9; i++) oval(g, '#fffbe6', i * 57 + 28, y + 12, 7, 4);
  g.fillStyle = '#1c1250';
  for (let i = 0; i < 8; i++) g.fillRect(i * 64 - 3, y - 2, 6, 128);
  g.fillRect(0, y - 2, w, 5); g.fillRect(0, y + 118, w, 8);
  shape(g, 'rgba(255,255,255,.16)', 40, y, 86, y, 46, y + 118, 0, y + 118);
  shape(g, 'rgba(255,255,255,.12)', 300, y, 380, y, 340, y + 118, 260, y + 118);
  // City windows
  y = HALL.city[0];
  g.fillStyle = '#221a62'; g.fillRect(0, y - 2, w, 128);
  for (let i = 0; i < 64; i++) for (let j = 0; j < 12; j++) {
    const lit = rnd();
    g.fillStyle = lit < 0.24 ? '#ffd58a' : lit < 0.33 ? '#9fe0ff' : lit < 0.37 ? '#ff9ad8' : '#30267e';
    g.globalAlpha = lit < 0.37 ? 0.45 + rnd() * 0.55 : 0.6;
    g.fillRect(i * 8 + 1.5, y + j * 10 + 3, 5, 5.5);
  }
  g.globalAlpha = 1;
  // Floodlights, one row
  y = HALL.lamps[0];
  g.fillStyle = '#4a4488'; g.fillRect(0, y - 2, w, 68);
  for (let i = 0; i < 8; i++) { oval(g, '#1c1850', i * 64 + 32, y + 32, 31); g.fillStyle = pool(g, i * 64 + 32, y + 32, 29, ['#ffffff', '#ffffff', '#fff6dc', '#cfd6ff']); g.beginPath(); g.arc(i * 64 + 32, y + 32, 28, 0, TAU); g.fill(); }
}, { soft: 4, wrap: true });

// The sky from the horizon (bottom) to straight up, all the way round. The moon's halo is at u = 0.
export const skyTexture = () => paint(1024, 256, (g, w, h) => {
  const rnd = dice(42);
  g.fillStyle = fade(g, 0, h, 0, 0, ['#7a3cc0', '#5530ac', '#33268e', '#1c2070', '#101754', '#0a0f3c', '#070a2a', '#040619']);
  g.fillRect(0, 0, w, h);
  // Thin clouds in long streaks, lit from below by the city and the ground
  for (let i = 0; i < 95; i++) {
    const x = rnd() * w, y = h - 20 - rnd() ** 1.3 * 130, long = 26 + rnd() * 80, thick = 3 + rnd() * 9, c = rnd() < 0.5 ? '196,120,232' : '120,130,232', a = 0.05 + rnd() * 0.12;
    for (const ox of [-w, 0, w]) {
      g.save(); g.translate(x + ox, y); g.scale(long, thick);
      g.fillStyle = pool(g, 0, 0, 1, [`rgba(${c},${a})`, `rgba(${c},${a * 0.6})`, `rgba(${c},0)`]);
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  }
  for (const ox of [0, w]) {
    g.save(); g.translate(ox, h * (1 - (10.4 / 90) ** 0.6)); g.scale(1, 1.4);
    g.fillStyle = pool(g, 0, 0, 60, ['rgba(190,180,255,.45)', 'rgba(140,130,255,.16)', 'rgba(110,110,255,.05)', 'rgba(110,110,255,0)']);
    g.fillRect(-70, -80, 140, 160);
    g.restore();
  }
}, { soft: 1 });

// Left: a soft round light with a thin star over it. Right: the moon.
export const glowTexture = () => paint(512, 256, (g) => {
  g.save();
  g.scale(2, 2);
  g.fillStyle = pool(g, 64, 64, 62, ['rgba(255,255,255,1)', 'rgba(255,255,255,.42)', 'rgba(255,255,255,.13)', 'rgba(255,255,255,.03)', 'rgba(255,255,255,0)']);
  g.fillRect(0, 0, 128, 128);
  for (const [w, h] of [[62, 1.6], [1.6, 50]]) {
    g.save(); g.translate(64, 64); g.scale(w, h);
    g.fillStyle = pool(g, 0, 0, 1, ['rgba(255,255,255,.9)', 'rgba(255,255,255,.3)', 'rgba(255,255,255,0)']);
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  g.restore();
  const moon = (x, y, r, a) => { g.globalCompositeOperation = 'destination-out'; g.fillStyle = pool(g, 384 + x, 128 + y, r, [`rgba(0,0,0,${a})`, `rgba(0,0,0,${a * 0.8})`, 'rgba(0,0,0,0)']); g.fillRect(256, 0, 256, 256); g.globalCompositeOperation = 'source-over'; };
  g.save();
  oval(g, '#ffffff', 384, 128, 104);
  for (const [x, y, r, a] of [[-34, -30, 44, 0.32], [22, -44, 30, 0.26], [-6, 10, 34, 0.22], [44, 6, 26, 0.24], [-50, 30, 22, 0.2], [16, 54, 24, 0.16], [-16, 66, 14, 0.16]]) moon(x, y, r, a);
  moon(-104, 80, 150, 0.4); // the side away from the sun is dimmer
  g.restore();
}, { soft: 1 });
