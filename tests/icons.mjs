// Draws the app icons and saves them in site/icons/. Run "node icons.mjs" after changing the drawing.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = new URL(process.argv[2] ? `file:///${process.argv[2].replace(/\\/g, '/')}/` : '../site/icons/', import.meta.url);
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);

// size, how round the corners are, how big the drawing is. Android cuts "maskable" into any shape, so its drawing stays in the middle.
const ICONS = { 'icon-192': [192, 0.225, 1], 'icon-512': [512, 0.225, 1], 'maskable-512': [512, 0, 0.8], 'apple-touch-180': [180, 0, 0.94] };

function drawIcon(size, round, zoom) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = size;
  g.scale(size / 1024, size / 1024);
  if (round) { g.beginPath(); g.roundRect(0, 0, 1024, 1024, 1024 * round); g.clip(); }
  const TAU = Math.PI * 2, INK = '#060a24';

  // The arena at night: sky, floodlights, a glowing crowd, the court
  const sky = g.createLinearGradient(0, 0, 0, 1024);
  for (const [k, color] of [[0, '#0a0f36'], [0.45, '#2c1c74'], [0.8, '#6a35c4']]) sky.addColorStop(k, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 1024);
  const glow = (x, y, r, color) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, color);
    f.addColorStop(1, `${color.slice(0, 7)}00`);
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const s of [0, 1]) {
    g.save();
    if (s) { g.translate(1024, 0); g.scale(-1, 1); }
    const beam = g.createLinearGradient(40, 0, 520, 900);
    beam.addColorStop(0, '#8fb4ff66');
    beam.addColorStop(1, '#8fb4ff00');
    g.fillStyle = beam;
    g.beginPath(); g.moveTo(20, -20); g.lineTo(130, -20); g.lineTo(840, 1024); g.lineTo(330, 1024); g.fill();
    glow(80, 0, 330, '#a9c4ffcc');
    g.restore();
  }
  glow(512, 560, 430, '#b06bff77');
  g.restore();
  g.save();
  g.beginPath(); g.ellipse(512, 1330, 1100, 520, 0, 0, TAU);
  const grass = g.createLinearGradient(0, 810, 0, 1024);
  grass.addColorStop(0, '#19c797');
  grass.addColorStop(1, '#077356');
  g.fillStyle = grass;
  g.fill();
  g.lineWidth = 14;
  g.strokeStyle = '#eafff6';
  g.stroke();
  g.restore();

  g.translate(512, 512);
  g.scale(zoom, zoom);
  g.translate(-512, -512);

  // Every shape is filled three times, each time moved a little towards the light, like the pictures in js/game/art.js
  function paint(rim, parts, edge) {
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.lineWidth = edge;
    for (const [path] of parts) g.stroke(path);
    for (const [path, [light, base, shade], deep] of parts) {
      g.save();
      g.clip(path);
      for (const [color, k] of [[rim, 0], [shade, deep * 0.4], [base, deep * 1.4], [light, deep * 2.8]]) {
        g.save();
        g.translate(-k * paint.x, -k * paint.y);
        g.fillStyle = color;
        g.fill(path);
        g.restore();
      }
      g.restore();
    }
  }
  function streak(from, via, to, width, color) {
    for (const [k, c] of [[1, color[0]], [0.68, color[1]], [0.3, '#ffffff']]) {
      const fade = g.createLinearGradient(...from, ...to), a = Math.atan2(to[1] - via[1], to[0] - via[0]);
      fade.addColorStop(0, `${c}00`);
      fade.addColorStop(0.45, c);
      const nx = -Math.sin(a) * width * k, ny = Math.cos(a) * width * k;
      g.fillStyle = fade;
      g.beginPath();
      g.moveTo(...from);
      g.quadraticCurveTo(via[0] + nx * 0.7, via[1] + ny * 0.7, to[0] + nx, to[1] + ny);
      g.lineTo(to[0] - nx, to[1] - ny);
      g.quadraticCurveTo(via[0] - nx * 0.7, via[1] - ny * 0.7, ...from);
      g.fill();
    }
  }

  // The ball flies up to the left, the shuttle up to the right
  streak([940, 960], [640, 850], [330, 400], 118, ['#ff6a00', '#ffb03a']);
  streak([84, 960], [390, 860], [640, 460], 128, ['#1487ff', '#59d0ff']);

  const r = 172, x = 276, y = 352, ball = new Path2D();
  glow(x, y, 300, '#ff9a3d77');
  ball.arc(x, y, r, 0, TAU);
  paint.x = 1; paint.y = 0.75;
  paint('#ffc48c', [[ball, ['#ff7d6c', '#dd2c34', '#7d0d20'], 26]], 26);
  g.save();
  g.clip(ball);
  g.strokeStyle = '#fff3e0';
  for (const [w, dash, off] of [[34, [13, 17], -36], [34, [13, 17], 36], [13, [], 0]]) {
    g.lineWidth = w;
    g.setLineDash(dash);
    g.beginPath(); g.ellipse(x - r * 1.32 + off, y + r * 0.62, r * 1.62, r * 1.9, 0.42, -1.35, 1.1); g.stroke();
  }
  g.setLineDash([]);
  g.restore();

  g.save();
  g.translate(700, 372);
  g.rotate(-0.98);
  g.scale(4.1, 4.1);
  glow(0, 0, 80, '#7fd4ff66');
  const skirt = new Path2D('M12 -16 L-56 -47 C-60 -41 -66 -42 -66 -33 C-74 -31 -72 -23 -70 -17 C-78 -12 -76 -5 -73 0 C-76 5 -78 12 -70 17 C-72 23 -74 31 -66 33 C-66 42 -60 41 -56 47 L12 16 Z');
  const cork = new Path2D('M12 -18 L20 -18 C44 -18 44 18 20 18 L12 18 Z'), band = new Path2D('M4 -18 L15 -19 L15 19 L4 18 Z');
  paint.x = 0.5; paint.y = -1; // the light still comes from the top left of the picture
  paint('#8fd3ff', [[skirt, ['#ffffff', '#e8edff', '#9ba9e2'], 5]], 7);
  g.save();
  g.clip(skirt);
  g.strokeStyle = '#7f8fd2';
  g.lineWidth = 2.4;
  g.beginPath();
  for (const k of [-2, -1, 0, 1, 2]) { g.moveTo(10, k * 5); g.lineTo(-76, k * 17.500); }
  g.moveTo(-14, -34); g.quadraticCurveTo(-21, 0, -14, 34);
  g.moveTo(-38, -42); g.quadraticCurveTo(-47, 0, -38, 42);
  g.stroke();
  g.restore();
  paint('#ffe9a0', [[cork, ['#fff0a0', '#ffd93b', '#c98a00'], 4], [band, ['#5cc4ff', '#1f8ff0', '#0b4aa8'], 3]], 7);
  g.restore();
  return c.toDataURL('image/png');
}

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  const page = await browser.newPage();
  mkdirSync(out, { recursive: true });
  for (const [name, how] of Object.entries(ICONS)) {
    const data = Buffer.from((await page.evaluate(drawIcon, ...how)).split(',')[1], 'base64');
    writeFileSync(new URL(`${name}.png`, out), data);
    console.log(`${name}.png ${Math.round(data.length / 1024)} KB`);
  }
} finally { await browser.close(); }
