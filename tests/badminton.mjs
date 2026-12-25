// Whole badminton matches between made-up people and the game's rivals, without a screen.
// Checks the rules and that each level is as hard as it should be. Run: node badminton.mjs [--seed=3] [--list]
import assert from 'node:assert/strict';
import { Match, LEVELS, GAIN } from '../site/js/game/badminton.js';
import { NET } from '../site/js/game/shuttle.js';

const seed = Number((process.argv.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1, list = process.argv.includes('--list');
export function dice(n) { let s = (n * 2654435761 + 1) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bell = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// Someone in front of a camera. off = how unevenly they time swings (s), late = their screen's delay (s), quick = how fast they side-step (m/s)
export class Person {
  constructor(match, human, random, { off = 0.07, late = 0.08, quick = 1.3, delay = 0.09, sleepy = 0 } = {}) { Object.assign(this, { match, human, random, off, late, quick, delay, sleepy, x: 0, mail: [], ball: null, me: match.who(human) }); }
  step(real, dt) {
    const m = this.match, { me } = this;
    if (m.phase === 'rally' && m.receiver === me) {
      if (this.ball !== m.flight || this.launched !== m.launched) { Object.assign(this, { ball: m.flight, launched: m.launched, seen: real, swung: false, when: m.meet.at + this.late + bell(this.random) * this.off, lazy: this.random() < this.sleepy }); }
      if (real - this.seen > 0.35) { const want = Math.max(-1.1, Math.min(1.1, (m.meet.x * me.right - me.homeX * me.right) / GAIN)); this.x += Math.max(-this.quick * dt, Math.min(this.quick * dt, want - this.x)); }
      if (!this.swung && !this.lazy && m.now >= this.when) this.swing(real, m.meet.y);
    } else if (m.phase === 'serve' && m.server === me && m.now > m.serveAfter + 0.4) { if (!this.swung || real - this.swungAt > 2) this.swing(real, 1); } else this.x *= 0.99;
    m.body(this.human, this.x);
    while (this.mail.length && this.mail[0][0] <= real) this.mail.shift()[1]();
  }
  swing(real, y) {
    const r = this.random(), type = y > 1.7 ? (r < 0.5 ? 'smash' : r < 0.82 ? 'clear' : 'drop') : r < 0.5 ? 'clear' : r < 0.8 ? 'drive' : 'drop';
    Object.assign(this, { swung: true, swungAt: real });
    this.mail.push([real + this.delay, () => this.match.swing(this.human, real)]);
    if (!(this.random() < this.lost)) this.mail.push([real + this.delay + 0.05, () => this.match.shot(this.human, type, 0.3 + 0.6 * this.random(), this.random() * 2 - 1)]);
  }
}

export function play(options, people, random, fps = 60, limit = 1500) {
  const m = new Match({ ...options, random }), crowd = people.map((p, i) => new Person(m, i, random, p)), seen = { why: {}, low: Infinity, wild: 0, whiffs: {}, grades: {}, gaps: [] };
  let last = 0;
  m.on('point', (e) => { seen.why[(e.player.human === null ? 'rival ' : 'person ') + e.why] = (seen.why[(e.player.human === null ? 'rival ' : 'person ') + e.why] || 0) + 1; });
  m.on('whiff', (e) => { seen.whiffs[e.why] = (seen.whiffs[e.why] || 0) + 1; });
  m.on('launch', (e) => { if (e.p.human !== null && !e.serve) { seen.grades[e.grade] = (seen.grades[e.grade] || 0) + 1; if (last) seen.gaps.push(m.now - last); last = m.now; } if (!m.flight.netted && m.flight.over >= 0) seen.low = Math.min(seen.low, m.flight.clears); });
  m.on('serve', () => { last = 0; });
  m.start(0);
  let t = 100;
  for (; m.phase !== 'over' && t < 100 + limit; t += 1 / fps) {
    m.update(t);
    for (const p of crowd) p.step(t, 1 / fps);
    for (const p of m.players) if (!(Math.abs(p.x) < 4 && Math.abs(p.z) < 8.5 && p.z * p.back > -0.2)) seen.wild++;
    if (!Number.isFinite(m.shuttle.x + m.shuttle.y + m.shuttle.z)) seen.wild++;
  }
  return { m, seen, minutes: (t - 100) / 60 };
}

if (process.argv[1] && process.argv[1].endsWith('badminton.mjs')) {
  let bad = 0;
  const rule = (name, ok, detail) => { if (!ok) bad++; if (!ok || list) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); };
  const PEOPLE = { beginner: { off: 0.11, quick: 0.7, sleepy: 0.05 }, usual: { off: 0.075, quick: 1.2, sleepy: 0.02 }, good: { off: 0.045, quick: 1.7, sleepy: 0 } };
  const WANT = { easy: { beginner: [80, 100] }, medium: { beginner: [0, 45], usual: [60, 100] }, pro: { usual: [0, 40], good: [60, 100] } }; // matches won, in percent
  for (const level of Object.keys(LEVELS)) for (const [who, person] of Object.entries(PEOPLE)) {
    const runs = Array.from({ length: 24 }, (_, i) => play({ mode: 'solo', levels: [level] }, [person], dice(seed * 1000 + i)));
    const won = Math.round((100 * runs.filter((r) => r.m.score[0] === 11).length) / runs.length), sum = (f) => runs.reduce((s, r) => s + f(r), 0);
    const count = (key) => { const all = {}; for (const r of runs) for (const [k, n] of Object.entries(r.seen[key])) all[k] = (all[k] || 0) + n; const total = Object.values(all).reduce((a, b) => a + b, 0); return Object.entries(all).map(([k, n]) => `${k} ${Math.round((100 * n) / total)}%`).join(', '); };
    const gaps = runs.flatMap((r) => r.seen.gaps).sort((a, b) => a - b), want = WANT[level][who];
    rule(`${level}, ${who} player`, (!want || (won >= want[0] && won <= want[1])) && runs.every((r) => r.m.phase === 'over' && r.seen.wild === 0 && r.seen.low > 0), `wins ${won}%, ${(sum((r) => r.m.score[0]) / 24).toFixed(1)}-${(sum((r) => r.m.score[1]) / 24).toFixed(1)}, ${(sum((r) => r.minutes) / 24).toFixed(1)} min, rally ${(sum((r) => r.seen.gaps.length + r.m.rallies) / sum((r) => r.m.rallies)).toFixed(1)} hits, longest ${Math.max(...runs.map((r) => r.m.longest))}, a hit every ${(gaps[gaps.length >> 1] || 0).toFixed(1)} s, lag learned ${(sum((r) => r.m.players[0].lag) / 24).toFixed(2)}`);
    if (list) console.log(`       points: ${count('why')} | swings that missed: ${count('whiffs')} | ${count('grades')}`);
  }
  for (const mode of ['coop', 'versus']) for (const levels of [['easy', 'pro'], ['medium', 'medium']]) {
    const runs = Array.from({ length: 12 }, (_, i) => play({ mode, levels }, levels.map((l) => PEOPLE[l === 'easy' ? 'beginner' : 'usual']), dice(seed * 5000 + i)));
    const share = runs.reduce((s, r) => s + r.m.players[0].stats.hits, 0) / runs.reduce((s, r) => s + r.m.players[0].stats.hits + r.m.players[1].stats.hits, 0), won = runs.filter((r) => r.m.score[0] === 11).length;
    rule(`${mode}, ${levels.join(' and ')}`, runs.every((r) => r.m.phase === 'over' && r.seen.wild === 0) && share > 0.3 && share < 0.7 && (mode === 'coop' || (won >= 2 && won <= 11)), `near side wins ${won} of 12, Player 1 hits ${Math.round(share * 100)}% of the shots, ${(runs.reduce((s, r) => s + r.minutes, 0) / 12).toFixed(1)} min`);
  }
  // The tracker sees a swing begin but loses the rest of it: the shuttle must not hang in the air
  const lost = play({ mode: 'solo', levels: ['easy'] }, [{ ...PEOPLE.usual, lost: 0.5 }], dice(seed), 60, 900);
  rule('swings whose kind never arrives', lost.m.phase === 'over' && lost.minutes < 15, `${lost.m.score.join('-')} in ${lost.minutes.toFixed(1)} min`);
  // Nobody swings at all: the match still ends
  const idle = play({ mode: 'solo', levels: ['easy'] }, [{ sleepy: 1 }], dice(seed));
  rule('someone who never returns a shot', idle.m.phase === 'over' && idle.m.score[1] === 11, idle.m.score.join('-'));
  assert.ok(NET > 1.5);
  console.log(bad ? `FAIL badminton (${bad})` : 'PASS badminton (rules, rivals and timing)');
  if (bad) process.exitCode = 1;
}
