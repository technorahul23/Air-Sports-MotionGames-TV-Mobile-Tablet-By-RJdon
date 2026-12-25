// Plays whole cricket matches with made-up batters, without a screen: "node cricket.mjs [--seed 3] [--list]"
// Checks the rules, that every kind of result happens, and that each level is fair.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Match, BALLS_EACH, WICKETS, LEVELS } from '../site/js/game/cricket.js';
import { dice } from './badminton.mjs';

// late: how late their swings are on average, spread: how much that varies, power, aim: whether they hit into gaps, legs: how fast they run on the spot,
// nerve: how many seconds to spare they want before they run, sleepy: how long they need to set off
export const BATTERS = {
  beginner: { late: 0.03, spread: 0.13, power: [0.3, 0.7], miss: 0.08, legs: 0.6, nerve: 0.6, sleepy: 1 },
  usual: { late: 0.01, spread: 0.075, power: [0.4, 0.9], miss: 0.03, legs: 0.75, nerve: 0.4, sleepy: 0.7 },
  greedy: { late: 0.01, spread: 0.07, power: [0.3, 0.8], miss: 0.03, legs: 0.7, nerve: -9, sleepy: 0.8, known: 0.22 }, // runs for everything, and its camera reads the shot late, or never
  far: { late: 0.06, spread: 0.045, power: [0.5, 1], miss: 0, legs: 0.8, nerve: 0.3, sleepy: 0.6, post: 0.15 }, // good, but the swing is known this much later: a casting screen or a slow camera
  obedient: { late: 0, spread: 0.05, power: [0.3, 0.8], miss: 0, legs: 0.75, obeys: 0.4 }, // runs exactly when the screen says RUN!, after this many seconds to react
  good: { late: 0, spread: 0.045, power: [0.5, 1], miss: 0.01, legs: 0.9, nerve: 0.25, sleepy: 0.5 },
};

export function play({ mode = 'solo', levels = ['medium', 'medium'], hands = ['right', 'right'], who = ['usual', 'usual'], fps = 60, random }) {
  const m = new Match({ mode, levels, hands, lag: 0.07, random }), seen = {}, gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += random(); return (s - 3) / 0.7071; };
  const count = (name) => (d) => { seen[name] = (seen[name] || 0) + 1; return d; };
  for (const name of ['guard', 'runup', 'tell', 'release', 'bounce', 'stroke', 'contact', 'launch', 'bend', 'bowled', 'keeper', 'rope', 'catch', 'drop', 'pick', 'throw', 'off', 'run', 'stay', 'runout', 'dead', 'over', 'change', 'end']) m.on(name, count(name));
  let t = 0, swing = null, tell = null, wait = 0, post = null, robbed = 0; // robbed: bowled although a good swing was on its way
  const words = [];
  m.on('bowled', () => { if (post && post.good) robbed++; });
  const kinds = {}, outRuns = new Map(); // a run finished before a run out still counts
  m.on('dead', ({ kind, how, runs }) => {
    if (kind === 'out' && runs) outRuns.set(m.side, (outRuns.get(m.side) || 0) + runs);
    const k = how || (kind === 'runs' ? `${runs} run${runs > 1 ? 's' : ''}` : kind); kinds[k] = (kinds[k] || 0) + 1; });
  m.on('release', () => {
    const b = BATTERS[who[m.human]];
    tell = null; wait = 0; post = null;
    if (random() < b.miss) { swing = null; return; }
    swing = m.now + (m.next.time + b.late + b.spread * gauss()) + 0.09; // cameras are late too
  });
  m.on('change', () => { m.second(); });
  m.start();
  for (let n = 0; m.phase !== 'over'; n++) {
    assert.ok(n < 400000, `the match hangs in "${m.phase}"`);
    t += 1 / fps;
    const b = BATTERS[who[m.human]];
    if (swing !== null && m.now >= swing) {
      if (b.post) post = { t, due: t + b.post, good: Math.abs(m.clock.at(t) - 0.09 - b.late - m.meet.at) < 0.08 }; else m.swing(m.human, t);
      swing = null;
      const power = b.power[0] + random() * (b.power[1] - b.power[0]); // like bat.js reads real swings: pushes stay down, big ones go up
      tell = b.known && random() < 0.2 ? null : { at: m.now + (b.known || 0.09) + (b.post || 0), power, dir: Math.max(-1, Math.min(1, gauss() * 0.45)), lift: Math.max(-1, Math.min(1, -0.75 + 1.6 * power + gauss() * 0.22)) };
    }
    if (post && t >= post.due) { m.swing(m.human, post.t); post = null; }
    if (tell && (m.now >= tell.at || (m.hold > t && !b.known))) { m.shot(m.human, tell.power, tell.dir, tell.lift); tell = null; }
    if (b.obeys) { // the words of ground.js, seen a moment ago
      words.push(m.phase === 'field' && m.play.end === 'field' && !m.play.catch && m.now - m.hitAt > 0.25 && m.safe);
      m.body(m.human, words[words.length - 1 - Math.round(b.obeys * fps)] ? b.legs : 0);
    } else if (m.phase === 'field') { wait += 1 / fps; m.body(m.human, wait > b.sleepy && m.play.end === 'field' && (m.runner.on || m.margin() > b.nerve) ? b.legs : 0); } else m.body(m.human, 0);
    m.update(t);
    const s = m.side;
    assert.ok(s.wickets <= WICKETS && s.balls <= BALLS_EACH && s.runs === s.log.reduce((a, q) => a + (q === 'W' ? 0 : q), 0) + (outRuns.get(s) || 0), 'the scorebook is wrong');
  }
  return { m, seen, kinds, seconds: t, robbed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const list = process.argv.includes('--list'), random = dice(Number(arg('--seed')) || 1), all = {}, everything = {};
  const rows = [];
  for (const level of ['easy', 'medium', 'pro']) for (const who of ['beginner', 'usual', 'good']) {
    let won = 0, runs = 0, balls = 0, wickets = 0, secs = 0;
    const N = 150, kinds = {};
    for (let i = 0; i < N; i++) {
      const g = play({ levels: [level, level], who: [who, who], hands: [i % 4 ? 'right' : 'left', 'right'], fps: i % 3 ? 60 : 30, random }), s = g.m.innings[0];
      if (s.runs >= g.m.target) won++;
      runs += s.runs; balls += s.balls; wickets += s.wickets; secs += g.seconds;
      for (const [k, n] of Object.entries(g.kinds)) { kinds[k] = (kinds[k] || 0) + n; everything[k] = (everything[k] || 0) + n; }
      for (const [k, n] of Object.entries(g.seen)) all[k] = (all[k] || 0) + n;
    }
    rows.push({ level, who, won: won / N, runs: runs / N });
    if (list) console.log(`${level} ${who}: won ${Math.round((100 * won) / N)}%, ${(runs / N).toFixed(1)} runs for ${(wickets / N).toFixed(1)} in ${(balls / N).toFixed(1)} balls, ${Math.round(secs / N)} s. ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${Math.round((100 * n) / balls)}%`).join(', ')}`);
  }
  if (list) console.log(all);

  for (let i = 0; i < 90; i++) {
    const g = play({ levels: Array(2).fill(['easy', 'medium', 'pro'][i % 3]), who: ['greedy', 'greedy'], random });
    for (const [k, n] of Object.entries(g.kinds)) everything[k] = (everything[k] || 0) + n;
    for (const [k, n] of Object.entries(g.seen)) all[k] = (all[k] || 0) + n;
  }
  if (list) console.log(everything);
  const bad = [], rule = (ok, text) => { if (!ok) bad.push(text); }, of = (level, who) => rows.find((r) => r.level === level && r.who === who);
  // Fair: a beginner wins sometimes on easy, a usual player wins most matches on medium, and pro is hard even for a good one
  const bands = { 'easy beginner': [0.2, 0.7], 'easy usual': [0.85, 1], 'medium usual': [0.4, 0.8], 'medium good': [0.8, 1], 'pro usual': [0.03, 0.35], 'pro good': [0.4, 0.85] };
  for (const [name, [low, high]] of Object.entries(bands)) { const { won } = of(...name.split(' ')); rule(won >= low && won <= high, `${name} wins ${Math.round(won * 100)}%, wanted ${low * 100} to ${high * 100}%`); }
  for (const who of ['beginner', 'usual', 'good']) rule(of('easy', who).won >= of('medium', who).won && of('medium', who).won >= of('pro', who).won, `the levels don't get harder for a ${who} player`);
  // Everything that can happen does happen
  for (const kind of ['dot', '1 run', '2 runs', '3 runs', 'four', 'six', 'bowled', 'caught', 'run out']) rule(everything[kind] > 0, `never seen: ${kind}`);
  for (const event of ['bend', 'keeper', 'drop', 'pick', 'throw', 'stay', 'bounce']) rule(all[event] > 0, `never happened: ${event}`);

  // Doing what the screen says is safe, and a good swing counts although the camera tells of it late
  for (const level of ['easy', 'medium', 'pro']) {
    let ran = 0, out = 0, robbed = 0, bowled = 0;
    for (let i = 0; i < 40; i++) {
      const g = play({ levels: [level, level], who: ['obedient', 'obedient'], random });
      out += g.kinds['run out'] || 0; ran += (g.kinds['1 run'] || 0) + (g.kinds['2 runs'] || 0) + (g.kinds['3 runs'] || 0);
      const f = play({ levels: [level, level], who: ['far', 'far'], random });
      robbed += f.robbed; bowled += f.kinds.bowled || 0;
    }
    if (list) console.log(`${level}: obedient ${ran} runs, ${out} run outs; far ${bowled} bowled, ${robbed} wrongly`);
    rule(out <= 0.03 * ran, `${level}: running when the screen says RUN! gave ${out} run outs in ${ran + out} balls`);
    rule(robbed <= 0.05 * 40, // the first ball or two, before the game knows how late this camera is
      `${level}: ${robbed} good swings were given as bowled because the camera was late`);
  }

  // Two players: the second one chases the first one's score, and the chase ends the moment it's reached
  let chased = 0;
  for (let i = 0; i < 60; i++) {
    const { m, seen } = play({ mode: 'versus', levels: ['easy', 'medium'], random }), [one, two] = m.innings;
    rule(seen.change === 1 && seen.end === 1, 'a match for two needs one change and one end');
    rule(m.target === one.runs + 1, `the target is ${m.target} after ${one.runs} runs`);
    if (two.runs >= m.target) { chased++; rule(two.runs - (two.log.at(-1) === 'W' ? 0 : two.log.at(-1)) < m.target, 'they batted on after winning'); } else rule(two.balls === BALLS_EACH || two.wickets === WICKETS, 'the second innings stopped too early');
  }
  rule(chased > 5 && chased < 55, `Player 2 won ${chased} of 60`);

  for (const text of [...new Set(bad)]) console.log(`FAIL ${text}`);
  const share = (level, who) => `${Math.round(of(level, who).won * 100)}%`;
  console.log(bad.length ? 'cricket FAILED' : `PASS cricket: ${rows.length * 150 + 150} matches. Usual players win ${share('easy', 'usual')} on easy, ${share('medium', 'usual')} on medium, ${share('pro', 'usual')} on pro. Player 2 won ${chased} of 60`);
  process.exit(bad.length ? 1 : 0);
}
