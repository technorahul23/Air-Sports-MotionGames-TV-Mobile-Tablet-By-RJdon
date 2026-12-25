// The badminton arena: a bowl full of fans round a glossy court, LED boards, big screens and floodlights.
// All light is painted in or baked at the start. After that only a few shader values change each frame,
// so nothing is made, uploaded or measured during play.
import {
  Mesh, Object3D, BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedBufferAttribute, PlaneGeometry,
  BoxGeometry, CylinderGeometry, CircleGeometry, SphereGeometry, CapsuleGeometry, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  ShaderMaterial, HemisphereLight, DirectionalLight, UniformsUtils, UniformsLib, AdditiveBlending, CustomBlending, OneFactor,
  OneMinusSrcAlphaFactor, DoubleSide,
  Color, Vector2, Vector3, Vector4, Box3,
} from '../../lib/three/three.module.js';

// The bowl follows a rectangle with round corners: half its width, half its length and the corner radius.
// Everything outside the boards is placed by its distance from that line.
const W = 6.7, L = 10.1, R = 1.6;
const LOWER = { at: 1.45, y: 1.35, rise: 0.42, rows: 8 }, UPPER = { at: 6.75, y: 6.0, rise: 0.56, rows: 7 };
const DEPTH = 0.8; // of one row
const TRUSS = 2.2; // the light frame hangs this far outside the boards
const TAU = Math.PI * 2;

// Every word the LED boards can show, one band of the same texture each: [words, letters, background, stripe]
const YELLOW = '#ffe45c', WHITE = '#ffffff', BLUE = '#2aa8ff', ORANGE = '#ff8a1f';
const BANDS = [
  ['AIR SPORTS TV|NIGHT MATCH', WHITE, '#2c1c9c', '#ff4fb0'], ['VOLTA|KITE COLA|NIMBUS AIR|PIXELPEAK', WHITE, '#10246e', '#35e0c8'],
  ['SWING|SMASH|SMILE', YELLOW, '#1a1260', '#7d5bff'],
  ['SMASH!', '#fff2a8', '#c2280c', '#ffb01f'], ['JUMP SMASH!', WHITE, '#b3127c', '#ffe45c'], ['NET!', WHITE, '#5a2fa8', '#c9a6ff'],
  ['OUT!', WHITE, '#a3143a', '#ff7b95'], ['POINT!', '#083a2a', '#35e09a', '#eafff5'], ['ACE!', '#3b2600', '#ffc928', '#fff6cf'],
  ['PERFECT!', '#06303a', '#3fe6e0', '#ffffff'], ['MATCH POINT', '#fff2a8', '#7a10a8', '#ff5fd0'], ['RALLY 10', WHITE, '#0f6fd0', '#8fe0ff'],
  ['RALLY 20', WHITE, '#c04a08', '#ffd36b'], ['BLUE!', WHITE, '#1277e0', '#a5e2ff'], ['ORANGE!', WHITE, '#e06408', '#ffd9a3'],
  ['YOU WIN!', '#3b2600', '#ffd23c', '#ffffff'], ['REPLAY', WHITE, '#3a22a8', '#35e0c8'], ['RALLY 30', WHITE, '#b3127c', '#ffe45c'],
  ['GAME POINT', WHITE, '#5a18b8', '#ffb01f'], ['GOOD GAME', WHITE, '#0c7a5a', '#a8ffd8'], ["LET'S PLAY!", '#3b2600', '#ffd23c', '#ff5f2a'],
  ['WOW!', WHITE, '#d0267e', '#ffe45c'],
];
export const WORDS = BANDS.slice(3).map((b) => b[0]);
// The LED texture in design pixels: 22 bands of words, 40 cells (0 to 30, names, serve mark), then pictures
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
const font = (px) => `italic 900 ${px}px "Arial Black", "Segoe UI Black", Roboto, system-ui, sans-serif`;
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
function courtTexture(high) {
  const s = high ? 152 : 76;
  return paint(W * 2 * s, L * s, (g) => {
    const rnd = dice(7);
    g.scale(s, s);
    g.translate(W, L);
    const all = () => g.fillRect(-W, -L, W * 2, L + 1);
    g.fillStyle = '#4b2ba6';
    all();
    // Broad bands in the surround
    g.fillStyle = 'rgba(150,110,255,.13)';
    for (let i = -8; i < 12; i++) {
      g.beginPath();
      g.moveTo(i * 1.9 - 0.475, 0); g.lineTo(i * 1.9 + 0.475, 0); g.lineTo(i * 1.9 - 4.575, -L); g.lineTo(i * 1.9 - 5.525, -L);
      g.fill();
    }
    g.fillStyle = 'rgba(20,8,80,.55)';
    g.fillRect(-3.4, -7.05, 6.8, 8);
    // The court: singles court lighter than the side lanes, back boxes darker
    g.fillStyle = '#04785a';
    g.fillRect(-3.05, -6.7, 6.1, 7.7);
    g.fillStyle = '#079a6c';
    g.fillRect(-2.59, -5.94, 5.18, 6.94);
    g.fillStyle = 'rgba(40,235,165,.16)';
    g.fillRect(-2.59, -1.98, 5.18, 2.98);
    g.fillStyle = 'rgba(0,50,50,.10)';
    g.fillRect(0, -5.94, 2.59, 3.96);
    // Mat seams
    g.fillStyle = 'rgba(0,40,40,.20)';
    for (const x of [-1.53, 1.53]) g.fillRect(x, -6.7, 0.015, 6.7);
    for (const z of [-3.96]) g.fillRect(-3.05, z, 6.1, 0.015);
    // A big quiet shuttle on both sides of the court
    g.fillStyle = 'rgba(190,165,255,.20)';
    for (const x of [-4.95, 4.95]) shuttle(g, x, -4.2, 2.3);

    // Lettering behind the baseline, tall because it is always seen at a low angle
    g.fillStyle = 'rgba(16,4,70,.6)';
    write(g, 'AIR SPORTS TV', 0.07, -8.26, 10.2, 2.0, 4);
    g.fillStyle = fade(g, 0, -9.3, 0, -7.3, ['#ffffff', '#d9d2ff']);
    write(g, 'AIR SPORTS TV', 0, -8.34, 10.2, 2.0, 4);

    // Pools of floodlight: bright and slightly warm in the middle, falling off to the boards
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = pool(g, 0, -2.2, 8.4, ['#ffffff', '#f4f6ff', '#c9c6ee', '#8076b4', '#584a92']);
    all();
    g.globalCompositeOperation = 'soft-light';
    for (const [x, z, r, a] of [[-1.45, -1.4, 2.7, 0.8], [1.45, -1.4, 2.7, 0.8], [-1.5, -4.7, 2.6, 0.85], [1.5, -4.7, 2.6, 0.85], [0, -8.4, 4.4, 0.5]]) {
      g.fillStyle = pool(g, x, z, r, [`rgba(255,255,235,${a})`, `rgba(255,255,235,${a * 0.6})`, `rgba(255,255,235,${a * 0.18})`, 'rgba(255,255,235,0)']);
      all();
    }
    g.globalCompositeOperation = 'screen';
    for (const [x, z] of [[-1.45, -1.4], [1.45, -1.4], [-1.5, -4.7], [1.5, -4.7]]) {
      g.fillStyle = pool(g, x, z, 1.9, ['rgba(60,190,120,.42)', 'rgba(20,130,80,.18)', 'rgba(0,0,0,0)']);
      all();
    }
    // On TV the lamps' long reflections are painted in; High has a real mirror
    if (!high) for (const x of [-3.9, -2.05, -0.7, 0.7, 2.05, 3.9]) {
      g.save();
      g.translate(x, -3.4);
      g.scale(0.34, 3.1);
      g.fillStyle = pool(g, 0, 0, 1, ['rgba(150,200,255,.34)', 'rgba(130,170,255,.14)', 'rgba(0,0,0,0)']);
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    // The boards light the floor in front of them
    g.globalCompositeOperation = 'screen';
    const spill = ['rgba(150,110,255,.62)', 'rgba(120,70,240,.22)', 'rgba(80,40,200,0)'];
    g.fillStyle = fade(g, 0, -L, 0, -L + 1.5, spill);
    g.fillRect(-W, -L, W * 2, 1.5);
    g.fillStyle = fade(g, -W, 0, -W + 1.4, 0, spill);
    g.fillRect(-W, -L, 1.4, L);
    g.fillStyle = fade(g, W, 0, W - 1.4, 0, spill);
    g.fillRect(W - 1.4, -L, 1.4, L);

    // Wear: faint shoe marks where people play, and fine grain so nothing is flat
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const x = (rnd() + rnd() + rnd() - 1.5) * 3.4, z = -0.4 - rnd() * 6.4, a = rnd() * TAU, r = 0.12 + rnd() * 0.5;
      g.strokeStyle = rnd() < 0.6 ? `rgba(235,255,245,${0.03 + rnd() * 0.06})` : `rgba(0,30,35,${0.04 + rnd() * 0.08})`;
      g.lineWidth = 0.012 + rnd() * 0.04;
      g.beginPath();
      g.arc(x, z, r, a, a + 0.3 + rnd() * 1.1);
      g.stroke();
    }
    const grain = document.createElement('canvas');
    grain.width = grain.height = 256;
    const n = grain.getContext('2d'), data = n.createImageData(256, 256);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = rnd() < 0.5 ? 0 : 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = rnd() * 17;
    }
    n.putImageData(data, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = g.createPattern(grain, 'repeat');
    g.fillRect(0, 0, 1e4, 1e4);
  }, 4);
}

// All the LED pictures in one texture. The boards only ever move across it.
function ledTexture(high) {
  const k = high ? 2 : 1, { w, h, band, cells, cw, ch, art } = SHEET;
  const t = paint(w * k, h * k, (g) => {
    g.scale(k, k);
    BANDS.forEach(([text, ink, back, line], i) => {
      const y = i * band;
      g.save();
      g.beginPath();
      g.rect(0, y, w, band);
      g.clip();
      g.fillStyle = fade(g, 0, y, 0, y + band, [back, back, '#0a0630']);
      g.fillRect(0, y, w, band);
      const words = text.split('|');
      g.font = font(100);
      const size = (s) => Math.min(400, g.measureText(s).width * 0.5);
      const once = words.reduce((sum, s) => sum + size(s) + 78, 0);
      const times = Math.max(1, Math.round(w / once)), stretch = w / (once * times);
      let x = 0;
      for (let n = 0; n < times; n++) for (const s of words) {
        const wide = size(s) * stretch, gap = 78 * stretch;
        // Slanted stripes and a shuttle between the words
        g.fillStyle = line;
        for (const d of [0, gap - 17]) {
          g.beginPath();
          g.moveTo(x + d + 11, y + 6); g.lineTo(x + d + 18, y + 6); g.lineTo(x + d + 7, y + 58); g.lineTo(x + d, y + 58);
          g.fill();
        }
        g.fillStyle = WHITE;
        shuttle(g, x + gap / 2, y + 32, 30);
        g.fillStyle = 'rgba(0,0,30,.45)';
        write(g, s, x + gap + wide / 2 + 2, y + 34, wide, 38, 3);
        g.fillStyle = ink;
        write(g, s, x + gap + wide / 2, y + 31, wide, 38, 3);
        x += wide + gap;
      }
      g.fillStyle = line;
      g.fillRect(0, y + 1, w, 3);
      g.fillRect(0, y + band - 4, w, 3);
      g.restore();
    });
    // Numbers 0 to 30, then the names and the serve mark
    g.textAlign = 'center';
    for (let i = 0; i <= 30; i++) {
      const x = (i % 10 + 0.5) * cw, y = cells + (Math.floor(i / 10) + 0.5) * ch;
      g.fillStyle = WHITE;
      write(g, String(i), x, y, i < 10 ? 58 : 88, 74, 1.4);
    }
    const names = cells + 3.5 * ch;
    g.fillStyle = WHITE;
    write(g, 'BLUE', cw * 2.5, names, cw * 2.4, 44, 1.6);
    write(g, 'ORANGE', cw * 5.5, names, cw * 2.8, 44, 1.6);
    g.fillStyle = YELLOW;
    shuttle(g, cw * 7.5, names, 84);
    // The face of the end screens
    const face = (x, c1, c2) => { g.fillStyle = fade(g, 0, art, 0, art + 212, [c1, c2, '#070b2c']); g.fillRect(x, art, 256, 212); };
    face(0, '#1b8df0', '#0d3f9e');
    face(256, '#ff8a1f', '#a83a06');
    g.fillStyle = 'rgba(255,255,255,.10)';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(i * 64, art); g.lineTo(i * 64 + 22, art); g.lineTo(i * 64 - 60, art + 212); g.lineTo(i * 64 - 82, art + 212); g.fill(); }
    g.fillStyle = '#070b2c';
    g.beginPath(); g.moveTo(246, art); g.lineTo(276, art); g.lineTo(266, art + 212); g.lineTo(236, art + 212); g.fill();
    g.fillStyle = YELLOW;
    g.beginPath(); g.moveTo(258, art); g.lineTo(264, art); g.lineTo(254, art + 212); g.lineTo(248, art + 212); g.fill();
    // Hanging banners: two in blue, two in orange
    for (let i = 0; i < 4; i++) {
      const x = 512 + i * 128, blue = i < 2;
      g.fillStyle = fade(g, 0, art, 0, art + 256, blue ? ['#0d4fc0', '#2aa8ff', '#0d3a9a'] : ['#c04a08', '#ff9a2f', '#a83206']);
      g.fillRect(x, art, 128, 256);
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.beginPath(); g.moveTo(x, art + 170); g.lineTo(x + 128, art + 96); g.lineTo(x + 128, art + 150); g.lineTo(x, art + 224); g.fill();
      g.fillStyle = WHITE;
      if (i % 2) { shuttle(g, x + 64, art + 86, 86); write(g, 'TV', x + 64, art + 186, 84, 46, 2); }
      else { g.save(); g.translate(x + 66, art + 128); g.rotate(-Math.PI / 2); write(g, blue ? 'BLUE' : 'ORANGE', 0, 0, 220, 76, 2); g.restore(); }
      g.fillStyle = YELLOW;
      g.fillRect(x, art + 244, 128, 12);
    }
  }, high ? 8 : 4);
  t.wrapS = RepeatWrapping;
  return t;
}

// The fans: 16 people in 3 poses (sitting, clapping, arms up). Shirts are painted in magenta and trims in cyan;
// the shader swaps those two for each fan's own colours, so 16 people become thousands.
const SKIN = ['#f6cba8', '#e5a97e', '#c58657', '#94603c', '#6a4129'];
const HAIR = ['#1d1412', '#3d2718', '#7a4824', '#d39a45', '#b84a2c', '#cfc9c6', '#241a38'];
const FANS = [
  // skin, hair colour, hair style, extra, face
  [0, 1, 'short', 'finger', ''], [2, 0, 'long', 'scarf', ''], [4, 0, 'afro', '', 'glasses'], [1, 3, 'pony', 'flag', ''],
  [3, 0, 'short', 'cap', 'beard'], [0, 4, 'bob', 'sign', ''], [2, 5, 'bald', 'scarf', 'moustache'], [4, 0, 'braids', 'finger', 'paint'],
  [1, 2, 'curly', '', 'paint'], [0, 0, 'fringe', 'cap', 'glasses'], [3, 0, 'bun', 'sign', ''], [2, 1, 'short', 'flag', 'beard'],
  [1, 6, 'long', 'cap', 'paint'], [4, 0, 'short', 'scarf', ''], [0, 3, 'spiky', '', ''], [3, 0, 'scarf', '', ''],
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
function fan(g, [tone, hue, style, extra, face], pose) {
  const skin = SKIN[tone], dark = SKIN[Math.min(4, tone + 1)], hair = HAIR[hue];
  const shirt = fade(g, 0, 165, 0, 320, ['#ff00ff', '#e600e6', '#6a006a']), trim = fade(g, 0, 60, 0, 300, ['#00ffff', '#00a0a0']);
  const limb = (color, w, ...p) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const oval = (color, x, y, rx, ry = rx, a = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); };
  const up = pose === 2, clap = pose === 1, hy = up ? 104 : 116; // head height

  // Things behind the body
  if (up && extra === 'flag') {
    limb('#e8e4f0', 5, 212, 86, 222, 4);
    g.fillStyle = '#ff00ff'; g.beginPath(); g.moveTo(220, 6); g.quadraticCurveTo(180, -4, 150, 14); g.lineTo(148, 62); g.quadraticCurveTo(184, 46, 215, 58); g.fill();
    g.fillStyle = '#00f0f0'; g.beginPath(); g.moveTo(218, 24); g.quadraticCurveTo(182, 14, 149, 32); g.lineTo(148, 46); g.quadraticCurveTo(184, 30, 216, 42); g.fill();
  }
  if (up && extra === 'sign') {
    g.fillStyle = '#f7f4ff'; g.fillRect(34, 6, 188, 60);
    g.fillStyle = '#00d8d8'; g.fillRect(34, 6, 188, 7); g.fillRect(34, 59, 188, 7);
    g.fillStyle = '#20124e'; write(g, tone ? 'SMASH' : 'GO! GO!', 128, 36, 160, 32, 3);
  }
  if (style === 'long' || style === 'bob' || style === 'braids') {
    g.fillStyle = hair;
    const low = style === 'bob' ? 158 : 208;
    g.beginPath(); g.moveTo(84, hy - 8); g.quadraticCurveTo(80, low, 92, low); g.lineTo(164, low); g.quadraticCurveTo(176, low, 172, hy - 8); g.fill();
  }
  if (style === 'pony') limb(hair, 22, 160, hy - 22, 184, hy + 10, 178, hy + 52);

  // Body
  g.fillStyle = shirt;
  g.beginPath();
  g.moveTo(60, 330); g.lineTo(68, 212); g.quadraticCurveTo(68, 176, 106, 170); g.lineTo(150, 170); g.quadraticCurveTo(188, 176, 188, 212); g.lineTo(196, 330);
  g.fill();
  if (hue % 2) { g.fillStyle = 'rgba(255,255,255,.78)'; g.fillRect(65, 222, 126, 15); }
  else if (tone % 2) { g.fillStyle = trim; g.beginPath(); g.moveTo(68, 206); g.lineTo(188, 262); g.lineTo(189, 286); g.lineTo(66, 230); g.fill(); }
  else { g.fillStyle = 'rgba(255,255,255,.85)'; shuttle(g, 128, 232, 48); }
  g.fillStyle = 'rgba(0,0,0,.35)'; // under the chin
  g.beginPath(); g.ellipse(128, 176, 34, 13, 0, 0, TAU); g.fill();
  limb(dark, 28, 128, 150, 128, 172);

  // Head: a little large, as in a party game, with light from above
  const skull = pool(g, 120, hy - 22, 70, [skin, skin, dark]);
  oval(dark, 86, hy + 4, 9, 12);
  oval(dark, 170, hy + 4, 9, 12);
  g.fillStyle = skull;
  g.beginPath(); g.ellipse(128, hy, 41, 46, 0, 0, TAU); g.fill();
  if (style !== 'bald') {
    g.fillStyle = hair;
    const cap = (drop) => { g.beginPath(); g.moveTo(84, hy + drop); g.bezierCurveTo(78, hy - 62, 178, hy - 62, 172, hy + drop); g.quadraticCurveTo(160, hy - 26, 128, hy - 24); g.quadraticCurveTo(96, hy - 26, 84, hy + drop); g.fill(); };
    if (style === 'afro') { for (let a = -3.5; a < 0.5; a += 0.42) oval(hair, 128 + Math.cos(a) * 42, hy - 16 + Math.sin(a) * 38, 23); cap(4); }
    else if (style === 'curly') { for (let a = -3.4; a < 0.4; a += 0.5) oval(hair, 128 + Math.cos(a) * 38, hy - 14 + Math.sin(a) * 34, 16); cap(6); }
    else if (style === 'spiky') { cap(-4); g.beginPath(); for (let i = 0; i < 7; i++) { g.lineTo(88 + i * 13, hy - 34); g.lineTo(93 + i * 13, hy - 64 + Math.abs(i - 3) * 5); } g.lineTo(172, hy - 24); g.lineTo(86, hy - 20); g.fill(); }
    else if (style === 'bun') { oval(hair, 128, hy - 54, 20); cap(8); }
    else if (style === 'scarf') { g.fillStyle = trim; g.beginPath(); g.ellipse(128, hy - 2, 50, 56, 0, Math.PI, TAU); g.lineTo(176, hy + 58); g.quadraticCurveTo(128, hy + 82, 80, hy + 58); g.fill(); g.fillStyle = skull; g.beginPath(); g.ellipse(128, hy + 4, 33, 37, 0, 0, TAU); g.fill(); }
    else if (style === 'braids') { cap(10); for (const x of [84, 172]) for (let i = 0; i < 6; i++) oval(hair, x, hy + 18 + i * 15, 9); }
    else cap(style === 'long' || style === 'bob' ? 16 : style === 'fringe' ? 2 : 4);
    if (style === 'fringe') { g.beginPath(); g.moveTo(88, hy - 20); g.lineTo(168, hy - 24); g.lineTo(150, hy - 8); g.lineTo(132, hy - 18); g.lineTo(114, hy - 6); g.lineTo(100, hy - 16); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,.30)'; g.lineWidth = 7; // floodlight on the hair
    if (style !== 'scarf') { g.beginPath(); g.arc(128, hy - 2, 43, -2.3, -0.95); g.stroke(); }
  } else { g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 7; g.beginPath(); g.arc(128, hy - 6, 34, -2.2, -1.2); g.stroke(); }
  if (extra === 'cap') {
    g.fillStyle = trim; g.beginPath(); g.ellipse(128, hy - 16, 46, 38, 0, Math.PI, TAU); g.fill();
    g.fillStyle = '#009090'; g.beginPath(); g.ellipse(128, hy - 16, 52, 11, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; shuttle(g, 128, hy - 34, 24);
  }

  // Face
  if (face === 'paint') { g.fillStyle = '#00f0f0'; g.fillRect(94, hy + 8, 20, 7); g.fillRect(142, hy + 8, 20, 7); g.fillStyle = '#ff00ff'; g.fillRect(94, hy + 16, 20, 6); g.fillRect(142, hy + 16, 20, 6); }
  const beard = face === 'beard';
  if (beard) { g.fillStyle = hair; g.beginPath(); g.moveTo(88, hy + 4); g.quadraticCurveTo(92, hy + 52, 128, hy + 52); g.quadraticCurveTo(164, hy + 52, 168, hy + 4); g.quadraticCurveTo(150, hy + 16, 128, hy + 14); g.quadraticCurveTo(106, hy + 16, 88, hy + 4); g.fill(); }
  g.strokeStyle = '#2a1712'; g.lineWidth = 5;
  if (up) for (const x of [112, 144]) { g.beginPath(); g.arc(x, hy + 1, 7, Math.PI + 0.3, TAU - 0.3); g.stroke(); } // happy closed eyes
  else for (const x of [112, 144]) { oval('#fff', x, hy - 1, 7.5, 8.5); oval('#1c1020', x, hy, 5, 6); }
  g.strokeStyle = hue === 5 ? '#8a8482' : hair; g.lineWidth = 5;
  for (const x of [112, 144]) { g.beginPath(); g.moveTo(x - 9, hy - 14 - (up ? 5 : 0)); g.lineTo(x + 9, hy - 15 - (up ? 5 : 0)); g.stroke(); }
  if (up || clap) {
    g.fillStyle = '#5b1220'; g.beginPath(); g.ellipse(128, hy + 17, up ? 17 : 14, up ? 20 : 12, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#fff'; g.fillRect(up ? 113 : 116, hy + 17, up ? 30 : 24, 6);
  } else { g.strokeStyle = '#6b2420'; g.lineWidth = 5; g.beginPath(); g.arc(128, hy + 13, 13, 0.35, Math.PI - 0.35); g.stroke(); }
  if (face === 'moustache') { g.strokeStyle = hair; g.lineWidth = 9; g.beginPath(); g.moveTo(112, hy + 15); g.quadraticCurveTo(128, hy + 8, 144, hy + 15); g.stroke(); }
  if (face === 'glasses') { g.strokeStyle = '#1c1838'; g.lineWidth = 5; for (const x of [111, 145]) { g.beginPath(); g.arc(x, hy, 13, 0, TAU); g.stroke(); } limb('#1c1838', 5, 124, hy, 132, hy); }

  if (extra === 'scarf') {
    limb(trim, 26, 94, 172, 128, 184, 162, 172);
    limb(trim, 24, 150, 184, 154, 262);
    g.fillStyle = 'rgba(255,255,255,.9)'; for (const y of [204, 228, 250]) g.fillRect(142, y, 24, 9);
  }

  // Arms last, in front of everything
  const sleeve = '#d000d0';
  if (up) {
    limb(sleeve, 34, 78, 200, 52, 150); limb(sleeve, 34, 178, 200, 204, 150);
    limb(skin, 24, 50, 146, 44, 84); limb(skin, 24, 206, 146, 212, 84);
    if (extra === 'finger') { g.fillStyle = trim; g.beginPath(); g.moveTo(18, 92); g.lineTo(16, 48); g.quadraticCurveTo(18, 38, 32, 38); g.lineTo(32, 10); g.quadraticCurveTo(42, 0, 52, 10); g.lineTo(52, 40); g.quadraticCurveTo(72, 42, 70, 60); g.lineTo(66, 94); g.fill(); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(38, 54, 9, 28); }
    else oval(skin, 42, 74, 16, 18);
    oval(skin, 214, 74, 16, 18);
  } else if (clap) {
    limb(sleeve, 34, 80, 202, 58, 250); limb(sleeve, 34, 176, 202, 198, 250);
    limb(dark, 24, 58, 254, 112, 214); limb(dark, 24, 198, 254, 144, 214);
    oval(skin, 118, 206, 15, 21, 0.35); oval(skin, 139, 206, 15, 21, -0.35);
  } else {
    limb(sleeve, 34, 80, 202, 60, 262); limb(sleeve, 34, 176, 202, 196, 262);
    limb(dark, 24, 60, 268, 104, 304); limb(dark, 24, 196, 268, 152, 304);
    oval(skin, 112, 304, 15, 12); oval(skin, 144, 304, 15, 12);
  }
  // Darker towards the seat, so each row stands out from the one in front
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = fade(g, 0, 190, 0, 320, ['rgba(4,2,30,0)', 'rgba(4,2,30,.35)', 'rgba(4,2,30,.86)']);
  g.fillRect(0, 190, 256, 130);
}

// Seat backs, the floor of a row, and below them plain white for everything that isn't a seat. Two seats wide.
const seatTexture = () => paint(256, 256, (g) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#0c0730';
  g.fillRect(0, 0, 256, 128);
  for (const x of [8, 136]) {
    g.fillStyle = fade(g, 0, 6, 0, 60, ['#8f6bff', '#4a2ab8', '#1c0f5e']);
    g.beginPath();
    g.moveTo(x, 64); g.lineTo(x + 4, 16); g.quadraticCurveTo(x + 6, 5, x + 20, 5); g.lineTo(x + 92, 5); g.quadraticCurveTo(x + 106, 5, x + 108, 16); g.lineTo(x + 112, 64);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.20)';
    g.fillRect(x + 14, 8, 84, 4);
  }
  g.fillStyle = fade(g, 0, 66, 0, 128, ['#0d0836', '#2a1c78', '#5a46b8']);
  g.fillRect(0, 66, 256, 62);
}, 2);

const skyTexture = () => paint(4, 256, (g, w, h) => {
  g.fillStyle = fade(g, 0, 0, 0, h, ['#03051a', '#0a0d38', '#251a78', '#6a34b8', '#6a34b8']);
  g.fillRect(0, 0, w, h);
});

// A soft round light with a thin star over it, for lamps and camera flashes
const glowTexture = () => paint(128, 128, (g) => {
  g.fillStyle = pool(g, 64, 64, 64, ['rgba(255,255,255,1)', 'rgba(255,255,255,.42)', 'rgba(255,255,255,.13)', 'rgba(255,255,255,.03)', 'rgba(255,255,255,0)']);
  g.fillRect(0, 0, 128, 128);
  for (const [w, h] of [[64, 1.6], [1.6, 50]]) {
    g.save();
    g.translate(64, 64);
    g.scale(w, h);
    g.fillStyle = pool(g, 0, 0, 1, ['rgba(255,255,255,.9)', 'rgba(255,255,255,.3)', 'rgba(255,255,255,0)']);
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
});

const netTexture = () => {
  const t = paint(64, 64, (g) => {
    g.strokeStyle = 'rgba(244,240,255,.95)';
    g.lineWidth = 9;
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
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), sx = dz / len * size, sz = -dx / len * size, c = '#6d68b4';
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
    put(new SphereGeometry(0.135, n + 2, n), skin, 0, 0.78, 0.02);
    put(new SphereGeometry(0.148, n + 2, 4, 0, TAU, 0, 1.5), hair, 0, 0.8, -0.015, { rx: -0.25 });
    put(new CylinderGeometry(0.06, 0.07, 0.12, n), skin, 0, 0.62, 0);
    for (const k of [-1, 1]) {
      put(limb(0.078, 0.3), legs, 0.1 * k, 0.06, 0.2, { rx: Math.PI / 2 });
      put(limb(0.062, 0.3), legs, 0.1 * k, -0.2, 0.4);
      put(limb(0.055, 0.1), '#f4f4ff', 0.1 * k, -0.42, 0.46, { rx: Math.PI / 2 });
      put(limb(0.055, 0.2), shirt, 0.235 * k, 0.4, 0.04, { rx: -0.45 });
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
  const team = (p) => (p.z < 0 ? '#ff7a2a' : '#2f9dff'); // the near end is blue's, the far end orange's
  const mixed = (p) => { color.set('#2f9dff').lerp(new Color('#ff7a2a'), clamp(0.5 - p.z / 12)); if (Math.abs(p.z) < 9) color.lerp(new Color('#a04dff'), 0.5 * (1 - Math.abs(p.z) / 9)); return `#${color.getHexString()}`; };

  // Behind the boards: a dark walkway and the wall under the first row
  kit.band(0, 0.0, 1.3, 0, '#241563', (p, end) => (end ? 0.5 : 0.9));
  kit.band(0.0, 1.02, 0.12, 1.04, '#c9b6ff', 1, STRIP);
  // Lit posts where the boards change from the hall's name to the sponsors
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) kit.box(0.1, 1.06, 0.16, '#d9ccff', x * (W - 0.03), 0.53, z * (L - R), { group: STRIP, gain: 0.9 });
  kit.band(1.3, 0, 1.3, 1.36, '#3a2391', (p, end) => (end ? 1 : 0.25));
  kit.band(1.29, 1.2, 1.29, 1.27, mixed, 1.5, STRIP);
  kit.band(1.3, 1.36, LOWER.at, 1.36, '#6a52c8', 1);

  const tier = ({ at, y, rise, rows }, top, falloff) => {
    for (let r = 0; r < rows; r++) {
      const o = at + r * DEPTH, h = y + r * rise, light = top - r * falloff;
      kit.band(o, h, o + DEPTH, h, '#ffffff', light * 0.55, ROOM, TREAD);
      kit.band(o + DEPTH, h, o + DEPTH, h + rise, '#ffffff', light * 0.8, ROOM, SEAT);
    }
  };
  tier(LOWER, 0.85, 0.055);
  tier(UPPER, 0.6, 0.05);

  // Between the tiers: the front of the balcony carries the LED ribbon
  const low = LOWER.at + LOWER.rows * DEPTH, lowTop = LOWER.y + LOWER.rows * LOWER.rise;
  kit.band(low, lowTop, low, 5.35, '#1a0f52', 0.7);
  kit.band(low, 5.35, 6.6, 5.35, '#33207e', (p, end) => (end ? 0.9 : 0.35));
  kit.band(6.6, 5.35, 6.6, 5.44, mixed, 1.35, STRIP);
  kit.band(6.6, 6.06, 6.6, 6.2, '#7a5fe0', 1);
  kit.band(6.6, 6.2, UPPER.at, 6.2, '#8d76ea', 1);
  kit.band(UPPER.at, 6.2, UPPER.at + 0.01, UPPER.y, '#22145e', 0.6);

  // Above: a dark wall with a line of light, and a roof that leaves the sky open
  const back = UPPER.at + UPPER.rows * DEPTH, highTop = UPPER.y + UPPER.rows * UPPER.rise;
  kit.band(back, highTop, back, 12.6, '#1b1056', (p, end) => (end ? 0.35 : 0.9));
  kit.band(back - 0.02, highTop + 1.1, back - 0.02, highTop + 1.22, '#8a5cff', 0.9, STRIP);
  const roof = (o) => lerp(13.4, 12.6, (o - 3.4) / (back - 3.4));
  for (const [o1, o2, g1, g2, line] of [[back, 9.2, 0.2, 0.5, '#7a3cff'], [9.2, 6.2, 0.32, 0.72, '#ff4fb8'], [6.2, 3.4, 0.42, 1, null]]) {
    kit.band(o1, roof(o1), o2, roof(o2), '#2e1e80', (p, end) => (end ? g2 : g1));
    if (line) kit.band(o2 + 0.05, roof(o2) - 0.03, o2 - 0.05, roof(o2) - 0.03, line, 0.95, STRIP);
  }
  kit.band(3.4, 13.4, 3.4, 13.56, '#bfe4ff', 1.5, STRIP);
  kit.band(3.4, 13.56, 3.4, 14.5, '#3a2a9a', (p, end) => (end ? 0.35 : 1));
  const ribs = high ? 30 : 22;
  for (let i = 0; i < ribs; i++) {
    const a = spot(3.4, around(3.4) * i / ribs), b = back - 3.4;
    kit.bar(a.x, 13.3, a.z, a.x + a.nx * b, 12.5, a.z + a.nz * b, i % 2 ? 0.05 : 0.13, '#6a55d0', 3);
  }

  // Aisles: pale steps with a lit edge
  for (const { at, y, rise, rows } of [LOWER, UPPER]) for (let side = 0; side < 4; side++) for (const mid of [-3.2, 3.2, null]) {
    const cx = W - R, cz = L - R, a = (side - 1) * Math.PI / 2, corner = mid === null, b = corner ? a + Math.PI / 4 : a;
    const nx = Math.cos(b), nz = Math.sin(b), tx = -nz, tz = nx;
    for (let r = 0; r < rows; r++) {
      const base = corner
        ? [Math.sign(nx) * cx + nx * R, Math.sign(nz) * cz + nz * R]
        : [nx * W + tx * mid, nz * L + tz * mid];
      const o = at + r * DEPTH, h = y + r * rise + 0.012, light = (at < 3 ? 0.62 : 0.4) - r * 0.03;
      const put = (k, out, up, c, gain, group) => kit.vertex(base[0] + nx * out + tx * k * 0.44, up, base[1] + nz * out + tz * k * 0.44, c, gain, group);
      const strip = (o1, y1, o2, y2, hex, gain, group) => {
        color.set(hex);
        const n = kit.pos.length / 3;
        put(-1, o1, y1, color, gain, group); put(1, o1, y1, color, gain, group); put(-1, o2, y2, color, gain, group); put(1, o2, y2, color, gain, group);
        kit.idx.push(n, n + 1, n + 3, n, n + 3, n + 2);
      };
      strip(o, h, o + DEPTH - 0.012, h, '#7f6cd6', light, ROOM);
      strip(o + DEPTH - 0.012, h, o + DEPTH - 0.012, h + rise, '#5a49ae', light * 0.8, ROOM);
      strip(o - 0.03, h - 0.055, o - 0.03, h + 0.012, '#ffd27a', 0.6, STRIP);
    }
  }

  // Railings in front of both tiers
  for (const [o, y] of [[LOWER.at - 0.06, 1.36], [UPPER.at - 0.04, 6.2]]) {
    kit.band(o, y + 0.46, o, y + 0.53, '#d8ccff', 0.75);
    const posts = Math.round(around(o) / (high ? 2.1 : 3.2));
    for (let i = 0; i < posts; i++) { const p = spot(o, around(o) * i / posts); kit.bar(p.x, y, p.z, p.x, y + 0.5, p.z, 0.025, '#a99af0', 3); }
  }

  // Light frames over both ends and both sides, with rows of floodlights. glows gets one entry per lamp.
  const glows = [], X = W + TRUSS, Z = L + TRUSS, Y = 7.55;
  const lamp = (x, y, z, lookX, lookZ, group, size) => {
    const ry = Math.atan2(lookX - x, lookZ - z), flat = Math.hypot(lookX - x, lookZ - z), tilt = Math.atan2(y - 0.5, flat);
    const fx = Math.sin(ry) * Math.cos(tilt), fy = -Math.sin(tilt), fz = Math.cos(ry) * Math.cos(tilt);
    kit.shape(new CylinderGeometry(0.21, 0.14, 0.3, high ? 12 : 7, 1, true).rotateX(Math.PI / 2), '#2a2362', x, y, z, { ry, rx: tilt });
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
    for (const x of [-X, -X / 3, X / 3, X]) kit.bar(x, Y + 0.5, -Z, x, 13.4, -Z - 1, 0.018, '#8f86d8', 3);
    // Banks of ten at the corners of the roof
    for (const k of [-1, 1]) {
      const x = k * 8.1, z = -11.6, y = 12.3, ry = Math.atan2(-x, -z), cx = Math.cos(ry), sx = -Math.sin(ry);
      kit.box(3.6, 1.7, 0.14, '#2a2170', x, y, z, { ry, rx: 0.62 });
      kit.bar(x, y, z, x * 1.12, 13.2, z * 1.1, 0.09, '#5140ac');
      for (let i = 0; i < 10; i++) {
        const along = (i % 5 - 2) * 0.68, up = (i < 5 ? 0.38 : -0.38);
        kit.shape(new CircleGeometry(0.27, high ? 14 : 8), '#fff8ea',
          x + cx * along - Math.sin(ry) * -0.08 + Math.sin(ry) * 0.09, y + up * 0.82, z + sx * along + Math.cos(ry) * (0.09 + up * 0.55), { ry, rx: 0.62, group: end, gain: 2.4 });
      }
      glows.push([(x + Math.sin(ry) * 0.5) * kit.turn, y - 0.2, (z + Math.cos(ry) * 0.5) * kit.turn, 6.5, 0.7, 0.8, 1, end]);
    }
    // The end screen's frame, hung from the light frame
    const zs = -Z + 0.42;
    kit.box(7.5, 3.36, 0.3, '#2c2088', 0, 5.72, zs - 0.2);
    for (const [w, h, x, y] of [[7.5, 0.07, 0, 7.4], [7.5, 0.07, 0, 4.04], [0.07, 3.36, -3.75, 5.72], [0.07, 3.36, 3.75, 5.72]]) kit.box(w, h, 0.34, end === FAR ? '#ff9a4a' : '#5abfff', x, y, zs - 0.18, { group: STRIP, gain: 1.4 });
  }
  kit.turn = 1;

  // Net posts with heavy bases
  for (const x of [-3.13, 3.13]) {
    kit.shape(new CylinderGeometry(0.032, 0.038, 1.57, high ? 14 : 8), '#f2f0ff', x, 0.785, 0);
    kit.shape(new CylinderGeometry(0.05, 0.05, 0.08, high ? 14 : 8), '#ffe45c', x, 1.56, 0);
    kit.box(0.42, 0.1, 0.62, '#2f63e8', x + Math.sign(x) * 0.12, 0.05, 0);
    kit.box(0.26, 0.1, 0.4, '#ffe45c', x + Math.sign(x) * 0.16, 0.14, 0);
  }

  // The umpire's high chair beside the net
  const ux = 4.35, n = high ? 8 : 5, round = high ? 2 : 1, leg = '#f1eeff';
  for (const kx of [-1, 1]) for (const kz of [-1, 1]) kit.bar(ux + kx * 0.46, 0, kz * 0.42, ux + kx * 0.27, 1.62, kz * 0.27, 0.034, leg);
  for (let i = 1; i < 5; i++) { const f = i / 5, k = lerp(0.42, 0.27, f); kit.bar(ux - lerp(0.46, 0.27, f), 1.62 * f, -k, ux - lerp(0.46, 0.27, f), 1.62 * f, k, 0.024, '#ffe45c', 3); }
  kit.box(0.7, 0.06, 0.66, '#3a7bff', ux, 1.63, 0);
  kit.box(0.08, 0.72, 0.62, '#3a7bff', ux + 0.33, 2.02, 0, { rz: -0.12 });
  for (const k of [-1, 1]) kit.box(0.5, 0.05, 0.07, leg, ux, 1.93, k * 0.32);
  kit.box(0.05, 0.2, 0.3, '#12103a', ux - 0.27, 2.06, 0.3, { rz: 0.5 });
  kit.sitter(ux + 0.02, 1.72, 0, -Math.PI / 2, { shirt: '#20264f', legs: '#2c3266', skin: '#c98a5e', hair: '#1d1412', n, round });
  // Line judges behind the corners of the court
  const staff = [[-4.5, -8.3, 0, 0], [4.5, -8.3, 0, 1], [4.5, 8.3, Math.PI, 2], [-4.5, 8.3, Math.PI, 3]];
  for (const [x, z, face, i] of staff) {
    kit.box(0.5, 0.05, 0.46, '#7d5bff', x, 0.5, z);
    kit.box(0.5, 0.42, 0.05, '#7d5bff', x, 0.76, z - Math.cos(face) * 0.24);
    for (const kx of [-1, 1]) for (const kz of [-1, 1]) kit.bar(x + kx * 0.21, 0, z + kz * 0.19, x + kx * 0.21, 0.5, z + kz * 0.19, 0.018, '#cfc8ff', 3);
    kit.sitter(x, 0.58, z, face - Math.sign(x) * (face ? -1 : 1) * 0.5, { shirt: '#ffcf3a', legs: '#232a5e', skin: SKIN[(i * 2 + 1) % 5], hair: HAIR[i], n, round });
  }
  return { parts: kit.build(), glows };
}

// The LED faces: boards round the floor, the ribbon between the tiers, and the two end screens.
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
    const face = (turn, x, y, z, w, h, [u1, v1, u2, v2], kind, gain, band = 0) => {
      const n = pos.length / 3;
      vertex((x - w / 2) * turn, y - h / 2, z * turn, u1, v1, kind, gain, band);
      vertex((x + w / 2) * turn, y - h / 2, z * turn, u2, v1, kind, gain, band);
      vertex((x + w / 2) * turn, y + h / 2, z * turn, u2, v2, kind, gain, band);
      vertex((x - w / 2) * turn, y + h / 2, z * turn, u1, v2, kind, gain, band);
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
    ring(0, 0.05, 1.02, 0, 4, 0, 1, 1.08, 1.08, brand);
    ring(6.59, 5.45, 6.06, 1, 11, 0, 1, 0.95, 0.95, () => 2);
    const z = -(L + TRUSS) + 0.4;
    for (const turn of [1, -1]) {
      face(turn, 0, 6.0, z, 7.32, 2.66, area(0, SHEET.art, 512, 212), 4, 1);
      face(turn, 0, 4.36, z, 7.32, 0.56, [0, 0, 0.86, 1], 0, 1.2, 2);
      const names = SHEET.cells + 3 * SHEET.ch, { cw, ch } = SHEET;
      face(turn, -1.95, 6.98, z + 0.02, 1.75, 0.55, area(cw * 1.2, names + 16, cw * 2.6, ch - 32), 4, 1.15);
      face(turn, 1.95, 6.98, z + 0.02, 2.0, 0.55, area(cw * 4, names + 16, cw * 3, ch - 32), 4, 1.15);
      face(turn, -1.95, 5.68, z + 0.02, 2.2, 2.06, [0, 0, 1, 1], 2, 1.35);
      face(turn, 1.95, 5.68, z + 0.02, 2.2, 2.06, [0, 0, 1, 1], 3, 1.35);
      face(turn, -3.2, 6.98, z + 0.02, 0.6, 0.6, area(cw * 7, names, cw, ch), 5, 1.4);
      face(turn, 3.25, 6.98, z + 0.02, 0.6, 0.6, area(cw * 7, names, cw, ch), 6, 1.4);
      const banner = turn > 0 ? 2 : 0;
      for (const k of [-1, 1]) face(turn, k * 5.1, 6.1, z - 0.3, 1.25, 2.5, area(512 + (banner + (k > 0 ? 1 : 0)) * 128, SHEET.art, 128, 256), 4, 0.85);
    }
  });
  // On TV the boards' reflection in the floor is a fading, upside-down copy of them just under it
  if (!high) out.floor = make((ring) => ring(0, 0, -0.8, 0, 4, 0, 1, 0.34, 0, brand));
  return out;
}

const SHIRTS = ['#ffffff', '#f2efff', '#ff4f7b', '#8d7bff', '#2fe0a4', '#ffdf4a', '#ff3b55', '#4a45a0', '#26337a', '#ffa8d0', '#8fd6ff', '#ffffff', '#d64be6', '#12b0a4'];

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
        const orange = clamp(0.42 - p.z / 32 + patch * 0.16), team = pick < 0.56 ? (rnd() < orange ? 1 : 0) : 2;
        color.set(team === 1 ? '#ff7f0a' : team === 0 ? '#1f8df5' : SHIRTS[Math.floor(rnd() * SHIRTS.length)]);
        if (team < 2) color.offsetHSL((rnd() - 0.5) * 0.035, 0, (rnd() - 0.4) * 0.12);
        const shirt = [color.r, color.g, color.b];
        color.set(team === 2 ? SHIRTS[Math.floor(rnd() * 7)] : rnd() < 0.5 ? '#ffffff' : team ? '#ffd23c' : '#8fe0ff');
        const who = Math.floor(rnd() * 16), turn = FANS[who][3] !== 'sign' && rnd() < 0.5 ? -1 : 1; // mirrored, unless there is text
        const light = (top - r * falloff) * (0.82 + rnd() * 0.3), side = p.corner !== null && p.corner > 0.5 ? (p.side + 1) % 4 : p.side;
        sides[side].push({
          pos: [p.x, y + r * rise + 0.1, p.z, rnd() < 0.07 ? 0.78 : 0.94 + rnd() * 0.16],
          look: [who, rnd(), turn, d / total],
          shirt: [...shirt, light], trim: [color.r, color.g, color.b, team],
        });
      }
    }
  };
  add(LOWER, 1.08, 0.055);
  add(UPPER, 0.68, 0.06);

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

// Far things take on the colour of the night air, which gives the hall its depth
const HAZE = `
uniform float uLight;
vec4 haze(vec3 at) { float f = smoothstep(9., 48., distance(at, cameraPosition)) * .42; return vec4(vec3(.105, .055, .36) * f * uLight, 1. - f); }
`;
const BANKS = `
uniform vec4 uBanks; uniform vec3 uStrip;
float bank(float g) { return g < 2.5 ? uBanks.x : g < 3.5 ? uBanks.y : g < 4.5 ? uBanks.z : uBanks.w; }
`;
const OUT = '\n#include <colorspace_fragment>\n';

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
// How much of a pixel a line covers. Far away it is never thinner than about one pixel, so lines don't flicker.
float line(float d, float pixel) { float w = max(.02, pixel * .42); return clamp((w - abs(d)) / pixel + .5, 0., 1.); }
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  vec2 p = abs(vAt.xz), px = max(fwidth(vAt.xz), vec2(.0005));
  float along = max(max(line(p.x - 3.03, px.x), line(p.x - 2.59, px.x)), line(p.x, px.x) * step(1.98, p.y)) * clamp((6.7 - p.y) / px.y + .5, 0., 1.);
  float across = max(max(line(p.y - 6.68, px.y), line(p.y - 5.92, px.y)), line(p.y - 1.98, px.y)) * clamp((3.05 - p.x) / px.x + .5, 0., 1.);
  c = mix(c, vec3(.97, 1., .98) * (.62 + .5 * smoothstep(.05, .5, c.g)), max(along, across) * .96);
  float light = uLight;
  #ifdef GLOSS
    light *= mix(.42, 1., getShadowMask());
  #endif
  c *= light;
  // Two coloured spotlights that wander over the floor in shows
  vec2 a = vAt.xz - uSpots.xy, b = vAt.xz - uSpots.zw;
  c += uShow * (vec3(.05, .42, 1.) * smoothstep(5.5, .3, dot(a, a)) + vec3(1., .33, .03) * smoothstep(5.5, .3, dot(b, b))) * (.12 + c);
  #ifdef GLOSS
    vec3 look = normalize(cameraPosition - vAt);
    float gloss = mix(.09, .62, pow(1. - look.y, 4.)) * (.75 + c.g * .5);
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
  vLight = iShirt.a * uLight * air.a * (vec3(1.) + uWash * (.9 + .6 * joy));
  vShirt = iShirt.rgb;
  vTrim = iTrim.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying vec3 vShirt, vTrim, vLight, vHaze;
void main() {
  vec4 t = texture2D(tMap, vUv);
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
    vColor = mix(iLook.rgb, uWash * 1.4, min(.75, dot(uWash, vec3(.6)))) * on * uGlow;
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
  vColor = mix(iLook.rgb, uWash * 1.7 + iLook.rgb * .3, min(.85, dot(uWash, vec3(.7)))) * bank(g) * uBeam * smoothstep(.1, .5, open / dot(axis, axis));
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
attribute float solid; uniform float uTime, uLight; uniform vec3 uShake; varying vec2 vUv; varying float vSolid, vLit;
void main() {
  vUv = uv;
  vSolid = solid;
  vLit = uLight;
  vec3 at = position;
  float d = abs(at.x - uShake.x), hang = clamp((1.56 - at.y) / .76, 0., 1.), free = 1. - pow(abs(at.x) / 3.06, 6.);
  at.z += free * (sin(uTime * 1.3 + at.x * 1.7) * .008 * hang
    + uShake.y * exp(-uShake.z * 3.2 - d * .9) * sin(uShake.z * 34. - d * 5.) * (.05 + .17 * sin(hang * 2.6)));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec2 vUv; varying float vSolid, vLit;
void main() {
  float a = texture2D(tMap, vUv).a * .55;
  gl_FragColor = vec4(mix(vec3(.74, .70, 1.), vec3(1.), vSolid) * vLit, mix(a, 1., vSolid));${OUT}}`,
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

const TEAM = [new Color('#1f8dff'), new Color('#ff7a1a'), new Color('#b08cff')];
const ROW = {};
BANDS.forEach((b, i) => { ROW[b[0]] = i; });
const SUN = 2.5, SKY = 1.55;

export class Arena {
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
    this.waveIn = 12; // seconds to the next wave
    const u = this.u = {
      uTime: { value: 0 }, uLight: { value: 1 }, uBanks: { value: new Vector4(1, 1, 1, 1) }, uStrip: { value: new Vector3(1, 1, 1) },
      uExcite: { value: 0.2 }, uCheer: { value: new Vector4(99, 0, -1, 0) }, uWave: { value: new Vector2(0, 0) }, uWash: { value: new Vector3() },
      uFlash: { value: 0.1 }, uGlow: { value: high ? 0.9 : 0.8 }, uSway: { value: 0 }, uBeam: { value: 1 },
      uScroll: { value: new Vector2() }, uScore: { value: new Vector3() }, uWord: { value: new Vector2(-1, 1) }, uPop: { value: new Vector2(1, 1) },
      uShake: { value: new Vector3(0, 0, 99) }, uSpots: { value: new Vector4() }, uShow: { value: 0 },
    };
    const map = (t) => { this.textures.push(t); return { value: t }; };
    const pick = (names, more) => names.split(' ').reduce((o, n) => { o[n] = u[n]; return o; }, more || {});
    const make = (shader, uniforms, more) => new ShaderMaterial({ ...shader, uniforms, toneMapped: false, ...more });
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
    const floor = pick('uLight uSpots uShow', { tMap: map(courtTexture(high)) });
    if (high) {
      Object.assign(floor, UniformsUtils.clone(UniformsLib.lights), { tMirror: { value: null }, uMirror: { value: new Vector3() } });
      stage.floor = floor;
    }
    this.floor = add(buildFloor(), make(floorShader, floor, high ? { lights: true, defines: { GLOSS: '' } } : {}), -3, true);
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
    for (let i = 0; i < (high ? 90 : 36); i++) {
      const a = fans[i % 4], k = Math.floor(rnd() * a.count);
      lights.push([a.getX(k), a.getY(k) + 0.95, a.getZ(k), 0.8 + rnd() * 0.7, 0.85, 0.92, 1, 9 + rnd() * 0.99]);
    }
    // The stars are tiny lamps far away, so they cost no extra draw call
    for (let i = 0; i < (high ? 420 : 240); i++) {
      const a = rnd() * TAU, up = 0.22 + rnd() * 0.78, flat = Math.sqrt(1 - up * up), big = rnd() ** 6;
      lights.push([Math.cos(a) * flat * 46, up * 46, Math.sin(a) * flat * 46, 0.42 + big * 1.3, 0.75 + rnd() * 0.25, 0.8, 1, 6 + rnd() * 0.99]);
    }
    const glow = map(glowTexture());
    add(cards(lights, ['iPos', 'iLook']), make(glowShader, pick('uTime uFlash uGlow uWash uBanks uStrip', { tMap: glow }), shine), 3);

    // Beams from the corners of the roof onto the court, and narrower ones from the light frames
    const beams = [];
    for (const k of [1, -1]) {
      const bank = k > 0 ? FAR : NEAR;
      for (const x of [-1, 1]) {
        beams.push([x * 7.9, 12, -11.3 * k, 0.4, x * 1.2, 0, -2 * k, high ? 1.7 : 1.4, 0.11, 0.125, 0.185, bank + rnd() * 0.9]);
        beams.push([x * 7.2, 7.2, -12.2 * k, 0.12, x * 2.4, 0, -5 * k, high ? 0.8 : 0.7, 0.085, 0.09, 0.16, bank + rnd() * 0.9]);
        if (high) for (const n of [4]) beams.push([x * n, 7.2, -12.2 * k, 0.1, x * (n - 2.6), 0, -4 * k, 0.65, 0.06, 0.066, 0.12, bank + rnd() * 0.9]);
        if (high) for (const n of [2, 7.5]) beams.push([x * 8.8, 7.2, -n * k, 0.1, x * 2.2, 0, -n * 0.5 * k, 0.65, 0.04, 0.044, 0.085, 4 + rnd() * 0.9]);
      }
    }
    add(cards(beams, ['iPos', 'iEnd', 'iLook']), make(beamShader, pick('uTime uSway uBeam uWash uBanks uStrip'), { ...shine, side: DoubleSide, forceSinglePass: true }), 4, true);

    // The only two real lights, for the players
    this.sky = new HemisphereLight(0xe4ecff, 0x3f8f7c, SKY);
    this.sun = new DirectionalLight(0xfff3df, SUN);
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
      if (win) want = 0.62 + 0.38 * Math.sin(time * 2.6 + i * 1.6);
      const now = banks.getComponent(i) + (want - banks.getComponent(i)) * Math.min(1, dt * speed);
      banks.setComponent(i, now);
      sum += now;
    }
    const light = win ? 0.8 : 0.1 + 0.225 * sum;
    u.uLight.value += (light - u.uLight.value) * Math.min(1, dt * 6);
    this.sky.intensity = SKY * (0.25 + 0.75 * u.uLight.value);
    this.sun.intensity = SUN * u.uLight.value;

    // Cheering: the crowd jumps, and the lights lean to the team's colour and swing about
    u.uCheer.value.x += dt;
    this.wash = Math.max(0, this.wash - dt * 0.55);
    this.sweep = Math.max(win ? 1 : 0, this.sweep - dt * 0.4);
    u.uSway.value += (Math.min(1, this.sweep) - u.uSway.value) * ease;
    u.uBeam.value = (stage.high ? 1.2 : 3) * (1 + 0.9 * u.uSway.value);
    const tint = win ? TEAM[Math.floor(time * 0.7) % 2] : this.washTeam, much = win ? 0.5 : Math.min(1, this.wash * 1.6) * 0.5, wash = u.uWash.value;
    wash.x += (tint.r * much - wash.x) * ease;
    wash.y += (tint.g * much - wash.y) * ease;
    wash.z += (tint.b * much - wash.z) * ease;
    u.uFlash.value = 0.04 + this.mood * 0.12 + Math.min(0.5, this.sweep * 0.45) + (this.kind === 'intro' && since < 3 ? 0.35 : 0);
    u.uShow.value += ((win ? 1.5 : 0) - u.uShow.value) * ease;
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
    const strip = 0.82 + 0.18 * Math.sin(time * 1.7) + this.wash * 0.3;
    u.uStrip.value.set(strip, strip, strip);
    u.uShake.value.z += dt;
  }

  cheer(size, team = -1) {
    const { value } = this.u.uCheer, left = value.y * Math.exp(-value.x * 0.5);
    if (size >= left * 0.8) value.set(0, size, team, team === 0 ? 0.56 : 0.06);
    this.wash = Math.max(this.wash, size);
    this.washTeam = TEAM[team < 0 ? 2 : team];
    this.sweep = Math.max(this.sweep, size);
    if (size > 0.85 && this.waveIn < 17) this.waveIn = Math.min(this.waveIn, 2.5);
  }

  board(text) {
    const row = text ? ROW[text.toUpperCase()] : -1, word = this.u.uWord.value;
    if (row === undefined || row === word.x) return;
    word.x = row;
    word.y = row < 0 ? 0.6 : 1.4; // comes on brighter, then settles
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
