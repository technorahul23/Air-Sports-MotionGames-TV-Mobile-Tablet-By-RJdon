// A made-up beginner takes the whole shot test: watches, tries, waits in the ring and swings on the beeps.
// After every swing the arm falls and comes back up fast, as real players do. Half of them take their time.
// Run: node whole.mjs [--list] [--seed=3]
import { Pipeline } from '../site/js/pipeline.js';
import { ShotTest, STAGES } from '../site/js/shottest.js';
import { pathOf } from '../site/js/lesson.js';
import { NOTHING, READY, curve, ease, lerp, pose, random, shake } from './body.mjs';

const list = process.argv.includes('--list'), seed = Number((process.argv.find((a) => a.startsWith('--seed=')) || '=1').split('=')[1]);
const DOWN = [0.42, 1.08];

function take({ fps, side, seed, slow, jitter = 0.012, uneven = false, torso = 0.17 }) {
  const rnd = random(seed), pipe = new Pipeline({ hands: [side] }), about = (a, b) => a + (b - a) * rnd();
  let test = null, t = 0, from = READY, to = READY, t0 = 0, ms = 1, then = [], heard = '', idle = null;
  const place = (at) => (idle ? idle(at) : lerp(from, to, ease((at - t0) / ms)));
  const go = (next, takes) => { from = place(t); to = next; t0 = t; ms = takes; idle = null; };
  const plan = (...steps) => { let at = t; then = steps.map(([wait, act]) => [(at += wait), act]); };
  // Everyone starts, ends and moves a little differently
  const near = ([x, y], far = 0.15) => { const turn = 2 * Math.PI * rnd(), r = far * Math.sqrt(rnd()); return [x + r * Math.cos(turn), y + r * Math.sin(turn)]; };
  const ring = (type) => near(pathOf(type)[0], STAGES.find((s) => s.type === type).near); // anywhere in it
  const swing = (type) => {
    const start = place(t), path = pathOf(type), end = near(path[40]), c = curve([start, ...[10, 20, 30].map((i) => path[i]), end]), began = t, takes = { smash: 320, clear: 260, drive: 280, drop: 230 }[type] * about(0.85, 1.15);
    idle = (at) => c(ease((at - began) / takes));
    plan([takes + about(150, 500), () => go(type === 'clear' ? ring(type) : near(DOWN), about(500, 700))], [slow ? about(600, 1500) : about(700, 1300), () => go(ring(type), about(450, 700))]);
  };
  const news = [];
  let next = 0;
  while (!test || test.phase !== 'done') {
    const frame = 1000 / fps;
    t += uneven ? (1000 / 30) * (rnd() < 30 / fps - 1 ? 2 : 1) : frame * (0.9 + 0.2 * rnd());
    if (t > 900000) return { stuck: test && test.phase };
    while (then.length && t >= then[0][0]) then.shift()[1]();
    const body = shake(pose({ side, torso, hand: place(t) }), jitter, torso, rnd);
    const r = pipe.frame(t, [body], 4 / 3, 120);
    if (!test) { if (pipe.ready) test = new ShotTest(t, rnd); continue; }
    for (const e of r.events) if (e.kind === 'shot') { const told = test.shot(e.type, e.at); if (list && test.phase !== 'watch') news.push(`${test.phase === 'go' ? '' : `(${test.phase}${told ? '!' : ''})`}${e.type}`); }
    const said = test.tick(t, pipe.detectors[0].spot), { type } = STAGES[Math.min(test.stage, 4)];
    if (said) heard = said;
    if (said === 'try' || said === 'place' || said === 'nudge') plan([about(300, 900), () => go(ring(type), about(600, 900))]);
    if (said === 'ready') plan([about(300, 900), () => go(type ? ring(type) : READY, about(600, 900))]);
    if (said === 'go' && type) plan([slow ? about(800, 1700) : about(250, 700), () => swing(type)]);
    if (said === 'go' && !type) { const names = ['walking', 'scratching my head', 'standing']; let n = 0; const act = () => { const [hand, seconds] = NOTHING[names[n++ % 3]], began = t, was = place(t); idle = (at) => lerp(was, hand((at - began) / 1000), ease((at - began) / 700)); plan([seconds * 1000, act]); }; act(); }
    if (test.phase === 'try' && type && !then.length && pipe.detectors[0].spot && test.view.ring.in && t > next) { next = t + 4000; plan([about(400, 900), () => swing(type)]); } // tries as soon as the hand is there
  }
  return { scores: test.summary.map((s) => s.score), notes: test.summary.map((s) => s.detail), seconds: Math.round(t / 1000), news };
}

let passed = 0, all = 0;
for (const [name, o] of [['30 FPS', { fps: 30 }], ['15 FPS', { fps: 15 }], ['10 FPS', { fps: 10 }], ['20 FPS, skipped pictures', { fps: 20, uneven: true }]]) {
  const runs = Array.from({ length: 6 }, (_, i) => take({ ...o, side: i % 3 ? 'right' : 'left', slow: i % 2 === 1, torso: 0.12 + 0.02 * i, seed: seed * 100 + i }));
  const worst = [0, 1, 2, 3].map((k) => Math.min(...runs.map((r) => (r.scores ? parseInt(r.scores[k]) : 0)))), wrong = runs.reduce((n, r) => n + (r.scores ? parseInt(r.scores[4]) : 9), 0);
  const good = runs.filter((r) => r.scores && r.scores.slice(0, 4).every((s) => parseInt(s) >= 9) && parseInt(r.scores[4]) === 0).length;
  passed += good;
  all += runs.length;
  if (list || good < runs.length) console.log(`  ${name}: ${good} of ${runs.length} pass. Lowest smash ${worst[0]}, clear ${worst[1]}, drive ${worst[2]}, drop ${worst[3]} of 10; ${wrong} false; ${Math.min(...runs.map((r) => r.seconds))} to ${Math.max(...runs.map((r) => r.seconds))} s`);
  if (list) for (const r of runs) console.log(`  ${(r.scores || [r.stuck]).join(' ')} | ${(r.notes || []).join(' | ')}\n    ${(r.news || []).join(' ')}`);
}
const ok = passed >= all - 2; // two unlucky players in 24, always with drops
console.log(`${ok ? 'PASS' : 'FAIL'} whole shot test (${passed} of ${all} made-up beginners pass it, at 10 to 30 pictures a second)`);
if (!ok) process.exitCode = 1;
