// Cricket: the bowler, the bat, the ball in play, the fielders and the rules. Nothing is drawn here, so whole matches can be tested without a screen.
// Metres and seconds. The batter stands at the near end (z = 8.84) and looks towards -z, where the bowler comes from. x grows to the right.
import { Clock } from './clock.js';
import { Timing } from './timing.js';

// For the batter: window = how early or late a swing may be, ready = seconds of the stroke that show before bat meets ball, time = seconds
// a fast ball takes to arrive, tell = how long before the ball leaves the hand the pitch marker shows, run = running speed.
// For the bowler and the field: stumps = how often a ball would hit them, mix = how often each kind of ball comes,
// field = running speed, safe = how often a catch is held, target = what a single player has to beat.
export const LEVELS = {
  easy: { window: 0.28, ready: 0.09, time: 1.05, tell: 1.6, run: 1.2, stumps: 0.28, mix: { pace: 6, spin: 3, slower: 1 }, field: 4.6, safe: 0.35, target: [8, 12] },
  medium: { window: 0.2, ready: 0.06, time: 0.88, tell: 0.7, run: 1.08, stumps: 0.42, mix: { pace: 5, spin: 3, slower: 1.5, yorker: 1.2, short: 1 }, field: 5.6, safe: 0.55, target: [12, 17] },
  pro: { window: 0.15, ready: 0.045, time: 0.72, tell: 0.12, run: 1, stumps: 0.5, mix: { pace: 4, spin: 3, slower: 2, yorker: 2, short: 1.5 }, field: 6.4, safe: 0.72, target: [15, 21] },
};
// Practice balls: slow, straight, and always on the stumps
const NETS = { ...LEVELS.easy, time: 1.3, stumps: 1, mix: { pace: 1 } };
// time: how much longer than a fast ball. kmh: what the screen says. pitch: where it bounces (z). high: how high it reaches the bat. turn: sideways off the pitch
export const BALLS = {
  pace: { name: 'PACE', time: 1, kmh: [126, 143], pitch: [3.6, 5.6], high: [0.65, 1], swing: 0.16, turn: 0.08 },
  spin: { name: 'SPIN', time: 1.3, kmh: [76, 92], pitch: [3.2, 5.4], high: [0.5, 0.8], swing: 0.12, turn: 0.42 },
  yorker: { name: 'YORKER', time: 0.96, kmh: [134, 148], pitch: [7.2, 7.5], high: [0.1, 0.17], swing: 0.1, turn: 0 },
  slower: { name: 'SLOWER BALL', time: 1.25, kmh: [94, 108], pitch: [4.6, 6.2], high: [0.5, 0.75], swing: 0.05, turn: 0.05 },
  short: { name: 'BOUNCER', time: 1, kmh: [128, 142], pitch: [0.2, 1.6], high: [1.25, 1.5], swing: 0.05, turn: 0.05 },
};
export const ROPE = 60, STUMPS = 10.06, CREASE = 8.84, HIT = 8.15; // HIT: where bat meets ball
export const BALLS_EACH = 12, WICKETS = 3;                         // two overs
export const RUN_UP = 2.1;
const RELEASE = { y: 2.15, z: -8.2 };
const STEP_IN = 0.2;                                               // metres forward or back that count as a step. Bending over side-on can look like a little less
const EARLY = 0.8, TURN = 1;                                       // seconds a run that began with one knee goes at full speed, and how long the second knee may take
const RUN = 2 * CREASE;                                            // one run, metres
const SPARE = 0.8, PROMISE = 1.1;                                  // seconds to spare before the screen says RUN!, and how long it says so at least: until a slow player has read it, moved, and been seen
const THROW = 27, PICK = 0.55, REACH = 1.2, FREEZE = 0.055, G = 9.81;
const STEP = 1 / 100, MOST = 1000;                                 // the ball in play is worked out ahead, up to ten seconds
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const rad = Math.PI / 180;
// How far the batter goes down the pitch, or back, when the player stands this many metres from where they stood
export const stride = (z) => clamp((z - clamp(z, -STEP_IN, STEP_IN)) * 1.6, -0.4, 0.4);

// Where the bowler is, t seconds after setting off: 0.8 seconds to get going, then an even run, and after the ball has gone (at RUN_UP) he slows down by himself
export function bowlerZ(kind, t) {
  const spin = kind === 'spin', v = spin ? 3.6 : 6.5, d = spin ? 2 : 3.6, f = t / RUN_UP;
  if (f > 1) return -9 + d * (1 - Math.exp((-v / d) * (t - RUN_UP)));
  return -9 - 0.8 * v * RUN_UP + (f < 0.4 ? (v * RUN_UP * Math.max(0, f) ** 2) / 0.8 : v * RUN_UP * (f - 0.2));
}

// Where the fielders stand for a right-hander: [angle, metres], 0 = straight behind the bowler, + = off side (right). One field an over
const FIELDS = [
  [[52, 27], [90, 29], [20, 53], [-17, 27], [-60, 52], [-96, 29], [152, 44]],
  [[35, 28], [74, 52], [118, 28], [-24, 53], [-52, 28], [-88, 52], [-150, 42]],
  [[14, 28], [58, 53], [98, 28], [-36, 28], [-22, 55], [-80, 51], [165, 42]],
];

class Ball {
  constructor() { this.x = new Float32Array(MOST); this.y = new Float32Array(MOST); this.z = new Float32Array(MOST); this.n = 0; }

  // Hit from here at this speed. Flies, bounces, rolls. Fills the whole path until it stops or crosses the rope.
  hit(from, speed, side, up) {
    let { x, y, z } = from, vx = Math.sin(side) * Math.cos(up) * speed, vy = Math.sin(up) * speed, vz = -Math.cos(side) * Math.cos(up) * speed, rolls = false;
    this.first = -1; // step of the first bounce
    this.rope = -1;  // step at which it crosses the rope
    let i = 0;
    for (; i < MOST; i++) {
      this.x[i] = x; this.y[i] = y; this.z[i] = z;
      const flat = Math.hypot(vx, vz);
      if (this.rope < 0 && Math.hypot(x, z) >= ROPE) this.rope = i;
      if (this.rope >= 0 && i > this.rope + 90) break;
      if (rolls) {
        const slow = Math.max(0, flat - (1.5 + 0.16 * flat) * STEP) / (flat || 1);
        vx *= slow; vz *= slow;
        if (flat < 0.3) { i++; break; }
      } else {
        const drag = 1 - 0.0045 * Math.hypot(flat, vy) * STEP * 1.6;
        vx *= drag; vy = vy * drag - G * STEP; vz *= drag;
        y += vy * STEP;
        if (y < 0.036 && vy < 0) {
          if (this.first < 0) this.first = i;
          y = 0.036; vy *= -0.42; vx *= 0.8; vz *= 0.8;
          if (vy < 0.7) { rolls = true; vy = 0; }
        }
      }
      x += vx * STEP; z += vz * STEP;
    }
    this.n = i;
    if (this.first < 0) this.first = i;
  }

  place(t, out) {
    const at = clamp(t / STEP, 0, this.n - 1.001), i = Math.floor(at), f = at - i;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * f; out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * f; out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * f;
  }
}

const newInnings = (human, name) => ({ human, name, runs: 0, balls: 0, wickets: 0, fours: 0, sixes: 0, longest: 0, perfect: 0, swings: 0, hits: 0, log: [] });

export class Match {
  // mode: 'solo' (chase a target), 'versus' (two innings, then the higher score wins), 'demo' (behind the menus)
  // timing: how late this camera and screen usually are (see timing.js), 0 for mouse and keys. nets: practice balls for each player, which don't count
  constructor({ mode = 'solo', levels = ['medium', 'medium'], hands = ['right', 'right'], lag, timing = lag === 0 ? { wait: 0, lag: 0 } : null, nets = 0, random = Math.random } = {}) {
    Object.assign(this, { mode, levels, hands, random, nets, practice: nets, handlers: {} });
    this.clock = new Clock();
    this.timing = [0, 1].map(() => new Timing(timing || undefined));
    const [low, high] = LEVELS[levels[0]].target;
    this.target = mode === 'solo' ? Math.round(low + random() * (high - low)) : null; // runs needed to win
    this.innings = [newInnings(0, 'P1')];
    this.ball = { x: 0, y: 1, z: -20, live: false };
    this.meet = { x: 0, y: 0, z: HIT, at: Infinity }; // where and when bat meets ball
    this.cue = { x: 0, y: 0, z: 0, at: Infinity };    // the same for the ring that asks for the swing: a little earlier, so that camera and screen can catch up
    this.foot = { x: 0, z: 0 };                       // the batter's step for this ball: metres to the right, and towards the bowler
    this.path = new Ball();
    this.fielders = FIELDS[0].map(() => ({ x: 0, z: 0, vx: 0, vz: 0, goX: 0, goZ: 0, homeX: 0, homeZ: 0, fast: false }));
    // s: how far along the run, way: 0 = away from home, 1 = back, stir: a knee has just moved, since: when they set off after one knee lift, back: they turn round
    this.runner = { s: 0, way: 0, on: false, wait: 0, rate: 0, want: 0, speed: 0, stir: false, stirAt: 0, since: 0, early: false, back: false };
    this.phase = 'wait'; // wait, guard, runup, flight, field, rest, change, over
    this.since = 0;
    this.slow = 1;
    this.hold = 0;
    this.last = 0;
    this.pending = this.blind = this.play = this.tried = null;
    this.spread(true);
    this.next = this.choose();
  }

  on(name, fn) { (this.handlers[name] ??= []).push(fn); return this; }
  emit(name, detail) { for (const fn of this.handlers[name] || []) fn(detail); }
  get now() { return this.clock.now; }
  get side() { return this.innings[this.innings.length - 1]; }        // the innings being played
  get human() { return this.side.human; }
  get level() { return this.nets > 0 ? NETS : LEVELS[this.levels[this.human]]; }
  get off() { return this.hands[this.human] === 'left' ? -1 : 1; }    // which way the off side is
  get need() { return this.target === null ? null : Math.max(0, this.target - this.side.runs); }
  get left() { return BALLS_EACH - this.side.balls; }
  get over() { return `${Math.floor(this.side.balls / 6)}.${this.side.balls % 6}`; }
  between(a, b) { return a + this.random() * (b - a); }

  go(phase) { this.phase = phase; this.since = this.now; }
  start() { this.toGuard(true); }

  // The fielders go to their places for this over. now: they stand there at once
  spread(now) {
    const field = FIELDS[Math.floor(this.side.balls / 6 + (this.innings.length - 1) * 2) % FIELDS.length];
    this.fielders.forEach((f, i) => {
      const [angle, far] = field[i], a = angle * rad * this.off;
      f.homeX = f.goX = Math.sin(a) * far; f.homeZ = f.goZ = -Math.cos(a) * far;
      if (now) { f.x = f.homeX; f.z = f.homeZ; f.vx = f.vz = 0; }
      f.fast = false;
    });
  }

  // Everyone goes to their place for the next ball
  toGuard(first = false) {
    this.spread(first);
    Object.assign(this.runner, { s: 0, way: 0, on: false, wait: 0, speed: 0, dare: 0, early: false, back: false, sure: false });
    this.safe = false;
    this.asked = 0;       // when the screen last said RUN! for this ball
    this.hasty = false;   // a swing came long before the ring closed. It doesn't count, but if no other one follows, the player should hear why
    this.pending = this.blind = this.play = this.tried = null; // tried: the swing at this ball
    this.foot.x = this.foot.z = 0;
    this.ball.live = false;
    this.swung = false;
    this.runs = 0;
    this.slow = 1;
    this.next = this.choose();
    this.meet.at = this.cue.at = Infinity;
    this.go('guard');
    this.emit('guard', { ball: this.next, first, nets: this.nets });
  }

  // The next ball: what kind, where it bounces, and where it reaches the bat
  choose() {
    const { level, off } = this, r = this.random, all = Object.values(level.mix).reduce((a, b) => a + b, 0);
    let pick = r() * all, kind = 'pace';
    for (const [name, n] of Object.entries(level.mix)) { if ((pick -= n) < 0) { kind = name; break; } }
    const k = BALLS[kind], on = kind === 'yorker' ? r() < 0.75 : r() < level.stumps;
    const time = level.time * k.time * this.between(0.96, 1.05), pitch = this.between(...k.pitch), high = this.nets ? this.between(0.5, 0.65) : this.between(...k.high);
    const hitX = on ? this.between(-0.07, 0.07) : off * (r() < 0.75 ? this.between(0.28, 0.6) : this.between(-0.45, -0.25));
    const turn = k.turn * this.between(0.6, 1) * (r() < 0.65 ? -off : off);
    const from = r() < 0.7 ? 0.25 : -1.15; // the bowler's hand, on one side of the stumps or the other
    const v = ((pitch - RELEASE.z) + (HIT - pitch) / 0.92) / time, t1 = (pitch - RELEASE.z) / v, t2 = time - t1;
    const straight = from + (hitX - from) * ((pitch - RELEASE.z) / (HIT - RELEASE.z));
    const b = {
      kind, name: k.name, kmh: Math.round(this.between(...k.kmh) * (level.time < 0.8 ? 1.03 : level.time > 1 ? 0.88 : 1)), on, time, pitch, t1, t2, v, from, hitX, high,
      pitchX: straight - turn * 0.7, swing: k.swing * this.between(-1, 1), vy1: (0.036 - RELEASE.y + 0.5 * G * t1 * t1) / t1, vy2: (high - 0.036 + 0.5 * G * t2 * t2) / t2,
    };
    const spot = {}, back = time + (STUMPS - HIT) / (0.92 * v); // where it would pass the stumps
    this.fly(b, back, spot);
    b.stumpsAt = back;
    b.late = Math.min(level.window, back - time + level.ready - 0.03); // how late a swing may be: later than this, the ball would be hit behind the stumps
    b.full = high < 0.35 || pitch > 5; // pitched up: step in. Short: step back
    b.short = kind === 'short';
    b.bowls = Math.abs(spot.x) < 0.15 && spot.y < 0.78;
    b.keeperZ = 16.4; // behind the camera
    b.keeperAt = time + (b.keeperZ - HIT) / (0.92 * v);
    return b;
  }

  // The bowled ball, t seconds after it left the hand
  fly(b, t, out) {
    if (t < b.t1) {
      const f = t / b.t1;
      out.x = b.from + (b.pitchX - b.from) * f + b.swing * Math.sin(Math.PI * f);
      out.y = RELEASE.y + b.vy1 * t - 0.5 * G * t * t;
      out.z = RELEASE.z + b.v * t;
      return;
    }
    const u = t - b.t1;
    out.x = b.pitchX + (b.hitX - b.pitchX) * (u / b.t2);
    out.y = Math.max(0.036, 0.036 + b.vy2 * u - 0.5 * G * u * u);
    out.z = b.pitch + 0.92 * b.v * u;
  }

  // What the camera sees. rate: running on the spot, 0..1. stir: a knee or a foot has just moved
  body(human, rate, stir = false) {
    const q = this.runner;
    if (human !== this.human) return;
    q.want = rate;
    if (stir && !q.stir) q.stirAt = this.now;
    q.stir = !!stir;
  }
  // Where the player has stepped since the bowler set off
  feet(human, x, z) { if (human === this.human) { this.foot.x = x; this.foot.z = z; } }
  // Forward to a full ball or back for a short one: more time, and a harder hit. Never a penalty, because many rooms are small
  get stepped() { return (this.next.full && this.foot.z > STEP_IN) || (this.next.short && this.foot.z < -STEP_IN); }

  // A real swing has started. at is in the same real seconds as update(). flat: the bat comes round sideways, as in a pull or a cut
  swing(human, at, flat = false) {
    const timing = this.timing[human], seen = this.clock.real[this.clock.i];
    if (seen && human === this.human) timing.hear(seen - at); // practice swings tell too how old a swing is when it gets here
    if (human === this.human && this.phase === 'runup' && (this.nets || this.now - this.since > RUN_UP - 0.6)) this.hasty = true;
    if (human !== this.human || this.phase !== 'flight' || this.swung) return;
    const { next, meet, level } = this, late = this.clock.at(at) - this.cue.at, error = timing.error(late), good = this.stepped;
    if (error < -Math.max(0.4, 2 * level.window)) { this.hasty = true; return; } // still getting ready
    this.swung = true;
    if (!this.nets) this.side.swings++;
    if (Math.abs(error) < 0.45) timing.learn(late); // screens and cameras are late, each in their own way
    const limit = (error < 0 ? level.window : next.late) * (good ? 1.15 : 1), off = Math.abs(error) / limit, miss = off > 1;
    // Someone who stepped down the pitch meets the ball there, a moment sooner
    const sooner = stride(this.foot.z) / (0.92 * next.v);
    this.fly(next, next.time - sooner, meet);
    meet.at -= sooner;
    const hit = {
      error: error / limit, grade: off < 0.33 ? 'perfect' : off < 0.7 ? 'good' : error < 0 ? 'early' : 'late', miss,
      at: miss ? this.now + (error < 0 ? 0.12 : 0.03) : Math.max(this.now + 0.03, meet.at), power: 0.5, dir: 0, lift: 0, flat, known: false, feet: good && !miss,
    };
    this.tried = hit;
    if (!miss) this.pending = hit;
    this.emit('stroke', hit);
  }

  // How hard and which way, a few pictures later. If the ball has already gone, its path bends to match.
  shot(human, power, dir, lift) {
    if (human !== this.human) return;
    const hit = this.pending || this.blind;
    if (!hit || hit.known) return;
    Object.assign(hit, { power, dir, lift, known: true });
    if (hit === this.blind) { this.blind = null; if (this.phase === 'field' && this.now - this.hitAt < 0.25) this.strike(hit, true); }
  }

  update(real) {
    const still = real < this.hold;
    this.clock.tick(real, still ? 0 : this.slow);
    const dt = this.now - this.last;
    this.last = this.now;
    if (this.phase === 'wait' || this.phase === 'over' || this.phase === 'change') return;
    for (const f of this.fielders) this.chase(f, dt);
    this[this.phase](this.now - this.since, real, dt);
  }

  chase(f, dt) {
    const dx = f.goX - f.x, dz = f.goZ - f.z, d = Math.hypot(dx, dz), top = f.fast ? this.level.field : 2.6, speed = Math.min(top, d * 3);
    const k = 1 - Math.exp(-7 * dt), g = d > 0.01 ? speed / d : 0;
    f.vx += (dx * g - f.vx) * k; f.vz += (dz * g - f.vz) * k;
    f.x += f.vx * dt; f.z += f.vz * dt;
  }

  // Phases

  // Seconds before the bowler sets off. The first practice ball leaves time to hear what to do
  get waiting() { return !this.nets ? 1.1 : this.nets === this.practice ? 3.4 : 1.8; }
  guard(t) { if (t > this.waiting) { this.go('runup'); this.emit('runup', { ball: this.next, time: RUN_UP }); } }

  runup(t) {
    if (!this.next.told && t > RUN_UP - this.level.tell) { this.next.told = true; this.emit('tell', this.next); }
    if (t < RUN_UP) return;
    if (!this.next.told) { this.next.told = true; this.emit('tell', this.next); }
    this.go('flight');
    this.ball.live = true;
    const { next, meet, cue } = this;
    this.lead = this.timing[this.human].lead(next.time, this.level.ready);
    this.fly(next, next.time, meet);
    this.fly(next, next.time - this.lead, cue);
    meet.at = this.now + next.time;
    cue.at = meet.at - this.lead;
    this.fly(next, 0, this.ball);
    this.emit('release', next);
  }

  flight(t, real) {
    const { next } = this, hit = this.pending;
    // A hit shows the ball exactly where the bat meets it, and never behind the stumps, even if the camera tells of it late
    if (!(real < this.hold)) this.fly(next, hit ? Math.min(t, hit.at - this.since, next.stumpsAt) : next.bowls ? Math.min(t, next.stumpsAt) : t, this.ball);
    if (!next.bounced && t > next.t1) { next.bounced = true; this.emit('bounce', { x: next.pitchX, z: next.pitch }); }
    if (hit && this.now >= hit.at) { this.contact(hit, real); return; }
    if (hit) return;
    if (next.bowls && t >= next.stumpsAt + this.grace) {
      this.emit('bowled', { x: this.ball.x, y: this.ball.y, v: next.v });
      this.hitAt = this.now;
      this.path.hit({ x: this.ball.x, y: Math.max(0.15, this.ball.y), z: STUMPS + 0.1 }, 5, (180 + (this.random() - 0.5) * 50) * rad, 0.15); // it drops and rolls on
      if (this.nets) this.dead('net', 'bowled'); else this.out('bowled');
      return;
    }
    if (!next.bowls && t >= next.keeperAt) { this.ball.live = false; this.emit('keeper', { swung: this.swung }); this.dead('dot'); }
  }

  // The camera tells of a swing later than it was made, and one that was in time must still count. So the stumps wait for news of the last
  // swing that would have been good. Longer while nobody knows yet how late this camera is
  get grace() {
    if (this.swung) return 0;
    const { next } = this, timing = this.timing[this.human], sure = timing.heard > 1 || this.side.balls > 2 || timing.base === 0;
    return Math.max(0, next.time - this.lead + timing.lag + next.late + timing.wait + (sure ? 0.04 : 0.15) - next.stumpsAt);
  }

  // Bat meets ball: everything freezes for a moment, then it flies. The direction may still arrive during the freeze.
  contact(hit, real) {
    if (!hit.met) { hit.met = true; hit.free = real + FREEZE; this.hold = hit.free + 0.02; this.emit('contact', hit); return; }
    if (real < hit.free || (!hit.known && real < this.hold)) return; // a little longer for a late direction, but never for good
    this.hold = Math.min(this.hold, real);
    this.pending = null;
    this.blind = hit.known ? null : hit;
    this.hitAt = this.now;
    this.from = { x: this.ball.x, y: Math.max(0.15, this.ball.y), z: this.ball.z };
    this.strike(hit);
  }

  // Sends the ball away. bend = the same hit again, now that the real swing is known
  strike(hit, bend = false) {
    const { off, side } = this, r = this.random, e = hit.error, far = Math.abs(e), clean = 1 - 0.62 * far * far;
    if (!hit.chance) hit.chance = [r(), r(), r()]; // the same luck when it bends
    const [a, b, c] = hit.chance;
    // Early pulls it to the leg side, late lets it go to the off side
    let angle = hit.dir * 78 + e * 30 * off + (this.next.hitX > 0 ? 6 : -6) + (a - 0.5) * 14, up = 3 + 27 * clamp(0.3 + 0.62 * hit.lift + 0.7 * (hit.power - 0.5), 0, 1) - e * 7 + (b - 0.5) * 6;
    let speed = (9 + 25 * hit.power) * clean + (hit.grade === 'perfect' ? 5 : 0) + (hit.feet ? 3 : 0);
    if (far > 0.8) { // only an edge
      if (e > 0) { angle = off * (128 + 40 * a); up = 4 + 14 * b; speed = 15 + 8 * c; } else { angle = -off * (20 + 60 * a); up = 42 + 18 * b; speed = 13 + 6 * c; }
      hit.edge = true;
    }
    if (hit.power < 0.3 && !hit.edge) up = Math.min(up, 3); // a push along the ground
    Object.assign(hit, { angle: ((angle + 540) % 360) - 180, up, speed });
    this.path.hit(this.from, speed, hit.angle * rad, Math.max(1, up) * rad);
    if (!bend) {
      if (!this.nets) { side.hits++; if (hit.grade === 'perfect') side.perfect++; }
      this.go('field');
      this.since = this.hitAt;
    }
    this.plan(hit);
    this.emit(bend ? 'bend' : 'launch', hit);
  }

  // Works out who gets to the ball, where and when, and when it can be back at the stumps
  plan(hit) {
    const { path, level } = this, r = hit.chance[2], play = { end: 'field', by: -1, at: Infinity, catch: false, dropped: false, thrown: false, taken: false };
    const rope = path.rope < 0 ? Infinity : path.rope, air = path.first;
    // Behind the bat, a thin edge goes to the keeper
    if (hit.edge && hit.error > 0 && r < 0.3 * level.safe) Object.assign(play, { by: -2, at: 0.45, catch: true });
    else {
      let best = Math.min(rope, path.n - 1);
      this.fielders.forEach((f, i) => {
        for (let k = 25; k < best; k += 4) {
          const y = path.y[k];
          if (y > 2.5 || (k > air && y > 1.6)) continue;
          const need = Math.hypot(path.x[k] - f.x, path.z[k] - f.z) - REACH;
          if (need > level.field * Math.max(0, k * STEP - (k < air ? 0.6 : 0.4))) continue;
          best = k; play.by = i; play.catch = k < air;
          break;
        }
      });
      if (play.by >= 0) play.at = best * STEP;
      else if (path.rope >= 0) { play.end = path.first >= path.rope ? 'six' : 'four'; play.at = rope * STEP; }
      else { // it stops by itself: the nearest one fetches it
        const x = path.x[path.n - 1], z = path.z[path.n - 1];
        this.fielders.forEach((f, i) => { const t = 0.4 + Math.max(0, Math.hypot(x - f.x, z - f.z) - REACH) / level.field; if (t < play.at) { play.at = t; play.by = i; } });
        play.at = Math.max(play.at, path.n * STEP);
      }
    }
    if (play.catch && play.by >= 0 && hit.chance[2] > level.safe) { play.catch = false; play.dropped = true; }
    path.place(play.at, SPOT);
    play.x = SPOT.x; play.y = Math.max(0.1, SPOT.y); play.z = SPOT.z;
    play.to = play.z > 0 ? 0 : 1; // the nearer stumps
    play.throwAt = play.at + PICK + (play.dropped ? 0.9 : 0);
    play.flight = Math.hypot(play.x, play.z - (play.to ? -STUMPS : STUMPS)) / THROW;
    play.backAt = play.end === 'field' ? play.throwAt + play.flight + 0.12 : Infinity;
    this.play = play;
    // Everyone moves: the nearest one to the ball, the others a little that way
    this.fielders.forEach((f, i) => {
      const mine = i === play.by, share = mine ? 1 : 0.18;
      f.fast = mine;
      const d = Math.hypot(play.x - f.x, play.z - f.z) || 1, stop = mine ? 0.45 : 0;
      f.goX = f.x + (play.x - f.x) * share * (1 - stop / d); f.goZ = f.z + (play.z - f.z) * share * (1 - stop / d);
    });
  }

  // The ball is in play and the batters may run
  field(t, real, dt) {
    const { play, path, ball } = this;
    if (real < this.hold) return;
    if (this.nets) { // nobody runs in practice, and nobody is out
      if (t >= play.at && play.end === 'field') play.taken = true;
      path.place(play.taken ? play.at : t, ball);
      if (t > Math.min(play.at + 0.3, 2)) this.dead('net');
      return;
    }
    this.running(dt, t);
    if (play.end !== 'field') { // on its way over the rope
      path.place(t, ball);
      if (!play.taken && t >= play.at) { play.taken = true; this.emit('rope', { six: play.end === 'six', x: ball.x, z: ball.z }); }
      if (t > play.at + 0.85) { this.runs = play.end === 'six' ? 6 : 4; this.dead(play.end); }
      return;
    }
    if (t < play.at) { path.place(t, ball); return; }
    if (!play.taken) {
      play.taken = true;
      if (play.catch) { Object.assign(ball, { x: play.x, y: play.y, z: play.z }); this.emit('catch', play); this.runs = 0; this.out('caught'); return; }
      this.emit(play.dropped ? 'drop' : 'pick', play);
    }
    if (t < play.throwAt) { // in the hand, or on the grass after a dropped catch
      const f = play.by >= 0 ? this.fielders[play.by] : null;
      if (f) { const k = 1 - Math.exp(-20 * dt); ball.x += (f.x - ball.x) * k; ball.z += (f.z - ball.z) * k; ball.y += ((play.dropped && t < play.throwAt - 0.45 ? 0.06 : 1.4) - ball.y) * (1 - Math.exp(-16 * dt)); }
      play.fromX = ball.x; play.fromY = ball.y; play.fromZ = ball.z;
      return;
    }
    if (!play.thrown) { play.thrown = true; this.emit('throw', play); }
    const f = Math.min(1, (t - play.throwAt) / play.flight), z = play.to ? -STUMPS : STUMPS;
    ball.x = play.fromX * (1 - f); ball.z = play.fromZ + (z - play.fromZ) * f; ball.y = play.fromY + (0.5 - play.fromY) * f + Math.min(5, play.flight * 2.2) * 4 * f * (1 - f) * 0.5;
    if (t < play.backAt) return;
    ball.live = false;
    const { runner } = this;
    if (runner.on && (runner.back ? runner.s > 0.04 : runner.s < 0.96)) { this.emit('runout', { end: play.to }); this.out('run out'); return; }
    if (runner.on && !runner.back) this.home(); // just in
    this.dead(this.runs ? 'runs' : 'dot');
  }

  // Running on the spot moves both batters. Once they have set off they keep going, so nobody is stranded.
  running(dt, t) {
    const q = this.runner, { play } = this;
    q.rate += (q.want - q.rate) * (1 - Math.exp(-8 * dt));
    this.ask(t);
    if (play.end !== 'field' && t > 1.2) { if (!q.on) return; } // no need to run for a four or a six
    if (q.wait > 0) { q.wait -= dt; return; }
    if (!q.on) {
      // The first knee lift is enough when the screen says RUN!. Not the step that belongs to the stroke, which still counts as moving for 0.6 s
      const early = this.safe && q.stir && q.rate < 0.28 && (q.stirAt > this.hitAt + 0.3 || t > 0.95);
      q.dare = this.safe || q.rate < 0.28 ? 0 : q.dare + dt;
      if ((q.rate < 0.28 && !early) || t < 0.25 || (play.catch && t > 0.8)) return;
      if (this.level === LEVELS.easy && this.margin(t) < -0.35) { if (!q.told) { q.told = true; this.emit('stay'); } return; } // the partner shouts no
      // Nobody can stop the moment it says STAY, so only running for a while counts as taking the risk. After a RUN! not even that: they are still doing what it said
      if (!this.safe && (this.asked || q.dare < 1.2)) return;
      q.on = true;
      q.sure = this.safe;
      q.told = false;
      q.early = early;
      q.since = 0;
      this.emit('off', { run: this.runs + 1 });
    }
    q.since += dt;
    q.speed = Math.max(3, 2.4 + 4.9 * q.rate) * this.level.run;
    if (q.early) { // at the pace that RUN! counts with, until the real pace is known
      if (q.since < EARLY) q.speed = Math.max(q.speed, 6.4 * this.level.run);
      else if (q.since > TURN) { q.early = false; if (q.rate < 0.28 && !q.stir) { q.back = true; this.emit('turn'); } } // it was only one knee: both go back, and there is time for that
    }
    if (q.back) { // the way back is as safe as the run was
      q.s -= (6.4 * this.level.run * dt) / RUN;
      if (q.s <= 0) { q.s = 0; q.on = q.back = false; q.wait = 0.22; }
      return;
    }
    if (q.sure) q.speed = Math.max(q.speed, Math.min(9, ((1 - q.s) * RUN) / Math.max(0.1, play.backAt - t - 0.06))); // it said RUN!, so they get home, also when they set off late or jog slowly
    q.s += (q.speed * dt) / RUN;
    if (q.s >= 1) this.home();
  }
  // this.safe: there is time for a run, which the screen shows as RUN! or STAY. It needs more to spare at first, because people take a moment to react,
  // and it is never taken back before they could. Someone who is running already needs no such moment
  ask(t) {
    const q = this.runner, spare = this.margin(t);
    if (q.back) this.safe = false;
    else if (this.safe) this.safe = q.on || spare > 0.3 || t - this.asked < PROMISE;
    else if (spare > (this.runs && q.rate > 0.28 ? 0.3 : SPARE)) { this.safe = true; this.asked = Math.max(t, 0.25); } // the words come a quarter of a second after the hit
  }
  home() {
    const q = this.runner;
    q.s = 0; q.way = 1 - q.way; q.on = q.early = this.safe = false; q.wait = 0.22;
    this.runs++;
    this.ask(this.now - this.since); // another one?
    this.emit('run', { runs: this.runs });
  }

  // Seconds to spare if they set off now at a good pace. Below zero means a run out
  margin(t = this.now - this.since) { const q = this.runner; return this.play.backAt - t - ((1 - q.s) * RUN) / (6.4 * this.level.run) - q.wait; }

  // The end of a ball

  out(how) { this.side.wickets++; this.wicket = how; this.dead('out', how); }

  dead(kind, how = '') {
    if (this.nets) { // a practice ball: no ball, no run and no wicket
      this.result = { kind: 'net', how, runs: 0 };
      this.go('rest');
      this.emit('net', { hit: this.tried, left: --this.nets });
      return;
    }
    const s = this.side, runs = kind === 'out' && how !== 'run out' ? 0 : this.runs;
    s.runs += runs;
    s.balls++;
    if (runs === 4 && kind === 'four') s.fours++;
    if (kind === 'six') s.sixes++;
    s.log.push(kind === 'out' ? 'W' : runs);
    if (this.phase === 'field') s.longest = Math.max(s.longest, this.play.end === 'six' ? Math.round(this.carry()) : 0);
    this.result = { kind, how, runs };
    this.go('rest');
    this.emit('dead', this.result);
  }
  // How far a six would have gone
  carry() { const { path } = this, i = Math.min(path.n - 1, path.rope + 60); return Math.hypot(path.x[i], path.z[i]) + Math.max(0, path.y[i]) * 1.3; }

  rest(t) {
    const { result, play, ball } = this;
    if (ball.live && (result.how === 'bowled' || (play && (play.end !== 'field' || result.kind === 'net')))) { // it flies or rolls on
      const since = this.now - this.hitAt;
      if (play && play.end === 'field' && since >= play.at) play.taken = true;
      this.path.place(play && play.taken && play.end === 'field' ? play.at : since, ball);
    }
    if (t < REST[result.kind]) return;
    if (result.kind === 'net') { if (!this.nets) this.emit('ready', this.side); this.toGuard(!this.nets); return; }
    const s = this.side, won = this.target !== null && s.runs >= this.target;
    if (!won && s.balls < BALLS_EACH && s.wickets < WICKETS) { if (s.balls % 6 === 0) this.emit('over', s); this.toGuard(); return; }
    if (this.mode === 'versus' && this.innings.length === 1) { this.target = s.runs + 1; this.go('change'); this.emit('change', s); return; }
    this.go('over');
    this.emit('end', { won, tie: this.target !== null && s.runs === this.target - 1 });
  }

  // The second player is in place
  second() {
    this.innings.push(newInnings(1, 'P2'));
    this.timing[1] = new Timing(this.timing[0].saved); // the camera is the same one
    this.nets = this.practice;
    this.toGuard(true);
  }
}
const REST = { out: 3, six: 2.6, four: 2, runs: 1.5, dot: 1.1, net: 1.9 }; // seconds until the next ball
const SPOT = { x: 0, y: 0, z: 0 };
