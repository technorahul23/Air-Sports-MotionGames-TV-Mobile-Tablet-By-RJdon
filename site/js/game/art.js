// Drawn art for the menus: key art for the sport cards, and icons. Also the small page helpers the menu, the HUD and the phone's remote share.
const TAU = Math.PI * 2, INK = '#060a24';

export function make(tag, name, parent, html) {
  const e = document.createElement(tag);
  if (name) e.className = name;
  if (html) e.innerHTML = html;
  if (parent) parent.append(e);
  return e;
}

// Writes only when the value changed, so it's free to call on every frame.
export function put(e, text) {
  const value = text ?? '';
  if (e.shown === value) return;
  e.shown = value;
  if (e.firstChild) e.firstChild.data = value; // reuses the text, so a shout makes nothing new
  else e.textContent = value;
}

export function hide(e, yes) {
  if (e.hidden !== yes) e.hidden = yes;
}

// One element per id, in order. What's already there is reused, so it keeps the focus.
export function list(parent, things, build, fill) {
  const before = parent.byId || new Map(), now = new Map();
  for (const [id, e] of before) if (!things.some((q) => q.id === id)) e.remove();
  things.forEach((q, i) => {
    const e = before.get(q.id) || build(q);
    fill(e, q);
    if (parent.children[i] !== e) parent.insertBefore(e, parent.children[i] || null);
    now.set(q.id, e);
  });
  parent.byId = now;
}

export const css = (color) => (typeof color === 'number' ? `#${color.toString(16).padStart(6, '0')}` : color);

// Icons, all on a 24 x 24 grid and in the colour of the text around them.
const line = (d, w = 2.4) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const solid = (d) => `<path d="${d}" fill="currentColor"/>`;
const ICONS = {
  hand: solid('M8.2 22c-2-1.5-4-4.6-5.3-7.2-.9-1.9 1.4-3.1 2.7-1.7L7.3 15V5.2a1.4 1.4 0 0 1 2.8 0V10h.5V3.4a1.45 1.45 0 0 1 2.9 0V10h.5V4.4a1.4 1.4 0 0 1 2.8 0V11h.5V7.2a1.35 1.35 0 0 1 2.7 0V15c0 3-1.2 5.3-2.8 7z'),
  play: solid('M6 3.6v16.8c0 1 1.1 1.6 2 1.1l13.2-8.4c.8-.5.8-1.7 0-2.2L8 2.5c-.9-.5-2 .1-2 1.1z'),
  pause: solid('M6 3h4v18H6zM14 3h4v18h-4z'),
  back: line('M10 5l-7 7 7 7M4 12h17', 3),
  home: solid('M12 2.5L1.8 11.5l1.7 1.9L5 12.2V21h5.2v-6h3.6v6H19v-8.8l1.5 1.2 1.7-1.9z'),
  restart: line('M19.5 12a7.5 7.5 0 1 1-2.3-5.4M20 2.5V7.5h-5', 2.8),
  settings: solid('M10.3 1.8h3.4l.6 2.9 1.9.8 2.5-1.6 2.4 2.4-1.6 2.5.8 1.9 2.9.6v3.4l-2.9.6-.8 1.9 1.6 2.5-2.4 2.4-2.5-1.6-1.9.8-.6 2.9h-3.4l-.6-2.9-1.9-.8-2.5 1.6-2.4-2.4 1.6-2.5-.8-1.9-2.9-.6v-3.4l2.9-.6.8-1.9-1.6-2.5 2.4-2.4 2.5 1.6 1.9-.8zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z'),
  learn: line('M12 6.5C10 4.8 6.5 4.3 3 4.8V19c3.5-.5 7 0 9 1.7 2-1.7 5.5-2.2 9-1.7V4.8c-3.5-.5-7 0-9 1.7zM12 6.5V20', 2.2),
  camera: solid('M8.5 4l-1.7 2.5H4A2.5 2.5 0 0 0 1.5 9v8.5A2.5 2.5 0 0 0 4 20h16a2.5 2.5 0 0 0 2.5-2.5V9A2.5 2.5 0 0 0 20 6.5h-2.8L15.5 4zM12 8.3a4.7 4.7 0 1 1 0 9.4 4.7 4.7 0 0 1 0-9.4zM12 10.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'),
  mouse: line('M12 2.5a6 6 0 0 1 6 6v7a6 6 0 0 1-12 0v-7a6 6 0 0 1 6-6zM12 6.5v4', 2.4),
  screen: line('M3 4h18v12.5H3zM8 21h8M12 16.5V21', 2.4),
  phone: line('M7.5 2h9a1.5 1.5 0 0 1 1.5 1.5v17a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20.5v-17A1.5 1.5 0 0 1 7.5 2zM11 18.8h2', 2.2),
  check: line('M4 12.5l5.5 5.5L20 6.5', 3.8),
  flame: solid('M12.5 1.5c.6 3.8 5.8 6.2 5.8 12.3A6.5 6.5 0 0 1 12 21.5a6.5 6.5 0 0 1-6.3-7.2c.2-2.6 1.7-4.3 2.9-6 .3 1.7.9 2.6 1.9 3.3C10.4 8 10.3 4.5 12.5 1.5zM12.2 13c-1.7 1.7-2.3 2.7-2.2 4a2.1 2.1 0 0 0 4.2 0c0-1.3-.9-2.2-2-4z'),
  clock: line('M12 2.8a9.2 9.2 0 1 1 0 18.4 9.2 9.2 0 0 1 0-18.4zM12 7v5.3l3.5 2.2', 2.5),
  crown: solid('M2.5 6.5l5 4.2L12 3.5l4.5 7.2 5-4.2-2 12h-15z'),
  star: solid('M12 1.8l3 6.7 7.3.8-5.4 4.9 1.5 7.2L12 17.8l-6.4 3.6 1.5-7.2L1.7 9.3 9 8.5z'),
  bolt: solid('M13.5 1.5L4 13.5h6l-1.5 9L18.5 10h-6.3z'),
  shuttle: solid('M6.6 12.4L8.6 2.6l3.8.5-3 10.3zM10.4 13.9L15.8 4l3.7 2.8-6.6 8.6zM13.6 16.1l7.2-6.9 1.6 3.5-7.4 5.2zM3.2 19.3a4.2 4.2 0 0 1 2.3-5.4l1.1-.4 5.4 4.2-.2 1.2a4.5 4.5 0 0 1-8.600.4z'),
  ball: solid('M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM7.4 5.2c2.9 4 2.9 9.6 0 13.6l-1-.9c2.4-3.5 2.4-8.3 0-11.8zM16.6 5.2l1 .9c-2.4 3.5-2.4 8.3 0 11.8l-1 .9c-2.9-4-2.9-9.6 0-13.6z'),
  heart: solid('M12 21.3C4.5 15.8 1.8 12 1.8 8.3A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10.2 2.3c0 3.7-2.7 7.5-10.2 13z'),
  warn: solid('M12 1.8L1 21.5h22zM10.8 8.5h2.4l-.4 7h-1.6zM12 16.8a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z'),
  person: solid('M12 1.8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM5.5 12.5C7 11.4 9.3 11 12 11s5 .4 6.5 1.5V22h-3v-6h-7v6h-3z'),
};
// The icon for a button: the one it asks for, or the one its id suggests
const USUAL = { start: 'play', resume: 'play', rematch: 'restart', again: 'restart', retry: 'restart', keys: 'mouse', check: 'screen', stoptest: 'pause', save: 'star' };
export const iconOf = (q) => icon(q.art) || icon(USUAL[q.id] || q.id);
export const icon = (name) => (ICONS[name] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` : '');

// Key art: strong poses with cartoon shading. Every shape is filled three times, each time moved a little towards the light,
// which leaves a coloured rim and a shadow on the far side.

// A limb: two circles joined by curved sides. A cut limb ends flat, like a sleeve.
function limb([x1, y1], r1, [x2, y2], r2, swell = 0, cut = false) {
  const p = new Path2D(), a = Math.atan2(y2 - y1, x2 - x1), nx = Math.sin(a), ny = -Math.cos(a), q = Math.PI / 2;
  const mx = x1 * 0.6 + x2 * 0.4, my = y1 * 0.6 + y2 * 0.4, c = (r1 + r2) / 2 + 2 * swell;
  p.arc(x1, y1, r1, a + q, a - q);
  p.quadraticCurveTo(mx + nx * c, my + ny * c, x2 + nx * r2, y2 + ny * r2);
  if (cut) p.quadraticCurveTo(x2 + Math.cos(a) * r2 * 0.5, y2 + Math.sin(a) * r2 * 0.5, x2 - nx * r2, y2 - ny * r2);
  else p.arc(x2, y2, r2, a - q, a + q);
  p.quadraticCurveTo(mx - nx * c, my - ny * c, x1 - nx * r1, y1 - ny * r1);
  p.closePath();
  return p;
}
// A stripe round a limb, from k1 to k2 of the way along it
function hoop(a, b, k1, k2, r) {
  const p = new Path2D(), d = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = Math.sin(d) * r, ny = -Math.cos(d) * r, bx = Math.cos(d) * r * 0.5, by = Math.sin(d) * r * 0.5;
  const s = at(a, b, k1), e = at(a, b, k2);
  p.moveTo(s[0] + nx, s[1] + ny);
  p.lineTo(e[0] + nx, e[1] + ny);
  p.quadraticCurveTo(e[0] + bx, e[1] + by, e[0] - nx, e[1] - ny);
  p.lineTo(s[0] - nx, s[1] - ny);
  p.quadraticCurveTo(s[0] + bx, s[1] + by, s[0] + nx, s[1] + ny);
  p.closePath();
  return p;
}
const at = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const place = (path, [x, y], angle, size = 1, flip = 1) => { const p = new Path2D(); p.addPath(path, new DOMMatrix().translate(x, y).rotate(angle * 360 / TAU).scale(size, size * flip)); return p; };

// parts: [path, [light, base, shade], depth of the shading]. The dark edge goes round the whole group first, so joints don't show.
function paint(g, rim, parts, edge = 9) {
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = edge;
  for (const [path] of parts) g.stroke(path);
  for (const [path, [light, base, shade], deep = 12] of parts) {
    g.save();
    g.clip(path);
    for (const [color, k] of [[rim, 0], [shade, 5], [base, 5 + deep], [light, 5 + deep * 2.4]]) {
      g.save();
      g.translate(-k, -k * 0.75);
      g.fillStyle = color;
      g.fill(path);
      g.restore();
    }
    g.restore();
  }
}

const SKIN = [['#ffd9b0', '#f3b887', '#c67d52'], ['#d99a66', '#b97443', '#7e4524'], ['#9c6240', '#7a4527', '#4b2615']];
const WHITE = ['#ffffff', '#e3e9ff', '#98a5dc'], DARK = ['#4a58b0', '#28327c', '#141a4c'];

const SHOE = new Path2D('M-22 -26 C-30 -8 -30 8 -24 20 L58 20 C70 20 72 6 60 0 C44 -6 30 -14 20 -28 Z');
const SOLE = new Path2D('M-27 12 L64 12 C72 14 70 27 58 27 L-22 27 C-30 27 -30 14 -27 12 Z');

function shoe(ankle, angle, flip, tones) {
  return [[place(SHOE, ankle, angle, 1, flip), tones, 9], [place(SOLE, ankle, angle, 1, flip), WHITE, 4]];
}

// pose: joints in canvas pixels, [the side on the picture's left, the other side]. look: colours.
function arm(g, pose, look, i) {
  const s = pose.shoulder[i], e = pose.elbow[i], w = pose.wrist[i], k = pose.size?.[i] ?? 1;
  const reach = Math.atan2(w[1] - e[1], w[0] - e[0]), hand = [w[0] + Math.cos(reach) * 17 * k, w[1] + Math.sin(reach) * 17 * k];
  const glove = look.gloves || look.skin;
  paint(g, look.rim, [
    [limb(s, 30, e, 23, 3), look.skin], [limb(e, 24, w, 15 * k, 5), look.skin],
    [limb(w, 17 * k, hand, 21 * k), glove, 8],
  ]);
  if (look.band) paint(g, look.rim, [[hoop(e, w, 0.7, 0.93, 20 * k), look.band, 7]], 6);
  paint(g, look.rim, [[limb(s, 42, at(s, e, 0.62), 38, 0, true), look.shirt, 13]]);
  paint(g, look.rim, [[hoop(s, e, 0.52, 0.63, 38.5), look.trim, 8]], 0);
}

function leg(g, pose, look, i) {
  const h = pose.hip[i], k = pose.knee[i], a = pose.ankle[i];
  if (look.pads) {
    paint(g, look.rim, [[limb(h, 52, k, 38, 5), look.shorts, 16], [limb(k, 38, a, 27, 3), look.shorts, 12]]);
    paint(g, look.rim, shoe(a, pose.foot[i][0], pose.foot[i][1], look.shoe));
    paint(g, look.rim, [[limb(at(k, a, -0.14), 43, at(k, a, 0.86), 33, 3), WHITE, 13]]);
    paint(g, look.rim, [0.16, 0.4, 0.64].map((q) => [hoop(k, a, q, q + 0.09, 42 - q * 9), look.trim, 6]), 0);
    return;
  }
  paint(g, look.rim, [[limb(h, 46, k, 32, 4), look.skin, 14], [limb(k, 31, a, 17, 9), look.skin, 12]]);
  paint(g, look.rim, [[limb(a, 20, at(a, k, 0.42), 27, 0, true), WHITE, 9]], 6);
  paint(g, look.rim, [[hoop(k, a, 0.6, 0.68, 26), look.trim, 5]], 0);
  paint(g, look.rim, shoe(a, pose.foot[i][0], pose.foot[i][1], look.shoe));
  paint(g, look.rim, [[limb(h, 57, at(h, k, 0.66), 53, 0, true), look.shorts, 18]]);
  paint(g, look.rim, [[hoop(h, k, 0.56, 0.665, 53.5), look.trim, 9]], 0);
}

function torso(g, pose, look) {
  const [a, b] = pose.shoulder, [c, d] = pose.hip, n = pose.neck;
  const p = new Path2D(), wide = 38, hipWide = 42;
  const lean = Math.atan2((c[1] + d[1] - a[1] - b[1]) / 2, (c[0] + d[0] - a[0] - b[0]) / 2) - Math.PI / 2; // which way down is
  const side = (q, x, y) => [q[0] + x * Math.cos(lean) - y * Math.sin(lean), q[1] + x * Math.sin(lean) + y * Math.cos(lean)];
  p.moveTo(...side(n, -26, -4));
  p.quadraticCurveTo(...side(a, -4, -wide - 6), ...side(a, -wide, 0));
  p.bezierCurveTo(...side(a, -wide + 8, 70), ...side(c, -hipWide + 14, -80), ...side(c, -hipWide, 26));
  p.quadraticCurveTo(...at(side(c, 0, 62), side(d, 0, 62), 0.5), ...side(d, hipWide, 26));
  p.bezierCurveTo(...side(d, hipWide - 14, -80), ...side(b, wide - 8, 70), ...side(b, wide, 0));
  p.quadraticCurveTo(...side(b, 4, -wide - 6), ...side(n, 26, -4));
  p.closePath();
  paint(g, look.rim, [[p, look.shirt, 24]]);
  g.save();
  g.clip(p);
  const m = at(a, b, 0.5), low = at(c, d, 0.5);
  g.translate(...at(m, low, 0.42));
  g.rotate(lean);
  g.transform(1, 0, -0.18, 1, 0, 0);
  g.fillStyle = look.trim[1]; // a bold stripe across the chest, and the number
  g.fillRect(-200, 34, 400, 22);
  g.fillStyle = look.mark || '#fff';
  g.globalAlpha = 0.95;
  g.font = '900 92px system-ui, Roboto, sans-serif';
  g.textAlign = 'center';
  g.fillText(look.number, 0, 14);
  g.restore();
  // Neck and collar
  paint(g, look.rim, [[limb(side(n, 0, 8), 25, side(n, 0, -40), 23), look.skin, 14]], 8);
  g.lineWidth = 11;
  g.lineCap = 'round';
  g.strokeStyle = look.trim[1];
  const v = new Path2D();
  v.moveTo(...side(n, -29, -6));
  v.quadraticCurveTo(...side(n, 0, 34), ...side(n, 29, -6));
  g.stroke(v);
}

const FACE = new Path2D('M-52 -20 C-54 -66 54 -66 52 -20 C52 20 42 44 20 60 C8 68 -8 68 -20 60 C-42 44 -52 20 -52 -20 Z');
const HAIR = {
  short: 'M-60 -6 C-72 -70 -30 -94 8 -88 C50 -86 72 -52 60 -4 L52 -12 C52 -34 40 -44 22 -44 C-4 -40 -30 -38 -46 -40 C-52 -30 -50 -18 -52 -10 Z',
  spiky: 'M-60 -4 L-74 -38 L-56 -44 L-66 -78 L-34 -72 L-28 -104 L0 -80 L24 -106 L34 -74 L66 -80 L58 -46 L76 -34 L60 -2 L52 -12 C52 -30 42 -38 24 -40 C0 -34 -28 -34 -44 -38 C-52 -28 -50 -18 -52 -8 Z',
  tied: 'M-60 6 C-74 -66 -30 -92 6 -88 C50 -86 72 -52 60 6 L52 -10 C46 -36 26 -46 4 -48 C-18 -44 -44 -34 -52 -8 Z',
};
const TAIL = 'M44 -58 C92 -92 142 -62 150 -4 C154 34 134 62 112 74 C124 34 112 4 86 -14 C70 -26 52 -32 44 -58 Z';

// turn: which way the face looks, -1 to 1. mood: 'shout' or 'smile'.
function head(g, pose, look) {
  const { at: spot, tilt = 0, turn = 0, mood = 'smile' } = pose.head, t = turn * 15;
  const put = (d) => place(d instanceof Path2D ? d : new Path2D(d), spot, tilt, 1.12);
  if (look.hair === 'tied') paint(g, look.rim, [[put(TAIL), look.locks, 14]]);
  paint(g, look.rim, [[limb([spot[0] - 56, spot[1] + 6], 14, [spot[0] - 56, spot[1] + 14], 11), look.skin, 6], [limb([spot[0] + 56, spot[1] + 6], 14, [spot[0] + 56, spot[1] + 14], 11), look.skin, 6]].slice(turn > 0.4 ? 0 : 0, turn > 0.4 ? 1 : 2));
  paint(g, look.rim, [[put(FACE), look.skin, 17]]);
  g.save();
  g.translate(...spot);
  g.rotate(tilt);
  g.scale(1.12, 1.12);
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = s * 21 + t, k = 1 - 0.18 * s * turn;
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(x, -6, 11.5 * k, 12, 0, 0, TAU); g.fill();
    g.fillStyle = look.eyes || '#2a1a10';
    g.beginPath(); g.ellipse(x + turn * 4, -5, 7 * k, 9, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x + turn * 4 - 2.5, -9, 2.6, 0, TAU); g.fill();
    g.strokeStyle = look.locks[2]; // brows, angled in for determination
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(x - s * 11, -20); g.lineTo(x + s * 13, -27); g.stroke();
  }
  g.strokeStyle = look.skin[2];
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(t * 1.3 + 3, 4); g.quadraticCurveTo(t * 1.5 + 9 * Math.sign(turn || 1), 17, t * 1.3 - 2, 18); g.stroke();
  const y = mood === 'shout' ? 28 : 30, deep = mood === 'shout' ? 26 : 17; // the mouth
  g.beginPath(); g.moveTo(t - 21, y); g.quadraticCurveTo(t, y + 4, t + 21, y); g.quadraticCurveTo(t + 16, y + deep, t, y + deep); g.quadraticCurveTo(t - 16, y + deep, t - 21, y); g.closePath();
  g.fillStyle = '#5a1020'; g.fill();
  g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(t - 22, y - 4, 44, 11); g.fillStyle = '#ff6d78'; g.beginPath(); g.ellipse(t, y + deep, 11, 7, 0, 0, TAU); g.fill(); g.restore();
  g.restore();
  if (look.hair !== 'helmet') paint(g, look.rim, [[put(HAIR[look.hair]), look.locks, 14]]);
  if (look.headband) {
    const b = new Path2D('M-55 -34 C-30 -50 30 -50 55 -34 L54 -16 C28 -32 -28 -32 -54 -16 Z');
    paint(g, look.rim, [[put(b), look.headband, 7]], 5);
  }
  if (look.hair === 'helmet') helmet(g, put, look);
}

function helmet(g, put, look) {
  paint(g, look.rim, [[put('M-64 4 C-80 -96 80 -96 64 4 L52 6 C52 -20 44 -30 30 -32 L-30 -32 C-46 -30 -52 -18 -52 8 Z'), look.shirt, 18]]);
  paint(g, look.rim, [[put('M-62 -36 C-30 -54 34 -54 62 -36 L76 -20 C40 -34 -40 -34 -74 -18 Z'), look.shirt, 8]], 6);
  g.strokeStyle = '#dfe6ff'; // the grille
  g.lineWidth = 5;
  for (const d of ['M-54 14 C-30 30 30 30 54 14', 'M-52 32 C-30 48 30 48 52 32', 'M-42 50 C-20 66 20 66 42 50', 'M-56 2 C-54 40 -44 56 -30 62', 'M56 2 C54 40 44 56 30 62']) {
    g.stroke(put(d));
  }
}

const glow = (g, x, y, r, color) => {
  const c = g.createRadialGradient(x, y, 0, x, y, r);
  c.addColorStop(0, color);
  c.addColorStop(1, `${color.slice(0, 7)}00`);
  g.fillStyle = c;
  g.fillRect(x - r, y - r, r * 2, r * 2);
};

// A streak that starts wide and hot at the ball and thins out behind it
function streak(g, from, via, to, width, color) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [k, c] of [[1, color], [0.45, '#ffffff']]) {
    const fade = g.createLinearGradient(...from, ...to);
    fade.addColorStop(0, `${c}00`);
    fade.addColorStop(1, c);
    const a = Math.atan2(to[1] - via[1], to[0] - via[0]), nx = -Math.sin(a) * width * k, ny = Math.cos(a) * width * k;
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(...from);
    g.quadraticCurveTo(via[0] + nx * 0.6, via[1] + ny * 0.6, to[0] + nx, to[1] + ny);
    g.lineTo(to[0] - nx, to[1] - ny);
    g.quadraticCurveTo(via[0] - nx * 0.6, via[1] - ny * 0.6, ...from);
    g.fill();
  }
  g.restore();
}

function racket(g, hand, angle, size, color) {
  g.save();
  g.translate(...hand);
  g.rotate(angle);
  g.scale(size, size);
  g.lineCap = 'round';
  for (const [w, c] of [[17, INK], [11, '#2b3687'], [4, '#7f90ee']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(-24, 0); g.lineTo(34, 0); g.stroke(); } // grip
  for (const [w, c] of [[11, INK], [6, '#eef2ff']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(34, 0); g.lineTo(134, 0); g.stroke(); } // shaft
  g.save();
  g.beginPath(); g.ellipse(202, 0, 72, 55, 0, 0, TAU); g.clip();
  g.fillStyle = '#ffffff20'; g.fillRect(120, -60, 160, 120);
  g.strokeStyle = '#ffffffb0'; g.lineWidth = 1.8;
  g.beginPath();
  for (let i = -6; i <= 6; i++) { g.moveTo(202 + i * 12, -60); g.lineTo(202 + i * 12, 60); g.moveTo(120, i * 11); g.lineTo(284, i * 11); }
  g.stroke();
  g.restore();
  g.shadowColor = color; g.shadowBlur = 34;
  for (const [w, c] of [[17, color], [17, color], [9, '#ffffff']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.ellipse(202, 0, 72, 55, 0, 0, TAU); g.stroke(); g.shadowBlur = 0; }
  g.restore();
}

function shuttle(g, [x, y], angle, size) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  const skirt = new Path2D('M10 -17 L-62 -46 C-74 -30 -74 30 -62 46 L10 17 Z');
  paint(g, '#8fd3ff', [[skirt, WHITE, 8]], 10);
  g.save();
  g.clip(skirt);
  g.strokeStyle = '#7685c6'; g.lineWidth = 3;
  g.beginPath();
  for (const k of [-2, -1, 0, 1, 2]) { g.moveTo(10, k * 5); g.lineTo(-72, k * 19); }
  g.moveTo(-22, -40); g.quadraticCurveTo(-30, 0, -22, 40);
  g.moveTo(-42, -44); g.quadraticCurveTo(-51, 0, -42, 44);
  g.stroke();
  g.restore();
  paint(g, '#8fd3ff', [[limb([12, 0], 19, [24, 0], 18), WHITE, 7], [limb([4, 0], 18, [9, 0], 19), ['#ff6d78', '#e6324a', '#8e1030'], 5]], 8);
  g.restore();
}

function ball(g, [x, y], r) {
  const p = new Path2D();
  p.arc(x, y, r, 0, TAU);
  paint(g, '#ffc48c', [[p, ['#ff7a6b', '#d92b32', '#7d0d20'], r * 0.35]], 9);
  g.save();
  g.clip(p);
  g.strokeStyle = '#fff3e0';
  for (const [w, dash] of [[r * 0.36, [r * 0.07, r * 0.1]], [r * 0.1, []]]) { // stitches, then the seam
    g.lineWidth = w;
    g.setLineDash(dash);
    g.beginPath(); g.ellipse(x - r * 1.5, y - r * 0.5, r * 1.7, r * 1.9, 0.25, -1, 1.2); g.stroke();
  }
  g.restore();
}

function bat(g, hand, angle, size) {
  g.save();
  g.translate(...hand);
  g.rotate(angle);
  g.scale(size, size);
  paint(g, '#8fd3ff', [[limb([-40, 0], 11, [60, 0], 11), ['#ff5d6c', '#c81f3c', '#6e0c22'], 6]], 9);
  const blade = new Path2D('M52 -13 C64 -30 74 -33 88 -33 L300 -36 C316 -34 320 -20 320 0 C320 20 316 34 300 36 L88 33 C74 33 64 30 52 13 Z');
  paint(g, '#fff6da', [[blade, ['#ffe9b8', '#edc47e', '#a87335'], 14]], 10);
  g.save();
  g.clip(blade);
  g.fillStyle = '#ff8a1f'; g.transform(1, 0, -0.4, 1, 0, 0); g.fillRect(140, -40, 74, 80);
  g.fillStyle = '#fff'; g.fillRect(222, -40, 14, 80);
  g.restore();
  g.restore();
}

function stumps(g, x, y, h) {
  for (const i of [0, 1, 2]) paint(g, '#fff6da', [[limb([x + i * 34, y - h], 10, [x + i * 34 - 4, y], 10), ['#ffeec4', '#f0c86a', '#a87335'], 7]], 9);
  // the bails fly off
  paint(g, '#fff6da', [[limb([x - 26, y - h - 48], 8, [x + 14, y - h - 74], 7), ['#ffeec4', '#f0c86a', '#a87335'], 4], [limb([x + 62, y - h - 66], 8, [x + 100, y - h - 46], 7), ['#ffeec4', '#f0c86a', '#a87335'], 4]], 8);
}

const BLUE = ['#5cc4ff', '#1f8ff0', '#0b4aa8'], ORANGE = ['#ffb35c', '#ff7f14', '#b34700'], VIOLET = ['#c48cff', '#8a46e8', '#4a1c96'], YELLOW = ['#fff3a8', '#ffd93b', '#c98a00'];

const DRAW = {
  badminton(g) {
    const look = { skin: SKIN[0], shirt: BLUE, trim: YELLOW, shorts: DARK, shoe: YELLOW, band: WHITE, hair: 'spiky', locks: ['#8a5426', '#5e3414', '#371b08'], headband: YELLOW, number: '1', rim: '#7fe0ff' };
    const pose = {
      head: { at: [388, 356], tilt: 0.1, turn: 0.55, mood: 'shout' }, neck: [380, 446],
      shoulder: [[300, 474], [460, 490]], elbow: [[204, 392], [568, 432]], wrist: [[186, 262], [652, 336]],
      hip: [[342, 644], [416, 648]], knee: [[226, 722], [536, 700]], ankle: [[262, 860], [636, 802]], foot: [[0.9, 1], [1.05, 1]],
    };
    g.translate(14, 42);
    glow(g, 250, 90, 260, '#7fe0ff66');
    streak(g, [232, 40], [470, 60], [622, 176], 30, '#2aa8ff');
    arm(g, pose, look, 1);
    leg(g, pose, look, 1);
    leg(g, pose, look, 0);
    torso(g, pose, look);
    head(g, pose, look);
    racket(g, [186, 246], -1.16, 0.98, '#2aa8ff');
    arm(g, pose, look, 0);
    shuttle(g, [630, 180], 0.72, 0.95);
  },
  cricket(g) {
    const look = { skin: SKIN[1], shirt: ORANGE, trim: ['#6fb6ff', '#1c4fc0', '#0e2a78'], shorts: WHITE, shoe: ORANGE, gloves: WHITE, pads: true, hair: 'helmet', locks: ['#3a241a', '#22130c', '#120804'], number: '7', rim: '#ffd9a0' };
    const pose = {
      head: { at: [330, 330], tilt: -0.08, turn: -0.5, mood: 'smile' }, neck: [342, 424],
      shoulder: [[262, 458], [430, 452]], elbow: [[372, 458], [560, 372]], wrist: [[478, 330], [520, 260]],
      hip: [[312, 632], [396, 634]], knee: [[200, 720], [488, 756]], ankle: [[180, 872], [566, 890]], foot: [[Math.PI - 0.05, -1], [0.12, 1]],
    };
    glow(g, 160, 170, 250, '#ffd9a066');
    stumps(g, 600, 850, 190);
    streak(g, [420, 560], [180, 420], [118, 190], 38, '#ff8a1f');
    ball(g, [116, 170], 52);
    leg(g, pose, look, 1);
    bat(g, [492, 292], -0.86, 0.9);
    arm(g, pose, look, 1);
    leg(g, pose, look, 0);
    torso(g, pose, look);
    head(g, pose, look);
    arm(g, pose, look, 0);
  },
  workout(g) {
    const look = { skin: SKIN[2], shirt: VIOLET, trim: ['#8dffd0', '#35e09a', '#128a5a'], shorts: DARK, shoe: ['#8dffd0', '#35e09a', '#128a5a'], band: ['#8dffd0', '#35e09a', '#128a5a'], hair: 'tied', locks: ['#4a2f3a', '#2a1820', '#140a10'], headband: ['#8dffd0', '#35e09a', '#128a5a'], number: '15', rim: '#ff9df0' };
    const pose = {
      head: { at: [348, 268], tilt: -0.06, turn: -0.3, mood: 'smile' }, neck: [352, 358],
      shoulder: [[276, 388], [430, 388]], elbow: [[168, 474], [544, 462]], wrist: [[196, 346], [528, 590]],
      hip: [[316, 566], [392, 568]], knee: [[216, 602], [424, 722]], ankle: [[256, 756], [446, 878]], foot: [[1.1, 1], [0.2, 1]],
    };
    // A heartbeat line and rings of motion behind
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const [w, c] of [[34, '#ff6ad522'], [16, '#ff6ad577'], [7, '#ffffff']]) {
      g.lineWidth = w; g.strokeStyle = c;
      g.beginPath();
      [[20, 520], [110, 520], [140, 470], [176, 610], [560, 610], [590, 380], [634, 660], [664, 520], [710, 520]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
    arm(g, pose, look, 1);
    leg(g, pose, look, 1);
    torso(g, pose, look);
    leg(g, pose, look, 0);
    head(g, pose, look);
    arm(g, pose, look, 0);
  },
  learn(g) {
    glow(g, 380, 380, 360, '#ffe45c55');
    racket(g, [150, 830], -1.02, 2.2, '#ffd93b');
    const arrow = new Path2D(); // the way the hand goes
    arrow.arc(230, 560, 420, -0.5, 0.5);
    arrow.lineTo(648, 806);
    arrow.lineTo(494, 902);
    arrow.lineTo(470, 716);
    arrow.lineTo(530, 730);
    arrow.arc(230, 560, 345, 0.52, -0.5, true);
    arrow.closePath();
    paint(g, '#fff6da', [[arrow, YELLOW, 14]], 16);
    shuttle(g, [560, 180], 0.9, 1.9);
  },
};

// A picture for a card, 720 x 940, on a see-through background. Drawn once.
export function art(name) {
  const c = make('canvas');
  c.width = 720;
  c.height = 940;
  DRAW[name](c.getContext('2d'));
  return c;
}
export const hasArt = (name) => name in DRAW;
