// Plays whole cricket matches with made-up batters, without a screen: "node cricket.mjs [--seed 3] [--list]"
// Checks the rules, that every kind of result happens, and that each level is fair.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Match, BALLS_EACH, WICKETS, LEVELS, STUMPS, RUN_UP, bowlerZ } from '../site/js/game/cricket.js';
import { dice } from './badminton.mjs';

// late: how late their swings are on average, spread: how much that varies, power, aim: whether they hit into gaps, legs: how fast they run on the spot,
// nerve: how many seconds to spare they want before they run, sleepy: how long they need to set off, post: seconds from the swing's own time until the game hears of it.
// All of them swing when the ring closes, except the watcher, who looks at the ball and swings when it reaches the bat.
export const BATTERS = {
  beginner: { late: 0.03, spread: 0.13, power: [0.3, 0.7], miss: 0.08, legs: 0.6, nerve: 0.6, sleepy: 1 },
  usual: { late: 0.01, spread: 0.075, power: [0.4, 0.9], miss: 0.03, legs: 0.75, nerve: 0.4, sleepy: 0.7 },
  greedy: { late: 0.01, spread: 0.07, power: [0.3, 0.8], miss: 0.03, legs: 0.7, nerve: -9, sleepy: 0.8, known: 0.22 }, // runs for everything, and its camera reads the shot late, or never
  far: { late: 0.06, spread: 0.045, power: [0.5, 1], miss: 0, legs: 0.8, nerve: 0.3, sleepy: 0.6, post: 0.18 }, // good, but the swing is known this much later: a casting screen or a slow camera
  obedient: { late: 0, spread: 0.05, power: [0.3, 0.8], miss: 0, legs: 0.75, obeys: 0.4 }, // runs exactly when the screen says RUN!, after this many seconds to react
  good: { late: 0, spread: 0.045, power: [0.5, 1], miss: 0.01, legs: 0.9, nerve: 0.25, sleepy: 0.5 },
  watcher: { late: 0, spread: 0.045, power: [0.5, 1], miss: 0.01, legs: 0.9, nerve: 0.25, sleepy: 0.5, ball: true },
  slowlegs: { late: 0, spread: 0.05, power: [0.3, 0.8], miss: 0, legs: 0.7, obeys: 0.9, stops: 1.8 }, // needs long until the game sees them run, and still jogs when it has said STAY for a while
  oneknee: { late: 0, spread: 0.05, power: [0.3, 0.8], miss: 0, legs: 0, obeys: 0.4, knee: true }, // lifts one knee when it says RUN!, and then stops
  strider: { late: 0, spread: 0.05, power: [0.3, 0.8], miss: 0, legs: 0, stride: 0.75 }, // steps into the stroke, which counts as moving legs until this long after the hit, and never runs
  stepper: { late: 0.01, spread: 0.075, power: [0.4, 0.9], miss: 0.03, legs: 0.75, nerve: 0.4, sleepy: 0.7, steps: true }, // the usual player, who steps to the ball
};
const SEEN = 0.08, POST = 0.03; // seconds: the screen and the camera make a swing look this much later than it was, and then the game hears of it this much after that

let matches = 0;
export function play({ mode = 'solo', levels = ['medium', 'medium'], hands = ['right', 'right'], who = ['usual', 'usual'], fps = 60, nets = 0, timing, random }) {
  matches++;
  const m = new Match({ mode, levels, hands, timing, nets, random }), seen = {}, gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += random(); return (s - 3) / 0.7071; };
  const count = (name) => (d) => { seen[name] = (seen[name] || 0) + 1; return d; };
  for (const name of ['guard', 'runup', 'tell', 'release', 'bounce', 'stroke', 'contact', 'launch', 'bend', 'bowled', 'keeper', 'rope', 'catch', 'drop', 'pick', 'throw', 'off', 'run', 'stay', 'runout', 'dead', 'over', 'change', 'end', 'net', 'ready', 'turn']) m.on(name, count(name));
  let t = 0, swing = null, tell = null, wait = 0, post = null, robbed = 0; // robbed: bowled although a good swing was on its way
  const words = [];
  m.on('bowled', () => { if (post && post.good) robbed++; });
  const past = [], shown = [], freeze = []; // metres the ball is past the bat when it is hit, seconds of the stroke before that, and how long everything stands still then
  let met = 0, furthest = -Infinity, knee = 0, jogs = false, asks = null;
  const asked = []; // how many seconds each RUN! that nobody followed was on the screen
  m.on('stroke', (hit) => { if (!hit.miss) shown.push(hit.at - m.now); });
  m.on('contact', () => { assert.ok(m.ball.y > 0.03 && m.ball.y < 1.9, `a ${m.next.kind} ball is hit ${m.ball.y.toFixed(1)} m up`); met = t; past.push(m.ball.z - m.meet.z); furthest = Math.max(furthest, m.ball.z); });
  m.on('launch', () => { freeze.push(t - met); });
  const kinds = {}, outRuns = new Map(); // a run finished before a run out still counts
  m.on('dead', ({ kind, how, runs }) => {
    if (kind === 'out' && runs) outRuns.set(m.side, (outRuns.get(m.side) || 0) + runs);
    const k = how || (kind === 'runs' ? `${runs} run${runs > 1 ? 's' : ''}` : kind); kinds[k] = (kinds[k] || 0) + 1; });
  m.on('release', () => {
    const b = BATTERS[who[m.human]];
    tell = null; wait = 0; post = null;
    if (random() < b.miss) { swing = null; return; }
    swing = (b.ball ? m.meet.at : m.cue.at) + b.late + b.spread * gauss() + SEEN;
  });
  m.on('change', () => { m.second(); });
  m.start();
  for (let n = 0; m.phase !== 'over'; n++) {
    assert.ok(n < 400000, `the match hangs in "${m.phase}"`);
    t += 1 / fps;
    const b = BATTERS[who[m.human]];
    if (b.steps) m.feet(m.human, 0, m.phase !== 'flight' ? 0 : m.next.full ? 0.35 : m.next.short ? -0.35 : 0);
    if (swing !== null && m.now >= swing) {
      post = { t, due: t + (b.post || POST), good: Math.abs(m.clock.at(t) - SEEN - b.late - m.cue.at) < 0.08 };
      swing = null;
      const power = b.power[0] + random() * (b.power[1] - b.power[0]); // like bat.js reads real swings: pushes stay down, big ones go up
      tell = b.known && random() < 0.2 ? null : { at: m.now + (b.known || 0.1) + (b.post || POST), power, dir: Math.max(-1, Math.min(1, gauss() * 0.45)), lift: Math.max(-1, Math.min(1, -0.75 + 1.6 * power + gauss() * 0.22)) };
    }
    if (post && t >= post.due) { m.swing(m.human, post.t); post = null; }
    if (tell && (m.now >= tell.at || (m.hold > t && !b.known))) { m.shot(m.human, tell.power, tell.dir, tell.lift); tell = null; }
    if (b.obeys) { // the words of ground.js, seen a moment ago
      words.push(m.phase === 'field' && m.play.end === 'field' && !m.play.catch && m.now - m.hitAt > 0.25 && m.safe);
      const said = words[words.length - 1 - Math.round(b.obeys * fps)], run = said || (!!b.stops && jogs && m.phase === 'field' && words.slice(-Math.round(b.stops * fps)).some(Boolean));
      jogs = !!run;
      if (b.knee) { if (!run) knee = 0; else knee += 1 / fps; }
      m.body(m.human, run ? b.legs : 0, b.knee ? knee > 0 && knee < 0.6 : !!run);
    } else if (b.stride) m.body(m.human, 0, m.phase === 'flight' ? m.cue.at - m.now < 0.1 : m.phase === 'field' && m.now - m.hitAt < b.stride);
    else if (m.phase === 'field') { wait += 1 / fps; m.body(m.human, wait > b.sleepy && m.play.end === 'field' && (m.runner.on || m.margin() > b.nerve) ? b.legs : 0); } else m.body(m.human, 0);
    m.update(t);
    const up = m.phase === 'field' && m.play.end === 'field' && !m.play.catch && m.now - m.hitAt > 0.25 && m.safe && !m.runner.on;
    if (up && asks === null) asks = m.now; else if (!up && asks !== null) { if (!m.runner.on) asked.push(m.now - asks); asks = null; }
    const s = m.side;
    assert.ok(s.wickets <= WICKETS && s.balls <= BALLS_EACH && s.runs === s.log.reduce((a, q) => a + (q === 'W' ? 0 : q), 0) + (outRuns.get(s) || 0), 'the scorebook is wrong');
  }
  return { m, seen, kinds, seconds: t, robbed, past, shown, freeze, furthest, asked };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const middle = (l, f = 0.5) => [...l].sort((a, b) => a - b)[Math.floor(l.length * f)];
  const list = process.argv.includes('--list'), random = dice(Number(arg('--seed')) || 1), all = {}, everything = {};
  const rows = [];
  for (const level of ['easy', 'medium', 'pro']) for (const who of ['beginner', 'usual', 'good', 'watcher', 'stepper']) {
    const past = [], shown = [], freeze = [];
    let furthest = -Infinity;
    let won = 0, runs = 0, balls = 0, wickets = 0, secs = 0;
    const N = who === 'watcher' || who === 'stepper' ? 100 : 150, kinds = {};
    for (let i = 0; i < N; i++) {
      const g = play({ levels: [level, level], who: [who, who], hands: [i % 4 ? 'right' : 'left', 'right'], fps: i % 3 ? 60 : 30, random }), s = g.m.innings[0];
      if (s.runs >= g.m.target) won++;
      past.push(...g.past); shown.push(...g.shown); freeze.push(...g.freeze); furthest = Math.max(furthest, g.furthest);
      runs += s.runs; balls += s.balls; wickets += s.wickets; secs += g.seconds;
      for (const [k, n] of Object.entries(g.kinds)) { kinds[k] = (kinds[k] || 0) + n; everything[k] = (everything[k] || 0) + n; }
      for (const [k, n] of Object.entries(g.seen)) all[k] = (all[k] || 0) + n;
    }
    rows.push({ level, who, won: won / N, runs: runs / N, past, shown, freeze, furthest });
    if (list) console.log(`${level} ${who}: won ${Math.round((100 * won) / N)}%, ${(runs / N).toFixed(1)} runs for ${(wickets / N).toFixed(1)} in ${(balls / N).toFixed(1)} balls, ${Math.round(secs / N)} s. ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${Math.round((100 * n) / balls)}%`).join(', ')}`);
  }
  if (list) for (const r of rows) console.log(`${r.level} ${r.who}: hit ${middle(r.past).toFixed(2)} m past the bat (9 of 10 under ${middle(r.past, 0.9).toFixed(2)}), ${Math.round(1000 * middle(r.shown))} ms of the stroke before that (8 of 10 over ${Math.round(1000 * middle(r.shown, 0.2))}), still for up to ${Math.round(1000 * Math.max(...r.freeze))} ms`);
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
  // Bat and ball meet at the bat, not behind it, and the stroke is seen before that
  for (const level of ['easy', 'medium', 'pro']) {
    const { past, shown } = of(level, 'good'), text = `${level}: a good player hits it`;
    rule(Math.abs(middle(past)) < 0.2, `${text} ${middle(past).toFixed(2)} m past the bat`);
    rule(middle(past, 0.9) < 0.9, `${text} ${middle(past, 0.9).toFixed(2)} m past the bat in 1 of 10 hits`);
    rule(middle(shown) >= 0.045 && (level !== 'easy' || middle(shown, 0.2) >= 0.04), `${level}: only ${Math.round(1000 * middle(shown))} ms of the stroke show before the hit`);
    for (const r of rows) rule(r.furthest <= STUMPS + 0.001, `${level}: a ball was hit from behind the stumps`);
  }
  for (const r of rows) rule(Math.max(...r.freeze) < 0.1, 'everything stands still for too long at a hit'); // 55 to 75 ms, and up to one picture more on a slow screen
  // Someone who watches the ball and not the ring is late every time. The game must get used to that quickly
  for (const [level, least] of [['easy', 0.9], ['medium', 0.7], ['pro', 0.3]]) rule(of(level, 'watcher').won >= least, `${level}: a good player who watches the ball wins only ${Math.round(100 * of(level, 'watcher').won)}%`);
  // Stepping to the ball helps
  rule(['easy', 'medium', 'pro'].reduce((a, level) => a + of(level, 'stepper').runs - of(level, 'usual').runs, 0) > 0, 'stepping to the ball doesn\'t bring more runs');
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

  // RUN! stays long enough for a slow family member, and nobody who does what it says is run out, however late they set off or stop
  for (const level of ['easy', 'medium', 'pro']) {
    const asked = [];
    let ran = 0, out = 0;
    for (let i = 0; i < 40; i++) {
      asked.push(...play({ levels: [level, level], who: ['strider', 'strider'], random }).asked);
      const g = play({ levels: [level, level], who: ['slowlegs', 'slowlegs'], random });
      ran += g.seen.run || 0; out += g.kinds['run out'] || 0;
    }
    const least = Math.min(...asked);
    if (list) console.log(`${level}: RUN! ${asked.length} times, at least ${least.toFixed(2)} s; slow legs ${ran} runs, ${out} run outs`);
    rule(asked.length > 40 && least > 1.05, `${level}: RUN! was taken back after ${least.toFixed(2)} s`);
    rule(ran > 20 && out === 0, `${level}: ${out} run outs for someone who does what the screen says, but slowly`);
  }

  // A swing long before the ring closes doesn't count, but the game knows that it saw one. One after it still counts
  for (const [nets, when, again, wanted] of [[3, -0.8, false, true], [3, 0.05, false, true], [3, 0.35, false, true], [0, 0.2, false, true], [0, -1.8, false, false], [3, 0.1, true, false], [3, null, false, false]]) {
    const m = new Match({ levels: ['easy', 'easy'], nets, random });
    let left = null, t = 0, end = null; // seconds before or after the ball leaves the hand
    m.on('runup', () => { left ??= t + RUN_UP; }).on('net', ({ hit }) => { end ??= { hit, hasty: m.hasty }; }).on('dead', () => { end ??= { hit: m.tried, hasty: m.hasty }; }).start();
    for (let one = when !== null, two = again; !end && t < 60; t += 1 / 60) {
      if (left !== null && one && t >= left + when) { one = false; m.swing(0, t); }
      if (two && m.phase === 'flight' && m.now >= m.cue.at) { two = false; m.swing(0, t); }
      m.update(t);
    }
    rule(!!end && (end.hasty && !end.hit) === wanted && !!end.hit === again, `a swing ${when} s after the ball left${again ? ', and one with the ring' : ''}: ${JSON.stringify(end && { hit: !!end.hit, hasty: end.hasty })}`);
  }

  // One knee and nothing more: they set off, turn round and get back in time
  let turned = 0;
  for (const level of ['easy', 'medium', 'pro']) for (let i = 0; i < 30; i++) {
    const g = play({ levels: [level, level], who: ['oneknee', 'oneknee'], random });
    turned += g.seen.turn || 0;
    rule(!g.kinds['run out'] && !g.seen.run, `${level}: one knee lift gave ${g.kinds['run out'] || 0} run outs and ${g.seen.run || 0} runs`);
  }
  rule(turned > 30, `one knee lift set them off only ${turned} times`);
  for (let i = 0; i < 20; i++) rule(!play({ levels: ['easy', 'easy'], who: ['strider', 'strider'], random }).seen.off, 'the step into the stroke was taken for running');

  // Practice balls don't count
  for (let i = 0; i < 40; i++) {
    const g = play({ mode: i % 4 ? 'solo' : 'versus', levels: ['easy', 'medium'], who: ['beginner', 'usual'], nets: 3, random }), all = g.m.innings;
    rule(g.seen.net === 3 * all.length && g.seen.ready === all.length, `${g.seen.net} practice balls instead of 3 for each of ${all.length}`);
    rule(g.seen.dead === all.reduce((a, s) => a + s.balls, 0) && all.every((s) => s.balls === BALLS_EACH || s.wickets === WICKETS || s.runs >= g.m.target), 'practice balls were counted');
  }

  // The bowler runs in and slows down evenly, and a ball that hit the stumps drops
  for (const kind of ['pace', 'spin']) {
    let last = null, top = 0, jerk = 0;
    for (let s = 1 / 30; s < RUN_UP + 1.5; s += 1 / 30) { const v = (bowlerZ(kind, s) - bowlerZ(kind, s - 1 / 30)) * 30; top = Math.max(top, v); if (last !== null) jerk = Math.max(jerk, Math.abs(v - last)); last = v; }
    rule(top <= 7.5 && jerk <= 1.5 && Math.abs(bowlerZ(kind, RUN_UP) + 9) < 0.01, `the ${kind} bowler runs ${top.toFixed(1)} m/s and jumps by ${jerk.toFixed(1)}`);
  }
  {
    const m = new Match({ nets: 3, random }); // practice balls are always on the stumps
    let hit = Infinity, t = 0;
    m.on('bowled', () => { hit = t; }).start();
    while (t < Math.min(hit + 1, 60)) { t += 1 / 60; m.update(t); }
    rule(m.ball.live && m.ball.y < 0.1 && m.ball.z > STUMPS, `a second after hitting the stumps the ball is at ${m.ball.y.toFixed(2)} m`);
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
  console.log(bad.length ? 'cricket FAILED' : `PASS cricket: ${matches} matches. Usual players win ${share('easy', 'usual')} on easy, ${share('medium', 'usual')} on medium, ${share('pro', 'usual')} on pro. Player 2 won ${chased} of 60`);
  process.exit(bad.length ? 1 : 0);
}
