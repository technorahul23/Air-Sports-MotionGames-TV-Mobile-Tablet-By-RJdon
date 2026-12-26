// The workout without a browser: made-up people copy every exercise in front of a made-up camera, and what the camera sees goes the
// whole way: Pipeline, packets, Puppet, the player's athlete in the mirror, and the counting.
// node coach.mjs [--list] shows every single run.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Pipeline } from '../site/js/pipeline.js';
import { packPose, unpack } from '../site/js/packets.js';
import { Puppet } from '../site/js/game/puppet.js';
import { Effort } from '../site/js/game/effort.js';
import { EXERCISES, Reps } from '../site/js/game/reps.js';
import { plan } from '../site/js/game/workout.js';
import { random } from './body.mjs';

// The athletes paint their shirts on a canvas. Node has none, so this one swallows everything
const pen = new Proxy(function () {}, { get: (t, k) => (/^create.*Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => undefined), set: () => true });
const sheet = () => ({ getContext: () => pen, width: 0, height: 0, style: {}, addEventListener() {} });
globalThis.document = { createElement: sheet, createElementNS: sheet };
const { Athlete } = await import('../site/js/game/athlete.js');
const { MOVES } = await import('../site/js/game/athlete-moves.js');
const { B } = await import('../site/js/game/athlete-body.js');
const { Gym } = await import('../site/js/game/gym.js');

const list = process.argv.includes('--list'), only = (process.argv.find((a) => a.startsWith('--only=')) || '=').split('=')[1]; // --only=Reach: one exercise. --only=rules: everything else
let failed = 0;
function rule(name, ok, text) { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${text}`); }

// ---------------------------------------------------------------- a camera that looks at an athlete who plays the person

const BONE = { 11: B.armL, 12: B.armR, 13: B.elbowL, 14: B.elbowR, 15: B.handL, 16: B.handR, 23: B.thighL, 24: B.thighR, 25: B.kneeL, 26: B.kneeR, 27: B.footL, 28: B.footR };
const ASPECT = 4 / 3, FOCAL = 0.5 / Math.tan((25 * Math.PI) / 180);
// far: metres to the camera. high: how high it stands. middle: the height it looks at. shaky: the tracker's noise. rest: the person's own points while standing
function see(p, x, { far = 3, high = 1, middle = 1.05, shaky = 1, share = 1 }, rest, rnd) {
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 2, tilt = Math.atan2(middle - high, far), cos = Math.cos(tilt), sin = Math.sin(tilt), out = [];
  for (let i = 0; i < 33; i++) {
    const b = BONE[i] ?? (i <= 10 ? B.head : i <= 22 ? (i % 2 ? B.handL : B.handR) : i % 2 ? B.footL : B.footR), k = b * 3;
    const q = [0, 1, 2].map((a) => (rest ? rest[k + a] + (p[k + a] - rest[k + a]) * share : p[k + a]));
    if (i <= 10) { q[1] += 0.08; q[2] -= 0.12; q[0] += (i === 7 ? -0.08 : i === 8 ? 0.08 : 0); }
    const up = q[1] - high, away = far + q[2], depth = away * cos + up * sin, much = 0.0015 * shaky * (i > 22 ? 1.6 : 1); // they face the camera, which is on their -z side
    const u = (-(q[0] + x) * FOCAL) / depth, v = (-(up * cos - away * sin) * FOCAL) / depth, seen = Math.abs(v) < 0.5 && Math.abs(u) < ASPECT / 2;
    out.push({ x: u / ASPECT + 0.5 + much * g(), y: v + 0.5 + much * g(), z: 0, visibility: seen ? 0.7 + 0.25 * rnd() : 0.1 });
  }
  return out;
}

// ---------------------------------------------------------------- a court without a picture

function court(options = {}) {
  const said = [], cards = [], heard = [], calls = [], quiet = () => {};
  const c = {
    stage: { level: 'tv', scene: { add: quiet, remove: quiet } }, near: { aspect: 16 / 9 }, eye: { x: 0, y: 1.25, z: 5.7 }, spot: { live: false }, clock: 0, athletes: [{ root: { visible: true } }],
    options: { effort: new Effort(1), ...options }, match: { phase: 'serve', tempo: 1, server: { human: 0 }, players: [{ x: 0, z: 4 }] }, over: null, state: 'play',
    hud: { burn: (b) => { c.burn = b; }, call: (...a) => calls.push(a), prompt: (t) => { c.prompt = t; }, rally: quiet, show: quiet, coach: (k) => { c.card = k && { ...k }; cards.push({ at: c.clock, ...k }); } },
    sound: { ui: (k) => heard.push({ at: c.clock, k }), say: (t) => said.push({ at: c.clock, t }), music: quiet }, arena: { board: quiet, cheer: quiet }, effects: { target: quiet, bubble: quiet, trail: () => ({ clear: quiet }) },
    go: (s) => { c.state = s; }, onOver: (r) => { c.over = r; }, result: () => ({}),
  };
  return Object.assign(c, { said, cards, heard, calls });
}

// One person in front of one camera, and the gym that watches them. what(s): the mood that they copy at that second, or 'stand'.
// parts: the plan, or the usual one. Returns everything that happened. each(s, gym, court) looks on at every frame.
function train({ what, parts = null, seconds = 30, late = 0.4, look = 0, fps = 30, delay = 60, seed = 1, speed = 1, side = () => 0, gone = () => false, view = {}, each = null, plan: wish = {} }) {
  const rnd = random(seed), person = new Athlete({ detail: 1, gear: 'none', kit: 'blue', look }), c = court(), pipe = new Pipeline({}), puppet = new Puppet(), tick = 1 / 60;
  const camera = typeof view === 'function' ? view : () => view;
  person.speed = speed;
  person.place(0, 0, 0, 0);
  person.mood('stand');
  let t = 1, next = 0, seq = 0;
  const post = [], events = {};
  const shoot = () => { // one picture, the way it goes from the camera to the TV
    const now = t * 1000, v = camera(t - from), r = pipe.frame(now, gone(t - from) ? [] : [see(person.p, side(Math.max(0, t - from)), v, rest, rnd)], ASPECT, 120);
    if (r.players[0]) post.push({ at: now + delay, seen: now, data: packPose(seq++, now, r.players, [], r.bodies) });
    for (const m of r.moves) post.push({ at: now + delay, move: m });
  };
  let rest = null, from = Infinity;
  for (let i = 0; i < 90; i++) { person.update(tick, t); t += tick; }
  rest = Float64Array.from(person.p);
  from = t + 60;
  while (!pipe.ready) { person.update(tick, t); t += tick; if (t >= next) { next = t + 1 / fps; shoot(); } if (t > 30) throw new Error('The camera never got ready'); }
  post.length = 0;
  const gym = new Gym(c, { minutes: 10, warm: true, cool: true, ...wish });
  if (parts) { gym.workout.list = parts.map((p) => ({ kind: 'warm', tempo: 1, seconds: 30, tip: 'The tip', name: p.mood, say: `${p.mood}!`, ...p })); gym.workout.total = gym.workout.list.reduce((a, b) => a + b.seconds, 0); }
  from = t;
  const counts = [];
  let before = 0;
  while (t - from < seconds && c.state === 'play') {
    const s = t - from, mood = what(s - late) || 'stand';
    if (person.moodName !== mood) person.mood(mood);
    person.update(tick, t);
    t += tick;
    if (t >= next) { next = t + (0.9 + 0.2 * rnd()) / fps; shoot(); }
    while (post.length && post[0].at <= t * 1000) {
      const m = post.shift();
      if (m.data) { const r = unpack(m.data); puppet.feed(r.players[0], r.bodies[0], m.seen); }
      else { events[m.move.kind] = (events[m.move.kind] || 0) + 1; c.options.effort.add(0, m.move.kind); gym.moved(0, m.move.kind); } // as in app.js
    }
    c.clock += tick;
    c.options.effort.tick(tick, [puppet]);
    gym.train(tick);
    if (gym.coaching) gym.lead(t * 1000, tick, [puppet]);
    if (gym.workout.count > before) counts.push(s);
    before = gym.workout.count;
    if (each) each(s, gym, c, person);
  }
  return { gym, c, counts, events, puppet, count: gym.workout.count, end: t };
}

// ---------------------------------------------------------------- the rules

const MOODS_ = Object.keys(EXERCISES);
const once = (mood, seconds = 60, more = {}) => [{ mood, seconds, ...more }];

{ // the plan and the table belong together
  const all = [10, 15, 20].flatMap((minutes) => plan({ minutes, warm: true, cool: true })).filter((p) => p.kind !== 'play' && p.kind !== 'rest'), missing = all.filter((p) => !EXERCISES[p.mood]);
  const wrong = MOODS_.filter((m) => Math.abs(MOVES[m].loop - EXERCISES[m].loop) > 0.01);
  rule('Every exercise has a counter', !missing.length && !wrong.length && new Set(all.map((p) => p.mood)).size === 12, `${new Set(all.map((p) => p.mood)).size} exercises${missing.length ? `, no counter for ${missing.map((p) => p.name)}` : ''}${wrong.length ? `, another loop than the coach for ${wrong}` : ''}`);
  const total = plan({ minutes: 10 }).reduce((a, p) => a + p.seconds, 0);
  rule('Length of the plan', Math.abs(total - 600) < 1, `10 minutes are ${Math.round(total)} seconds`);
}

// People who copy the coach: a good camera, a poor one that stands low and near, and a slow one. Smaller movements, other bodies, quicker and slower
const CAMERAS = [
  ['30 pictures a second', { fps: 30 }], ['20 a second, low, near and shaky', { fps: 20, view: { far: 2.6, high: 0.7, middle: 1.15, shaky: 2 } }], ['14 a second', { fps: 14 }],
];
const PEOPLE = [{ look: 0 }, { look: 5, view: { share: 0.85 }, speed: 0.9 }, { look: 4, speed: 1.1 }, { look: 1, view: { share: 0.9 }, late: 0.7 }];
for (const mood of MOODS_.filter((m) => m.includes(only))) {
  const h = EXERCISES[mood], loops = h.hold ? 2 : 6, misses = [], still = [], other = [];
  let runs = 0, good = 0, slow = 0;
  for (const [name, cam] of CAMERAS) for (const [i, who] of PEOPLE.entries()) {
    const speed = who.speed || 1, long = (loops * h.loop) / speed, view = { ...cam.view, ...who.view };
    const r = train({ ...cam, ...who, view, seed: i + 1, parts: once(mood), seconds: long + 2.4, what: (s) => (s > 0 && s < long - 0.05 ? mood : 'stand') });
    const want = h.hold ? loops * h.each : loops * h.each, near = h.hold ? 5 : mood === 'coachSteps' ? 2 : 1; // a wide step is sometimes told as two by the camera side
    runs++;
    if (Math.abs(r.count - want) <= near) good++; else misses.push(`${name}, person ${i + 1}: ${r.count} of ${want}`);
    if (list) console.log(`     ${mood} ${name}, person ${i + 1}: ${r.count} of ${want} ${JSON.stringify(r.events)}`);
  }
  for (const [i, [name, cam]] of CAMERAS.entries()) {
    const r = train({ ...cam, seed: 40 + i, parts: once(mood), seconds: 20, what: () => 'stand' });
    if (r.count) still.push(`${name}: ${r.count}`);
  }
  rule(`${mood.slice(5)}`, good >= runs - 1 && !still.length, `${good} of ${runs} people counted right${misses.length ? ` (${misses.join('; ')})` : ''}, standing still ${still.length ? `counted ${still.join(', ')}` : 'counts nothing'}`);
}


if (!only || only === 'rules') {
  const near = (a, b, most) => Math.abs(a - b) <= most, hand = (gym, i) => gym.me.p[i * 3 + 1], notes = (r, text) => r.c.cards.filter((k) => k.note === text), lines = (r, text) => r.c.said.filter((l) => l.t === text);

  // The mirror: how far the figure's joints are from the player's, turned round, with 60 ms on the way. Also without the feet, as with most laptops
  for (const [name, view] of [['The mirror looks like the player', {}], ['The same when the feet are out of the picture', { far: 2.35, middle: 1.3 }]]) {
    const JOINTS = { hands: [B.handL, B.handR], elbows: [B.elbowL, B.elbowR], shoulders: [B.armL, B.armR], knees: [B.kneeL, B.kneeR] }, words = [];
    const OTHER = Object.fromEntries(Object.values(JOINTS).flatMap(([l, r]) => [[l, r], [r, l]]));
    let worst = 0, broken = 0;
    for (const mood of MOODS_) {
      const sum = {};
      let n = 0;
      train({ parts: once(mood), seconds: 2 * EXERCISES[mood].loop + 1, late: 0, view, what: (s) => (s > 0 ? mood : 'stand'), each: (s, gym, c, person) => {
        const p = person.p, q = gym.me.p;
        for (const v of q) if (!Number.isFinite(v)) broken++;
        if (s < 1) return;
        n++;
        for (const [part, bones] of Object.entries(JOINTS)) for (const b of bones) sum[part] = (sum[part] || 0) + Math.hypot(p[b * 3] - p[0] + q[OTHER[b] * 3] - q[0], p[b * 3 + 1] - q[OTHER[b] * 3 + 1]) / 2;
      } });
      const far = Object.entries(sum).map(([part, v]) => [part, (100 * v) / n]), most = Math.max(...far.map((f) => f[1]));
      worst = Math.max(worst, most - (['coachJacks', 'coachKnees'].includes(mood) ? 7 : 0)); // there the hands fly at 5 metres a second, so a delay of 15 ms is 7 cm
      words.push(`${mood.slice(5)} ${Math.round(most)}`);
      if (list) console.log(`     mirror ${mood}: ${far.map(([part, v]) => `${part} ${v.toFixed(1)} cm`).join(', ')}`);
    }
    rule(name, worst < 13 && !broken, `the worst joint of each exercise is off by ${words.join(', ')} cm on average, as seen on the screen${broken ? `, ${broken} broken numbers` : ''}`);
  }
  { // raise the right hand, and the hand on the right of the screen goes up
    let up = 0, down = 0, right = 0, left = 0;
    train({ parts: once('coachSide'), seconds: 2, what: (s) => (s > 0 ? 'coachSide' : 'stand'), late: 0, each: (s, gym, c, person) => { if (s < 1.5) return; const x = gym.me.root.position.x; up = hand(gym, B.handL); down = hand(gym, B.handR); right = -gym.me.p[B.handL * 3]; left = person.p[B.handR * 3 + 1]; if (x > -0.5) up = 0; } });
    rule('Right is right', left > 1.7 && up > 1.6 && down < 1.2 && right > -0.6, `the right hand is ${left.toFixed(2)} m high, the figure's hand on the right of the screen ${up.toFixed(2)} m, the other one ${down.toFixed(2)} m`);
  }
  { // knees bend, feet leave the floor, steps move the figure
    const low = { hip: 9, high: 0, x: [0, 0] }, look = (s, gym) => { low.hip = Math.min(low.hip, gym.me.p[1]); low.high = Math.max(low.high, gym.me.root.position.y || gym.me.y); low.x = [Math.min(low.x[0], gym.me.x + 0.95), Math.max(low.x[1], gym.me.x + 0.95)]; };
    train({ parts: once('coachSquats'), seconds: 8, what: (s) => (s > 0 ? 'coachSquats' : 'stand'), each: look });
    const deep = low.hip;
    train({ parts: once('coachJacks'), seconds: 6, what: (s) => (s > 0 ? 'coachJacks' : 'stand'), each: look });
    train({ parts: once('coachSteps'), seconds: 6, what: () => 'stand', side: (s) => 0.5 * Math.sin(s * 1.5), each: look });
    rule('Squats go down, jumps go up, steps go sideways', deep < 0.68 && low.high > 0.06 && low.x[0] < -0.25 && low.x[1] > 0.25, `hips down to ${deep.toFixed(2)} m, ${Math.round(100 * low.high)} cm off the floor, from ${low.x.map((x) => x.toFixed(2)).join(' to ')} m`);
  }
  { // side to side at an even pace: the figure glides, also with a slow camera whose pictures come late
    const words = [];
    let fine = true;
    for (const [fps, delay] of [[30, 45], [15, 60], [10, 90]]) {
      const way = [], side = (s) => 0.5 * Math.sin(s * 1.9);
      train({ parts: once('coachSteps'), seconds: 14, fps, delay, what: () => 'stand', side, each: (s, gym) => { if (s > 2) way.push([gym.me.x, side(s)]); } });
      const hops = way.slice(1).map((q, i) => [Math.abs(q[0] - way[i][0]), 0.8 * Math.abs(q[1] - way[i][1])]).filter((q) => q[1] > 0.006), stuck = hops.filter((q) => q[0] < 0.001).length / hops.length, most = Math.max(...hops.map((q) => q[0]));
      fine &&= stuck < 0.1 && most < 0.035;
      words.push(`${fps} a second: ${Math.round(100 * stuck)}% and ${(100 * most).toFixed(1)} cm`);
    }
    rule('The figure glides', fine, `how often it stands still on the way, and its biggest hop from one picture to the next. ${words.join(', ')}`);
  }
  { // the time of an exercise waits for two repeats, but no longer than 8 seconds
    const a = train({ parts: once('coachCircles', 30), seconds: 14, what: (s) => (s > 1.5 ? 'coachCircles' : 'stand') }), b = train({ parts: once('coachCircles', 30), seconds: 14, what: () => 'stand' });
    rule('The time waits for two repeats', near(a.gym.workout.wait, a.counts[1], 0.1) && near(b.gym.workout.wait, 8, 0.1) && near(b.gym.workout.left, 24, 0.2) && notes(b, 'Do two, then the time starts').length > 0, `it started after ${a.gym.workout.wait.toFixed(1)} s, at the second circle, and after ${b.gym.workout.wait.toFixed(1)} s when nobody copies`);
  }
  { // the knees are below the picture
    const legless = { far: 1.9, high: 1, middle: 1.5 }, tip = 'Step back until I can see your knees';
    const r = train({ parts: once('coachSquats', 40, { kind: 'move' }), seconds: 26, view: legless, what: (s) => (s < 11 ? 'coachSquats' : 'coachJacks') });
    const first = notes(r, tip)[0], swap = r.c.cards.find((k) => k.name !== 'coachSquats');
    rule('Knees out of view', first && first.at < 3.5 && first.count === null && lines(r, tip).length === 1 && swap && near(swap.at, 10.3, 1.2) && r.count > 5, `says so after ${first ? first.at.toFixed(1) : '?'} s, count ${first && first.count}, changes to ${swap ? `${swap.name} after ${swap.at.toFixed(1)} s` : 'nothing'}, which then counts ${r.count}`);
    // The new exercise begins with the time that is left, and so does its goal
    let time = 0;
    const late = train({ parts: once('coachSquats', 30, { kind: 'move' }), seconds: 40, view: (s) => (s < 14 ? {} : legless), what: (s) => (s < 22 ? 'coachSquats' : 'coachJacks'), each: (s, gym) => { if (!time && gym.workout.part.mood === 'coachJacks') time = gym.workout.left; } }), done = late.c.cards.filter((k) => k.name === 'Jumping jacks').pop();
    rule('A goal that can be reached', time > 5 && done && done.goal > 1 && done.goal <= Math.ceil(time / 1.2) && late.gym.done['Jumping jacks'] >= done.goal, `${time.toFixed(0)} s are left for ${done && done.goal} jumping jacks, ${late.gym.done['Jumping jacks']} counted`);
    const back = train({ parts: once('coachSquats', 40, { kind: 'move' }), seconds: 22, view: (s) => (s < 5 ? legless : {}), what: () => 'coachSquats' }); // steps back when told
    const last = notes(back, tip).pop(), later = back.c.cards.find((k) => k.at > 6.2);
    rule('Knees back in view', last && last.at < 6 && later.note !== tip && back.gym.workout.part.name === 'coachSquats' && back.count >= 4, `the message is gone, still squats, ${back.count} counted`);
  }
  { // nobody there for a while
    const text = 'I can\'t see you. Step into view', r = train({ parts: once('coachCircles', 40), seconds: 20, what: () => 'coachCircles', gone: (s) => s > 8 && s < 12 }), seen = r.c.cards.filter((k) => k.note === text);
    rule('Out of view', seen.length > 0 && near(seen[0].at, 8.7, 0.3) && r.c.cards.at(-1).note !== text && seen.every((k) => k.count >= 2) && lines(r, text).length === 1, `says so after ${seen.length ? (seen[0].at - 8).toFixed(1) : '?'} s, keeps the count at ${seen.length ? seen[0].count : '?'}, goes on afterwards (${r.count})`);
  }
  { // fetching some water in a rest: no voice. But whoever isn't back when the next exercise begins is called
    const text = 'I can\'t see you. Step into view', r = train({ parts: [{ mood: 'coachBreathe', seconds: 15, kind: 'rest' }, { mood: 'coachCircles', seconds: 40 }], seconds: 24, what: () => 'stand', gone: (s) => (s > 3 && s < 7) || (s > 9 && s < 19) }), said = lines(r, text);
    rule('Away in a rest', said.length === 1 && near(said[0].at, 16, 0.5), `${said.length ? `called after ${said.map((l) => l.at.toFixed(1)).join(' and ')} s` : 'never called'}, the exercise begins after 15 s`);
  }
  { // calories run on, and quick arms are no swings
    const r = train({ parts: once('coachCircles', 60), seconds: 40, what: () => 'coachCircles', each: (s, gym, c) => { if (Math.random() < 0.02) c.options.effort.add(0, 'swing'); } }), p = r.c.options.effort.people[0];
    const stretch = train({ parts: once('coachLeg', 60), seconds: 40, what: () => 'coachLeg' }).c.options.effort.people[0], idle = train({ parts: once('coachCircles', 60), seconds: 40, what: () => 'stand' }).c.options.effort.people[0];
    rule('Calories', p.active > 38 && p.swing === 0 && p.kcal > 2.8 && p.kcal < 5 && stretch.active > 36 && idle.active < 10, `40 seconds of arm circles are ${p.kcal.toFixed(1)} kcal and ${Math.round(p.active)} active seconds, of calf stretches ${stretch.kcal.toFixed(1)} and ${Math.round(stretch.active)}, of standing ${idle.kcal.toFixed(1)} and ${Math.round(idle.active)}. Swings: ${p.swing}`);
  }
  { // advice: only when something is missing, one line at a time
    const lacks = Object.values(EXERCISES).map((e) => e.lack).filter(Boolean), helped = [], tooSoon = [], good = [];
    for (const [mood, share] of [['coachSquats', 0.45], ['coachLunges', 0.3], ['coachCircles', 0.55], ['coachJacks', 0.5]]) {
      const r = train({ parts: once(mood, 60), seconds: 40, view: { share }, what: () => mood }), said = r.c.said.filter((l) => l.t === EXERCISES[mood].lack);
      helped.push([mood, said.length, said.length > 1 ? Math.min(...said.slice(1).map((l, i) => l.at - said[i].at)) : 99]);
      const all = r.c.said.slice(1);
      for (let i = 1; i < all.length; i++) if (all[i].at - all[i - 1].at < 5.99) tooSoon.push(all[i].t);
    }
    for (const mood of MOODS_) for (const l of train({ parts: once(mood, 60), seconds: 25, what: () => mood }).c.said) if (lacks.includes(l.t) || l.t === 'The tip') good.push(`${mood}: ${l.t}`);
    const still = train({ parts: once('coachSquats', 60), seconds: 25, what: () => 'stand' });
    rule('Advice', helped.every(([, n, gap]) => n > 0 && n < 4 && gap > 14.9) && !tooSoon.length && !good.length && lines(still, 'The tip').length > 0, `too small: ${helped.map(([m, n]) => `${m.slice(5)} ${n}x`).join(', ')}; done well: ${good.join(', ') || 'nothing to say'}; standing still: the tip ${lines(still, 'The tip').length}x${tooSoon.length ? `; too soon: ${tooSoon}` : ''}`);
  }
  { // two strong minutes: praise
    const r = train({ parts: once('coachSquats', 60), seconds: 40, what: () => 'coachSquats' }), praise = r.c.said.filter((l) => /^(Five|Ten)!/.test(l.t)), ticks = r.c.heard.filter((h) => h.k === 'move' || h.k === 'perfect').length;
    rule('Praise and a tick', praise.length === 2 && ticks === r.count && r.c.calls.length === 0, `${praise.map((l) => `"${l.t}" at ${l.at.toFixed(0)} s`).join(', ')}, ${ticks} ticks for ${r.count} squats, ${r.c.calls.length} words in the middle`);
  }
  { // a real person who does nothing of all this: walks, waits, swings. Their turning in a swing may look like a twist
    const file = new URL('./recordings/person-10fps.json.gz', import.meta.url);
    if (existsSync(file)) {
      const { frames } = JSON.parse(gunzipSync(readFileSync(file))), wrong = [];
      let seconds = 0;
      for (const mood of MOODS_.filter((m) => m !== 'coachTwists')) {
        const pipe = new Pipeline({}), puppet = new Puppet(), reps = new Reps(), me = new Athlete({ gear: 'none' });
        let n = 0, before = 0;
        reps.start(mood);
        for (const [t, aspect, ...people] of frames) {
          const r = pipe.frame(t, people.slice(0, 1).map((p) => Array.from({ length: 33 }, (_, i) => ({ x: p[i * 4], y: p[i * 4 + 1], z: p[i * 4 + 2], visibility: p[i * 4 + 3] }))), aspect, 120);
          if (!pipe.ready) { before = t; continue; }
          if (r.players[0]) puppet.feed(r.players[0], r.bodies[0], t);
          for (const m of r.moves) n += reps.moved(m.kind, t / 1000);
          const dt = (t - before) / 1000, track = puppet.whole(t, true);
          before = t;
          seconds += dt / 11;
          n += reps.next(track, puppet.x, t / 1000, dt);
          me.place(0, track ? track.up : 0, 0, Math.PI); me.whole(track); me.update(dt, t / 1000);
          if (!Number.isFinite(me.p[0] + me.p[B.handL * 3] + me.p[B.kneeR * 3 + 1] + me.p[B.footL * 3 + 2])) wrong.push(`${mood}: a broken number`);
        }
        if (n > 3) wrong.push(`${mood} ${n}`);
      }
      rule('A real person who does other things', !wrong.length, `${Math.round(seconds)} seconds of the recording${wrong.length ? `, wrong: ${[...new Set(wrong)].slice(0, 6).join(', ')}` : ', at most 3 false repeats for any exercise'}`);
    }
  }
  { // mouse and keys: nobody to look for
    const c = court({ timing: { wait: 0, lag: 0 } }), gym = new Gym(c, { minutes: 10, warm: true, cool: true }), puppet = new Puppet();
    for (let i = 0; i < 60 * 40; i++) { c.clock += 1 / 60; gym.train(1 / 60); if (gym.coaching) gym.lead(1000 + i * 16.7, 1 / 60, [puppet]); }
    rule('Mouse and keys', c.cards.length > 10 && c.cards.every((k) => (!k.note || k.note.startsWith('Next')) && (k.name === 'Side-steps' || k.count === null)) && gym.workout.i === 1, `no message, a dash instead of a count, and the time runs at once`);
  }
  { // the whole ten minutes, copied from beginning to end
    const wrong = [], seen = {};
    let gymNow = null, part = null, kcal = 0;
    const r = train({ fps: 20, seconds: 900, plan: { minutes: 10 }, late: 0, what: () => (gymNow && gymNow.coaching && gymNow.workout.part.kind !== 'rest' ? gymNow.workout.part.mood : 'stand'), each: (s, gym, c) => {
      gymNow = gym;
      const w = gym.workout;
      if (part && w.part !== part) { const [p, n, goal] = part.end; if (p.kind !== 'play' && p.kind !== 'rest') { seen[p.name] = `${n}/${goal}`; if (n < goal) wrong.push(`${p.name} ${n} of ${goal}`); } }
      part = w.part; part.end = [w.part, w.count, w.goal];
      if (![gym.me.x, gym.me.p[0], gym.me.p[1], gym.coach.p[30], c.options.effort.people[0].kcal].every(Number.isFinite)) wrong.push('a broken number');
      if (c.card && gym.coaching !== !!c.card) wrong.push('the card stays');
      kcal = c.options.effort.sum('kcal');
    } });
    const stats = r.gym.stats();
    for (let i = 0; i < 60; i++) r.gym.lead(1e6 + i * 16, 1 / 60, [r.puppet]);
    rule('A whole workout', r.c.state === 'done' && !wrong.length && stats.length === 3 && Number(stats[0].value) > 80 && near(r.gym.me.x, 0, 0.01), `${Math.round(r.c.clock)} s, ${Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(', ')}; ${stats.map((k) => `${k.label} ${k.value}`).join(', ')}; ${Math.round(kcal)} kcal${wrong.length ? `; wrong: ${[...new Set(wrong)].slice(0, 5).join(', ')}` : ''}`);
  }
}

console.log(failed ? `FAIL coach: ${failed} rules` : 'PASS coach');
if (failed) process.exitCode = 1;
