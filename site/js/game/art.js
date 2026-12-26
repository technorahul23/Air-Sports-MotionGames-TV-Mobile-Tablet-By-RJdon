// Drawn art for the menus: flat figures for the sport cards, and icons. Also the small page helpers the menu, the HUD and the phone's remote share.
const TAU = Math.PI * 2;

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

// The figures on the sport cards: flat shapes of grown-up players, on a see-through background. No outlines, no faces, no shine.
// Where two parts overlap, a thin gap is cut round the one in front, as on the signs of a big sports event.
const SHIRT = '#f3f6fa', SKIN = '#c3ccd8', NIGHT = '#101928', KIT = '#e8b931', QUIET = 'rgba(255, 255, 255, .09)', GAP = 6;

// A limb: two circles joined by curved sides. A cut limb ends flat, like a sleeve.
function limb([x1, y1], r1, [x2, y2], r2, swell = 0, cut = false) {
  const p = new Path2D(), a = Math.atan2(y2 - y1, x2 - x1), nx = Math.sin(a), ny = -Math.cos(a), q = Math.PI / 2;
  const mx = x1 * 0.62 + x2 * 0.38, my = y1 * 0.62 + y2 * 0.38, c = (r1 + r2) / 2 + 2 * swell;
  p.arc(x1, y1, r1, a + q, a - q);
  p.quadraticCurveTo(mx + nx * c, my + ny * c, x2 + nx * r2, y2 + ny * r2);
  if (!cut) p.arc(x2, y2, r2, a - q, a + q);
  else p.lineTo(x2 - nx * r2, y2 - ny * r2);
  p.quadraticCurveTo(mx - nx * c, my - ny * c, x1 - nx * r1, y1 - ny * r1);
  p.closePath();
  return p;
}
const at = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const place = (path, [x, y], angle, size = 1, flip = 1) => { const p = new Path2D(); p.addPath(path, new DOMMatrix().translate(x, y).rotate(angle * 360 / TAU).scale(size, size * flip)); return p; };

// Everything in one group is filled together; the gap goes round the whole group
function part(g, paths, color = SHIRT, gap = GAP) {
  g.lineJoin = 'round';
  g.lineWidth = gap * 2;
  g.globalCompositeOperation = 'destination-out';
  for (const p of paths) g.stroke(p);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = color;
  for (const p of paths) g.fill(p);
}
function behind(g, draw) { g.globalCompositeOperation = 'destination-over'; draw(); g.globalCompositeOperation = 'source-over'; }

const SHOE = new Path2D('M-17 -15 C-24 -4 -26 12 -22 21 L66 21 C74 21 74 9 64 5 C46 -1 30 -8 17 -19 Z');
const FACE = new Path2D('M-32 -10 C-32 -56 34 -58 35 -12 C39 3 36 10 34 20 C31 41 16 51 3 49 C-18 46 -32 20 -32 -10 Z'); // looks to the right
const HAIR = new Path2D('M-31 30 C-48 -10 -40 -62 4 -62 C34 -62 44 -42 39 -24 C26 -30 8 -28 2 -18 C-2 -8 -4 2 -12 6 C-16 14 -20 26 -31 30 Z');

// A bare arm with a sleeve, and a leg in shorts or in long trousers
function arm(g, s, e, w, h) {
  part(g, [limb(s, 23, e, 18, 2), limb(e, 18, w, 12, 4), limb(w, 13, h, 13)], SKIN);
  part(g, [limb(s, 29, at(s, e, 0.56), 26, 0, true)], SHIRT, 5);
}
function leg(g, h, k, a, foot, flip = 1, long = false) {
  part(g, [limb(h, long ? 44 : 38, k, long ? 32 : 27, 3), limb(k, long ? 32 : 27, a, long ? 24 : 15, long ? 0 : 7)], long ? SHIRT : SKIN);
  part(g, [place(SHOE, a, foot, 1, flip)], KIT, 5);
  if (!long) part(g, [limb(h, 45, at(h, k, 0.66), 38, 0, true)], NIGHT, 5);
}
function head(g, neck, spot, tilt, hair = true) {
  part(g, [limb(neck, 21, at(neck, spot, 0.7), 19), place(FACE, spot, tilt)], SKIN);
  if (hair) part(g, [place(HAIR, spot, tilt)], NIGHT, 0);
}
// The shirt, from the neck to the hips
function trunk(neck, [a, b], [c, d]) {
  const p = new Path2D(), lean = Math.atan2(c[1] + d[1] - a[1] - b[1], c[0] + d[0] - a[0] - b[0]) - Math.PI / 2;
  const off = (q, x, y) => [q[0] + x * Math.cos(lean) - y * Math.sin(lean), q[1] + x * Math.sin(lean) + y * Math.cos(lean)];
  p.moveTo(...off(neck, -14, 0));
  p.quadraticCurveTo(...off(a, -6, -28), ...off(a, -27, 4));
  p.bezierCurveTo(...off(a, -14, 90), ...off(c, -22, -90), ...off(c, -40, 6));
  p.quadraticCurveTo(...at(off(c, 0, 52), off(d, 0, 52), 0.5), ...off(d, 40, 6));
  p.bezierCurveTo(...off(d, 22, -90), ...off(b, 14, 90), ...off(b, 27, 4));
  p.quadraticCurveTo(...off(b, 6, -28), ...off(neck, 14, 0));
  p.closePath();
  return p;
}

// A racket from the hand outwards: grip, shaft, frame and strings
function racket(g, hand, angle, size, color = KIT) {
  g.save();
  g.translate(...hand);
  g.rotate(angle);
  g.scale(size, size);
  const frame = new Path2D();
  frame.ellipse(222, 0, 66, 50, 0, 0, TAU);
  part(g, [limb([-22, 0], 8, [44, 0], 8), limb([40, 0], 4, [160, 0], 4), frame], color);
  g.globalCompositeOperation = 'destination-out'; // cut the strings out of the frame
  g.beginPath(); g.ellipse(222, 0, 57, 41, 0, 0, TAU); g.fill();
  g.globalCompositeOperation = 'source-over';
  g.save();
  g.beginPath(); g.ellipse(222, 0, 57, 41, 0, 0, TAU); g.clip();
  g.strokeStyle = color; g.globalAlpha = 0.6; g.lineWidth = 2.4;
  g.beginPath();
  for (let i = -5; i <= 5; i++) { g.moveTo(222 + i * 12, -50); g.lineTo(222 + i * 12, 50); g.moveTo(160, i * 11); g.lineTo(284, i * 11); }
  g.stroke();
  g.restore();
  g.restore();
}

function shuttle(g, spot, angle, size, color = SHIRT) {
  g.save();
  g.translate(...spot);
  g.rotate(angle);
  g.scale(size, size);
  part(g, [new Path2D('M6 -14 L-58 -40 L-50 -20 L-64 -13 L-55 0 L-64 13 L-50 20 L-58 40 L6 14 Z')], color, 4);
  const cork = new Path2D('M11 -14 L20 -14 A14 14 0 0 1 20 14 L11 14 Z');
  g.fillStyle = color;
  g.fill(cork);
  g.restore();
}

// Where something came from: a tail that widens towards it
function tail(g, from, bend, to, width, color) {
  const a = Math.atan2(to[1] - bend[1], to[0] - bend[0]), nx = -Math.sin(a) * width, ny = Math.cos(a) * width;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(...from);
  g.quadraticCurveTo(...bend, to[0] + nx, to[1] + ny);
  g.lineTo(to[0] - nx, to[1] - ny);
  g.quadraticCurveTo(...bend, ...from);
  g.fill();
}
function disc(g, x, y, r) { g.fillStyle = QUIET; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }

const DRAW = {
  // In the air, racket back, the other hand pointing at the shuttle
  badminton(g) {
    g.save();
    g.translate(62, 34);
    const S = [[298, 292], [364, 300]], H = [[352, 486], [392, 488]];
    leg(g, H[0], [262, 604], [132, 660], 1.9);
    arm(g, S[0], [192, 240], [206, 136], [213, 110]);
    racket(g, [213, 106], -2.7, 0.8);
    part(g, [trunk([330, 266], S, H)]);
    leg(g, H[1], [488, 572], [452, 706], 0.5);
    head(g, [332, 268], [352, 194], -0.32);
    arm(g, S[1], [458, 228], [542, 152], [562, 132]);
    g.restore();
    shuttle(g, [708, 118], 2.55, 1.05);
    behind(g, () => { tail(g, [800, 40], [772, 70], [742, 94], 16, 'rgba(255, 255, 255, .3)'); disc(g, 400, 400, 350); });
  },
  // A pull shot: feet wide, bat through the ball
  cricket(g) {
    g.save();
    g.translate(-8, 0);
    const S = [[264, 300], [354, 296]], H = [[288, 486], [342, 486]], hands = [512, 306];
    const pads = (k, a) => part(g, [limb(at(k, a, -0.12), 35, at(k, a, 0.86), 26, 2)]);
    part(g, [0, 1, 2].map((i) => limb([44 + i * 32, 560], 6, [44 + i * 32, 770], 6)), KIT);
    leg(g, H[0], [210, 612], [176, 750], Math.PI, -1, true);
    pads([210, 612], [176, 750]);
    leg(g, H[1], [430, 602], [470, 750], 0, 1, true);
    pads([430, 602], [470, 750]);
    part(g, [trunk([310, 264], S, H)]);
    head(g, [312, 268], [328, 194], 0.06, false);
    part(g, [new Path2D('M282 206 C268 122 378 116 384 184 L414 190 C420 198 414 205 406 205 L338 202 L332 236 L300 238 C290 226 285 218 282 206 Z')], KIT, 5); // the helmet
    const blade = new Path2D('M60 -9 C68 -24 78 -27 92 -27 L300 -29 C312 -28 316 -16 316 0 C316 16 312 28 300 29 L92 27 C78 27 68 24 60 9 Z');
    part(g, [place(limb([-26, 0], 9, [70, 0], 9), hands, -0.62), place(blade, hands, -0.62)], KIT);
    arm(g, S[0], [378, 372], [480, 328], [496, 317]);
    arm(g, S[1], [448, 352], [510, 306], [524, 296]);
    part(g, [limb([484, 326], 17, [500, 314], 17), limb([512, 304], 17, [530, 292], 17)], SHIRT, 4); // gloves
    const ball = new Path2D();
    ball.arc(706, 356, 27, 0, TAU);
    part(g, [ball], '#d8433c');
    g.restore();
    behind(g, () => { tail(g, [800, 470], [760, 410], [714, 366], 24, 'rgba(255, 255, 255, .3)'); disc(g, 400, 400, 350); });
  },
  // A knee lift inside the ring of a timer
  workout(g) {
    const S = [[366, 284], [420, 286]], H = [[368, 480], [402, 482]];
    arm(g, S[1], [504, 372], [566, 280], [576, 254]);
    leg(g, H[0], [356, 626], [318, 744], 0.02);
    part(g, [trunk([394, 252], S, H)]);
    leg(g, H[1], [552, 448], [548, 592], 0.12);
    head(g, [398, 256], [412, 180], 0.02);
    arm(g, S[0], [266, 366], [330, 452], [350, 470]);
    behind(g, () => {
      g.lineWidth = 24;
      g.strokeStyle = KIT; g.beginPath(); g.arc(400, 400, 338, -Math.PI / 2, 0.9); g.stroke();
      disc(g, 400, 400, 350);
    });
  },
  // The way the hand goes, from high to low
  learn(g) {
    racket(g, [150, 730], -1.05, 2.1);
    const way = new Path2D();
    way.arc(250, 470, 400, -0.62, 0.36);
    way.lineTo(690, 634); way.lineTo(560, 736); way.lineTo(498, 562); way.lineTo(560, 584);
    way.arc(250, 470, 330, 0.36, -0.62, true);
    way.closePath();
    part(g, [way]);
    shuttle(g, [592, 128], 2.6, 1.5);
    behind(g, () => disc(g, 400, 400, 350));
  },
};

// A picture for a card, 800 x 800, on a see-through background. Drawn once.
export function art(name) {
  const c = make('canvas');
  c.width = c.height = 800;
  DRAW[name](c.getContext('2d'));
  return c;
}
export const hasArt = (name) => name in DRAW;
