// Checks that an athlete on the screen moves like the real player: made-up people do the coach's exercises in front of a camera, and the
// whole way is run: tracker points, motion.js, the packet, Puppet, Athlete. Then the joints of both are compared.
// Also the recording of the real person, planted feet, mirrors, the bat, and the calls the sports use. No browser.
// node whole-body.mjs, --list for the numbers of each movement.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { random } from './body.mjs';

// Athletes paint a small picture for their shirt. Here nobody looks at it
const brush = new Proxy(() => {}, { get: (t, k) => (/Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
const paper = () => ({ getContext: () => brush, width: 0, height: 0, style: {}, addEventListener() {} });
globalThis.document = { createElement: paper, createElementNS: paper };

const { Athlete } = await import('../site/js/game/athlete.js');
await import('../site/js/game/cricket-moves.js');
const { CH, MOVES } = await import('../site/js/game/athlete-moves.js');
const { B } = await import('../site/js/game/athlete-body.js');
const { MotionReader } = await import('../site/js/motion.js');
const { readBody, Smoother } = await import('../site/js/body.js');
const { packPose, unpack } = await import('../site/js/packets.js');
const { Puppet } = await import('../site/js/game/puppet.js');

const list = process.argv.includes('--list'), ASPECT = 4 / 3, TICK = 1 / 60;
const lines = [];
let failed = false;
function rule(name, ok, text) { if (!ok) failed = true; lines.push(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); }
const at = (l, f) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * f))] ?? 0;
const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const cm = (v) => Math.round(v * 100);
const wrong = (a) => [...a.p, ...a.q].some((v) => !Number.isFinite(v));

// ---------------------------------------------------------------- a camera, and a person in front of it

// far and high in metres, up: how far it is tilted upwards, in radians. A picture of 50 degrees, as most webcams have.
const VIEWS = {
  'ankles seen': { far: 2.7, high: 0.95, up: 0 },
  'knees seen': { far: 1.85, high: 0.85, up: 0.13 }, // where the real person stood in front of the laptop
  'hips seen': { far: 1.6, high: 1.1, up: 0.05 },
};
const FOCUS = 0.5 / Math.tan((25 * Math.PI) / 180);
const PLACES = { 11: B.armL, 12: B.armR, 13: B.elbowL, 14: B.elbowR, 15: B.handL, 16: B.handR, 23: B.thighL, 24: B.thighR, 25: B.kneeL, 26: B.kneeR, 27: B.footL, 28: B.footR };

// The 33 points of an athlete that stands in for a real person. It faces the camera, which is the way the athletes face
function see(a, view, noise, rnd) {
  const cos = Math.cos(view.up), sin = Math.sin(view.up), g = () => (rnd() + rnd() + rnd() - 1.5) * 1.4, torso = (0.5 * FOCUS) / view.far;
  const put = (x, y, z) => {
    const up = y - view.high, away = view.far + z + a.z, depth = away * cos + up * sin;
    const px = (-(x + a.x) * FOCUS) / depth, py = (-(up * cos - away * sin) * FOCUS) / depth, inside = Math.abs(px) < ASPECT / 2 && Math.abs(py) < 0.5;
    return { x: (px + noise * torso * g()) / ASPECT + 0.5, y: py + noise * torso * g() + 0.5, visibility: inside ? 0.95 : 0.12 };
  };
  const p = a.p, joint = (b, dx = 0, dy = 0, dz = 0) => put(p[b * 3] + dx, p[b * 3 + 1] + dy, p[b * 3 + 2] + dz);
  return Array.from({ length: 33 }, (_, i) => (PLACES[i] !== undefined ? joint(PLACES[i]) : i === 7 ? joint(B.head, -0.075, 0.1) : i === 8 ? joint(B.head, 0.075, 0.1) : i <= 10 ? joint(B.head, 0, 0.08, -0.12)
    : i <= 22 ? joint(i % 2 ? B.handL : B.handR) : joint(i % 2 ? B.footL : B.footR)));
}

// Everything between the camera and the TV, as in the game. The packet is packed and unpacked
class Way {
  constructor(fps, noise, seed) { Object.assign(this, { fps, noise, rnd: random(seed), motion: new MotionReader(), smoother: new Smoother(1), puppet: new Puppet(), next: 0, seq: 0, events: [] }); }
  // now in seconds
  frame(now, person, view) {
    if (now < this.next) return;
    this.next = Math.max(now, this.next + 1 / this.fps - 1e-6);
    this.points(now, readBody(see(person, view, this.noise, this.rnd), ASPECT));
  }
  points(now, body) {
    const t = now * 1000;
    for (const e of this.motion.add(t, body)) this.events.push({ ...e, at: now });
    const pose = unpack(packPose(++this.seq & 0xffff, t, [this.smoother.next(body, t), null], [], [this.motion.state, null]));
    this.puppet.feed(pose.players[0], pose.bodies[0], t);
  }
}

// ---------------------------------------------------------------- the exercises, copied

const JOINTS = { wrists: [B.handR, B.handL], elbows: [B.elbowR, B.elbowL], shoulders: [B.armR, B.armL], knees: [B.kneeR, B.kneeL], ankles: [B.footR, B.footL] };
function copy(mood, view, { fps = 28, noise = 0.012, seed = 1, seconds = 14, each, person = 5, figure = 0, flip = false, hand = 'right' } = {}) {
  const real = new Athlete({ gear: 'none', look: person }), shown = new Athlete({ gear: 'none', look: figure, hand }), way = new Way(fps, noise, seed);
  real.mood('stand'); shown.mood('idle');
  const err = {}, scale = shown.size.s / real.size.s, facing = flip ? -1 : 1;
  let bad = false, now = 5;
  for (const j of Object.keys(JOINTS)) err[j] = [];
  for (let i = 0; i < seconds * 60; i++, now += TICK) {
    if (i === 90) real.mood(mood);
    real.place(0, 0, 0, 0);
    real.update(TICK, now);
    way.frame(now, real, view);
    const track = way.puppet.whole(now * 1000, flip);
    shown.place(0, track ? track.up : 0, 0, 0);
    shown.whole(track);
    shown.update(TICK, now);
    bad ||= wrong(shown);
    if (i < 210) continue;
    // Seen from the front, from the middle of the hips, for a body of the same size
    for (const [j, bones] of Object.entries(JOINTS)) for (const b of bones) {
      const o = (flip ? (b - 6) % 10 < 5 ? b + 5 : b - 5 : b) * 3, r = b * 3, m = hand === 'left' ? -1 : 1, from = m > 0 ? o : ((o / 3 - 6) % 10 < 5 ? o + 15 : o - 15);
      err[j].push(Math.hypot((real.p[r] - real.p[0]) * scale * facing - m * (shown.p[from] - shown.p[0]), real.p[r + 1] * scale - shown.p[from + 1]));
    }
    if (each) each({ real, shown, way, now, track, i });
  }
  return { err, bad, way, real, shown };
}

const MOODS = ['coachCircles', 'coachSteps', 'coachKnees', 'coachJacks', 'coachSquats', 'coachLunges', 'coachTwists', 'coachReach', 'coachSide', 'coachChest', 'coachLeg', 'coachBreathe'];
for (const [name, view] of Object.entries(VIEWS)) {
  const all = {}, worst = { v: 0 };
  let bad = 0;
  for (const mood of MOODS) for (const [person, figure, fps] of [[5, 0, 28], [1, 0, 20]]) {
    const { err, bad: broken } = copy(mood, view, { person, figure, fps, seed: person + fps });
    if (broken) bad++;
    for (const [j, l] of Object.entries(err)) (all[j] ??= []).push(...l);
    const arms = mean([...err.wrists, ...err.elbows, ...err.shoulders]), legs = mean([...err.knees, ...err.ankles]);
    if (Math.max(arms, name === 'hips seen' ? 0 : legs) > worst.v) { worst.v = Math.max(arms, name === 'hips seen' ? 0 : legs); worst.mood = mood; }
    if (list) console.log(`  ${name}, ${mood.padEnd(13)} ${fps} FPS: ${Object.entries(err).map(([j, l]) => `${j} ${cm(mean(l))}/${cm(at(l, 0.95))}`).join('  ')}`);
  }
  const arms = mean([...all.wrists, ...all.elbows, ...all.shoulders]), legs = mean([...all.knees, ...all.ankles]);
  // Without knees nobody can know what the legs do
  rule(`${MOODS.length} exercises, ${name}`, !bad && arms < 0.08 && (name === 'hips seen' || (legs < (name === 'ankles seen' ? 0.07 : 0.1) && worst.v < 0.15)),
    `arms and shoulders ${cm(arms)} cm from the real ones, knees and feet ${cm(legs)} cm, the worst exercise is ${worst.mood} with ${cm(worst.v)} cm${bad ? `, ${bad} times broken numbers` : ''}`);
}

// ---------------------------------------------------------------- what the player must see

const lowest = (a, i) => a.p[(i ? B.toeL : B.toeR) * 3 + 1];
{
  let deep = 0, down = 0, other = 0, high = 0, pitch = 0, aloft = 0, wide = 0, lunged = 0;
  copy('coachSquats', VIEWS['knees seen'], { person: 0, each: ({ real, shown }) => { deep = Math.max(deep, real.stand - real.p[1]); down = Math.max(down, shown.stand - shown.p[1]); } });
  copy('coachKnees', VIEWS['knees seen'], { person: 0, each: ({ shown }) => {
    const up = [0, 1].map((i) => shown.p[(i ? B.footL : B.footR) * 3 + 1] - shown.size.ankle), i = up[0] > up[1] ? 0 : 1;
    if (up[i] < 0.15) return;
    high = Math.max(high, up[i]);
    pitch = Math.max(pitch, shown.feet[i].pitch);
    other = Math.max(other, lowest(shown, 1 - i));
  } });
  copy('coachLunges', VIEWS['knees seen'], { person: 0, each: ({ real, shown }) => {
    if (real.stand - real.p[1] < 0.28) return;
    lunged++;
    wide += Math.abs(shown.p[B.footR * 3 + 2] - shown.p[B.footL * 3 + 2]);
    if (Math.max(lowest(shown, 0), lowest(shown, 1)) > 0.09) aloft++;
  } });
  rule('squats go down', down > 0.75 * deep && down > 0.3, `${cm(deep)} cm for the player, ${cm(down)} cm on the screen`);
  rule('a knee goes up', high > 0.25 && other < 0.07 && pitch > 0.4, `the foot up to ${cm(high)} cm with its toes hanging (${pitch.toFixed(1)}), the other one stays on the floor (${cm(other)} cm)`);
  rule('lunges are long', aloft < 0.1 * lunged && wide / lunged > 0.3, `${cm(wide / lunged)} cm from foot to foot, both on the floor ${100 - Math.round((100 * aloft) / lunged)}% of the time`);
}

// The real person from the first test: 107 seconds of standing and swinging in front of the laptop
{
  const { frames } = JSON.parse(gunzipSync(readFileSync(new URL('./recordings/person-10fps.json.gz', import.meta.url)))), t0 = frames[0][0];
  const way = new Way(10, 0, 1), a = new Athlete({ gear: 'none' }), quiet = { bend: [], twist: [], tilt: [], hips: [] }, deep = [];
  let k = frames.findIndex((f) => f[0] - t0 > 90000), bad = false, busy = 0, last = null, old = null, slid = 0, still = 0, now = (frames[k][0] - t0) / 1000;
  for (; k < frames.length && now < 197; now += TICK) {
    while (k < frames.length && (frames[k][0] - t0) / 1000 <= now) {
      const [t, aspect, one] = frames[k++];
      if (!one) continue;
      const body = readBody(Array.from({ length: 33 }, (_, i) => ({ x: one[i * 4], y: one[i * 4 + 1], visibility: one[i * 4 + 3] })), aspect), s = (t - t0) / 1000;
      if (last && Math.max(...[11, 12, 15, 16, 23, 24].map((i) => Math.hypot(body.p[i].x - last.p[i].x, body.p[i].y - last.p[i].y))) / body.torso / (s - last.s) > 0.7) busy = now; // swinging, or walking about
      last = { ...body, s };
      way.points(s, body);
      deep.push(Math.abs(way.motion.state.z));
    }
    const track = way.puppet.whole(now * 1000);
    a.place(way.puppet.ahead(now * 1000).x, track ? track.up : 0, 0, 0);
    a.whole(track);
    a.update(TICK, now);
    bad ||= wrong(a);
    if (now - busy < 0.7) { old = null; continue; }
    still += TICK;
    quiet.bend.push(track.bend); quiet.twist.push(Math.abs(track.hip + track.chest)); quiet.tilt.push(Math.abs(track.side)); quiet.hips.push(a.p[1]);
    if (old) for (const i of [0, 1]) slid += Math.hypot(a.feet[i].x - old[i][0], a.feet[i].z - old[i][1]);
    old = a.feet.map((f) => [f.x, f.z]);
  }
  rule('the real person stands upright', !bad && still > 10 && at(quiet.bend, 0.99) < 0.02 && at(quiet.twist, 0.95) < 0.08 && at(quiet.tilt, 0.95) < 0.12, `${still.toFixed(0)} quiet seconds: bent ${at(quiet.bend, 0.99).toFixed(2)}, turned ${at(quiet.twist, 0.95).toFixed(2)}, leaning ${at(quiet.tilt, 0.95).toFixed(2)} radians`);
  rule('the real person\'s feet stay put', at(quiet.hips, 0.95) - at(quiet.hips, 0.05) < 0.02 && slid / still < 0.05, `the hips move ${cm(at(quiet.hips, 0.95) - at(quiet.hips, 0.05))} cm up and down, both feet together ${cm(slid / still)} cm a second`);
  rule('the real person doesn\'t step forward', at(deep, 0.95) < 0.1, `95% of the time the depth is within ${cm(at(deep, 0.95))} cm`);
}

// A mirror, and a left-hander
{
  const right = copy('coachReach', VIEWS['ankles seen'], { seconds: 6 }), mirror = copy('coachReach', VIEWS['ankles seen'], { seconds: 6, flip: true }), left = copy('coachReach', VIEWS['ankles seen'], { seconds: 6, hand: 'left' });
  const off = [right, mirror, left].map((r) => mean([...r.err.wrists, ...r.err.elbows, ...r.err.knees]));
  // A raised right hand, in a mirror: on a figure that faces the player it must be on the right of the screen
  const points = [[0, -0.34], [0.07, -0.25], [-0.07, -0.25], [0.12, -0.13], [-0.14, -0.36], [0.12, 0], [-0.14, -0.48], [0.04, -0.05], [-0.04, -0.05], [0.04, 0.12], [-0.04, 0.12], [0.04, 0.3], [-0.04, 0.3]].map(([x, y]) => ({ x, y, ok: true }));
  const p = new Puppet(), a = new Athlete({ gear: 'none' }), hand = {};
  for (let t = 0; t < 1000; t += 16) { p.feed(points, { x: 0, up: 0, crouch: 0, lean: 0, run: 0, z: 0, stir: false }, t); a.place(0, 0, 0, Math.PI); a.whole(p.whole(t, true)); a.update(TICK, t / 1000); }
  for (const [k, b] of [['right', B.handR], ['left', B.handL]]) hand[k] = { x: -a.p[b * 3], y: a.p[b * 3 + 1] }; // turned round, so x changes sides
  const up = hand.right.y > hand.left.y ? hand.right : hand.left;
  rule('mirrors and left-handers', Math.max(...off) < 0.06 && up.x > 0 && up.y > 1.6, `${off.map(cm).join(', ')} cm off, and a raised right hand is ${cm(up.x)} cm to the right on the screen`);
}

// Coming and going: knees, ankles, a whole person
{
  const p = new Puppet(), a = new Athlete({ gear: 'racket' }), rnd = random(4), real = new Athlete({ gear: 'none', look: 2 }), way = new Way(28, 0.02, 9);
  let bad = false, jump = 0, before = null, now = 3;
  real.mood('coachKnees');
  for (let i = 0; i < 60 * 40; i++, now += TICK) {
    real.update(TICK, now);
    const part = Math.floor(i / 90) % 5, view = [VIEWS['ankles seen'], VIEWS['knees seen'], VIEWS['hips seen']][part % 3];
    if (part !== 4 && rnd() > 0.05) way.frame(now, real, view);
    const track = way.puppet.whole(now * 1000);
    a.whole(track, part === 2 ? 0.4 : 1);
    a.place(0, track ? track.up : 0, 0, 0);
    a.update(TICK, now);
    bad ||= wrong(a);
    if (before) jump = Math.max(jump, Math.hypot(a.p[0] - before[0], a.p[1] - before[1], a.p[2] - before[2]));
    before = [...a.p.slice(0, 3)];
  }
  p.feed(Array.from({ length: 13 }, () => ({ x: 0, y: 0, ok: false })), null, 10); // nobody at all
  a.whole(p.whole(10)); a.update(TICK, now);
  rule('coming and going', !bad && !wrong(a) && jump < 0.1 && p.whole(5000) === null, `no broken numbers, and the hips never move more than ${cm(jump)} cm in one picture`);
}

// ---------------------------------------------------------------- in a match

// The arm: how late, how far past the end, how much it trembles, and a relaxed arm hangs down
{
  const { pose, shake, ease, lerp } = await import('./body.mjs');
  const behind = { up: [], swing: [] }, over = [], rest = [];
  for (const [what, ms, from, to] of [['up', 600, [0.55, 1.1], [0.42, -1]], ['swing', 250, [0.5, -1], [-0.25, 0.5]]]) for (const fps of [30, 20, 15]) for (let i = 0; i < 12; i++) {
    const rnd = random(i + 1), p = new Puppet(), smoother = new Smoother(1), a = new Athlete({}), hand = (t) => lerp(from, to, ease((t - 1500) / ms)), path = [];
    for (let t = 0, next = rnd() * 30; t < 3200; t += 1000 / 60) {
      for (; next <= t; next += (1000 / fps) * (0.93 + 0.14 * rnd())) p.feed(smoother.next(readBody(shake(pose({ hand: hand(next), torso: 0.2 }), 0.007, 0.2, rnd), ASPECT), next), { x: 0, up: 0, run: 0, lean: 0, crouch: 0, z: 0 }, next);
      a.place(0, 0, 0, 0);
      a.arms(p.arms(t));
      a.update(TICK, t / 1000);
      path.push([t, -a.track[1]]);
    }
    const part = (x, y) => path.filter((q) => q[0] > x && q[0] < y).map((q) => q[1]), y0 = mean(part(1100, 1450)), y1 = mean(part(2700, 9e9)), f = path.map(([t, y]) => [t, (y - y0) / (y1 - y0)]);
    const k = f.findIndex((q) => q[0] > 1500 && q[1] > 0.5), [c, d] = [f[k - 1], f[k]];
    behind[what].push(c[0] + ((d[0] - c[0]) * (0.5 - c[1])) / (d[1] - c[1]) - 1500 - ms / 2);
    over.push(Math.max(...f.filter((q) => q[0] > 1500).map((q) => q[1])) - 1);
    part(1100, 1450).forEach((v, j, l) => { if (j) rest.push(Math.abs(v - l[j - 1])); });
  }
  rule('the racket arm keeps up', at(behind.up, 0.5) < 25 && at(behind.swing, 0.5) < 20 && at(over, 0.5) < 0.12 && at(rest, 0.9) < 0.0045,
    `${Math.round(at(behind.up, 0.5))} ms behind a rising hand and ${Math.round(at(behind.swing, 0.5))} ms behind a swing (without the camera's own delay), ${Math.round(100 * at(over, 0.5))}% past its end, trembles ${(at(rest, 0.9) * 580).toFixed(1)} mm a picture`);
  const p = new Puppet(), a = new Athlete({ gear: 'none' });
  for (let t = 0; t < 1500; t += 16) { p.feed(new Smoother(1).next(readBody(pose({ hand: [0.44, 1.02], other: [0.44, 1.02], torso: 0.2 }), ASPECT), t), { x: 0, up: 0, run: 0, lean: 0, crouch: 0, z: 0 }, t); a.arms(p.arms(t)); a.update(TICK, t / 1000); }
  const front = -Math.min(a.p[B.handR * 3 + 2] - a.p[B.armR * 3 + 2], a.p[B.handL * 3 + 2] - a.p[B.armL * 3 + 2]);
  rule('relaxed arms hang down', front < 0.16 && a.copying, `the hands are ${cm(front)} cm in front of the shoulders`);
}

// An arm that goes up and down evenly must also look even in the mirror, although the pictures are old when they come and a camera in a dim room is slow
{
  const { pose, shake } = await import('./body.mjs'), words = [];
  let fine = true;
  for (const [fps, late, most] of [[30, 45, 0.35], [15, 45, 0.45], [15, 80, 0.45], [10, 45, 0.6]]) {
    let off = 0, n = 0, over = 0;
    for (let seed = 1; seed < 4; seed++) {
      const rnd = random(seed), p = new Puppet(), smoother = new Smoother(1), post = [], angle = (t) => 1.2 * Math.sin((2 * Math.PI * t) / 2000), top = (1.2 * 2 * Math.PI * 1000) / 60 / 2000;
      let before = null;
      for (let t = 0, next = 0; t < 9000; t += 1000 / 60) {
        for (; next <= t; next += (1000 / fps) * (0.93 + 0.14 * rnd())) { const a = angle(next); post.push([next, smoother.next(readBody(shake(pose({ hand: [0.36 + 1.1 * Math.cos(a), -1.1 * Math.sin(a)], torso: 0.2 }), 0.007, 0.2, rnd), ASPECT), next)]); }
        while (post.length && post[0][0] + late <= t) { const [seen, points] = post.shift(); p.feed(points, { x: 0, up: 0, crouch: 0, lean: 0, run: 0, z: 0 }, seen); }
        const w = p.whole(t);
        if (!w) continue;
        const now = Math.atan2(w.seg[1] + w.seg[4], w.seg[0] + w.seg[3]), go = angle(t - late) - angle(t - late - 1000 / 60);
        if (before !== null && t > 1500 && Math.abs(go) > 0.5 * top) { off += ((now - before - go) / top) ** 2; n++; }
        before = now;
        if (t > 1500) over = Math.max(over, Math.abs(now) - 1.2);
      }
    }
    const rough = Math.sqrt(off / n);
    fine &&= rough < most && over < 0.2;
    words.push(`${fps} a second, ${late} ms old: ${Math.round(100 * rough)}%`);
  }
  rule('even movements look even', fine, `the arm's speed on the screen is off by ${words.join(', ')}`);
}

// Looking ahead: at most 60 ms, at most 3 m/s, nothing for mouse and keys, unknown stays unknown
{
  const still = Array.from({ length: 13 }, (_, i) => ({ x: 0.02 * i, y: 0.03 * i, ok: true })), body = (x, z) => ({ x, z, up: 0, crouch: 0, lean: 0, run: 0, stir: true });
  const p = new Puppet(), wild = new Puppet(), mouse = new Puppet(), old = new Puppet();
  let t = 0;
  for (; t < 600; t += 33) { p.feed(still, body(t / 1000, -t / 2000), t); wild.feed(still, body((t / 33) % 2 ? 0 : 5, 0), t); old.feed(still, { ...body(1, null) }, t); }
  t -= 33;
  const a = { ...p.ahead(t + 60) }, b = { ...p.ahead(t + 500) }, w = wild.ahead(t + 60), gone = { ...p.ahead(t + 700) };
  mouse.x = 0.4; mouse.z = 0.2; mouse.run = 1;
  rule('looking ahead', Math.abs(a.x - (t + 60) / 1000) < 0.012 && Math.abs(a.z + (t + 60) / 2000) < 0.01 && b.x === a.x && gone.x === p.x && Math.abs(w.x - wild.x) <= 0.181 && mouse.ahead(9999).x === 0.4 && mouse.ahead(9999).z === 0.2 && old.ahead(t).z === null && p.stir === true,
    `a step at 1 m/s is drawn ${cm(a.x - p.x)} cm further than the last picture, the wildest guess is ${cm(Math.abs(w.x - wild.x))} cm`);
}

// The batter: the bat follows the hands, also when the body hides one of them, the feet are ready, and strokes change over softly
{
  const p = new Puppet(), a = new Athlete({ gear: 'bat', kit: 'white' }), joint = (x, y, ok = true) => ({ x, y, ok });
  // Side-on: both hands together. f = 0 in guard, 1 with the hands at the back shoulder
  const side = (f, hidden) => { const hx = 0.02 - 0.07 * f, hy = 0.03 - 0.22 * f, P = Array.from({ length: 13 }, () => joint(0, 0.2)); Object.assign(P, { 0: joint(0.04, -0.32), 1: joint(0.04, -0.22), 2: joint(-0.03, -0.22), 3: joint(0.05, -0.1 - 0.06 * f), 4: joint(-0.07, -0.1 - 0.04 * f, !hidden), 5: joint(hx, hy), 6: joint(hx - 0.01, hy + 0.01, !hidden), 7: joint(0.02, -0.02), 8: joint(-0.02, -0.02) }); return P; };
  let now = 1, bad = false, was = null, most = 0, hop = 0;
  a.mood('ready');
  const axis = () => { const q = a.q, i = B.gear * 4, [x, y, z, w] = [q[i], q[i + 1], q[i + 2], q[i + 3]]; return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]; };
  const go = (seconds, f, { hidden = false, brace = 0, seen = true } = {}) => { for (const end = now + seconds; now < end; now += TICK) {
    p.feed(side(typeof f === 'function' ? f(1 - (end - now) / seconds) : f, hidden), { x: 0, up: 0, crouch: 0.1, lean: 0, run: 0, z: 0, stir: false }, now * 1000);
    a.place(0, 0, 0, 0); a.arms(seen ? p.arms(now * 1000) : null); a.brace(brace); a.update(TICK, now);
    bad ||= wrong(a);
    const tip = [B.handR, B.footR, B.footL].map((b) => a.p.slice(b * 3, b * 3 + 3));
    if (was) { hop = Math.hypot(...tip[0].map((v, i) => v - was[0][i])); most = Math.max(most, ...[1, 2].map((k) => Math.hypot(...tip[k].map((v, i) => v - was[k][i])))); }
    was = tip;
  } };
  go(1, 0);
  const guard = axis(), copies = a.copying;
  go(0.5, (f) => f); go(0.2, 1);
  const lifted = axis();
  go(0.5, (f) => 1 - f); go(1, 0, { hidden: true });
  const hidden = axis(), blind = a.copying, narrow = Math.hypot(...[0, 2].map((i) => a.p[B.footR * 3 + i] - a.p[B.footL * 3 + i]));
  go(0.4, 0, { brace: 1 });
  const broad = Math.hypot(...[0, 2].map((i) => a.p[B.footR * 3 + i] - a.p[B.footL * 3 + i]));
  rule('the bat follows the hands', copies && blind && guard[1] < -0.5 && guard[2] > 0.3 && lifted[1] > 0.6 && hidden[1] < -0.5, `in guard it points down (${guard.map((v) => v.toFixed(1))}), in the backlift up (${lifted.map((v) => v.toFixed(1))}), and with one arm hidden still down (${hidden.map((v) => v.toFixed(1))})`);
  rule('bracing', broad > narrow + 0.12, `the feet go from ${cm(narrow)} to ${cm(broad)} cm apart`);

  const results = {};
  for (const [first, then, want] of [['batDrive', 'batLoft', true], ['batDrive', 'batBlock', true], ['batLoft', 'batDrive', true], ['batDrive', 'batPull', false], ['batDrive', 'batCut', false]]) {
    a.stop(); go(1, 0, { brace: 1 });
    const early = (a.swing(first, { at: now + 0.3, now, point: { x: 0.2, y: 0.4, z: -0.6 } }), a.restyle(then)); // before the hit it is not allowed
    go(0.33, 0, { brace: 1 }); most = 0;
    const speed = hop, did = a.restyle(then);
    let worst = 0;
    for (let i = 0; i < 8; i++) { go(TICK * 0.9, 0); worst = Math.max(worst, hop); }
    go(0.55, 0);
    results[`${first} ${then}`] = !early && did === want && worst < Math.max(0.22, 2.2 * speed) && a.follow[0] > 0.9;
  }
  rule('another follow-through', Object.values(results).every(Boolean) && most < 0.35 && !bad, Object.values(results).every(Boolean) ? `softly between drive, loft and block, never to a pull or a cut; no foot jumps (${cm(most)} cm at most)` : Object.keys(results).filter((k) => !results[k]).join(', '));
}

// What it costs, for two players in every picture
{
  const { way, shown } = copy('coachJacks', VIEWS['knees seen'], { seconds: 4 });
  let t = 5e6;
  const from = performance.now();
  for (let i = 0; i < 20000; i++) { t += 16; way.puppet.at = t; shown.whole(way.puppet.whole(t)); }
  const own = (performance.now() - from) / 20000;
  rule('fast enough', own < 0.05, `${(own * 1000).toFixed(1)} microseconds for a whole body`);
}

console.log(lines.join('\n'));
console.log(failed ? 'FAIL whole body' : 'PASS whole body');
if (failed) process.exitCode = 1;
