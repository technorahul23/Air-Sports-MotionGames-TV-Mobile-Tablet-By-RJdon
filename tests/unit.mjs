// Rules that need no browser: the mode decision, frame counting, the binary messages and the shot test.
import assert from 'node:assert/strict';
import { decide, FrameMeter, median } from '../site/js/check.js';
import { packDot, packPing, packPose, unpack, isNewer, asBuffer, DOT, PING, POSE } from '../site/js/packets.js';
import { ShotTest, STAGES } from '../site/js/shottest.js';
import { lesson, loopTime, pathOf, stand } from '../site/js/lesson.js';
import { Pipeline } from '../site/js/pipeline.js';
import { KEY } from '../site/js/body.js';
import { pose } from './body.mjs';

const run = (fps, lite = false, slowest = fps) => ({ fps, lite, slowest });
assert.equal(decide(false, []).mode, 'laptop');
assert.equal(decide(true, [run(58)]).mode, 'tv720');
assert.equal(decide(true, [run(49.6)]).mode, 'tv720', 'a 50 Hz TV must pass');
assert.equal(decide(true, [run(41), run(55)]).mode, 'tv720');
assert.equal(decide(true, [run(30), run(38), run(52, true)]).mode, 'tv540');
assert.equal(decide(true, [run(20), run(24), run(40, true)]).mode, 'laptop');
assert.equal(decide(true, []).mode, 'crashed');
assert.match(decide(true, [run(56, false, 31)]).text, /dipped to 31/);

const steady = new FrameMeter();
for (let i = 0; i <= 600; i++) steady.add((i * 1000) / 60);
assert.equal(Math.round(steady.fps), 60);
assert.ok(steady.slowest >= 59);
const stall = new FrameMeter();
for (let t = 0; t < 2000; t += 20) stall.add(t);
stall.add(4500);
assert.equal(stall.slowest, 0, 'a freeze longer than a second counts as zero');

const p = unpack(packDot(65535, 12.5, 0.25, 0.75, true));
assert.deepEqual([p.type, p.seq, p.time, p.x, p.y, p.down], [DOT, 65535, 12.5, 0.25, 0.75, true]);
assert.equal(unpack(packDot(1, 0, 7, -3, false)).x, 1, 'positions stay on screen');
assert.equal(unpack(packDot(1, 0, NaN, 0, false)), null);
assert.equal(unpack(new ArrayBuffer(3)), null);
assert.equal(unpack(packPing(PING, 99, 1234.5)).clock, 1234.5);
const points = Array.from({ length: 13 }, (_, i) => ({ x: i / 20 - 0.3, y: 0.4 - i / 20, ok: i % 2 === 0 }));
const how = { x: -0.734, up: 0.25, crouch: 0.4, lean: -0.31, knees: true, run: 0.75 };
const sent = packPose(7, 55.5, [null, points], [{ player: 1, id: 300, at: 44.25 }], [null, how]);
const back = unpack(sent);
assert.equal(sent.byteLength, 14 + 62 + 11, 'a player is 13 points and 7 bytes of how the body moves');
assert.deepEqual([back.type, back.seq, back.time, back.players[0], back.starts], [POSE, 7, 55.5, null, [{ player: 1, id: 300, at: 44.25 }]]);
back.players[1].forEach((q, i) => assert.ok(Math.abs(q.x - points[i].x) < 2e-4 && Math.abs(q.y - points[i].y) < 2e-4 && q.ok === points[i].ok));
assert.equal(back.bodies[0], null);
for (const k of Object.keys(how)) assert.ok(Math.abs(back.bodies[1][k] - how[k]) < 0.005, `the body's ${k} arrived as ${back.bodies[1][k]}`);
const two = unpack(packPose(8, 60, [points, points], [], [{ ...how, run: 0, knees: false }, how]));
assert.deepEqual([two.bodies[0].knees, two.bodies[0].run, two.bodies[1].knees, two.starts.length, two.players.every(Boolean)], [false, 0, true, 0, true]);
assert.equal(unpack(sent.slice(0, 60)), null, 'cut-off packets are ignored');

// The whole shot test on a made-up clock: practice first, then right shots, one miss, one wrong, one late, and a false swing at the end
const WANT = ['smash', 'clear', 'drive', 'drop', 'smash'];
const ring = (type) => pathOf(type)[0], OUT = [0.3, 0.5]; // the hand in a shot's ring, and in none of them
const test = new ShotTest(0, () => 0.5), order = [];
let beeps = 0, tried = 0;
for (let t = 0; test.phase !== 'done'; t += 20) {
  assert.ok(t < 500000, 'the shot test never ends');
  const news = test.tick(t, ring(WANT[test.stage])), want = WANT[test.stage];
  if (news && news !== 'go') order.push(news);
  if (news === 'try') tried = t;
  if (test.phase === 'watch') test.shot('drive', t); // copying the example must count for nothing
  if (test.phase === 'try' && test.stage !== 2) { // nobody gets the drive right: practice must still end
    if (t === tried + 1000) { assert.ok(test.shot(test.stage ? 'smash' : 'drive', t)); assert.deepEqual([test.view.right, test.view.marks.length, !!test.view.tip], [false, 0, true]); }
    if (t === tried + 2000) { assert.ok(test.shot(want, t)); assert.deepEqual([test.view.right, test.view.more, test.view.marks.length, test.view.tip], [true, true, 1, '']); }
    if (t === tried + 3000) { assert.ok(test.shot(want, t)); assert.deepEqual([test.view.right, test.view.more], [true, false]); }
    if (t === tried + 3200) { assert.ok(!test.shot('drive', t)); assert.ok(test.view.right, 'too late to spoil it'); }
  }
  if (news === 'nudge') assert.deepEqual([test.view.last, test.view.tip], ['missed', 'Swing faster, right across']);
  if (news !== 'go') continue;
  beeps++;
  if (beeps === 3) continue;
  test.shot(beeps === 14 ? 'drive' : want, t + 600);
  if (beeps < 6 || beeps > 40) test.shot('drop', t + 1500); // a second swing after the same beep is an extra, or a false one in the last part
}
assert.equal(beeps, 41);
assert.equal(order.join(' '), 'try ready stage try ready stage try nudge nudge nudge nudge ready stage try ready stage done', 'four hints for someone whose swings are not seen');
assert.deepEqual(test.summary.map((s) => s.score), ['9/10', '9/10', '10/10', '10/10', '2 false']);
assert.deepEqual(test.summary.map((s) => s.detail).slice(0, 2), ['1 missed, 4 other swings between beeps', '1 read as drive']);
for (const s of STAGES) if (s.type) { const [a, b] = [ring(s.type), pathOf(s.type)[40]]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.2 * s.near + 0.1, `after a ${s.type} the hand must be out of its ring`); }

// Practises until it's time for the first beep, and returns when that part begins
const learn = (q) => { for (let t = 0; q.phase !== 'ready' && t < 60000; t += 10) { q.tick(t, ring('smash')); if (q.phase === 'try') q.shot('smash', t); } return q.until; };

// Swings just before the beep count for it, although they arrive while the test is still waiting. Earlier ones are extras.
const eager = new ShotTest(0, () => 0);
let due = learn(eager) + 500;
for (let t = due - 4500, n = 0; eager.stage === 0; t += 10) {
  assert.ok(t < 200000, 'the early swings never end');
  if (n < 10 && eager.phase !== 'go' && t === due - 30) eager.shot('smash', due - 80);
  if (n === 2 && t === due - 600) eager.shot('drive', t - 40);
  if (eager.tick(t, ring('smash')) === 'go') { n++; due = t + 10 + 600 + 700 + 500; }
}
assert.deepEqual([eager.summary[0].score, eager.summary[0].detail], ['10/10', '1 other swing between beeps']);

// Someone who lets the arm fall and brings it back up fast: the beep waits for the hand, and the way back is never the answer
const real = new ShotTest(0, () => 0);
let beep = learn(real) - 4500, count = 0;
for (let t = beep; real.stage === 0; t += 20) {
  const since = t - beep;
  assert.ok(t < 200000, 'the beeps never end');
  if (count && since === 1200) real.shot('smash', t);
  if (count && since === 2900) real.shot('clear', t);
  if (real.tick(t, count && since > 1000 && since < 3000 ? OUT : ring('smash')) !== 'go') continue;
  assert.ok(!count || since >= 3500, `beep after ${since} ms, before the hand had rested`);
  count++;
  beep = t;
}
assert.deepEqual([real.summary[0].score, real.summary[0].detail], ['10/10', '9 other swings between beeps']);

// The hand never gets to the ring: one reminder, then the beep comes anyway. While the player is out of view nobody calls tick(),
// and once they are back it gets them ready again instead of beeping at once.
for (const [leaves, want] of [[Infinity, 'place 2500, go 8000'], [1000, 'back 20000, place 27500, go 33000']]) {
  const lost = new ShotTest(0, () => 0), news = [], start = learn(lost);
  for (let t = start - 4500; t < start + 34000 && news.length < want.split(',').length; t += 100) {
    if (t - start > leaves && t - start < 20000) continue;
    const n = lost.tick(t, null);
    if (n) news.push(`${n} ${t - start}`);
  }
  assert.equal(news.join(', '), want);
}

// Practice judges only swings that start in the ring. Bringing the arm back afterwards says nothing.
const pupil = new ShotTest(0);
let t0 = 0;
for (; pupil.phase !== 'try'; t0 += 20) pupil.tick(t0, OUT);
const wait = (ms, hand) => { for (const end = t0 + ms; t0 < end; t0 += 20) pupil.tick(t0, hand); };
wait(4000, OUT);
assert.ok(pupil.shot('smash', t0));
assert.deepEqual([pupil.view.last, pupil.view.tip, pupil.view.marks.length], ['unplaced', 'Hand up by your ear', 0]);
wait(3000, ring('smash'));
wait(400, OUT);
assert.ok(pupil.shot('smash', t0) && pupil.view.more);
wait(1500, OUT);
assert.ok(!pupil.shot('clear', t0) && pupil.view.right, 'the arm coming back was judged');
wait(1000, ring('smash'));
assert.ok(pupil.view.ring.in && pupil.shot('smash', t0) && !pupil.view.more);

// The page is hidden for 30 seconds in the middle of a try, and again after the tenth: nothing is lost, missed or asked twice
const away = new ShotTest(0, () => 0);
let gone = 0, tries = 0;
const said = [];
for (let t = learn(away) - 4000; away.stage === 0; t += 10) {
  assert.ok(t < 200000, 'the interrupted test never ends');
  const news = away.tick(t + gone, ring('smash'));
  if (news) said.push(news);
  if (news !== 'go') continue;
  tries++;
  if (tries === 4) { gone += 30000; continue; }
  away.shot('smash', t + gone + 300);
  if (tries === 11) gone += 30000;
}
assert.deepEqual([away.summary[0].score, tries, said.filter((n) => n === 'back').length], ['10/10', 11, 1]);
// Each new start or restart of a part has its own start time, so the screens begin the example again
const again = new ShotTest(0), first = again.view.from;
again.tick(100);
assert.equal(again.tick(40000), 'stage');
assert.ok(first === 0 && again.view.from === 40000);

// What the example shows must be what the detector reads: each time round at real speed is that shot, and slow motion is nothing
for (const type of ['smash', 'clear', 'drive', 'drop']) for (const hand of ['right', 'left']) for (const fps of [30, 24, 20]) {
  const pipe = new Pipeline({ hands: [hand] }), got = [], first = loopTime(type, true), loops = 6;
  for (let t = -4000; t < first + loops * loopTime(type); t += 1000 / fps) {
    for (const e of pipe.frame(t, [pose({ hand: lesson(type, t).hand, side: hand })], 4 / 3, 120).events) if (e.kind === 'shot') got.push(e);
  }
  assert.equal(got.filter((e) => e.at < first).length, 0, `the slow ${type} was read as a swing`);
  assert.deepEqual(got.map((e) => e.type), Array(loops).fill(type), `the ${type} example, ${hand} hand, ${fps} FPS`);
}
assert.equal(stand([0.5, 0.3]).length, KEY.length);
for (const [side, wrist, sign] of [['right', 6, -1], ['left', 5, 1]]) assert.deepEqual([stand([0.5, 0.3], side)[wrist].x, stand([0.5, 0.3], side)[wrist].y], [sign * 0.5, 0.3]);
assert.ok(isNewer(0, 65535) && isNewer(5, -1) && !isNewer(4, 5) && !isNewer(5, 5));
assert.equal(asBuffer(new Uint8Array([1, 2, 3]).subarray(1)).byteLength, 2);
assert.equal(asBuffer({ t: 'hello' }), null);
assert.equal(median([9, 1, 5]), 5);
console.log('PASS unit rules');
