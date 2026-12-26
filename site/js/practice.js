// Draws the tracking view: players, calibration, shot names and the shot test. Used by the TV and the phone.
import { BONES } from './body.js';
import { lesson, pathOf, stand } from './lesson.js';

const TEAM = ['#2aa8ff', '#ff8a1f'];
const COLORS = [['#2aa8ff', '#1a5fb4', '#c4e6ff'], ['#ff8a1f', '#b3540a', '#ffdcb8']]; // shirt, shorts, arms and face
const GOOD = '#35e09a', BAD = '#ff5d6c', WARM = '#ffd76a', FONT = 'system-ui, Roboto, sans-serif';

function write(g, text, x, y, size, color, width, align = 'center', lines = 1) {
  g.font = `900 ${size}px ${FONT}`;
  const fit = Math.min(1, width / g.measureText(text).width);
  if (lines > 1 && fit < 0.8) { // too long for one line: split after the first sentence, or near the middle
    const spaces = [...text].flatMap((c, i) => (c === ' ' ? [i] : [])), end = text.indexOf('. ') + 1;
    const cut = end > text.length / 4 ? end : spaces.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
    if (cut) {
      write(g, text.slice(0, cut), x, y - size * 1.1, size, color, width, align);
      write(g, text.slice(cut + 1), x, y, size, color, width, align);
      return;
    }
  }
  if (fit < 1) g.font = `900 ${size * fit}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * fit * 0.2;
  g.strokeStyle = '#050822';
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

// The outline to stand in. One stroke, so overlapping limbs don't show.
function outline(g, x, y, s, color, alpha) {
  const line = (...p) => { g.moveTo(x + p[0] * s, y + p[1] * s); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i] * s, y + p[i + 1] * s); };
  g.globalAlpha = alpha;
  g.strokeStyle = g.fillStyle = color;
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = s * 0.34;
  g.beginPath();
  line(-0.3, 0.1, 0.3, 0.1, 0.18, 0.95, -0.18, 0.95, -0.3, 0.1);
  line(-0.32, 0.12, -0.62, 0.55, -0.55, 1);
  line(0.32, 0.12, 0.62, 0.55, 0.55, 1);
  line(-0.18, 1, -0.26, 1.8, -0.26, 2.5);
  line(0.18, 1, 0.26, 1.8, 0.26, 2.5);
  line(0, -0.42, 0, -0.44);
  g.stroke();
  g.globalAlpha = 1;
}

function player(g, points, at, team, hand, swinging) {
  const p = points.map(at), torso = Math.hypot((p[1][0] + p[2][0] - p[7][0] - p[8][0]) / 2, (p[1][1] + p[2][1] - p[7][1] - p[8][1]) / 2);
  g.lineCap = g.lineJoin = 'round';
  const wrist = hand === 'left' ? 5 : 6, elbow = wrist - 2;
  const free = wrist === 5 ? 6 : 5;
  const [shirt, shorts, skin] = COLORS[team];
  // Each layer gets a dark edge, so an arm still shows in front of the body.
  const layer = (bones, width, color, extraShape) => {
    for (const [extra, paint] of [[torso * 0.09, '#050822'], [0, color]]) {
      g.strokeStyle = g.fillStyle = paint;
      for (const [a, b] of bones) {
        if (!points[a].ok || !points[b].ok) continue;
        g.lineWidth = torso * width + extra;
        g.beginPath();
        g.moveTo(...p[a]);
        g.lineTo(...p[b]);
        g.stroke();
      }
      if (extraShape) extraShape(extra);
    }
  };
  const leg = BONES.filter(([, to]) => to > 8), arm = (w) => BONES.filter(([, to]) => to === w || to === w - 2);
  layer(leg, 0.2, shorts);
  layer(arm(free), 0.14, skin);
  layer([], 0, shirt, (extra) => {
    g.beginPath();
    g.moveTo(...p[1]);
    for (const i of [2, 8, 7]) g.lineTo(...p[i]);
    g.closePath();
    g.lineWidth = torso * 0.2 + extra;
    g.stroke();
    g.fill();
  });
  layer([], 0, skin, (extra) => {
    g.beginPath();
    g.ellipse(p[0][0], p[0][1] - torso * 0.04, torso * 0.2 + extra / 2, torso * 0.25 + extra / 2, 0, 0, 7);
    g.fill();
  });
  layer(arm(wrist), 0.15, skin);

  // The racket carries on from the forearm
  if (!points[wrist].ok) return;
  const dx = p[wrist][0] - p[elbow][0], dy = p[wrist][1] - p[elbow][1], d = Math.max(1, Math.hypot(dx, dy));
  const tip = (k) => [p[wrist][0] + (dx / d) * torso * k, p[wrist][1] + (dy / d) * torso * k];
  g.strokeStyle = '#fff';
  g.lineWidth = torso * 0.05;
  g.beginPath();
  g.moveTo(...p[wrist]);
  g.lineTo(...tip(0.5));
  g.stroke();
  const glow = swinging ? '#fff2a8' : TEAM[team];
  for (const [width, alpha, color] of [[swinging ? 0.34 : 0.22, 0.35, glow], [0.16, 1, '#050822'], [0.08, 1, swinging ? glow : '#fff']]) {
    g.globalAlpha = alpha;
    g.lineWidth = torso * width;
    g.strokeStyle = color;
    g.beginPath();
    g.ellipse(...tip(0.78), torso * 0.28, torso * 0.21, Math.atan2(dy, dx), 0, 7);
    g.stroke();
  }
  g.globalAlpha = 1;
}

// The example player, and the way the hand goes: from the ring, along the arrow. Mirrored like the player's own picture.
function example(g, type, hand, x, y, s, t, big) {
  const m = lesson(type, t), side = hand === 'left' ? -1 : 1, spot = ([a, b]) => [x + side * a * s, y + b * s];
  const path = pathOf(type).map(spot), end = path[40], before = path[34], turn = Math.atan2(end[1] - before[1], end[0] - before[0]);
  player(g, stand(m.hand, hand), (q) => [x - q.x * s, y + q.y * s], 1, hand, m.swinging);
  g.lineCap = g.lineJoin = 'round';
  for (const [width, color] of [[0.17, '#050822'], [0.09, WARM]]) {
    g.lineWidth = s * width;
    g.strokeStyle = g.fillStyle = color;
    g.beginPath();
    path.slice(0, 38).forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.stroke();
    g.beginPath(); // the arrow's head
    for (const [along, out] of [[0.12, 0], [-0.2, 0.2], [-0.2, -0.2]]) g.lineTo(end[0] + s * (along * Math.cos(turn) - out * Math.sin(turn)), end[1] + s * (along * Math.sin(turn) + out * Math.cos(turn)));
    g.closePath();
    g.lineWidth = s * (width - 0.09) * 2;
    if (width > 0.09) g.stroke();
    g.fill();
    g.beginPath();
    g.lineWidth = s * width;
    g.arc(...path[0], s * 0.2, 0, 7);
    g.stroke();
  }
  if (!big) return;
  write(g, 'START', path[0][0] + side * s * 0.75, path[0][1], s * 0.27, WARM, s * 2, 'center');
  write(g, m.slow ? 'Slow motion' : 'Real speed', x, y - s * 2.12, s * 0.27, '#fff', s * 3);
}
let shown = '', since = 0; // which example is on, and from when

// Where the hand starts, on the player's own picture. It turns green once the hand is there.
function target(g, ring, points, at, hand) {
  const mid = (a, b) => { const [p, q] = [at(points[a]), at(points[b])]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  const [x, y] = mid(1, 2), [hx, hy] = mid(7, 8), torso = Math.hypot(hx - x, hy - y), color = ring.in ? GOOD : WARM;
  g.beginPath();
  g.arc(x + (hand === 'left' ? -1 : 1) * ring.x * torso, y + ring.y * torso, ring.r * torso, 0, 7);
  g.globalAlpha = ring.in ? 0.35 : 0.15;
  g.fillStyle = color;
  g.fill();
  g.globalAlpha = 1;
  for (const [width, paint] of [[0.15, '#050822'], [0.08, color]]) { g.lineWidth = torso * width; g.strokeStyle = paint; g.stroke(); }
}

// players: 13 points each, or null. view: what the phone says is going on. shots and starts: the latest per player.
// bare: only the players and the outline to stand in, for a screen that shows the words itself.
export function draw(g, w, h, { players, view, shots = [], starts = [], now, bare = false }) {
  g.clearRect(0, 0, w, h);
  const at = (q) => [w / 2 - q.x * h, h / 2 + q.y * h]; // mirrored, like looking in a mirror
  const hands = view.hands || [];
  if (view.phase === 'calibrate') {
    const color = view.ok ? GOOD : '#ffffff';
    const spots = view.count === 2 ? [0.3, 0.7] : [0.5];
    for (const x of spots) outline(g, w * x, h * 0.3, Math.min(h * 0.24, w * 0.3), color, view.ok ? 0.45 : 0.25);
  }
  players.forEach((p, i) => { if (p) player(g, p, at, i, hands[i], now - (starts[i] || -1e9) < 220); });
  if (bare) return;

  if (view.phase === 'calibrate') {
    if (view.ok) {
      g.lineWidth = h * 0.025;
      g.strokeStyle = '#ffffff55';
      g.beginPath();
      g.arc(w / 2, h * 0.16, h * 0.08, 0, 7);
      g.stroke();
      g.strokeStyle = GOOD;
      g.beginPath();
      g.arc(w / 2, h * 0.16, h * 0.08, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * view.progress);
      g.stroke();
    }
    write(g, view.message, w / 2, h * 0.92, h * 0.085, view.ok ? GOOD : '#fff', w * 0.92, 'center', 2);
    const poor = (view.lights || []).find((l) => l.state === 'poor'); // it works, but could be better
    const note = view.slow || view.note || (poor && poor.text);
    if (note) write(g, note, w / 2, h * 0.74, h * 0.042, view.slow ? '#ffb070' : WARM, w * 0.92, 'center', 2); // clear of a message on two lines
    return;
  }

  if (view.phase === 'done') {
    g.fillStyle = 'rgba(5, 8, 34, .82)';
    g.fillRect(0, 0, w, h);
    write(g, 'Shot test', w / 2, h * 0.12, h * 0.09, '#fff', w * 0.9);
    view.summary.forEach((r, i) => {
      const y = h * (0.28 + i * 0.13);
      write(g, r.title, w * 0.06, y, h * 0.06, '#fff', w * 0.4, 'left');
      write(g, r.score, w * 0.94, y, h * 0.065, r.ok ? GOOD : BAD, w * 0.3, 'right');
      if (r.detail) write(g, r.detail, w * 0.06, y + h * 0.05, h * 0.034, WARM, w * 0.85, 'left');
    });
    if (view.note) write(g, view.note, w / 2, h * 0.945, h * 0.036, '#ffb070', w * 0.94);
    return;
  }

  if (view.slow) write(g, view.slow, w / 2, h * 0.975, h * 0.036, '#ffb070', w * 0.96);
  if (view.message && view.test?.phase !== 'watch') write(g, view.message, w / 2, h * 0.92, h * 0.075, WARM, w * 0.92, 'center', 2);

  if (view.test) {
    const s = view.test, hand = hands[0] || 'right';
    const part = `${s.type} ${s.phase} ${s.from}`;
    if (shown !== part) { shown = part; since = now; }
    if (s.quick) { // the lesson is on the big screen, with a coach
      write(g, s.phase === 'watch' ? s.title : s.right ? 'Yes!' : 'Your turn', w / 2, h * 0.065, h * 0.08, s.right ? GOOD : '#fff', w * 0.92);
      write(g, s.tip || s.hint, w / 2, h * 0.93, h * 0.05, s.tip ? '#ffb070' : WARM, w * 0.94, 'center', 2);
      if (s.ring && players[0]) target(g, s.ring, players[0], at, hand);
      return;
    }
    if (s.phase === 'watch') { // the example fills the picture
      g.fillStyle = 'rgba(5, 8, 34, .95)';
      g.fillRect(0, 0, w, h);
      example(g, s.type, hand, w / 2, h * 0.47, Math.min(h * 0.16, w * 0.17), now - since, true);
      write(g, `Watch: ${s.title}`, w / 2, h * 0.065, h * 0.08, '#fff', w * 0.92);
      write(g, s.like, w / 2, h * 0.825, h * 0.055, WARM, w * 0.94);
      write(g, s.hint, w / 2, h * 0.93, h * 0.045, '#fff', w * 0.94, 'center', 2);
      return;
    }
    const trying = s.phase === 'try';
    if (s.ring && players[0]) target(g, s.ring, players[0], at, hand);
    if (s.type) { // a small one stays beside the player: moving while they try, then still, showing where to start
      const size = Math.min(h * 0.4, w * 0.34), x = view.count === 2 ? (w - size) / 2 : hand === 'left' ? w * 0.98 - size : w * 0.02, y = h * 0.29;
      g.fillStyle = 'rgba(5, 8, 34, .72)';
      g.fillRect(x, y, size, size * 1.15);
      g.save();
      g.beginPath();
      g.rect(x, y, size, size * 1.15);
      g.clip();
      example(g, s.type, hand, x + size / 2, y + size * 0.6, size * 0.28, trying ? now - since : 0, false);
      g.restore();
    }
    write(g, s.title, w / 2, h * 0.06, h * 0.08, '#fff', w * 0.9);
    const tip = s.tip && (s.phase === 'rest' || s.phase === 'place'); // until the next beep
    write(g, tip ? `Tip: ${s.tip}` : s.hint, w / 2, h * 0.178, h * 0.05, tip ? '#ffb070' : WARM, w * 0.92, 'center', 2);
    for (let i = 0; i < s.tries; i++) {
      g.fillStyle = i < s.marks.length ? (s.marks[i] ? GOOD : BAD) : '#ffffff40';
      g.beginPath();
      g.arc(w / 2 + (i - (s.tries - 1) / 2) * Math.min(h * 0.055, w * 0.08), h * 0.225, h * 0.018, 0, 7);
      g.fill();
    }
    if (view.message) return; // out of view: that comes first
    if (trying) {
      if (!s.last || (s.more && s.ring.in)) write(g, s.ring.in ? 'Now swing!' : 'Put your hand in the ring', w / 2, h * 0.87, h * 0.085, s.ring.in ? GOOD : '#fff', w * 0.9);
      else if (s.right) write(g, `Yes! That's a ${s.read}${s.more ? '. Once more' : ''}`, w / 2, h * 0.87, h * 0.085, GOOD, w * 0.9);
      else {
        write(g, s.read ? `That was read as a ${s.read}` : s.last === 'missed' ? 'No swing seen' : 'Start in the ring', w / 2, h * 0.82, h * 0.065, BAD, w * 0.9);
        write(g, s.tip, w / 2, h * 0.91, h * 0.06, WARM, w * 0.94);
      }
      return;
    }
    if (s.phase === 'ready') write(g, s.tries ? `Now ${s.tries} times. Swing on each beep` : 'Get ready', w / 2, h * 0.9, h * 0.075, '#fff', w * 0.92, 'center', 2);
    else if (s.phase === 'place') write(g, s.ring.in ? 'Wait for the beep' : 'Put your hand in the ring', w / 2, h * 0.9, h * 0.075, s.ring.in ? GOOD : '#fff', w * 0.92);
    else if (s.wait && s.tries) write(g, 'SWING!', w / 2, h * 0.9, h * 0.11, GOOD, w * 0.9);
    else if (s.last === 'missed' && s.phase === 'rest' && s.tries) write(g, 'No swing seen', w / 2, h * 0.9, h * 0.07, BAD, w * 0.9);
  }

  // Latest shot, big enough to read from 3 metres
  let newest = null;
  shots.forEach((s, i) => { if (s && now - s.shown < 1300 && (!newest || s.shown > newest.shown)) newest = { ...s, i }; });
  if (newest) {
    const age = now - newest.shown, pop = 1 + 0.35 * Math.max(0, 1 - age / 120), y = h * (view.test ? 0.84 : 0.13); // clear of the player's face
    g.globalAlpha = Math.min(1, (1300 - age) / 250);
    write(g, `${view.count === 2 ? `P${newest.i + 1} ` : ''}${newest.type.toUpperCase()}!`, w / 2, y, h * 0.15 * pop, newest.type === 'smash' ? '#fff2a8' : '#fff', w * 0.9);
    const bar = Math.min(w * 0.6, h * 0.6);
    g.fillStyle = '#050822cc';
    g.fillRect((w - bar) / 2, y + h * 0.095, bar, h * 0.025);
    g.fillStyle = TEAM[newest.i];
    g.fillRect((w - bar) / 2, y + h * 0.095, bar * Math.max(0.04, newest.power), h * 0.025);
    g.globalAlpha = 1;
  }
}
