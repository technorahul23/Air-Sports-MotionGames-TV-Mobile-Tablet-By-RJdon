// Whole badminton matches between made-up people and the game's rivals, without a screen.
// Checks the rules and that each level is as hard as it should be. Run: node badminton.mjs [--seed=3] [--list]
import assert from 'node:assert/strict';
import { Match, LEVELS, GAIN, DEEP } from '../site/js/game/badminton.js';
import { NET } from '../site/js/game/shuttle.js';

const seed = Number((process.argv.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1, list = process.argv.includes('--list');
export function dice(n) { let s = (n * 2654435761 + 1) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bell = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// Someone in front of a camera. off = how unevenly they time swings (s), late = their screen's delay (s), quick = how fast they side-step (m/s),
// react = the least time between seeing a shot and swinging, delay = how long the camera takes to report a swing (s), aims = when they swing:
// with the 'ring', or when they see the 'shuttle' arrive, depth = 'steps' forward and back, 'stays' where they are, or null when the camera can't tell.
export class Person {
  constructor(match, human, random, { off = 0.07, late = 0.08, quick = 1.3, react = 0.4, delay = 0.09, sleepy = 0, lost = 0, aims = 'ring', depth = 'steps' } = {}) {
    Object.assign(this, { match, human, random, off, late, quick, react, delay, sleepy, lost, aims, depth, x: 0, z: 0, goX: 0, goZ: 0, moveAt: Infinity, mail: [], ball: null, me: match.who(human) });
    match.on('aim', (hit) => { if (hit.p.side !== this.me.side && this.real) this.head(hit.toX, Math.abs(hit.toZ) - 0.2, this.real + 0.35 + late); }); // they see where the rival aims
  }
  // Which way to go for a shuttle at x, z metres from the net, and from when on
  head(x, z, at) {
    const { me } = this;
    Object.assign(this, { nextX: Math.max(-1.1, Math.min(1.1, ((x - me.homeX - me.racket * 0.35) * me.right) / GAIN)), nextZ: Math.max(-0.6, Math.min(0.6, (3.9 - z) / DEEP)), moveAt: at });
  }
  walk(real, dt) {
    if (real > this.moveAt) Object.assign(this, { goX: this.nextX, goZ: this.nextZ, moveAt: Infinity });
    const go = (from, to, most) => from + Math.max(-most, Math.min(most, to - from));
    this.x = go(this.x, this.goX, this.quick * dt);
    this.z = go(this.z, this.goZ, this.quick * 0.7 * dt);
  }
  step(real, dt) {
    const m = this.match, { me } = this;
    this.real = real;
    if (m.phase === 'rally' && m.receiver === me) {
      if (this.ball !== m.flight || this.launched !== m.launched) {
        const moment = (this.aims === 'ring' ? m.meet.cue : m.meet.at) + this.late + bell(this.random) * this.off;
        Object.assign(this, { ball: m.flight, launched: m.launched, seen: real, swung: false, when: Math.max(moment, m.launched + this.late + this.react), lazy: this.random() < this.sleepy });
        this.head(m.meet.x, Math.abs(m.meet.z) + 0.45, real + 0.35);
      }
      if (!this.swung && !this.lazy && m.now >= this.when) this.swing(real, m.meet.y);
    } else if (m.phase === 'serve' && m.server === me && m.now > m.serveAfter + 0.4) { if (!this.swung || real - this.swungAt > 2) this.swing(real, 1); } else if (this.moveAt === Infinity) this.goX = this.goZ = 0; // back to the middle
    this.walk(real, dt);
    m.body(this.human, this.x, this.depth === null ? null : this.depth === 'steps' ? this.z : 0);
    while (this.mail.length && this.mail[0][0] <= real) this.mail.shift()[1]();
  }
  swing(real, y) {
    const r = this.random(), type = y > 1.7 ? (r < 0.5 ? 'smash' : r < 0.82 ? 'clear' : 'drop') : r < 0.5 ? 'clear' : r < 0.8 ? 'drive' : 'drop';
    Object.assign(this, { swung: true, swungAt: real });
    this.mail.push([real + this.delay, () => this.match.swing(this.human, real)]);
    if (!(this.random() < this.lost)) this.mail.push([real + this.delay + 0.05, () => this.match.shot(this.human, type, 0.3 + 0.6 * this.random(), this.random() * 2 - 1)]);
  }
}

// look: called with the match at every picture
export function play(options, people, random, fps = 60, limit = 1500, look = null) {
  const m = new Match({ ...options, random }), crowd = people.map((p, i) => new Person(m, i, random, p));
  const seen = { why: {}, low: Infinity, wild: 0, whiffs: {}, grades: {}, gaps: [], paces: {}, short: 0, warned: [], truth: [], contacts: [], firsts: [], toMe: 0 }; // toMe: the rivals' shots that a person had to answer
  let told = -1;
  m.on('aim', (hit) => { told = m.now; seen.aims++; if (hit.p.human !== null) seen.wild++; });
  m.on('launch', ({ p, kind, serve, fail, toX }) => {
    const f = m.flight, r = m.receiver;
    if (p.human === null) { // the rival showed their aim early enough, and it was the truth
      seen.warned.push(m.now - told);
      if (!fail) seen.truth.push(Math.abs(toX - f.endX));
    }
    if (!r || r.human === null) return;
    if (p.human === null) seen.toMe++;
    const time = m.meet.at - m.now, i = f.t.findIndex((t, k) => k && t > time - 1e-4);
    (seen.paces[serve ? 'serve' : kind] ??= []).push([time, i / 120 / time]); // how long it takes, and its speed: 1 = real
    if (time < r.level.least - 0.01) seen.short++;
  });
  const first = (grade) => { if (seen.firsts.length < 3) seen.firsts.push(grade); }; // how well the first three swings at a flying shuttle went
  m.on('whiff', (e) => { if (e.why === 'early' || e.why === 'late') first(e.why); });
  m.on('contact', (hit) => { if (hit.p.human !== null && !hit.serve) first(hit.grade); });
  m.on('contact', (hit) => { if (hit.p.human !== null && !hit.serve) seen.contacts.push([hit.grade, m.now - m.meet.at, hit.y - m.meet.y, m.players[0].stats.swings]); });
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
    if (look) look(m);
    for (const p of m.players) if (!(Math.abs(p.x) < 4 && Math.abs(p.z) < 8.5 && p.z * p.back > -0.2)) seen.wild++;
    if (!Number.isFinite(m.shuttle.x + m.shuttle.y + m.shuttle.z)) seen.wild++;
  }
  return { m, seen, minutes: (t - 100) / 60 };
}

if (process.argv[1] && process.argv[1].endsWith('badminton.mjs')) {
  let bad = 0;
  const rule = (name, ok, detail) => { if (!ok) bad++; if (!ok || list) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); };
  const PEOPLE = { beginner: { off: 0.11, quick: 0.7, sleepy: 0.05 }, usual: { off: 0.075, quick: 1.2, sleepy: 0.02 }, good: { off: 0.045, quick: 1.7, sleepy: 0 } };
  const middle = (a) => a.sort((x, y) => x - y)[a.length >> 1] || 0;
  const PACE = { easy: 2.9, medium: 2.7, pro: 2.6 }; // the player's own hits are at most this many seconds apart: any slower feels like slow motion
  const WANT = { easy: { beginner: [80, 100] }, medium: { beginner: [0, 45], usual: [60, 100] }, pro: { usual: [0, 40], good: [60, 100] } }; // matches won, in percent
  for (const level of Object.keys(LEVELS)) for (const [who, person] of Object.entries(PEOPLE)) {
    const runs = Array.from({ length: 24 }, (_, i) => play({ mode: 'solo', levels: [level] }, [person], dice(seed * 1000 + i)));
    const won = Math.round((100 * runs.filter((r) => r.m.score[0] === 11).length) / runs.length), sum = (f) => runs.reduce((s, r) => s + f(r), 0);
    const count = (key) => { const all = {}; for (const r of runs) for (const [k, n] of Object.entries(r.seen[key])) all[k] = (all[k] || 0) + n; const total = Object.values(all).reduce((a, b) => a + b, 0); return Object.entries(all).map(([k, n]) => `${k} ${Math.round((100 * n) / total)}%`).join(', '); };
    const gap = middle(runs.flatMap((r) => r.seen.gaps)), want = WANT[level][who];
    rule(`${level}, ${who} player`, (!want || (won >= want[0] && won <= want[1])) && gap <= PACE[level] && runs.every((r) => r.m.phase === 'over' && r.seen.wild === 0 && r.seen.low > 0), `wins ${won}%, ${(sum((r) => r.m.score[0]) / 24).toFixed(1)}-${(sum((r) => r.m.score[1]) / 24).toFixed(1)}, ${(sum((r) => r.minutes) / 24).toFixed(1)} min, rally ${(sum((r) => r.seen.gaps.length + r.m.rallies) / sum((r) => r.m.rallies)).toFixed(1)} hits, longest ${Math.max(...runs.map((r) => r.m.longest))}, a hit every ${gap.toFixed(1)} s, lag learned ${(sum((r) => r.m.players[0].timing.lag) / 24).toFixed(2)}`);
    if (list) console.log(`       points: ${count('why')} | swings that missed: ${count('whiffs')} | ${count('grades')}`);
  }
  // How the rivals' shots fly: at about their real speed, never quicker than the level allows, and with the aim shown before
  // Even a soft smash is there after half a second in reality, which is less than a person in a living room needs. So it and the flat drives
  // may be slowed down a little (before this they flew at 0.13 to 0.4 of their speed). Everything else has to be real.
  const REAL = { clear: 0.92, drop: 0.92, serve: 0.92, drive: 0.75, smash: 0.6 };
  for (const level of Object.keys(LEVELS)) {
    const runs = Array.from({ length: 30 }, (_, i) => play({ mode: 'solo', levels: [level] }, [PEOPLE.usual], dice(seed * 3000 + i))), kinds = {}, all = (key) => runs.flatMap((r) => r.seen[key]);
    for (const r of runs) for (const [k, list] of Object.entries(r.seen.paces)) (kinds[k] ??= []).push(...list);
    const words = Object.entries(kinds).map(([k, list]) => { const time = middle(list.map((e) => e[0])), speed = middle(list.map((e) => e[1])); return { k, time, speed, n: list.length }; });
    rule(`${level}: shuttles fly at real speed`, words.every((w) => w.n < 5 || (w.time <= 1.75 && w.speed >= REAL[w.k])) && all('short').every((n) => n === 0), words.map((w) => `${w.k} ${w.time.toFixed(2)} s at ${w.speed.toFixed(2)}x`).join(', '));
    const early = Math.min(...all('warned')), off = all('truth').sort((a, b) => a - b);
    rule(`${level}: the rival shows where they aim`, early >= 0.2 && off[Math.floor(off.length * 0.95)] < 0.3, `at least ${early.toFixed(2)} s before, middle ${middle(all('warned')).toFixed(2)} s, 95% of the shuttles land within ${off[Math.floor(off.length * 0.95)].toFixed(2)} m of it sideways`);
  }
  // Someone who swings with the ring meets the shuttle on time, however late their camera is
  const early = (runs, grade) => runs.flatMap((r) => r.seen.contacts).filter((c) => c[3] > 8 && (!grade || c[0] === grade));
  for (const delay of [0.05, 0.1, 0.18, 0.25]) {
    const runs = Array.from({ length: 6 }, (_, i) => play({ mode: 'solo', levels: ['easy'] }, [{ ...PEOPLE.usual, off: 0.05, delay }], dice(seed * 400 + i))), hits = early(runs, 'perfect'), on = hits.filter((c) => Math.abs(c[1]) <= 0.045 && Math.abs(c[2]) < 0.3).length / hits.length;
    const { wait, lag } = runs[0].m.humans[0].timing.saved;
    rule(`a camera ${Math.round(delay * 1000)} ms late`, hits.length > 40 && on >= 0.8 && Math.abs(wait - delay) < 0.03, `${Math.round(on * 100)}% of ${hits.length} perfect hits meet the shuttle on time, remembered: wait ${wait.toFixed(2)}, lag ${lag.toFixed(2)}`);
  }
  // What was learned helps from the first swing of the next match
  const slow = { ...PEOPLE.usual, off: 0.03, late: 0.15, delay: 0.25 };
  // Someone slow, on a slow camera: the ring closes before they are ready, so they are late. That must not teach the game to call them too early when they do swing with the ring
  for (const react of [0.6, 0.75, 0.85]) {
    const runs = Array.from({ length: 12 }, (_, i) => play({ mode: 'solo', levels: ['medium'] }, [{ off: 0.05, quick: 1.2, late: 0.05, delay: 0.17, react }], dice(seed * 600 + i)));
    const won = runs.filter((r) => r.m.score[0] === 11).length, early = runs.reduce((s, r) => s + (r.seen.whiffs.early || 0), 0), swings = runs.reduce((s, r) => s + r.m.players[0].stats.swings, 0);
    rule(`medium, someone who needs ${Math.round(1000 * (react + 0.05))} ms to swing`, won >= 10 && early <= 0.01 * swings, `wins ${won} of 12, too early ${early} times in ${swings} swings`);
  }
  // One person's habit is not the next one's: after someone who watches the shuttle, somebody else swings with the ring or right at its end
  for (const level of ['easy', 'medium']) {
    const saved = play({ mode: 'solo', levels: [level] }, [{ ...PEOPLE.usual, aims: 'shuttle' }], dice(seed * 650)).m.humans[0].timing.saved;
    for (const late of [0.05, -0.03]) {
      // How often they are called too early, and how many of their first three swings are off (missed, or hit early or late): about as on a camera nobody has used before
      const [after, fresh] = [saved, undefined].map((timing) => { const runs = Array.from({ length: 40 }, (_, i) => play({ mode: 'solo', levels: [level], to: 3, timing }, [{ off: 0.05, quick: 1.2, late, react: 0.5 }], dice(seed * 660 + i))), firsts = runs.flatMap((r) => r.seen.firsts); return { early: runs.reduce((s, r) => s + (r.seen.whiffs.early || 0), 0), off: firsts.filter((g) => g === 'early' || g === 'late').length, all: firsts.length }; });
      rule(`${level}: the next player, who swings ${late > 0 ? 'with the ring' : 'a moment before it closes'}`, after.early <= fresh.early + 4 && after.off <= fresh.off + 0.1 * after.all, `remembered lag ${saved.lag.toFixed(2)}, too early ${after.early} times in 40 short matches (${fresh.early} on a new camera), ${after.off} of the first ${after.all} swings off (${fresh.off})`);
    }
  }
  const starts = (timing) => { const all = Array.from({ length: 40 }, (_, i) => play({ mode: 'solo', levels: ['pro'], to: 2, timing }, [slow], dice(seed * 700 + i))).flatMap((r) => r.seen.firsts); return Math.round((100 * all.filter((g) => g === 'perfect' || g === 'good').length) / all.length); };
  const fresh = starts(), after = starts({ wait: 0.25, lag: 0.15 });
  rule('a remembered delay', after > fresh + 15 && after > 80, `of the first three swings ${fresh}% are good or perfect with a new camera, ${after}% with the delay remembered`);
  // Someone who watches the shuttle and not the ring always swings later. They must still have a fair game
  for (const [level, who, least] of [['easy', 'beginner', 75], ['easy', 'usual', 90], ['medium', 'usual', 45], ['pro', 'good', 30]]) {
    const runs = Array.from({ length: 24 }, (_, i) => play({ mode: 'solo', levels: [level] }, [{ ...PEOPLE[who], aims: 'shuttle' }], dice(seed * 800 + i))), won = Math.round((100 * runs.filter((r) => r.m.score[0] === 11).length) / 24);
    rule(`${level}, ${who} player who watches the shuttle`, won >= least, `wins ${won}%, ${(runs.reduce((s, r) => s + r.m.score[0], 0) / 24).toFixed(1)}-${(runs.reduce((s, r) => s + r.m.score[1], 0) / 24).toFixed(1)}, contact ${Math.round(1000 * middle(early(runs).map((c) => c[1])))} ms late`);
  }
  // Steps forward and back count on Pro, never on Easy, and not at all when the camera can't see them
  for (const [level, who] of [['easy', 'beginner'], ['medium', 'usual'], ['pro', 'good']]) {
    const lost = (depth) => { let points = 0, all = 0; for (let i = 0; i < 24; i++) { const { m } = play({ mode: 'solo', levels: [level] }, [{ ...PEOPLE[who], depth }], dice(seed * 900 + i)); points += m.score[0]; all += m.score[0] + m.score[1]; } return points / all; };
    const steps = lost('steps'), stays = lost('stays'), unseen = lost(null), worse = steps - stays;
    rule(`${level}: steps forward and back`, (level === 'easy' ? Math.abs(worse) < 0.06 : level === 'medium' ? worse < 0.12 : worse > 0.05 && worse < 0.4) && Math.abs(steps - unseen) < 0.1, `points won: ${Math.round(100 * steps)}% with steps, ${Math.round(100 * stays)}% without, ${Math.round(100 * unseen)}% when the camera can't tell`);
  }
  // Standing still on Easy: the computer runs, and no shot is out of reach
  const still = Array.from({ length: 12 }, (_, i) => play({ mode: 'solo', levels: ['easy'] }, [{ ...PEOPLE.usual, quick: 0, depth: 'stays' }], dice(seed * 1100 + i)));
  rule('easy, someone who never takes a step', still.every((r) => !r.seen.whiffs.far) && still.filter((r) => r.m.score[0] === 11).length >= 10, `wins ${still.filter((r) => r.m.score[0] === 11).length} of 12, out of reach ${still.reduce((s, r) => s + (r.seen.whiffs.far || 0), 0)} times`);

  // The player's own steps, on court at once
  {
    const smooth = (f) => { const c = Math.min(1, Math.max(0, f)); return c * c * c * (c * (6 * c - 15) + 10); };
    const drill = (m, from, size, seconds, axis, until = 1.2) => { // the body makes one step; returns how the player on court follows
      const p = m.players[0], start = axis === 'x' ? p.x : p.z, wanted = size * (axis === 'x' ? GAIN : -DEEP);
      let half = Infinity, far = 0;
      for (let t = 0; t < until; t += 1 / 60) {
        const at = size * smooth(t / seconds);
        m.body(0, axis === 'x' ? at : 0, axis === 'z' ? at : 0);
        m.update(from + t);
        const done = (p[axis] - start) / wanted;
        if (done >= 0.5 && half === Infinity) half = t - seconds / 2;
        far = Math.max(far, done);
      }
      return { half: Math.round(half * 1000), far, end: (p[axis] - start) / wanted };
    };
    const fresh = () => { const m = new Match({ mode: 'solo', levels: ['easy'], random: dice(3) }); m.start(1); m.serveAfter = Infinity; for (let t = 10; t < 11; t += 1 / 60) { m.body(0, 0, 0); m.update(t); } return m; };
    const words = [], ok = [];
    for (const axis of ['x', 'z']) for (const size of [0.5, -0.5]) for (const frozen of [false, true]) {
      const m = fresh();
      if (frozen) m.hold = 11 + 0.3; // the whole match stands still, longer than it ever does
      const r = drill(m, 11, size, 0.5, axis);
      ok.push(r.half <= 60 && r.far < 1.05 && r.end > 0.97);
      words.push(`${size > 0 ? { x: 'right', z: 'forward' }[axis] : { x: 'left', z: 'back' }[axis]}${frozen ? ' during a freeze' : ''} ${r.half} ms`);
    }
    rule('steps show at once', ok.every(Boolean), `half way after ${words.join(', ')}`);
    // A shot far to the right on Easy: the step counts in full, the computer only adds what's missing, and it ends at the shuttle
    const chase = (size) => {
      const m = fresh(), p = m.players[0], rival = m.players[1];
      m.shots = 1; m.phase = 'rally';
      m.now; m.strike({ p: rival, type: 'clear', power: 0.5, dir: 0, grade: 'good', toX: 2, toZ: 5 }, { x: 0, y: 2.2, z: -4 });
      const want = m.meet.x - p.racket * 0.35, from = p.x, start = 11 + 0.35, seconds = m.meet.at - m.now;
      let before = 0, after = 0;
      for (let t = 11; t < 11 + seconds; t += 1 / 60) {
        const f = (t - start) / 0.35;
        if (f < 0) before = p.x;
        m.body(0, size * smooth(f), 0);
        m.update(t);
        if (f < 1.15) after = p.x;
      }
      return { moved: (after - Math.max(from, before)) / (size * GAIN || 1), left: want - p.x, gap: m.gap(p) };
    };
    const step = chase(0.4), none = chase(0), whole = chase(0.7);
    rule('a step to the right for a shuttle on the right', step.moved >= 0.9 && step.left < 0.8 && none.gap < LEVELS.easy.reach && Math.abs(whole.left) < 0.25, `shows ${Math.round(100 * step.moved)}% of it, then ${step.left.toFixed(2)} m from the place; ${none.left.toFixed(2)} m without a step, ${whole.left.toFixed(2)} m after a step of 0.7 m`);
    // The hint names the way as the player sees it, from both sides of the net
    const tell = (side, x, z, level = 'pro') => { const m = new Match({ mode: 'versus', levels: [level, level], random: dice(4) }); m.start(0); for (let t = 10; t < 10.5; t += 1 / 60) { m.body(0, 0, 0); m.body(1, 0, 0); m.update(t); } Object.assign(m.meet, { x, z }); return m.hint(m.players[side]); };
    const hints = [tell(0, 2, 3.45), tell(0, -2, 3.45), tell(0, 0.35, 1), tell(0, 0.35, 6), tell(0, 0.35, 3.45), tell(1, -2, -3.45), tell(1, 2, -3.45), tell(1, -0.35, -1)];
    rule('step hints', hints.join() === 'right,left,forward,back,,right,left,forward', hints.map((h) => h || 'none').join(', '));
    // On Easy the computer gets there, so nobody is told to walk, and least of all backwards
    const easy = [[2, 3.45], [-2, 3.45], [0.35, 1], [0.35, 6]].map(([x, z]) => tell(0, x, z, 'easy'));
    rule('no step hints on Easy', easy.every((h) => h === null), easy.map((h) => h || 'none').join(', '));
  }
  // And in whole matches: the arrow comes when it's needed, not at every shot
  for (const [level, most] of [['easy', 0], ['medium', 0.35]]) {
    let shown = 0, shots = 0, far = 0;
    for (let i = 0; i < 12; i++) {
      let at = -1;
      const { m, seen } = play({ mode: 'solo', levels: [level] }, [{ ...PEOPLE.usual, quick: 0, depth: 'stays' }], dice(seed * 1300 + i), 60, 1500, (n) => {
        if (n.phase !== 'rally' || n.receiver !== n.players[0] || n.launched === at) return;
        const f = (n.now - n.launched) / (n.meet.cue - n.launched);
        if (f > 0.1 && f < 0.95 && n.hint(n.players[0])) { at = n.launched; shown++; }
      });
      shots += seen.toMe; far += seen.whiffs.far || 0;
    }
    rule(`${level}: how often someone who stands still sees the arrow`, shown <= most * shots && (level === 'easy' || shown >= far), `${Math.round((100 * shown) / shots)}% of ${shots} shots, ${far} were out of reach`);
  }
  // Whoever stands far forward, because they stepped up for the last shuttle or because the room is small, can still serve
  {
    const words = [], ok = [];
    for (const type of ['clear', 'drop']) for (const z of [0.4, 0.6, 1]) {
      let over = 0, fastest = 0;
      for (let i = 0; i < 20; i++) {
        const m = new Match({ mode: 'solo', levels: ['easy'], random: dice(seed * 1200 + i) });
        let done = false;
        m.on('launch', (hit) => { done = true; fastest = Math.max(fastest, hit.speed); if (!m.flight.netted && m.flight.endZ < 0) over++; }).start(0);
        for (let t = 10, swung = false; t < 14 && !done; t += 1 / 60) { m.body(0, 0, z); m.update(t); if (t > 10.7 && !swung) { swung = true; m.swing(0, t - 0.1); m.shot(0, type, 0.5, 0); } }
      }
      ok.push(over === 20 && fastest < 100);
      words.push(`${type === 'drop' ? 'short' : 'long'} from ${z} m forward ${over} of 20`);
    }
    rule('serves from close to the net', ok.every(Boolean), words.join(', '));
  }
  // The match camera keeps its place, so the player and the court don't grow and shrink, and still nobody's feet leave the picture
  {
    const { PLACES, stand, gaze } = await import('../site/js/game/court.js'), glide = (a, b, speed) => a + (b - a) * (1 - Math.exp(-speed / 60));
    for (const [mode, level, person] of [['solo', 'easy', { quick: 0, depth: 'stays' }], ['solo', 'easy', {}], ['solo', 'medium', {}], ['coop', 'medium', {}], ['versus', 'medium', {}]]) {
      const place = PLACES[mode], e = {}, ways = [];
      let z = place.home, y = 1.35, low = z, high = z, lowest = 0;
      for (let i = 0; i < 2; i++) play({ mode, levels: [level, level] }, (mode === 'solo' ? [person] : [person, person]).map((p) => ({ ...PEOPLE.usual, ...p })), dice(seed * 1400 + i), 60, 1500, (m) => {
        const mine = m.players.filter((p) => p.side === 0), deep = Math.max(...mine.map((p) => m.depth(p))), feet = Math.max(...mine.map((p) => p.z)), to = stand(e, place, deep, m.shuttle.y, 1 / 60), look = gaze(place, to, deep, e.over), speed = look < y - 0.05 ? 10 : 5;
        z = glide(z, to, speed); y = glide(y, look, speed); // as aim() does it
        if (m.phase !== 'rally') return;
        low = Math.min(low, z); high = Math.max(high, z);
        lowest = Math.max(lowest, 0.5 + 0.5 * Math.tan(Math.atan(place.y / (z - feet)) - Math.atan((place.y - y) / (z + 1.7))) / Math.tan((place.fov * Math.PI) / 360));
        if (m.hitter === m.players[0] && m.launched !== e.hit) { e.hit = m.launched; ways.push(high - low); low = high = z; }
      });
      const most = ways.sort((a, b) => a - b)[Math.floor(ways.length * 0.9)];
      rule(`the camera, ${mode}, ${level}${person.quick === 0 ? ', standing still' : ''}`, middle(ways) < 0.25 && most < 0.5 && lowest < 0.99, `moves ${middle(ways).toFixed(2)} m from one hit to the next, 9 of 10 under ${most.toFixed(2)} m, feet at most ${Math.round(100 * lowest)}% of the way down`);
    }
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
