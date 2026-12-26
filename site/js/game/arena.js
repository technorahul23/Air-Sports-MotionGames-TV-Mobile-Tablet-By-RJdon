// The badminton arena, as a TV broadcast shows it: a bright green court in a dark hall, LED boards, two scoreboards and floodlights.
// All light is painted in or baked at the start. After that only a few shader values change each frame,
// so nothing is made, uploaded or measured during play.
import {
  Mesh, Object3D, BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedBufferAttribute, PlaneGeometry,
  BoxGeometry, CylinderGeometry, CircleGeometry, SphereGeometry, CapsuleGeometry, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  ShaderMaterial, HemisphereLight, DirectionalLight, UniformsUtils, UniformsLib, AdditiveBlending, CustomBlending, OneFactor,
  OneMinusSrcAlphaFactor, DoubleSide,
  Color, Vector2, Vector3, Vector4, Box3,
} from '../../lib/three/three.module.js';
import { FACE, GRADE, PLATE, SHADE, calm, ending, inkOn, matTexture } from './look.js';

// The bowl follows a rectangle with round corners: half its width, half its length and the corner radius.
// Everything outside the boards is placed by its distance from that line.
const W = 6.7, L = 10.1, R = 1.6;
const LOWER = { at: 1.45, y: 1.35, rise: 0.42, rows: 8 }, UPPER = { at: 6.75, y: 6.0, rise: 0.56, rows: 7 };
const DEPTH = 0.8; // of one row
const BOARD = 3.4; // how far from the net the scoreboards hang
const TRUSS = 2.2; // the light frame hangs this far outside the boards
const TAU = Math.PI * 2;

// Every word the LED boards can show, one band of the same texture each: [words, plate for each word]
// The boards slide past corners that cut the names anywhere, so half of one name can stand beside half of another: tests/look.mjs reads all those halves
const { navy: N, light: P, grey: G, gold: A } = PLATE;
const BANDS = [
  ['AIR SPORTS TV|MATCH DAY', N, G], ['VOLTA|KITE COLA|NIMBUS AIR|PIXELPEAK', N, P, G, P], ['AIR SPORTS TV|BADMINTON LIVE', N, G],
  ['SMASH!', N], ['JUMP SMASH!', N], ['NET!', G], ['OUT!', G], ['POINT!', N], ['ACE!', A], ['PERFECT!', A], ['MATCH POINT', A], ['RALLY 10', N],
  ['RALLY 20', N], ['BLUE!', N], ['ORANGE!', N], ['YOU WIN!', A], ['REPLAY', G], ['RALLY 30', N], ['GAME POINT', A], ['GOOD GAME', N], ["LET'S PLAY!", N], ['WOW!', A],
];
export const ADS = BANDS.slice(0, 3).map((b) => b[0]);
export const WORDS = BANDS.slice(3).map((b) => b[0]);
// The LED texture in design pixels: 22 bands of words, 40 cells (0 to 30, names, serve mark), then the scoreboards' face
const SHEET = { w: 1024, h: 2048, band: 64, cells: 1408, cw: 102.4, ch: 96, art: 1792 };

const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v) => Math.min(1, Math.max(0, v));
// The same "random" numbers every time, so the arena always looks the same
function dice(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// ---------------------------------------------------------------- Painting

function paint(w, h, draw, soft = 4) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  draw(c.getContext('2d'), c.width, c.height);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = soft;
  return t;
}
const font = (px) => `800 ${px}px ${FACE}`;
function fade(g, x0, y0, x1, y1, stops) {
  const f = g.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c));
  return f;
}
function pool(g, x, y, r, stops) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c));
  return f;
}
// Text squeezed or stretched into a box, so every device's font gives the same picture
function write(g, text, x, y, w, h, stretch = 1) {
  g.save();
  g.font = font(100);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const wide = g.measureText(text).width, tall = 72;
  const k = Math.min(w / wide, h / tall * stretch);
  g.translate(x, y + h / 2);
  g.scale(k, h / tall);
  g.fillText(text, 0, 0);
  g.restore();
}
// Our sign: a shuttlecock of five feathers in one colour
function shuttle(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.rotate(0.6);
  g.scale(s, s);
  for (let i = -2; i <= 2; i++) {
    g.save();
    g.translate(0, 0.22);
    g.rotate(i * 0.21);
    g.beginPath();
    g.moveTo(-0.028, -0.08);
    g.lineTo(-0.085, -0.62);
    g.quadraticCurveTo(0, -0.82, 0.085, -0.62);
    g.lineTo(0.028, -0.08);
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(0, 0.3, 0.17, -0.3, Math.PI + 0.3);
  g.closePath();
  g.fill();
  g.restore();
}

// Half the floor, seen from the other end: the second half is the same picture turned round.
// The white lines are drawn by the shader, so they stay sharp at any distance.
function courtTexture(fine, streaks) {
  const s = fine ? 152 : 76;
  return paint(W * 2 * s, L * s, (g) => {
    const rnd = dice(7);
    g.scale(s, s);
    g.translate(W, L);
    const all = () => g.fillRect(-W, -L, W * 2, L + 1);
    g.fillStyle = '#2c3742'; // the hall's own floor
    all();
    g.fillStyle = 'rgba(8,12,16,.22)'; // its panels
    for (const x of [-5.4, 5.4]) g.fillRect(x, -L, 0.02, L);
    for (let z = -9; z < 0; z += 1.8) g.fillRect(-W, z, W * 2, 0.02);
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(-4.13, -7.73, 8.26, 9);
    // The green mat, and the court on it: one calm green, the side lanes and back boxes only a shade darker
    g.fillStyle = '#205f49';
    g.fillRect(-4.1, -7.7, 8.2, 8.7);
    g.fillStyle = '#257358';
    g.fillRect(-3.05, -6.7, 6.1, 7.7);
    g.fillStyle = '#2b8464';
    g.fillRect(-2.59, -5.94, 5.18, 6.94);
    // Seams between the strips of the mat
    g.fillStyle = 'rgba(0,28,22,.26)';
    for (const x of [-2.05, 0.02, 2.05]) g.fillRect(x, -7.7, 0.014, 7.7);
    for (const z of [-3.96]) g.fillRect(-4.1, z, 8.2, 0.014);

    // Lettering behind the baseline, tall because it is always seen at a low angle
    g.fillStyle = 'rgba(232,238,242,.82)';
    write(g, 'AIR SPORTS TV', 0, -8.72, 6.4, 1.2, 4);

    // Floodlight: even over the court, falling off to the boards
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = pool(g, 0, -2.4, 9.4, ['#ffffff', '#ffffff', '#f1f3f3', '#c4cace', '#8c959d', '#5d6770']);
    all();
    g.globalCompositeOperation = 'soft-light';
    for (const [x, z, r, a] of [[-1.45, -1.4, 2.9, 0.42], [1.45, -1.4, 2.9, 0.42], [-1.5, -4.7, 2.8, 0.46], [1.5, -4.7, 2.8, 0.46]]) {
      g.fillStyle = pool(g, x, z, r, [`rgba(255,253,244,${a})`, `rgba(255,253,244,${a * 0.6})`, `rgba(255,253,244,${a * 0.18})`, 'rgba(255,253,244,0)']);
      all();
    }
    g.globalCompositeOperation = 'screen';
    // On a TV the lamps' long soft reflections are painted in. A laptop works them out, and High has a real mirror.
    if (streaks) for (const x of [-3.7, -1.9, 0, 1.9, 3.7]) {
      g.save();
      g.translate(x, -3.4);
      g.scale(0.5, 3.4);
      g.fillStyle = pool(g, 0, 0, 1, ['rgba(214,228,232,.13)', 'rgba(214,228,232,.06)', 'rgba(0,0,0,0)']);
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    // The boards light the floor in front of them a little
    const spill = ['rgba(150,170,190,.2)', 'rgba(150,170,190,.06)', 'rgba(0,0,0,0)'];
    g.fillStyle = fade(g, 0, -L, 0, -L + 1.2, spill);
    g.fillRect(-W, -L, W * 2, 1.2);
    g.fillStyle = fade(g, -W, 0, -W + 1.1, 0, spill);
    g.fillRect(-W, -L, 1.1, L);
    g.fillStyle = fade(g, W, 0, W - 1.1, 0, spill);
    g.fillRect(W - 1.1, -L, 1.1, L);

    // Wear: faint shoe marks where people play, and fine grain so nothing is flat
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'round';
    for (let i = 0; i < 170; i++) {
      const x = (rnd() + rnd() + rnd() - 1.5) * 3.4, z = -0.4 - rnd() * 6.4, a = rnd() * TAU, r = 0.12 + rnd() * 0.5;
      g.strokeStyle = rnd() < 0.55 ? `rgba(226,240,234,${0.02 + rnd() * 0.05})` : `rgba(4,20,16,${0.03 + rnd() * 0.08})`;
      g.lineWidth = 0.008 + rnd() * 0.03;
      g.beginPath();
      g.arc(x, z, r, a, a + 0.2 + rnd() * 0.8);
      g.stroke();
    }
    const grain = document.createElement('canvas');
    grain.width = grain.height = 256;
    const n = grain.getContext('2d'), data = n.createImageData(256, 256);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = rnd() < 0.5 ? 0 : 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = rnd() * 15;
    }
    n.putImageData(data, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = g.createPattern(grain, 'repeat');
    g.fillRect(0, 0, 1e4, 1e4);
  }, fine ? 8 : 4);
}

// All the LED pictures in one texture. The boards only ever move across it.
function ledTexture(high) {
  const k = high ? 2 : 1, { w, h, band, cells, cw, ch, art } = SHEET;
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
        const wide = size(s) * stretch, gap = 96 * stretch, back = plates[k % plates.length], ink = inkOn(back);
        // Each name has its own plate, with our small sign in front of it
        g.fillStyle = back;
        g.fillRect(x, y, wide + gap + 1, band);
        g.fillStyle = ink;
        g.globalAlpha = 0.85;
        shuttle(g, x + gap * 0.42, y + 32, 24);
        g.globalAlpha = 1;
        write(g, s, x + gap * 0.72 + wide / 2, y + 32, wide, 34, 3);
        x += wide + gap;
      });
      g.restore();
    });
    // Numbers 0 to 30, then the names and the serve mark
    g.textAlign = 'center';
    for (let i = 0; i <= 30; i++) {
      const x = (i % 10 + 0.5) * cw, y = cells + (Math.floor(i / 10) + 0.5) * ch;
      g.fillStyle = PLATE.white;
      write(g, String(i), x, y, i < 10 ? 50 : 86, 72, 1.4);
    }
    const names = cells + 3.5 * ch;
    g.fillStyle = PLATE.white;
    write(g, 'BLUE', cw * 2.5, names, cw * 2.4, 40, 1.6);
    write(g, 'ORANGE', cw * 5.5, names, cw * 2.8, 40, 1.6);
    g.fillStyle = '#e8b931';
    g.beginPath(); g.arc(cw * 7.5, names, 22, 0, TAU); g.fill();
    // The face of the scoreboards: two dark halves with a strip in each side's colour
    g.fillStyle = '#0c1219';
    g.fillRect(0, art, 512, 212);
    g.fillStyle = '#131b25';
    g.fillRect(4, art + 4, 248, 204); g.fillRect(260, art + 4, 248, 204);
    g.fillStyle = '#2f6cb8'; g.fillRect(4, art + 196, 248, 12);
    g.fillStyle = '#c9623f'; g.fillRect(260, art + 196, 248, 12);
  }, high ? 8 : 4);
  t.wrapS = RepeatWrapping;
  return t;
}

// The fans: 16 grown-ups in 3 poses (sitting, clapping, arms up), painted as soft shapes in half light: nobody at home
// sees a face in a dark hall. Shirts are painted in magenta and scarves and caps in cyan; the shader swaps those two for
// each fan's own colours, so 16 people become thousands. Drawn in 256 by 320 units, which is 1 m by 1.25 m.
const SKIN = ['#d9b08f', '#c4936f', '#a3714f', '#7c553c', '#563b2b'];
const HAIR = ['#15110f', '#2a1d16', '#4a3222', '#8a6a48', '#6b3f2a', '#9a9490', '#1c1a1c'];
const FANS = [
  // skin, hair colour, hair, extra
  [0, 1, 'short', ''], [2, 0, 'long', ''], [4, 0, 'afro', ''], [1, 3, 'long', 'jacket'], [3, 0, 'short', 'cap'], [0, 4, 'bob', ''], [2, 5, 'bald', 'jacket'], [4, 0, 'short', ''],
  [1, 2, 'short', 'jacket'], [0, 0, 'short', 'scarf'], [3, 0, 'bun', ''], [2, 1, 'short', 'cap'], [1, 6, 'long', ''], [4, 0, 'short', 'jacket'], [0, 3, 'short', ''], [3, 0, 'veil', ''],
];
function crowdTexture(high) {
  const k = high ? 1 : 0.5;
  return paint(2048 * k, 1920 * k, (g) => {
    g.scale(k, k);
    g.lineCap = g.lineJoin = 'round';
    FANS.forEach((f, i) => {
      for (let pose = 0; pose < 3; pose++) {
        g.save();
        g.translate((i % 8) * 256, (Math.floor(i / 8) * 3 + pose) * 320);
        g.beginPath();
        g.rect(3, 3, 250, 317);
        g.clip();
        fan(g, f, pose);
        g.restore();
      }
    });
  }, high ? 4 : 1);
}
function fan(g, [tone, hue, style, extra], pose) {
  const skin = SKIN[tone], dark = SKIN[Math.min(4, tone + 1)], hair = HAIR[hue], up = pose === 2, clap = pose === 1;
  const limb = (color, w, ...p) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const oval = (color, x, y, rx, ry = rx, a = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
  const lean = (tone - 2) * 2, x = 128 + lean, hy = (up ? 98 : 106) + (hue % 3) * 3; // the head's middle
  const cloth = fade(g, 0, 140, 0, 320, ['#ff00ff', '#d800d8', '#5a005a']);

  if (style === 'long' || style === 'bob') { g.fillStyle = hair; g.beginPath(); g.ellipse(x, hy + (style === 'bob' ? 8 : 18), 25, style === 'bob' ? 32 : 46, 0, 0, TAU); g.fill(); }
  // Neck, shoulders and chest
  limb(dark, 19, x, hy + 18, x, 150);
  g.fillStyle = cloth;
  g.beginPath();
  g.moveTo(70, 330); g.lineTo(73, 214); g.bezierCurveTo(66, 172, 78, 158, 108, 150); g.quadraticCurveTo(x, 160, 148, 150); g.bezierCurveTo(178, 158, 190, 172, 183, 214); g.lineTo(186, 330);
  g.fill();
  if (extra === 'jacket') { // open, over a pale shirt
    g.fillStyle = 'rgba(214,218,222,.75)'; g.beginPath(); g.moveTo(114, 152); g.lineTo(144, 152); g.lineTo(139, 326); g.lineTo(120, 326); g.fill();
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(111, 156, 4, 170); g.fillRect(142, 156, 4, 170);
  }
  g.fillStyle = 'rgba(0,0,0,.3)'; // the shade under the chin, and between arm and body
  g.beginPath(); g.ellipse(x, 154, 20, 8, 0, 0, TAU); g.fill();
  if (!up) for (const k of [84, 172]) limb('rgba(0,0,0,.2)', 5, k, 196, k + (k < 128 ? 4 : -4), 262);

  // Head: a fifth of the shoulders' height, lit from above. The eyes are only the shade under the brow.
  oval(dark, x, hy, 20, 28);
  g.fillStyle = pool(g, x - 2, hy - 12, 40, [skin, skin, dark]);
  g.beginPath(); g.ellipse(x, hy, 20, 28, 0, 0, TAU); g.fill();
  for (const k of [-8, 8]) { oval('rgba(30,14,10,.12)', x + k, hy - 3, 7.5, 5.5); oval('rgba(30,14,10,.3)', x + k, hy - 2, 4, 2.2); }
  oval('rgba(30,14,10,.12)', x, hy + 5, 4.5, 3);
  oval('rgba(40,14,10,.26)', x, hy + 13, 7, up || clap ? 4.5 : 1.8);
  oval('rgba(0,0,0,.16)', x, hy + 22, 15, 8);
  g.fillStyle = hair;
  if (style === 'afro') { g.beginPath(); g.ellipse(x, hy - 13, 30, 25, 0, Math.PI * 0.94, TAU + 0.2); g.fill(); }
  else if (style === 'veil') { g.fillStyle = fade(g, 0, hy - 34, 0, 170, ['#00ffff', '#008c8c']); g.beginPath(); g.ellipse(x, hy, 27, 36, 0, Math.PI * 0.86, TAU + 0.44); g.quadraticCurveTo(x + 24, 158, x, 164); g.quadraticCurveTo(x - 24, 158, x - 26, hy + 14); g.fill(); g.fillStyle = skin; g.beginPath(); g.ellipse(x, hy + 3, 16, 22, 0, 0, TAU); g.fill(); for (const k of [-7, 7]) oval('rgba(30,14,10,.26)', x + k, hy, 5, 3); }
  else if (style !== 'bald') {
    g.beginPath(); g.moveTo(x - 21, hy + 1); g.bezierCurveTo(x - 25, hy - 40, x + 25, hy - 40, x + 21, hy + 1); g.quadraticCurveTo(x + 17, hy - 16, x, hy - 17); g.quadraticCurveTo(x - 17, hy - 16, x - 21, hy + 1); g.fill();
    if (style === 'bun') oval(hair, x, hy - 32, 10, 9);
  }
  if (extra === 'cap') { g.fillStyle = '#00d8d8'; g.beginPath(); g.ellipse(x, hy - 12, 22, 19, 0, Math.PI, TAU); g.fill(); oval('#007c7c', x, hy - 12, 24, 4.5); }
  if (extra === 'scarf') { limb('#00e0e0', 14, x - 16, 148, x, 156, x + 16, 148); limb('#00b0b0', 13, x + 10, 158, x + 14, 214); }

  // Arms last, in front of everything
  const sleeve = '#cc00cc', shadow = '#a000a0';
  if (up) {
    limb(sleeve, 25, 84, 172, 62, 122); limb(sleeve, 25, 172, 172, 194, 122);
    limb(skin, 15, 61, 118, 66, 62); limb(skin, 15, 195, 118, 190, 62);
    oval(skin, 67, 50, 9, 13, 0.1); oval(skin, 189, 50, 9, 13, -0.1);
  } else if (clap) {
    limb(sleeve, 25, 82, 180, 72, 232); limb(sleeve, 25, 174, 180, 184, 232);
    limb(dark, 15, 74, 236, 116, 206); limb(dark, 15, 182, 236, 140, 206);
    oval(dark, 121, 202, 8, 12, 0.25); oval(skin, 134, 202, 7, 11, -0.25);
  } else {
    limb(shadow, 25, 82, 180, 76, 246); limb(shadow, 25, 174, 180, 180, 246);
    const bare = extra === 'jacket' || hue % 2 ? shadow : dark; // half of them have long sleeves
    limb(bare, 15, 77, 250, 108, 286); limb(bare, 15, 179, 250, 148, 286);
    oval(dark, 119, 291, 10, 8); oval(dark, 137, 291, 10, 8);
  }
  // Darker towards the seat, so each row stands out from the one in front
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = fade(g, 0, 170, 0, 320, ['rgba(3,5,9,0)', 'rgba(3,5,9,.5)', 'rgba(3,5,9,.93)']);
  g.fillRect(0, 170, 256, 150);
}

// Seat backs, the floor of a row, and below them plain white for everything that isn't a seat. Two seats wide.
const seatTexture = () => paint(256, 256, (g) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#07090c';
  g.fillRect(0, 0, 256, 128);
  for (const x of [8, 136]) {
    g.fillStyle = fade(g, 0, 6, 0, 60, ['#42505f', '#252f3a', '#0e1319']);
    g.beginPath();
    g.moveTo(x, 64); g.lineTo(x + 4, 16); g.quadraticCurveTo(x + 6, 5, x + 20, 5); g.lineTo(x + 92, 5); g.quadraticCurveTo(x + 106, 5, x + 108, 16); g.lineTo(x + 112, 64);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(x + 14, 8, 84, 3);
  }
  g.fillStyle = fade(g, 0, 66, 0, 128, ['#0a0d11', '#1c232b', '#38434e']);
  g.fillRect(0, 66, 256, 62);
}, 2);

const skyTexture = () => paint(4, 256, (g, w, h) => {
  g.fillStyle = fade(g, 0, 0, 0, h, ['#030406', '#05070a', '#080b10', '#0d1218', '#0d1218']);
  g.fillRect(0, 0, w, h);
});

// A soft round light, for lamps and camera flashes
const glowTexture = () => paint(64, 64, (g) => {
  g.fillStyle = pool(g, 32, 32, 32, ['rgba(255,255,255,1)', 'rgba(255,255,255,.36)', 'rgba(255,255,255,.1)', 'rgba(255,255,255,.02)', 'rgba(255,255,255,0)']);
  g.fillRect(0, 0, 64, 64);
});

const netTexture = () => {
  const t = paint(64, 64, (g) => {
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 8;
    g.strokeRect(0, 0, 64, 64);
  }, 4);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
};

// ---------------------------------------------------------------- Building

// A point on the line that runs `out` metres outside the boards, `d` metres along it, clockwise from the far left.
// It says which side it is on (0 far, 1 right, 2 near, 3 left), and how far from that side's middle, or in a corner.
function spot(out, d) {
  const cx = W - R, cz = L - R, r = R + out, arc = r * Math.PI / 2;
  for (let side = 0; ; side = (side + 1) % 4) {
    const a = (side - 1) * Math.PI / 2, nx = Math.round(Math.cos(a)), nz = Math.round(Math.sin(a)), half = side % 2 ? cz : cx;
    if (d < half * 2) return { x: nx * (cx + r) - nz * (d - half), z: nz * (cz + r) + nx * (d - half), nx, nz, side, mid: d - half, corner: null };
    d -= half * 2;
    if (d < arc) {
      const b = a + d / r, mx = Math.sign(nx - nz) * cx, mz = Math.sign(nx + nz) * cz;
      return { x: mx + Math.cos(b) * r, z: mz + Math.sin(b) * r, nx: Math.cos(b), nz: Math.sin(b), side, mid: null, corner: d / arc };
    }
    d -= arc;
  }
}
const around = (out) => 4 * (W - R) + 4 * (L - R) + TAU * (R + out);

// The points every band of the bowl is built on: a few along each side, more in the corners
function ringPoints(bend) {
  const list = [], arc = R * Math.PI / 2;
  let d = 0;
  for (let side = 0; side < 4; side++) {
    const len = (side % 2 ? L - R : W - R) * 2, n = side % 2 ? 6 : 4;
    for (let i = 0; i < n; i++) list.push(spot(0, d + len * i / n));
    d += len;
    for (let i = 0; i < bend; i++) list.push(spot(0, d + arc * i / bend));
    d += arc;
  }
  list.push(list[0]);
  return list;
}

const ROOM = 0, STRIP = 1, FAR = 2, NEAR = 3; // what a surface is lit by: the room, itself, or one lamp bank (2 to 5)
const color = new Color(), v3 = new Vector3(), n3 = new Vector3();

// Collects shapes into one mesh, with the light painted into the colours
class Kit {
  constructor(points) {
    this.points = points;
    this.pos = [];
    this.look = [];
    this.uv = [];
    this.idx = [];
    this.turn = 1; // -1 builds the same thing at the other end
    this.holder = new Object3D();
  }

  vertex(x, y, z, c, gain, group, u = 0.5, v = 0.2) {
    calm(c); // whatever was painted violet becomes a dark blue-grey here
    this.pos.push(x * this.turn, y, z * this.turn);
    this.look.push(c.r * gain, c.g * gain, c.b * gain, group);
    this.uv.push(u, v); // by default a white spot of the texture
    return this.pos.length / 3 - 1;
  }

  // A strip all round the bowl from (out1, y1) to (out2, y2). Going up or outwards it faces the court.
  // hex and gain can depend on the place; tex = [v1, v2] picks a strip of the seat texture.
  band(out1, y1, out2, y2, hex, gain = 1, group = ROOM, tex = null) {
    const { points } = this;
    let run = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], q = points[i - 1];
      if (q) run += Math.hypot(p.x - q.x + (p.nx - q.nx) * out1, p.z - q.z + (p.nz - q.nz) * out1);
      const u = run / 1.12;
      for (let end = 0; end < 2; end++) {
        const o = end ? out2 : out1, light = typeof gain === 'function' ? gain(p, end) : gain;
        color.set(typeof hex === 'function' ? hex(p) : hex);
        this.vertex(p.x + p.nx * o, end ? y2 : y1, p.z + p.nz * o, color, light, group, tex ? u : 0.5, tex ? tex[end] : 0.2);
      }
      const n = this.pos.length / 3;
      if (q) this.idx.push(n - 4, n - 2, n - 1, n - 4, n - 1, n - 3);
    }
  }

  // Any three.js shape. Lit from above and a little from both ends, unless it shines itself.
  shape(geo, hex, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, group = ROOM, gain = 1 } = {}) {
    const { holder } = this, p = geo.attributes.position, n = geo.attributes.normal, first = this.pos.length / 3;
    holder.position.set(x, y, z);
    holder.rotation.set(rx, ry, rz, 'YXZ');
    holder.scale.set(...(Array.isArray(s) ? s : [s, s, s]));
    holder.updateMatrix();
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i).applyMatrix4(holder.matrix);
      n3.fromBufferAttribute(n, i).transformDirection(holder.matrix);
      color.set(hex);
      const light = group ? 1 : 0.34 + 0.5 * Math.max(0, n3.y) + 0.28 * Math.abs(n3.z) + 0.16 * Math.abs(n3.x) - 0.12 * Math.max(0, -n3.y);
      if (!group) color.b *= 1.12 - 0.12 * light; // shade is a little blue
      this.vertex(v3.x, v3.y, v3.z, color, light * gain, group);
    }
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i++) this.idx.push(first + (geo.index ? geo.index.getX(i) : i));
    geo.dispose();
  }

  // A bar between two points
  bar(x1, y1, z1, x2, y2, z2, r, hex, sides = 4, more = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    const geo = new CylinderGeometry(r, r, len, sides, 1, true).rotateX(Math.PI / 2);
    this.shape(geo, hex, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, { ry: Math.atan2(x2 - x1, z2 - z1), rx: -Math.asin((y2 - y1) / len), ...more });
  }

  box(w, h, d, hex, x, y, z, more) { this.shape(new BoxGeometry(w, h, d), hex, x, y, z, more); }

  // A light frame of three pipes and zigzag bars
  truss(x1, y1, z1, x2, y2, z2, bays, size = 0.3) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), sx = dz / len * size, sz = -dx / len * size, c = '#3a434d';
    this.bar(x1 + sx, y1, z1 + sz, x2 + sx, y2, z2 + sz, 0.05, c);
    this.bar(x1 - sx, y1, z1 - sz, x2 - sx, y2, z2 - sz, 0.05, c);
    this.bar(x1, y1 + size * 1.7, z1, x2, y2 + size * 1.7, z2, 0.05, c);
    for (let i = 0; i < bays; i++) {
      const at = (f) => [x1 + dx * f, z1 + dz * f], [ax, az] = at(i / bays), [bx, bz] = at((i + 0.5) / bays), [ex, ez] = at((i + 1) / bays);
      for (const k of [-1, 1]) {
        this.bar(ax + sx * k, y1, az + sz * k, bx, y1 + size * 1.7, bz, 0.026, c, 3);
        this.bar(bx, y1 + size * 1.7, bz, ex + sx * k, y1, ez + sz * k, 0.026, c, 3);
      }
    }
  }

  // Someone who works here, sitting. y is the height of the seat.
  sitter(x, y, z, face, { shirt, legs, skin, hair, n, round }) {
    const s = Math.sin(face), c = Math.cos(face), put = (geo, hex, fx, h, fz, more) => this.shape(geo, hex, x + fx * c + fz * s, y + h, z - fx * s + fz * c, { ry: face, ...more });
    const limb = (r, l) => new CapsuleGeometry(r, l, round, n);
    put(limb(0.165, 0.27), shirt, 0, 0.32, 0, { s: [1.18, 1, 0.8] });
    put(new SphereGeometry(0.1, n + 2, n), skin, 0, 0.76, 0.01, { s: [0.8, 1.16, 1] });
    put(new SphereGeometry(0.108, n + 2, 4, 0, TAU, 0, 1.5), hair, 0, 0.775, -0.012, { rx: -0.25, s: [0.82, 1.16, 1] });
    put(new CylinderGeometry(0.05, 0.06, 0.14, n), skin, 0, 0.62, 0);
    for (const k of [-1, 1]) {
      put(limb(0.078, 0.3), legs, 0.1 * k, 0.06, 0.2, { rx: Math.PI / 2 });
      put(limb(0.062, 0.3), legs, 0.1 * k, -0.2, 0.4);
      put(limb(0.055, 0.1), '#d8dde2', 0.1 * k, -0.42, 0.46, { rx: Math.PI / 2 });
      put(limb(0.055, 0.2), shirt, 0.205 * k, 0.4, 0.03, { rx: -0.45, rz: -0.12 * k });
      put(limb(0.045, 0.2), skin, 0.2 * k, 0.21, 0.2, { rx: -1.25 });
    }
  }

  // The far end, the middle and the near end as three shapes that share their points,
  // so whatever is behind the camera costs nothing
  build() {
    const { pos, idx } = this, list = [[], [], []];
    for (let i = 0; i < idx.length; i += 3) {
      const z = (pos[idx[i] * 3 + 2] + pos[idx[i + 1] * 3 + 2] + pos[idx[i + 2] * 3 + 2]) / 3;
      list[z < -7 ? 0 : z > 7 ? 2 : 1].push(idx[i], idx[i + 1], idx[i + 2]);
    }
    const look = new BufferAttribute(new Float32Array(this.look), 4), uv = new BufferAttribute(new Float32Array(this.uv), 2), position = new BufferAttribute(new Float32Array(pos), 3);
    return list.map((index) => {
      const g = new BufferGeometry(), boxes = new Boxes();
      g.setAttribute('position', position).setAttribute('look', look).setAttribute('uv', uv);
      g.setIndex(index);
      for (let i = 0; i < index.length; i += 3) boxes.add(pos, index[i] * 3, index[i + 1] * 3, index[i + 2] * 3);
      return { geometry: g, boxes };
    });
  }
}

// Three.js tests one ball round a whole mesh, which for a hollow bowl is nearly always in view.
// Many small boxes, one for each 4 m of space that holds anything, fit much better.
class Boxes {
  constructor() { this.cells = new Map(); this.list = []; }

  add(p, ...points) {
    v3.set(0, 0, 0);
    for (const i of points) v3.add(n3.fromArray(p, i));
    v3.multiplyScalar(1 / points.length / 4).round();
    const key = `${v3.x} ${v3.y} ${v3.z}`;
    if (!this.cells.has(key)) { this.cells.set(key, new Box3()); this.list = [...this.cells.values()]; }
    for (const i of points) this.cells.get(key).expandByPoint(n3.fromArray(p, i));
  }

  // Lets the renderer skip the mesh when none of it is in view
  guard(mesh) {
    const { list } = this;
    this.cells = null;
    mesh.intersectsFrustum = (frustum) => {
      for (let i = 0; i < list.length; i++) if (frustum.intersectsBox(list[i])) return true;
      return false;
    };
    return mesh;
  }
}

// Seats and floors of a tier, then everything that stands still, all in one mesh
function buildHall(high) {
  const kit = new Kit(ringPoints(high ? 11 : 7)), SEAT = [0.755, 0.99], TREAD = [0.51, 0.74];
  // Behind the boards: a dark walkway and the wall under the first row
  kit.band(0, 0.0, 1.3, 0, '#1b232b', (p, end) => (end ? 0.4 : 0.8));
  kit.band(0.0, 1.02, 0.12, 1.04, '#8b97a5', 0.4);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) kit.box(0.08, 1.04, 0.14, '#0d1218', x * (W - 0.03), 0.52, z * (L - R), { group: STRIP, gain: 0.9 }); // where the boards change
  kit.band(1.3, 0, 1.3, 1.36, '#161c23', (p, end) => (end ? 0.9 : 0.25));
  kit.band(1.3, 1.36, LOWER.at, 1.36, '#2b343d', 0.6);

  const tier = ({ at, y, rise, rows }, top, falloff) => {
    for (let r = 0; r < rows; r++) {
      const o = at + r * DEPTH, h = y + r * rise, light = top - r * falloff;
      kit.band(o, h, o + DEPTH, h, '#ffffff', light * 0.55, ROOM, TREAD);
      kit.band(o + DEPTH, h, o + DEPTH, h + rise, '#ffffff', light * 0.8, ROOM, SEAT);
    }
  };
  tier(LOWER, 0.5, 0.028);
  tier(UPPER, 0.26, 0.018);

  // Between the tiers: the front of the balcony carries the LED ribbon
  const low = LOWER.at + LOWER.rows * DEPTH, lowTop = LOWER.y + LOWER.rows * LOWER.rise;
  kit.band(low, lowTop, low, 5.35, '#0d1117', 0.6);
  kit.band(low, 5.35, 6.6, 5.35, '#1a2028', (p, end) => (end ? 0.6 : 0.25));
  kit.band(6.6, 5.35, 6.6, 5.45, '#242c35', 0.5);
  kit.band(6.6, 6.06, 6.6, 6.2, '#242c35', 0.5);
  kit.band(6.6, 6.2, UPPER.at, 6.2, '#2b343d', 0.4);
  kit.band(UPPER.at, 6.2, UPPER.at + 0.01, UPPER.y, '#0d1117', 0.5);

  // Above: a dark wall and a dark roof, open over the light frames
  const back = UPPER.at + UPPER.rows * DEPTH, highTop = UPPER.y + UPPER.rows * UPPER.rise;
  kit.band(back, highTop, back, 12.6, '#11161d', (p, end) => (end ? 0.3 : 0.6));
  const roof = (o) => lerp(13.4, 12.6, (o - 3.4) / (back - 3.4));
  for (const [o1, o2, g1, g2] of [[back, 9.2, 0.2, 0.3], [9.2, 6.2, 0.25, 0.4], [6.2, 3.4, 0.35, 0.55]]) kit.band(o1, roof(o1), o2, roof(o2), '#161c24', (p, end) => (end ? g2 : g1));
  kit.band(3.4, 13.4, 3.4, 14.5, '#1a212a', (p, end) => (end ? 0.3 : 0.6));
  const ribs = high ? 30 : 22;
  for (let i = 0; i < ribs; i++) {
    const a = spot(3.4, around(3.4) * i / ribs), b = back - 3.4;
    kit.bar(a.x, 13.3, a.z, a.x + a.nx * b, 12.5, a.z + a.nz * b, i % 2 ? 0.05 : 0.13, '#252d36', 3, { gain: 0.6 });
  }

  // Aisles: concrete steps with a small light on each edge
  for (const { at, y, rise, rows } of [LOWER, UPPER]) for (let side = 0; side < 4; side++) for (const mid of [-3.2, 3.2, null]) {
    const cx = W - R, cz = L - R, a = (side - 1) * Math.PI / 2, corner = mid === null, b = corner ? a + Math.PI / 4 : a;
    const nx = Math.cos(b), nz = Math.sin(b), tx = -nz, tz = nx;
    for (let r = 0; r < rows; r++) {
      const base = corner
        ? [Math.sign(nx) * cx + nx * R, Math.sign(nz) * cz + nz * R]
        : [nx * W + tx * mid, nz * L + tz * mid];
      const o = at + r * DEPTH, h = y + r * rise + 0.012, light = (at < 3 ? 0.3 : 0.15) - r * 0.012;
      const put = (k, out, up, c, gain, group) => kit.vertex(base[0] + nx * out + tx * k * 0.44, up, base[1] + nz * out + tz * k * 0.44, c, gain, group);
      const strip = (o1, y1, o2, y2, hex, gain, group) => {
        color.set(hex);
        const n = kit.pos.length / 3;
        put(-1, o1, y1, color, gain, group); put(1, o1, y1, color, gain, group); put(-1, o2, y2, color, gain, group); put(1, o2, y2, color, gain, group);
        kit.idx.push(n, n + 1, n + 3, n, n + 3, n + 2);
      };
      strip(o, h, o + DEPTH - 0.012, h, '#6b757f', light, ROOM);
      strip(o + DEPTH - 0.012, h, o + DEPTH - 0.012, h + rise, '#4a535c', light * 0.8, ROOM);
      strip(o - 0.03, h - 0.055, o - 0.03, h + 0.012, '#ffdca8', at < 3 ? 0.16 : 0.09, STRIP);
    }
  }

  // Railings in front of both tiers
  for (const [o, y] of [[LOWER.at - 0.06, 1.36], [UPPER.at - 0.04, 6.2]]) {
    kit.band(o, y + 0.46, o, y + 0.51, '#8b97a5', 0.35);
    const posts = Math.round(around(o) / (high ? 2.1 : 3.2));
    for (let i = 0; i < posts; i++) { const p = spot(o, around(o) * i / posts); kit.bar(p.x, y, p.z, p.x, y + 0.5, p.z, 0.025, '#5b6670', 3, { gain: 0.5 }); }
  }

  // Light frames over both ends and both sides, with rows of floodlights. glows gets one entry per lamp.
  const glows = [], X = W + TRUSS, Z = L + TRUSS, Y = 7.55;
  const lamp = (x, y, z, lookX, lookZ, group, size) => {
    const ry = Math.atan2(lookX - x, lookZ - z), flat = Math.hypot(lookX - x, lookZ - z), tilt = Math.atan2(y - 0.5, flat);
    const fx = Math.sin(ry) * Math.cos(tilt), fy = -Math.sin(tilt), fz = Math.cos(ry) * Math.cos(tilt);
    kit.shape(new CylinderGeometry(0.21, 0.14, 0.3, high ? 12 : 7, 1, true).rotateX(Math.PI / 2), '#1b2129', x, y, z, { ry, rx: tilt });
    kit.shape(new CircleGeometry(0.185, high ? 12 : 7), '#fff6e4', x + fx * 0.14, y + fy * 0.14, z + fz * 0.14, { ry, rx: tilt, group, gain: 2.2 });
    glows.push([(x + fx * 0.2) * kit.turn, y + fy * 0.2, (z + fz * 0.2) * kit.turn, size, 0.82, 0.88, 1, group]);
  };
  for (kit.turn of [1, -1]) {
    const end = kit.turn > 0 ? FAR : NEAR, side = kit.turn > 0 ? 4 : 5;
    kit.truss(-X, Y, -Z, X, Y, -Z, high ? 12 : 8);
    kit.truss(-X, Y, -Z, -X, Y, Z, high ? 16 : 10);
    for (let i = -4; i <= 4; i++) if (Math.abs(i) !== 0 || high) lamp(i * 1.95, Y - 0.22, -Z, i * 0.6, 2, end, i % 2 ? 1.5 : 2.1);
    for (let i = -4; i <= 4; i++) lamp(-X, Y - 0.22, i * 2.6, 1, i * 1.4, side, 1.7);
    // Hangers up to the roof
    for (const x of [-X, -X / 3, X / 3, X]) kit.bar(x, Y + 0.5, -Z, x, 13.4, -Z - 1, 0.018, '#4a535c', 3);
    // Banks of ten at the corners of the roof
    for (const k of [-1, 1]) {
      const x = k * 8.1, z = -11.6, y = 12.3, ry = Math.atan2(-x, -z), cx = Math.cos(ry), sx = -Math.sin(ry);
      kit.box(3.6, 1.7, 0.14, '#161c23', x, y, z, { ry, rx: 0.62 });
      kit.bar(x, y, z, x * 1.12, 13.2, z * 1.1, 0.09, '#2b343d');
      for (let i = 0; i < 10; i++) {
        const along = (i % 5 - 2) * 0.68, up = (i < 5 ? 0.38 : -0.38);
        kit.shape(new CircleGeometry(0.27, high ? 14 : 8), '#fff8ea',
          x + cx * along - Math.sin(ry) * -0.08 + Math.sin(ry) * 0.09, y + up * 0.82, z + sx * along + Math.cos(ry) * (0.09 + up * 0.55), { ry, rx: 0.62, group: end, gain: 2.4 });
      }
      glows.push([(x + Math.sin(ry) * 0.5) * kit.turn, y - 0.2, (z + Math.cos(ry) * 0.5) * kit.turn, 6.5, 0.7, 0.8, 1, end]);
    }
    // The frames of the two scoreboards, hung over the long sides of the near half. The match camera doesn't see them:
    // behind the players it stays dark, because that is where the shuttle flies.
    const at = BOARD * kit.turn;
    kit.box(0.2, 1.96, 4.06, '#0f151c', -X + 0.2, 6.0, at);
    for (const z of [-1.3, 1.3]) kit.bar(-X + 0.2, 6.9, at + z, -X, Y, at + z, 0.03, '#3a434d', 3);
  }
  kit.turn = 1;

  // Net posts with heavy bases
  for (const x of [-3.13, 3.13]) {
    kit.shape(new CylinderGeometry(0.032, 0.038, 1.57, high ? 14 : 8), '#d8dde2', x, 0.785, 0);
    kit.shape(new CylinderGeometry(0.05, 0.05, 0.08, high ? 14 : 8), '#d8dde2', x, 1.56, 0);
    kit.box(0.42, 0.1, 0.62, '#1f2831', x + Math.sign(x) * 0.12, 0.05, 0);
    kit.box(0.26, 0.1, 0.4, '#2e3944', x + Math.sign(x) * 0.16, 0.14, 0);
  }

  // The umpire's high chair beside the net
  const ux = 4.35, n = high ? 8 : 5, round = high ? 2 : 1, leg = '#aeb7c0';
  for (const kx of [-1, 1]) for (const kz of [-1, 1]) kit.bar(ux + kx * 0.46, 0, kz * 0.42, ux + kx * 0.27, 1.62, kz * 0.27, 0.034, leg);
  for (let i = 1; i < 5; i++) { const f = i / 5, k = lerp(0.42, 0.27, f); kit.bar(ux - lerp(0.46, 0.27, f), 1.62 * f, -k, ux - lerp(0.46, 0.27, f), 1.62 * f, k, 0.024, '#8b97a5', 3); }
  kit.box(0.7, 0.06, 0.66, '#29455f', ux, 1.63, 0);
  kit.box(0.08, 0.72, 0.62, '#29455f', ux + 0.33, 2.02, 0, { rz: -0.12 });
  for (const k of [-1, 1]) kit.box(0.5, 0.05, 0.07, leg, ux, 1.93, k * 0.32);
  kit.box(0.05, 0.2, 0.3, '#10151b', ux - 0.27, 2.06, 0.3, { rz: 0.5 });
  kit.sitter(ux + 0.02, 1.72, 0, -Math.PI / 2, { shirt: '#3a4754', legs: '#1b2129', skin: '#b98a69', hair: '#1d1613', n, round });
  // Line judges behind the corners of the court
  const staff = [[-4.5, -8.3, 0, 0], [4.5, -8.3, 0, 1], [4.5, 8.3, Math.PI, 2], [-4.5, 8.3, Math.PI, 3]];
  for (const [x, z, face, i] of staff) {
    kit.box(0.5, 0.05, 0.46, '#39434d', x, 0.5, z);
    kit.box(0.5, 0.42, 0.05, '#39434d', x, 0.76, z - Math.cos(face) * 0.24);
    for (const kx of [-1, 1]) for (const kz of [-1, 1]) kit.bar(x + kx * 0.21, 0, z + kz * 0.19, x + kx * 0.21, 0.5, z + kz * 0.19, 0.018, '#7d8794', 3);
    kit.sitter(x, 0.58, z, face - Math.sign(x) * (face ? -1 : 1) * 0.5, { shirt: '#6d8296', legs: '#1f2730', skin: SKIN[(i * 2 + 1) % 5], hair: HAIR[i], n, round });
  }
  return { parts: kit.build(), glows };
}

// The LED faces: boards round the floor, the ribbon between the tiers, and the two scoreboards.
// led = [kind, brightness, band]. kind: 0 words, 1 ribbon, 2 and 3 the two scores, 4 a still picture, 5 and 6 serve marks.
function buildLeds(high) {
  const points = ringPoints(high ? 11 : 7), out = { all: null, floor: null };
  const make = (fill) => {
    const pos = [], uv = [], led = [], idx = [];
    const vertex = (x, y, z, u, v, kind, gain, band) => { pos.push(x, y, z); uv.push(u, v); led.push(kind, gain, band); };
    const ring = (o, y1, y2, kind, times, v1, v2, g1, g2, bandOf) => {
      const total = around(o);
      let run = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], n = pos.length / 3, band = bandOf(a);
        const len = Math.hypot(b.x - a.x + (b.nx - a.nx) * o, b.z - a.z + (b.nz - a.nz) * o), u1 = run / total * times, u2 = (run + len) / total * times;
        vertex(a.x + a.nx * o, y1, a.z + a.nz * o, u1, v1, kind, g1, band);
        vertex(b.x + b.nx * o, y1, b.z + b.nz * o, u2, v1, kind, g1, band);
        vertex(b.x + b.nx * o, y2, b.z + b.nz * o, u2, v2, kind, g2, band);
        vertex(a.x + a.nx * o, y2, a.z + a.nz * o, u1, v2, kind, g2, band);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
        run += len;
      }
    };
    const face = (turn, dx, y, out, w, h, [u1, v1, u2, v2], kind, gain, band = 0) => {
      const n = pos.length / 3, x = (-(W + TRUSS) + 0.32 + out) * turn;
      vertex(x, y - h / 2, BOARD - (dx - w / 2) * turn, u1, v1, kind, gain, band);
      vertex(x, y - h / 2, BOARD - (dx + w / 2) * turn, u2, v1, kind, gain, band);
      vertex(x, y + h / 2, BOARD - (dx + w / 2) * turn, u2, v2, kind, gain, band);
      vertex(x, y + h / 2, BOARD - (dx - w / 2) * turn, u1, v2, kind, gain, band);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    fill(ring, face);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('led', new BufferAttribute(new Float32Array(led), 3));
    g.setIndex(idx);
    return g;
  };
  const brand = (p) => (p.side % 2 && p.corner === null ? 1 : 0); // sponsors along the sides
  const area = (x, y, w, h) => [x / SHEET.w, 1 - (y + h) / SHEET.h, (x + w) / SHEET.w, 1 - y / SHEET.h];
  out.all = make((ring, face) => {
    ring(0, 0.05, 1.02, 0, 4, 0, 1, 0.72, 0.72, brand);
    ring(6.59, 5.45, 6.06, 1, 11, 0, 1, 0.26, 0.26, () => 2);
    // The scoreboards face each other across the court. dx: along the board, to the right for someone who looks at it.
    const names = SHEET.cells + 3 * SHEET.ch, { cw, ch } = SHEET;
    for (const turn of [1, -1]) {
      face(turn, 0, 6.0, 0, 3.9, 1.8, area(0, SHEET.art, 512, 212), 4, 0.8);
      face(turn, -0.97, 6.68, 0.02, 0.7, 0.22, area(cw * 1.2, names + 16, cw * 2.6, ch - 32), 4, 0.7);
      face(turn, 0.97, 6.68, 0.02, 0.9, 0.22, area(cw * 4, names + 16, cw * 3, ch - 32), 4, 0.7);
      face(turn, -0.97, 5.96, 0.02, 1.35, 1.26, [0, 0, 1, 1], 2, 0.85);
      face(turn, 0.97, 5.96, 0.02, 1.35, 1.26, [0, 0, 1, 1], 3, 0.85);
      face(turn, -1.66, 6.68, 0.02, 0.3, 0.3, area(cw * 7, names, cw, ch), 5, 0.9);
      face(turn, 1.7, 6.68, 0.02, 0.3, 0.3, area(cw * 7, names, cw, ch), 6, 0.9);
    }
  });
  // On TV the boards' reflection in the floor is a fading, upside-down copy of them just under it
  if (!high) out.floor = make((ring) => ring(0, 0, -0.8, 0, 4, 0, 1, 0.13, 0, brand));
  return out;
}

const SHIRTS = ['#d9d6cf', '#2b2f36', '#4a5568', '#7d8794', '#1f2937', '#6f3e38', '#364b66', '#a99c86', '#39424e', '#56624f', '#a09a92', '#c4c0b8', '#5b4a3f', '#23384f'];

// One mesh per side of the bowl, so the sides behind the camera cost nothing
function buildCrowd(high, material) {
  const rnd = dice(1234), sides = [[], [], [], []], gapX = high ? 0.53 : 0.6, full = high ? 0.97 : 0.94;
  const add = ({ at, y, rise, rows }, top, falloff) => {
    for (let r = 0; r < rows; r++) {
      const o = at + (r + 0.42) * DEPTH, total = around(o), count = Math.floor(total / gapX), arc = (R + o) * Math.PI / 2;
      for (let i = 0; i < count; i++) {
        const d = (i + (r % 2) * 0.5 + rnd() * 0.24) * total / count % total, p = spot(o, d);
        const luck = rnd(), pick = rnd();
        if (luck > full) continue;
        if (p.corner === null ? Math.abs(Math.abs(p.mid) - 3.2) < 0.62 : Math.abs(p.corner - 0.5) * arc < 0.62) continue; // aisles
        // Fans of one team sit together, orange mostly at the far end and blue at the near end
        const patch = Math.sin(d * 0.55 + r * 0.7) + Math.sin(d * 0.21 + 2 + r * 0.3) + rnd() * 0.9;
        const orange = clamp(0.42 - p.z / 32 + patch * 0.16), team = pick < 0.25 ? (rnd() < orange ? 1 : 0) : 2;
        color.set(team === 1 ? '#a3583b' : team === 0 ? '#355a86' : SHIRTS[Math.floor(rnd() * SHIRTS.length)]);
        if (team < 2) color.offsetHSL((rnd() - 0.5) * 0.035, 0, (rnd() - 0.4) * 0.12);
        const shirt = [color.r, color.g, color.b];
        color.set(team === 2 ? SHIRTS[Math.floor(rnd() * 7)] : rnd() < 0.5 ? '#d9dde1' : team ? '#8d4a30' : '#31557f');
        const who = Math.floor(rnd() * 16), turn = rnd() < 0.5 ? -1 : 1;
        const light = (top - r * falloff) * (0.72 + rnd() * 0.5), side = p.corner !== null && p.corner > 0.5 ? (p.side + 1) % 4 : p.side;
        sides[side].push({
          pos: [p.x, y + r * rise + 0.1, p.z, rnd() < 0.07 ? 0.78 : 0.94 + rnd() * 0.16],
          look: [who, rnd(), turn, d / total],
          shirt: [...shirt, light], trim: [color.r, color.g, color.b, team],
        });
      }
    }
  };
  add(LOWER, 0.6, 0.034);
  add(UPPER, 0.3, 0.02);

  const card = new PlaneGeometry(1, 1.25).translate(0, 0.625, 0);
  return sides.map((fans) => {
    const g = new InstancedBufferGeometry();
    g.index = card.index;
    g.setAttribute('position', card.attributes.position);
    g.setAttribute('uv', card.attributes.uv);
    for (const [name, key] of [['iPos', 'pos'], ['iLook', 'look'], ['iShirt', 'shirt'], ['iTrim', 'trim']]) {
      g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(fans.flatMap((f) => f[key])), 4));
    }
    g.instanceCount = fans.length;
    const boxes = new Boxes(), at = [];
    for (const { pos: [x, y, z] } of fans) at.push(x - 0.5, y, z - 0.5, x + 0.5, y + 1.9, z + 0.5);
    for (let i = 0; i < at.length; i += 6) boxes.add(at, i, i + 3);
    return boxes.guard(new Mesh(g, material));
  });
}

// ---------------------------------------------------------------- Shaders

// Far things sink into the hall's dusty air, which gives it depth
const HAZE = `
uniform float uLight;
vec4 haze(vec3 at) { float f = smoothstep(9., 48., distance(at, cameraPosition)) * .42; return vec4(vec3(.02, .026, .036) * f * uLight, 1. - f); }
`;
const BANKS = `
uniform vec4 uBanks; uniform vec3 uStrip;
float bank(float g) { return g < 2.5 ? uBanks.x : g < 3.5 ? uBanks.y : g < 4.5 ? uBanks.z : uBanks.w; }
`;
const OUT = '\n//END\n'; // the film curve goes here, see make()

const hallShader = {
  vertexShader: `
attribute vec4 look; varying vec4 vHaze; varying vec3 vColor; varying vec2 vUv;
${HAZE}${BANKS}
void main() {
  vUv = uv;
  vHaze = haze(position);
  vColor = look.rgb * (look.a < .5 ? vec3(uLight) : look.a < 1.5 ? uStrip : vec3(bank(look.a))) * vHaze.a;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec4 vHaze; varying vec3 vColor; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * vColor + vHaze.rgb, 1.);${OUT}}`,
};

const floorShader = {
  vertexShader: `
varying vec2 vUv; varying vec3 vAt;
#ifdef GLOSS
#include <common>
#include <shadowmap_pars_vertex>
#endif
void main() {
  vUv = uv;
  vAt = position;
  #ifdef GLOSS
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; uniform float uLight, uShow; uniform vec4 uSpots;
varying vec2 vUv; varying vec3 vAt;
#ifdef GLOSS
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D tMirror; uniform vec3 uMirror;
#endif
#ifdef RICH
uniform sampler2D tMat;
${SHADE}
#endif
// How much of a pixel a line covers. Far away it is never thinner than about one pixel, so lines don't flicker.
float line(float d, float pixel) { float w = max(.02, pixel * .42); return clamp((w - abs(d)) / pixel + .5, 0., 1.); }
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  vec2 p = abs(vAt.xz), px = max(fwidth(vAt.xz), vec2(.0005));
  float along = max(max(line(p.x - 3.03, px.x), line(p.x - 2.59, px.x)), line(p.x, px.x) * step(1.98, p.y)) * clamp((6.7 - p.y) / px.y + .5, 0., 1.);
  float across = max(max(line(p.y - 6.68, px.y), line(p.y - 5.92, px.y)), line(p.y - 1.98, px.y)) * clamp((3.05 - p.x) / px.x + .5, 0., 1.);
  float paint = max(along, across) * .94;
  c = mix(c, vec3(1.02, 1.03, 1.) * (.74 + .34 * smoothstep(.03, .22, c.g)), paint);
  float light = uLight;
  #ifdef RICH
    // Uneven wear, and the shape of the players' bodies in the light
    vec4 worn = texture2D(tMat, vAt.xz * .52);
    c *= .9 + .2 * worn.b;
    light *= 1. - .56 * shade(vAt.xz);
  #endif
  #ifdef GLOSS
    light *= mix(.42, 1., getShadowMask());
  #endif
  c *= light;
  #ifdef RICH
    // The lamps' soft reflections, worked out from where the light frames hang (7.3 m up, 8.9 m to the sides, 12.3 m to the ends), so they move with the camera
    vec3 V = normalize(vAt - cameraPosition), n = normalize(vec3((worn.r - .5) * .05, 1., (worn.g - .5) * .05)), R = reflect(V, n);
    vec2 lamp = abs(vAt.xz + R.xz * (7.3 / max(R.y, .02)));
    float wide = mix(1.8, 3., worn.a), sheen = exp(-pow((lamp.x - 8.9) / wide, 2.)) * smoothstep(15., 9., lamp.y) + exp(-pow((lamp.y - 12.3) / wide, 2.)) * smoothstep(11., 6., lamp.x);
    c += vec3(.95, .98, 1.) * sheen * uLight * mix(.01, .2, pow(1. - max(dot(-V, n), 0.), 4.)) * (1. - .5 * paint);
  #endif
  // Two soft spotlights that wander over the floor in shows
  vec2 a = vAt.xz - uSpots.xy, b = vAt.xz - uSpots.zw;
  c += uShow * .7 * (smoothstep(5.5, .3, dot(a, a)) + smoothstep(5.5, .3, dot(b, b))) * (.02 + c);
  #ifdef GLOSS
    vec3 look = normalize(cameraPosition - vAt);
    float gloss = mix(.04, .4, pow(1. - look.y, 4.)) * (.75 + c.g * .5);
    vec2 m = vec2((gl_FragCoord.x - uMirror.x) * uMirror.y, 1. - gl_FragCoord.y * uMirror.z);
    // A few blurred looks, further apart up and down, as on a polished mat
    vec3 r = textureLod(tMirror, m, .9).rgb * .4 + (textureLod(tMirror, m + vec2(.0016, .009), 1.6).rgb + textureLod(tMirror, m + vec2(-.0016, -.009), 1.6).rgb) * .3;
    c += min(r, 1.6) * gloss;
  #endif
  gl_FragColor = vec4(c, 1.);${OUT}}`,
};

const ledShader = {
  vertexShader: `
attribute vec3 led; centroid varying vec2 vUv; varying float vGain;
uniform vec2 uScroll, uWord, uPop; uniform vec3 uScore;
const float BAND = 64. / 2048.;
vec2 cell(float n) { return vec2(mod(n, 10.) * .1, 1. - (1408. + 96. * (floor(n / 10.) + 1.)) / 2048.) + uv * vec2(.1, 96. / 2048.); }
void main() {
  vUv = uv;
  vGain = led.y;
  vec3 at = position;
  if (led.x < 1.5) {
    float row = led.x < .5 && uWord.x >= 0. ? uWord.x : led.z;
    vUv = vec2(uv.x + (led.x < .5 ? uScroll.x : uScroll.y), 1. - (row + .985 - uv.y * .97) * BAND);
    vGain *= led.x < .5 ? uWord.y : 1.;
  } else if (led.x < 2.5) { vUv = cell(uScore.x); vGain *= uPop.x; }
  else if (led.x < 3.5) { vUv = cell(uScore.y); vGain *= uPop.y; }
  else if (led.x > 4.5 && uScore.z != led.x - 5.) at = vec3(0., -9., 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; centroid varying vec2 vUv; varying float vGain; // centroid: edges must not pick up the next picture
void main() {
  vec4 t = texture2D(tMap, vUv, BLUR);
  gl_FragColor = vec4(t.rgb * vGain, t.a);${OUT}}`,
};

const crowdShader = {
  vertexShader: `
attribute vec4 iPos, iLook, iShirt, iTrim;
uniform float uTime, uExcite; uniform vec4 uCheer; uniform vec2 uWave; uniform vec3 uWash;
varying vec2 vUv; varying vec3 vShirt, vTrim, vLight, vHaze;
${HAZE}
void main() {
  float p = iLook.y, fan = iTrim.a;
  // The cheer starts at one place and runs round the bowl. Fans of the other team barely move.
  float mine = uCheer.z < 0. || fan == uCheer.z ? 1. : fan > 1.5 ? .7 : .22;
  float far = abs(fract(iLook.w - uCheer.w + .5) - .5);
  float age = uCheer.x - far * 1.5 - p * .22;
  float joy = uCheer.y * mine * step(0., age) * exp(-max(age, 0.) * .5);
  float hop = joy * abs(sin(age * (5.5 + p * 2.)));
  // The wave that travels round when the hall is loud
  float crest = uWave.y * smoothstep(.07, .0, abs(fract(iLook.w - uWave.x + .5) - .5));
  // Livelier halls have more people clapping, and a few with their arms up
  float mood = fract(sin(p * 91.7 + floor(uTime * .35 + p * 9.) * 17.3) * 437.5);
  float beat = step(.5, fract(uTime * (1.9 + p * .9) + p * 7.));
  float pose = max(joy, crest) > .25 + p * .4 || mood < uExcite * uExcite * .3 ? 2. : mood < .12 + uExcite * .75 ? beat : 0.;
  float bounce = uExcite * .055 * abs(sin(uTime * (4.5 + p * 2.) + p * 20.));
  // The picture is empty beside and above anyone whose arms are down: a smaller card saves a lot of drawing
  vec2 crop = pose > 1.5 ? vec2(1.) : vec2(.7, .885);
  vec2 q = position.xy * crop * iPos.w;
  q.x += (sin(uTime * (.8 + p) + p * 40.) * (.02 + uExcite * .05)) * q.y;
  q.y += bounce + hop * .34 + crest * .28;
  vec3 at = iPos.xyz + vec3(viewMatrix[0][0], 0., viewMatrix[2][0]) * q.x + vec3(0., q.y, 0.);
  float who = iLook.x;
  vec2 inside = vec2(iLook.z * (uv.x - .5) * crop.x * .96 + .5, .008 + uv.y * crop.y * .984);
  vUv = vec2((mod(who, 8.) + inside.x) / 8., 1. - (floor(who / 8.) * 3. + pose + 1. - inside.y) / 6.);
  vec4 air = haze(iPos.xyz);
  vHaze = air.rgb;
  vLight = vec3(iShirt.a * uLight * air.a * (1. + uWash.x * (.9 + .6 * joy)));
  vShirt = iShirt.rgb;
  vTrim = iTrim.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying vec3 vShirt, vTrim, vLight, vHaze;
void main() {
  vec4 t = texture2D(tMap, vUv, .6); // a little out of focus, like the background of a long lens
  float a = (t.a - .5) / max(fwidth(t.a), .02) + .5; // a crisp edge at any size
  if (a < .5 - SOFT) discard;
  // Magenta paint is the shirt, cyan paint the trim
  float shirt = max(min(t.r, t.b) - t.g, 0.), trim = max(min(t.g, t.b) - t.r, 0.);
  vec3 c = t.rgb - vec3(shirt, trim, shirt + trim) + shirt * vShirt + trim * vTrim;
  gl_FragColor = vec4(c * vLight + vHaze, clamp(a, 0., 1.));${OUT}}`,
};

// Glows and beams are only ever added to the picture, so they stay in linear light on both levels
const glowShader = {
  vertexShader: `
attribute vec4 iPos, iLook; uniform float uTime, uFlash, uGlow; uniform vec3 uWash; varying vec2 vUv; varying vec3 vColor;
${BANKS}
void main() {
  vUv = uv;
  float on = 0., size = iPos.w;
  if (iLook.a > 8.) {
    // A camera flash in the crowd: each one goes off now and then, more often when something happens
    float p = iLook.a - 9., slot = uTime * 1.3 + p * 17., n = floor(slot);
    on = step(fract(sin(n * 12.9 + p * 78.2) * 43758.5), uFlash) * pow(max(0., 1. - fract(slot) * 4.), 2.);
    vColor = iLook.rgb * on * 1.6;
  } else if (iLook.a > 5.5) {
    on = 1.;
    vColor = iLook.rgb * (.75 + .35 * sin(uTime * (1. + fract(iLook.a) * 3.) + iLook.a * 90.));
  } else {
    on = bank(iLook.a);
    vColor = iLook.rgb * (1. + .4 * uWash.x) * on * uGlow;
  }
  vec4 at = viewMatrix * vec4(iPos.xyz, 1.);
  at.xy += position.xy * size * step(.02, on);
  gl_Position = projectionMatrix * at;
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor * texture2D(tMap, vUv).a, 1.); }`,
};

const beamShader = {
  vertexShader: `
attribute vec4 iPos, iEnd, iLook; uniform float uTime, uSway, uBeam; uniform vec3 uWash; varying vec2 vUv; varying vec3 vColor;
${BANKS}
void main() {
  float g = floor(iLook.a), p = fract(iLook.a) * 6.28;
  vec3 a = iPos.xyz, b = iEnd.xyz;
  b.xz += vec2(sin(uTime * 1.5 + p * 3.), cos(uTime * 1.2 + p * 5.)) * uSway * 4.5 + sin(uTime * .25 + p) * .4;
  vec3 axis = b - a, side = cross(axis, cameraPosition - mix(a, b, .5));
  float open = length(side);
  side /= max(open, .001);
  float f = position.y + .5;
  vec3 at = mix(a, b, f) + side * position.x * 2. * mix(iPos.w, iEnd.w, f);
  vUv = vec2(position.x * 2., f);
  // Seen end on, a beam would be a bright blob, and one from behind the viewer would cover the picture: hide both
  vColor = iLook.rgb * (1. + uWash.x) * bank(g) * uBeam * smoothstep(.1, .5, open / dot(axis, axis));
  if ((viewMatrix * vec4(a, 1.)).z > -2.) at = a;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
varying vec2 vUv; varying vec3 vColor;
void main() {
  float x = 1. - vUv.x * vUv.x, y = 1. - vUv.y;
  gl_FragColor = vec4(vColor * x * x * y * (.35 + .65 * y), 1.);
}`,
};

const skyShader = {
  vertexShader: `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition * vec3(1., 0., 1.), 1.); gl_Position.z = gl_Position.w * .99999; }`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.);${OUT}}`,
};

const netShader = {
  vertexShader: `
attribute float solid; uniform float uTime, uLight; uniform vec3 uShake; varying vec2 vUv; varying float vSolid, vLit, vClear;
void main() {
  vUv = uv;
  vSolid = solid;
  vLit = uLight;
  vec3 at = position;
  float d = abs(at.x - uShake.x), hang = clamp((1.56 - at.y) / .76, 0., 1.), free = 1. - pow(abs(at.x) / 3.06, 6.);
  at.z += free * (sin(uTime * 1.3 + at.x * 1.7) * .008 * hang
    + uShake.y * exp(-uShake.z * 3.2 - d * .9) * sin(uShake.z * 34. - d * 5.) * (.05 + .17 * sin(hang * 2.6)));
  vClear = smoothstep(.6, 2.6, distance(at, cameraPosition)); // right in front of the lens the net melts away, as with a real camera
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying float vSolid, vLit, vClear;
void main() {
  // Dark cord under a white tape, as in a real net: the court behind it stays clear to see
  float a = texture2D(tMap, vUv).a * .5;
  gl_FragColor = vec4(mix(vec3(.045, .042, .04), vec3(.95), vSolid) * vLit, mix(a, 1., vSolid) * vClear);${OUT}}`,
};

function buildNet() {
  const pos = [], uv = [], solid = [], idx = [], N = 26, top = (x) => 1.524 + 0.026 * (x / 3.05) ** 2;
  const sheet = (x1, x2, cols, y1, y2, full, z = 0) => {
    const first = pos.length / 3;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= 4; j++) {
      const x = lerp(x1, x2, i / cols), y = top(x) - lerp(y1, y2, j / 4);
      pos.push(x, y, z);
      uv.push(x / 0.045, y / 0.045);
      solid.push(full);
      if (i && j) { const n = first + i * 5 + j; idx.push(n - 6, n - 5, n, n - 6, n, n - 1); }
    }
  };
  sheet(-3.1, 3.1, N, 0.03, 0.76, 0);
  sheet(-3.1, 3.1, N, 0, 0.075, 1);
  sheet(-3.1, 3.1, N, 0.745, 0.765, 1);
  for (const x of [-3.08, 3.08]) sheet(x - 0.025, x + 0.025, 1, 0.05, 0.76, 1);
  sheet(-0.025, 0.025, 1, 0.05, 0.76, 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('solid', new BufferAttribute(new Float32Array(solid), 1));
  g.setIndex(idx);
  return g;
}

function buildFloor() {
  const pos = [], uv = [], normal = [], idx = [];
  for (const k of [1, -1]) {
    const n = pos.length / 3;
    for (const [x, z, u, v] of [[-W, 0, 0, 0], [W, 0, 1, 0], [W, -L, 1, 1], [-W, -L, 0, 1]]) { pos.push(x * k, 0, z * k); uv.push(u, v); normal.push(0, 1, 0); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

// Many flat cards in one draw call. Each list entry holds the numbers of its attributes, four at a time.
function cards(list, names) {
  const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1);
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('uv', plane.attributes.uv);
  names.forEach((name, k) => g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(list.flatMap((a) => a.slice(k * 4, k * 4 + 4))), 4)));
  g.instanceCount = list.length;
  return g;
}

// ---------------------------------------------------------------- The arena

const ROW = {};
BANDS.forEach((b, i) => { ROW[b[0]] = i; });
const SUN = 2.8, SKY = 1.15;

export class Arena {
  constructor(stage) {
    this.stage = stage;
    const { scene, high } = stage, rich = !!stage.rich;
    this.root = new Object3D();
    this.textures = [];
    this.time = 0;
    this.kind = 'match';
    this.since = 99; // seconds since show()
    this.mood = 0.2;
    this.wash = 0; // how much brighter the stands are during a cheer
    this.sweep = 0;
    this.waveIn = 12; // seconds to the next wave
    const u = this.u = {
      uTime: { value: 0 }, uLight: { value: 1 }, uBanks: { value: new Vector4(1, 1, 1, 1) }, uStrip: { value: new Vector3(1, 1, 1) },
      uExcite: { value: 0.2 }, uCheer: { value: new Vector4(99, 0, -1, 0) }, uWave: { value: new Vector2(0, 0) }, uWash: { value: new Vector3() },
      uFlash: { value: 0.1 }, uGlow: { value: 0.85 }, uSway: { value: 0 }, uBeam: { value: 1 },
      uScroll: { value: new Vector2() }, uScore: { value: new Vector3() }, uWord: { value: new Vector2(-1, 1) }, uPop: { value: new Vector2(1, 1) },
      uShake: { value: new Vector3(0, 0, 99) }, uSpots: { value: new Vector4() }, uShow: { value: 0 },
    };
    const map = (t) => { this.textures.push(t); return { value: t }; };
    const pick = (names, more) => names.split(' ').reduce((o, n) => { o[n] = u[n]; return o; }, more || {});
    // On the light level every surface ends with the film curve. High does that once, for the finished picture.
    const make = ({ vertexShader, fragmentShader }, uniforms, more) => new ShaderMaterial({ vertexShader, fragmentShader: (high ? '' : GRADE) + fragmentShader.replace('//END', ending(high)), uniforms, toneMapped: false, ...more });
    const add = (geometry, material, order = 0, matte = false) => {
      const mesh = geometry.isMesh ? geometry : new Mesh(geometry, material);
      mesh.frustumCulled = geometry.isMesh === true; // only guarded ones: the rest is always partly in view
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      this.root.add(mesh);
      if (matte) stage.matte.push(mesh);
      return mesh;
    };
    const shine = { transparent: true, blending: AdditiveBlending, depthWrite: false };

    // The floor goes first, so its reflections can be drawn onto it before anything stands on it.
    // Then what is in front before what is behind: boards, fans, stands, sky. Hidden parts are then never coloured in.
    const floor = pick('uLight uSpots uShow', { tMap: map(courtTexture(high || rich, !high && !rich)) });
    if (rich) {
      Object.assign(floor, stage.shade.uniforms, { tMat: map(matTexture()) });
      stage.shade.area(0, 0, W * 2, L * 2);
      stage.shade.slide.set(-4.5 / 11, -2.5 / 11); // away from this.sun, see below
      stage.shade.most = 4;
    }
    if (high) {
      Object.assign(floor, UniformsUtils.clone(UniformsLib.lights), { tMirror: { value: null }, uMirror: { value: new Vector3() } });
      stage.floor = floor;
    }
    this.floor = add(buildFloor(), make(floorShader, floor, high ? { lights: true, defines: { GLOSS: '' } } : rich ? { defines: { RICH: '' } } : {}), -3, true);
    this.floor.receiveShadow = high;

    const leds = buildLeds(high), led = pick('uScroll uScore uWord uPop', { tMap: map(ledTexture(high)) });
    add(leds.all, make(ledShader, led, { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, defines: { BLUR: '-.4' } }), -1);
    if (leds.floor) add(leds.floor, make(ledShader, led, { defines: { BLUR: '2.6' }, blending: AdditiveBlending, depthTest: false, depthWrite: false, side: DoubleSide }), -2);

    const hall = buildHall(high), seats = seatTexture();
    seats.wrapS = RepeatWrapping;
    const plain = make(hallShader, pick('uLight uBanks uStrip', { tMap: map(seats) }));
    for (const { geometry, boxes } of hall.parts) add(boxes.guard(new Mesh(geometry, plain)), null, 1, true);

    const crowd = make(crowdShader, pick('uTime uExcite uLight uCheer uWave uWash', { tMap: map(crowdTexture(high)) }), { alphaToCoverage: true, defines: { SOFT: '.45' } });
    this.crowd = buildCrowd(high, crowd);
    for (const mesh of this.crowd) add(mesh, null, 0, true);

    add(new SphereGeometry(48, 24, 12), make(skyShader, { tMap: map(skyTexture()) }, { side: DoubleSide, depthWrite: false }), 2, true);

    add(buildNet(), make(netShader, pick('uTime uLight uShake', { tMap: map(netTexture()) }), { transparent: true, side: DoubleSide, forceSinglePass: true, depthWrite: false }), 1);

    // Lamp glows and camera flashes together
    const rnd = dice(99), lights = [...hall.glows], fans = this.crowd.map((m) => m.geometry.attributes.iPos);
    for (let i = 0; i < (high ? 60 : 24); i++) {
      const a = fans[i % 4], k = Math.floor(rnd() * a.count);
      lights.push([a.getX(k), a.getY(k) + 0.95, a.getZ(k), 0.8 + rnd() * 0.7, 0.85, 0.92, 1, 9 + rnd() * 0.99]);
    }
    const glow = map(glowTexture());
    add(cards(lights, ['iPos', 'iLook']), make(glowShader, pick('uTime uFlash uGlow uWash uBanks uStrip', { tMap: glow }), shine), 3);

    // Faint beams from the corners of the roof onto the court, and narrower ones from the light frames. Not on the light level.
    const beams = [];
    if (high) for (const k of [1, -1]) {
      const bank = k > 0 ? FAR : NEAR;
      for (const x of [-1, 1]) {
        beams.push([x * 7.9, 12, -11.3 * k, 0.4, x * 1.2, 0, -2 * k, high ? 1.7 : 1.4, 0.11, 0.125, 0.185, bank + rnd() * 0.9]);
        beams.push([x * 7.2, 7.2, -12.2 * k, 0.12, x * 2.4, 0, -5 * k, high ? 0.8 : 0.7, 0.085, 0.09, 0.16, bank + rnd() * 0.9]);
        if (high) for (const n of [4]) beams.push([x * n, 7.2, -12.2 * k, 0.1, x * (n - 2.6), 0, -4 * k, 0.65, 0.06, 0.066, 0.12, bank + rnd() * 0.9]);
        if (high) for (const n of [2, 7.5]) beams.push([x * 8.8, 7.2, -n * k, 0.1, x * 2.2, 0, -n * 0.5 * k, 0.65, 0.04, 0.044, 0.085, 4 + rnd() * 0.9]);
      }
    }
    if (high) add(cards(beams, ['iPos', 'iEnd', 'iLook']), make(beamShader, pick('uTime uSway uBeam uWash uBanks uStrip'), { ...shine, side: DoubleSide, forceSinglePass: true }), 4, true);

    // The only two real lights, for the players
    this.sky = new HemisphereLight(0xe6ecf4, 0x31584a, SKY);
    this.sun = new DirectionalLight(0xfff8ee, SUN);
    this.sun.position.set(4.5, 11, 2.5);
    if (high) {
      const { shadow } = this.sun, { camera } = shadow;
      this.sun.castShadow = true;
      shadow.mapSize.set(1536, 1536);
      camera.left = -8.5; camera.right = 8.5; camera.top = 8.5; camera.bottom = -8.5; camera.near = 2; camera.far = 24;
      shadow.radius = 3.2;
      shadow.bias = -0.0006;
      shadow.normalBias = 0.02;
    }
    this.root.add(this.sky, this.sun, this.sun.target);
    scene.add(this.root);
  }

  update(dt, t, excitement) {
    const { u, stage } = this, win = this.kind === 'win';
    this.time += dt;
    this.since += dt;
    const { time, since } = this, ease = Math.min(1, dt * 2.5);
    u.uTime.value = time;
    this.mood += (clamp(excitement) - this.mood) * ease;
    u.uExcite.value = win ? Math.max(this.mood, 0.9) : this.mood;

    // Lamp banks: they come on one after another at the start, and take turns in the win show
    const banks = u.uBanks.value;
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      let want = 1, speed = 3;
      if (this.kind === 'intro') { want = since > 0.7 + i * 0.5 ? 1 : 0; speed = 9; }
      if (win) want = 0.86 + 0.14 * Math.sin(time * 1.3 + i * 1.6);
      const now = banks.getComponent(i) + (want - banks.getComponent(i)) * Math.min(1, dt * speed);
      banks.setComponent(i, now);
      sum += now;
    }
    const light = win ? 0.95 : 0.1 + 0.225 * sum;
    u.uLight.value += (light - u.uLight.value) * Math.min(1, dt * 6);
    this.sky.intensity = SKY * (0.25 + 0.75 * u.uLight.value);
    this.sun.intensity = SUN * u.uLight.value;

    // Cheering: the crowd jumps, and the stands get a little brighter
    u.uCheer.value.x += dt;
    this.wash = Math.max(0, this.wash - dt * 0.55);
    this.sweep = Math.max(win ? 1 : 0, this.sweep - dt * 0.4);
    u.uSway.value += (Math.min(1, this.sweep) - u.uSway.value) * ease;
    u.uBeam.value = 0.4 * (1 + 0.9 * u.uSway.value);
    const much = win ? 0.4 : Math.min(1, this.wash * 1.6) * 0.6, wash = u.uWash.value;
    wash.x = wash.y = wash.z = wash.x + (much - wash.x) * ease; // white light, whoever cheers
    u.uFlash.value = 0.02 + this.mood * 0.08 + Math.min(0.5, this.sweep * 0.45) + (this.kind === 'intro' && since < 3 ? 0.35 : 0);
    u.uShow.value += ((win ? 1 : 0) - u.uShow.value) * ease;
    u.uSpots.value.set(Math.sin(time * 0.9) * 2.4, Math.cos(time * 0.7) * 4.4, Math.sin(time * 0.8 + 2.6) * 2.4, Math.cos(time * 0.95 + 3.4) * 4.4);

    // Now and then a wave runs round a loud hall
    const wave = u.uWave.value;
    this.waveIn -= dt * (win ? 3 : this.mood > 0.5 ? 1 : 0.25);
    if (this.waveIn < 0) { this.waveIn = 26; wave.x = 0.2; }
    const running = this.waveIn > 26 - 9 * (win ? 3 : 1);
    wave.x = (wave.x + dt * 0.17) % 1;
    wave.y += ((running && this.mood > 0.35 ? 1 : 0) - wave.y) * ease;

    // Boards and screens
    const scroll = u.uScroll.value, word = u.uWord.value, pop = u.uPop.value;
    scroll.x = (scroll.x + dt * (word.x < 0 ? 0.03 : 0.085)) % 1;
    scroll.y = (scroll.y + 1 - dt * 0.045) % 1;
    word.y += (1 - word.y) * Math.min(1, dt * 4);
    pop.x += (1 - pop.x) * ease;
    pop.y += (1 - pop.y) * ease;
    u.uShake.value.z += dt;
  }

  cheer(size, team = -1) {
    const { value } = this.u.uCheer, left = value.y * Math.exp(-value.x * 0.5);
    if (size >= left * 0.8) value.set(0, size, team, team === 0 ? 0.56 : 0.06);
    this.wash = Math.max(this.wash, size);
    this.sweep = Math.max(this.sweep, size);
    if (size > 0.85 && this.waveIn < 17) this.waveIn = Math.min(this.waveIn, 2.5);
  }

  board(text) {
    const row = text ? ROW[text.toUpperCase()] : -1, word = this.u.uWord.value;
    if (row === undefined || row === word.x) return;
    word.x = row;
    word.y = row < 0 ? 0.6 : 1.25; // comes on brighter, then settles
  }

  score(a, b, serving) {
    const now = this.u.uScore.value, pop = this.u.uPop.value;
    a = Math.min(30, a);
    b = Math.min(30, b);
    if (a !== now.x) pop.x = 2.2;
    if (b !== now.y) pop.y = 2.2;
    now.set(a, b, serving);
  }

  netHit(x, strength) { this.u.uShake.value.set(x, Math.min(1.5, strength), 0); }

  show(kind) {
    this.kind = kind;
    this.since = 0;
    if (kind !== 'intro') return;
    this.u.uBanks.value.set(0, 0, 0, 0);
    this.u.uLight.value = 0.1;
  }

  dispose() {
    const { stage } = this;
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      o.material.dispose();
      const i = stage.matte.indexOf(o);
      if (i >= 0) stage.matte.splice(i, 1);
    });
    for (const t of this.textures) t.dispose();
    this.sun.dispose();
    this.sky.dispose();
    this.root.removeFromParent();
    if (stage.high) stage.floor = null;
  }
}
