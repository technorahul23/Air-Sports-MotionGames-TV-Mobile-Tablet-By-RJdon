// Badminton: the rules, the rivals and the timing. Nothing is drawn here, so whole matches can be tested without a screen.
// Metres and seconds. The near side is z > 0 and looks towards -z.
import { Flight, launch, NET, HALF, SINGLES, DOUBLES } from './shuttle.js';
import { Clock } from './clock.js';
import { Timing } from './timing.js';

// For people: window = how early or late a swing may be, least = the shortest time a shuttle may take to reach them, hang = its
// speed just after the hitting point (1 = no change), reach, help and helpZ = how much of what is out of reach the computer runs for
// them, sideways and in depth, strain = how much a stretch weakens the shot.
// For rivals: hard, flat, high and loop = how their shots fly (see launch() in shuttle.js), tell = how long before a hit they show
// where they aim, running speed, reaction time, how often they see a shot coming, how often they slip, and how much they like to
// smash, drop and aim for the corners.
export const LEVELS = {
  easy: { window: 0.25, least: 1.2, hang: 0.5, reach: 1.35, help: 0.7, helpZ: 0.85, strain: 0, hard: [21, 24], flat: 22, high: [36, 44], loop: 40, tell: 0.5, speed: 3.8, react: 0.34, read: 0.6, slip: 0.08, smash: 0, drop: 0.08, corner: 0.35 },
  medium: { window: 0.17, least: 1, hang: 0.5, reach: 1.1, help: 0.5, helpZ: 0.5, strain: 1, hard: [26, 33], flat: 25, high: [34, 41], loop: 28, tell: 0.45, speed: 4.7, react: 0.24, read: 0.8, slip: 0.04, smash: 0.32, drop: 0.2, corner: 0.8 },
  pro: { window: 0.11, least: 0.8, hang: 0.6, reach: 1, help: 0.25, helpZ: 0.3, strain: 1, hard: [34, 46], flat: 34, high: [31, 39], loop: 16, tell: 0.35, speed: 5.3, react: 0.2, read: 0.75, slip: 0.05, smash: 0.42, drop: 0.24, corner: 0.95 },
};
export const GAIN = 2.3, DEEP = 2.5; // one real metre sideways, and one forward or back, is this many on court
const HOME = 3.9, SERVE = 2.5;    // where players wait, metres from the net
const FRONT = 0.9, REAR = 6.3;    // how close to the net and how far back a person may be
const LINE = 1.98;                // whoever serves stands behind this line, also when their room put them closer to the net
const BEHIND = 0.45, BESIDE = 0.35; // where to stand for a shuttle: this far behind it, with it this far to the racket side
const NEAR = 0.5;                 // this close to that place, nobody needs help
const HINT = 0.85;                // the arrow asks for a step when this much of the reach is used up
const WINDUP = 0.46;              // the longest wind-up of a stroke, see athlete-moves.js
const FREEZE = 0.05;              // everything but the people stops for a moment when racket meets shuttle
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const soften = (time, speed) => 1 - Math.exp(-time * speed);

const player = (i, side, human, level, hand, homeX) => ({
  i, side, human, level: LEVELS[level], hand, homeX,
  back: side ? -1 : 1,                                        // the way to the player's own baseline, along z
  right: side ? -1 : 1,                                       // the way to the player's right, along x
  racket: (side ? -1 : 1) * (hand === 'left' ? -1 : 1),       // the way to the racket side
  x: homeX, z: (side ? -1 : 1) * HOME, vx: 0, vz: 0, up: 0,
  body: 0, deep: null, jumped: -9, timing: null,              // from the camera: metres sideways, metres forward (null = unknown), last jump, usual delay
  ownX: homeX, ownZ: 0, base: HOME, front: FRONT, moveX: 0, moveZ: 0, // a person's own place, from their body alone: along x, and how far behind base. How close to the net they may be now, how fast they move
  wishX: null, wishZ: null, aidX: 0, aidZ: 0, far: 0,         // the computer's help: wanted (null = not yet) and given. far = how long the way was at first
  goX: homeX, goZ: (side ? -1 : 1) * HOME, quick: 1,
  stats: { swings: 0, hits: 0, perfect: 0, good: 0, smashes: 0, winners: 0, top: 0 },
});

export class Match {
  // mode: 'solo', 'coop', 'versus', or 'demo' (rivals only, behind the menus). timing: how late swings usually are, { wait, lag }, see timing.js
  constructor({ mode = 'solo', levels = ['medium', 'medium'], hands = ['right', 'right'], to = 11, timing, random = Math.random } = {}) {
    Object.assign(this, { mode, to, random, handlers: {} });
    const [a, b] = levels, mix = ['easy', 'medium', 'pro'][Math.round((['easy', 'medium', 'pro'].indexOf(a) + ['easy', 'medium', 'pro'].indexOf(b)) / 2)];
    this.players = {
      solo: () => [player(0, 0, 0, a, hands[0], 0), player(1, 1, null, a, 'right', 0)],
      versus: () => [player(0, 0, 0, a, hands[0], 0), player(1, 1, 1, b, hands[1], 0)],
      coop: () => [player(0, 0, 0, a, hands[0], -1.45), player(1, 0, 1, b, hands[1], 1.45), player(2, 1, null, mix, 'right', 1.45), player(3, 1, null, mix, 'left', -1.45)],
      demo: () => [player(0, 0, null, 'medium', 'right', 0), player(1, 1, null, 'medium', 'right', 0)],
    }[mode]();
    this.humans = this.players.filter((p) => p.human !== null);
    for (const p of this.humans) p.timing = new Timing(timing || undefined);
    this.half = mode === 'coop' ? DOUBLES : SINGLES;
    this.clock = new Clock();
    this.flights = [new Flight(), new Flight()];
    this.flight = this.flights[0];
    this.shuttle = { x: 0, y: 1, z: 0, live: false };
    this.meet = { x: 0, y: 0, z: 0, at: 0, cue: 0 }; // where and when the receiver should hit it, and when the ring closes for that: a little earlier
    this.score = [0, 0];
    this.serving = 0;                            // which side
    this.phase = 'wait';                         // wait, serve, rally, point, over
    this.receiver = this.hitter = this.server = this.pending = this.plan = null;
    this.shots = this.longest = this.rallies = 0; // shots in this rally, the longest rally, rallies played
    this.tempo = 1;                              // workouts speed this up and down
    this.slow = 1;                               // slow motion
    this.hold = 0;                               // real time until which everything stands still
    this.turn = [0, 0];
    this.pointsPlayed = 0;
  }

  on(name, fn) { (this.handlers[name] ??= []).push(fn); return this; }
  emit(name, detail) { for (const fn of this.handlers[name] || []) fn(detail); }
  get now() { return this.clock.now; }
  // Long rallies heat up: 0 for the first 8 shots, 1 after 30. The shuttle comes faster and must be hit more exactly
  get heat() { return clamp((this.shots - 8) / 22, 0, 1); }
  // How early or late this person may be. With two people the levels move closer together, or one of them decides everything
  window(p) { return (this.humans.length > 1 ? 0.55 * p.level.window + 0.076 : p.level.window) * (1 - 0.25 * this.heat); }
  get matchPoint() { return this.phase !== 'over' && Math.max(...this.score) === this.to - 1; }
  who(human) { return this.humans.find((p) => p.human === human); }

  start(side = 0) { this.serving = side; this.toServe(); }

  // What the camera sees: metres to the right of, and in front of, where they stood at first. z null = it can't tell
  body(human, x, z = null) { const p = this.who(human); if (p) { p.body = x; p.deep = z; } }
  jump(human, at) { const p = this.who(human); if (p) p.jumped = this.clock.at(at); }

  // A real swing has started. at is in the same real seconds as update().
  swing(human, at) {
    const p = this.who(human);
    if (!p || this.phase === 'over' || this.phase === 'wait') return;
    const made = this.clock.at(at);
    p.stats.swings++;
    p.timing.hear(this.now - made);
    if (this.phase === 'serve' && this.server === p && this.now >= this.serveAfter && !this.pending) {
      this.pending = { p, error: 0, grade: 'good', at: this.now + 0.04, type: null, power: 0.5, dir: 0, serve: true, asked: this.now };
      this.emit('ready', this.pending);
      return;
    }
    if (this.phase !== 'rally' || this.pending || this.receiver !== p) { this.emit('whiff', { player: p, why: '' }); return; }
    const late = made - this.meet.cue, error = p.timing.error(late), window = this.window(p), { reach, strain } = p.level;
    if (Math.abs(error) < 0.4) p.timing.learn(late, this.meet.cue - this.launched); // screens and people are late, each in their own way
    const gap = this.gap(p), far = gap > reach;
    if (Math.abs(error) > window || far) { this.emit('whiff', { player: p, why: far && Math.abs(error) <= window ? 'far' : error < 0 ? 'early' : 'late', way: far ? this.way(p, p.x, p.z * p.back) : null, error }); return; }
    const off = Math.abs(error) / window, soon = Math.max(this.now + 0.03, this.meet.at);
    this.pending = {
      p, error: error / window, grade: off < 0.35 ? 'perfect' : off < 0.7 ? 'good' : error < 0 ? 'early' : 'late',
      at: Math.max(this.now, Math.min(soon, this.launched + this.flight.time - 0.03)), type: null, power: 0.5, dir: 0, // a good swing always comes before the floor
      stretch: strain * clamp((gap - 0.45) / (reach - 0.45), 0, 1), placed: gap < 0.15 && p.far > 0.8, serve: false,
    };
    this.emit('ready', this.pending);
  }

  // What kind of swing it was, a few pictures later. If the shuttle has already left, its flight bends to match.
  shot(human, type, power, dir) {
    const { pending } = this;
    if (pending && pending.p.human === human && !pending.type) { Object.assign(pending, { type, power, dir }); return; }
    const last = this.blind;
    if (last && last.p.human === human && this.phase === 'rally' && this.hitter === last.p && this.now - this.launched < 0.25) {
      this.blind = null;
      Object.assign(last, { type, power, dir });
      this.flight.place(this.now - this.launched, this.shuttle);
      this.strike(last, this.shuttle, true);
    }
  }

  // How far someone at x and z (metres from the net) is from where the shuttle can be hit, and in AWAY which way it is as they see it: to
  // their right, and back. Depth counts only when the camera sees it, and a bit less: arms and a lunge cover some
  away(p, x, z) {
    const side = (this.meet.x - p.racket * BESIDE - x) * p.right, back = p.deep === null ? 0 : this.meet.z * p.back + BEHIND - z;
    AWAY.right = Math.sign(side) * Math.max(0, Math.abs(side) - 0.25);
    AWAY.back = Math.sign(back) * 0.7 * Math.max(0, Math.abs(back) - 0.5);
    return Math.hypot(AWAY.right, AWAY.back);
  }
  gap(p) { return this.away(p, p.x, p.z * p.back); }
  // How far behind the net someone is, or will be in a moment when the computer carries them back: the camera must know that before they get there
  depth(p) { return Math.min(REAR, Math.max(p.z * p.back, p.base + p.ownZ + (p.wishZ || 0))); }

  // The step that helps someone at x and z most: 'left' 'right' 'forward' 'back', or null when they're close enough
  way(p, x, z) {
    if (!this.away(p, x, z)) return null;
    return Math.abs(AWAY.right) >= Math.abs(AWAY.back) ? (AWAY.right > 0 ? 'right' : 'left') : AWAY.back > 0 ? 'back' : 'forward';
  }
  // The step to ask for, or null. Only when the shuttle would stay out of reach, or nearly, although the computer helps: an arrow at every shot would only
  // take the eyes off the ring. And never after one that is going out
  hint(p) {
    if (Math.abs(this.flight.endX) > this.half || Math.abs(this.flight.endZ) > HALF) return null;
    const { reach, help, helpZ } = p.level, deep = clamp(HOME + p.ownZ, FRONT, REAR), missX = this.meet.x - p.racket * BESIDE - p.ownX, missZ = this.meet.z * p.back + BEHIND - deep;
    const x = p.ownX + Math.sign(missX) * Math.max(0, Math.abs(missX) - NEAR) * help, z = deep + Math.sign(missZ) * Math.max(0, Math.abs(missZ) - NEAR) * helpZ;
    if (this.away(p, x, z) <= HINT * reach) return null;
    const way = this.way(p, x, z), going = way === 'left' || way === 'right' ? p.moveX * missX : p.moveZ * missZ;
    return going > 0.6 * Math.abs(way === 'left' || way === 'right' ? missX : missZ) ? null : way; // they are on their way already
  }

  update(real) {
    const still = real < this.hold, step = clamp(real - (this.real ?? real), 0, 0.1); // step: real seconds, also while the match stands still
    this.real = real;
    this.clock.tick(real, still ? 0 : this.slow);
    if (this.phase === 'wait') return;
    for (const p of this.players) if (p.human === null) this.run(p); else this.follow(p, step);
    this[this.phase](real);
  }

  // Rivals run smoothly to where they want to be
  run(p) {
    const dt = this.now - (p.t ?? this.now);
    p.t = this.now;
    if (!dt) { return; }
    const top = p.level.speed * p.quick, k = 7, most = 34;
    let ax = (p.goX - p.x) * k * k - p.vx * 2 * k, az = (p.goZ - p.z) * k * k - p.vz * 2 * k;
    const push = Math.hypot(ax, az);
    if (push > most) { ax *= most / push; az *= most / push; }
    p.vx += ax * dt; p.vz += az * dt;
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > top) { p.vx *= top / speed; p.vz *= top / speed; }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }

  // People are where their body is, 40 ms later, even while everything else stands still at contact. On top of that the computer
  // helps with what is out of reach. It takes the help back when they step there themselves, so a real step always counts.
  follow(p, dt) {
    if (!dt) return;
    const wide = this.half - 0.15, k = soften(dt, 25), most = 8 * dt, L = p.level, seen = p.deep !== null, oldX = p.ownX, oldZ = p.ownZ;
    p.ownX += clamp((clamp(p.homeX + p.body * GAIN * p.right, -wide, wide) - p.ownX) * k, -most, most);
    p.ownZ += clamp(((seen ? -p.deep * DEEP : 0) - p.ownZ) * k, -most, most);
    const serves = this.phase === 'serve' && this.server === p;
    p.base += ((serves ? SERVE : HOME) - p.base) * soften(dt, 5);
    p.front += ((serves ? LINE : FRONT) - p.front) * soften(dt, 5); // from right at the net a serve can't get over it
    p.moveX += ((p.ownX - oldX) / dt - p.moveX) * soften(dt, 12);
    p.moveZ += ((p.ownZ - oldZ) / dt - p.moveZ) * soften(dt, 12);
    const deep = clamp(p.base + p.ownZ, p.front, REAR);
    if (this.phase === 'rally' && this.receiver === p && this.flight.over >= 0) {
      const f = (this.now - this.launched) / (this.meet.at - this.launched);
      p.wishX = this.help(p.wishX, this.meet.x - p.racket * BESIDE - p.ownX, p.moveX, f, L.help, NEAR);
      p.wishZ = this.help(p.wishZ, this.meet.z * p.back + BEHIND - deep, p.moveZ, seen ? f : f + 0.2, seen ? L.helpZ : 1, seen ? NEAR : 0);
    } else p.wishX = p.wishZ = null;
    p.aidX = this.lend(p.aidX, p.wishX, dt);
    p.aidZ = this.lend(p.aidZ, p.wishZ, dt);
    p.x = clamp(p.ownX + p.aidX, -wide - 0.4, wide + 0.4);
    p.z = p.back * clamp(deep + p.aidZ, p.front, REAR);
  }

  // How far the computer should carry someone who still misses this much. It is decided once a shot, later for those who are already on their way
  help(wish, miss, move, f, share, near) {
    if (wish === null) {
      if (f < 0.3 || (f < 0.6 && miss * move > 0 && Math.abs(move) > 0.6)) return null;
      return Math.sign(miss) * Math.max(0, Math.abs(miss) - near) * share;
    }
    return Math.sign(wish) * Math.min(Math.abs(wish), Math.max(0, Math.sign(wish) * miss)); // never past the place itself
  }
  lend(aid, wish, dt) { return aid + clamp(((wish || 0) - aid) * soften(dt, wish === null ? 4 : 7), -5 * dt, 5 * dt); }

  // Phases

  toServe() {
    this.phase = 'serve';
    this.slow = 1;
    this.pending = this.plan = this.receiver = this.hitter = this.blind = null;
    this.shots = 0;
    const team = this.players.filter((p) => p.side === this.serving);
    this.server = team[this.turn[this.serving]++ % team.length];
    for (const p of this.players) if (p.human === null) { p.goX = p.homeX; p.goZ = p.back * (p === this.server ? SERVE : HOME); p.quick = 1; }
    this.serveAfter = this.now + (this.server.human !== null ? 0.5 : 0.7 / this.tempo + 0.4 * this.random());
    this.emit('serve', { player: this.server });
  }

  serve(real) {
    const p = this.server, s = this.shuttle;
    s.live = false;
    if (!(real < this.hold)) { s.x = p.x + p.racket * 0.42; s.y = 0.95; s.z = p.z - p.back * 0.45; }
    if (p.human === null && !this.pending && this.now >= this.serveAfter) {
      const type = p.level.corner >= 1 && this.random() < 0.35 ? 'low' : 'serve', to = this.pick(p), side = this.half - 0.25;
      const toX = clamp(to.x + (this.random() - 0.5) * 1.4 * p.level.corner, -side, side), toZ = -p.back * (type === 'low' ? 2.6 + this.random() * 0.4 : 4.2 + this.random());
      this.pending = { p, type, power: 0.5, dir: 0, grade: 'good', at: this.now + 0.5, error: 0, serve: true, toX, toZ };
      this.emit('ready', this.pending);
    }
    this.tell();
    this.contact(real);
  }

  rally(real) {
    const { flight, shuttle } = this, t = this.now - this.launched;
    if (!(real < this.hold)) flight.place(t, shuttle);
    const { plan } = this;
    if (plan && !this.pending && this.now >= plan.at - WINDUP) { this.pending = plan; this.plan = null; this.emit('ready', plan); }
    this.tell();
    if (this.contact(real)) return;
    if (this.finish && t > flight.time - 0.45 && !flight.netted) this.slow += (0.35 - this.slow) * 0.2; // the last shot of the match
    if (t >= flight.time) this.landed();
  }

  // A rival shows where they aim while they wind up, as a real one does
  tell() {
    const hit = this.pending || this.plan;
    if (!hit || hit.told || hit.p.human !== null || this.now < hit.at - hit.p.level.tell) return;
    hit.told = true;
    this.emit('aim', hit);
  }

  // Racket meets shuttle: everything freezes for a moment, then it flies. A person's shot type may arrive during the freeze.
  contact(real) {
    const hit = this.pending;
    if (!hit || this.now < hit.at) return false;
    const { shuttle } = this;
    if (!hit.met) {
      hit.met = true;
      hit.x = shuttle.x; hit.y = shuttle.y; hit.z = shuttle.z;
      hit.free = real + FREEZE;
      this.hold = hit.free + 0.05;
      this.emit('contact', hit);
      return true;
    }
    if (real < hit.free || (!hit.type && real < this.hold)) return true; // a little longer for a late shot name, but never for good
    this.hold = Math.min(this.hold, real);
    this.pending = null;
    if (!hit.type) { hit.type = 'drive'; this.blind = hit; } else this.blind = null;
    this.strike(hit, hit);
    return true;
  }

  // Sends the shuttle off. bend = the same shot again, now that its real type is known.
  strike(hit, from, bend = false) {
    const { p } = hit, r = this.random, over = -p.back, person = p.human !== null, them = this.players.find((q) => q.side !== p.side), clean = hit.grade === 'perfect' ? 1 : hit.grade === 'good' ? 0.6 : 0;
    let { type, power } = hit;
    const side = this.half - 0.25;
    let x, z;
    if (hit.serve) {
      type = person && type === 'drop' ? 'low' : type === 'low' ? 'low' : 'serve';
      x = person ? clamp(p.right * hit.dir * 1.4 + (r() - 0.5) * 0.8, -side, side) : hit.toX;
      z = person ? over * (type === 'low' ? 2.6 + r() * 0.4 : 4.4 + 1.2 * power) : hit.toZ;
    } else if (person) {
      if (type === 'smash' && from.y < 1.7) { type = 'drive'; hit.low = true; } // too low to hit down on
      if (hit.stretch) power *= 1 - 0.4 * hit.stretch;
      const jump = type === 'smash' && Math.abs(this.now - p.jumped) < 0.6;
      if (jump) power = Math.min(1, power + 0.25);
      hit.jump = jump;
      if (clean === 1) power = Math.min(1, power + 0.12);
      if (hit.placed) power = Math.min(1, power + 0.1); // they went there themselves
      // The swing's direction aims it, and timing bends it: early pulls it further across, late leaves it straighter
      const across = Math.sign(hit.dir) || -Math.sign(p.racket * p.right);
      x = clamp(p.right * (hit.dir * 1.55 - across * hit.error * 0.9) + (r() - 0.5) * (0.9 - 0.6 * clean), -side, side);
      z = over * { smash: 4.1 + 1.7 * power, drive: 4.3 + 1.3 * power, clear: 4.6 + 1.3 * clean + 0.2 * r(), drop: 1.35 + 0.5 * (1 - clean) + 0.2 * r() }[type];
    } else { x = hit.toX; z = hit.toZ; }
    if (hit.fail === 'out') { if (r() < 0.6) z = over * (HALF + 0.35 + 0.7 * r()); else x = Math.sign(x || 1) * (this.half + 0.3 + 0.5 * r()); if (type === 'drop') type = 'clear'; }
    hit.kind = type;
    const flight = this.flight === this.flights[0] ? this.flights[1] : this.flights[0];
    // Shots at people fly as softly as the level says, instead of being slowed down in the air. Between two people the receiver's level counts
    const soft = !person ? p.level : them.human !== null ? them.level : null;
    launch(flight, type, from, AIM.set(x, z), power, soft);
    if (hit.fail === 'net') this.intoNet(flight, from, x, z);
    this.flight = flight;
    this.launched = this.now;
    this.hitter = p;
    if (!bend) this.shots++;
    this.longest = Math.max(this.longest, this.shots);
    hit.speed = person && soft && type === 'smash' ? (46 + 44 * power) * 3.6 : flight.speed * 3.6; // how hard they hit, even when the other one gets a softer one
    if (person && !bend) {
      const s = p.stats;
      s.hits++;
      if (hit.grade === 'perfect') s.perfect++; else if (hit.grade === 'good') s.good++;
    }
    if (person && type === 'smash') { p.stats.smashes++; p.stats.top = Math.max(p.stats.top, hit.speed); }
    this.phase = 'rally';
    this.shuttle.live = true;
    this.receive(p, type);
    this.emit(bend ? 'bend' : 'launch', hit);
  }

  intoNet(flight, from, x, z) {
    const dx = x - from.x, dz = z - from.z, d = Math.hypot(dx, dz), speed = 13 + 9 * this.random();
    const t = Math.abs(from.z) / (speed * Math.abs(dz) / d); // aim a little under the tape
    flight.fly(from.x, from.y, from.z, (dx / d) * speed, (NET - 0.25 - from.y) / t + 4.9 * t + 0.8, (dz / d) * speed);
  }

  // Who takes the next shot, and where and when
  receive(from, type) {
    const { flight } = this, side = 1 - from.side, back = side ? -1 : 1;
    this.plan = this.receiver = null;
    this.meet.at = this.meet.cue = Infinity;
    flight.pace(1);
    this.finish = false;
    if (flight.netted || flight.over < 0) return;
    const team = this.players.filter((p) => p.side === side), people = team.filter((p) => p.human !== null);
    if (people.length) {
      const m = this.meeting(flight, back, type === 'smash' ? 0.8 : 1.1), x = flight.x[m];
      const p = people.length === 1 ? people[0] : people.reduce((a, b) => (Math.abs(a.ownX - x) < Math.abs(b.ownX - x) ? a : b));
      const { least, hang } = p.level, time = flight.t[m];
      flight.pace(Math.min(this.tempo * (1 + 0.25 * this.heat), time / least), m, hang); // real speed, or quicker in long rallies, but never less time than the level gives
      Object.assign(this.meet, { x, y: flight.y[m], z: flight.z[m], at: this.now + flight.t[m] });
      this.meet.cue = this.meet.at - p.timing.lead(flight.t[m], 0.045);
      p.wishX = p.wishZ = null;
      p.far = Math.hypot(this.meet.x - p.racket * BESIDE - p.ownX, p.deep === null ? 0 : this.meet.z * back + BEHIND - p.base - p.ownZ);
      this.receiver = p;
      return;
    }
    // A rival: the best moment to hit it that they can still run to
    const good = team.length === 1 ? team[0] : team.reduce((a, b) => (Math.abs(a.x - flight.endX) < Math.abs(b.x - flight.endX) ? a : b));
    const L = good.level, ahead = clamp((this.score[side] - this.score[from.side]) / 5, -1, 1); // a rival who leads gets careless, one who trails fights
    const saw = this.random() < L.read - 0.22 * ahead, react = saw ? 0.1 : L.react, arm = saw ? 1.25 : 0.75;
    let best = -1, cost = Infinity, rush = 1;
    for (let i = flight.over; i < flight.n; i += 3) {
      const y = flight.y[i];
      if (y > 2.6 || y < 0.3 || flight.z[i] * back > HALF + 0.3 || flight.t[i] < 0.22) continue; // nobody hits back faster than that
      const need = Math.max(0, Math.hypot(flight.x[i] - good.racket * 0.35 - good.x, flight.z[i] + back * 0.4 - good.z) - arm);
      const can = L.speed * Math.max(0, flight.t[i] - react), hurry = need / (can || 0.001);
      if (hurry > 1) continue;
      const c = flight.t[i] * 0.5 + Math.abs(y - 2.2) * 0.35 + hurry * 0.7;
      if (c < cost) { cost = c; best = i; rush = hurry; }
    }
    this.receiver = good;
    const out = Math.abs(flight.endX) > this.half || Math.abs(flight.endZ) > HALF;
    if (best < 0 || (out && this.random() < 0.85)) { // can't get there, or sees that it's going out
      this.finish = this.score[out ? side : from.side] === this.to - 1;
      good.quick = 1;
      good.goX = out ? good.x : flight.endX - good.racket * 0.4;
      good.goZ = out ? good.z : flight.endZ + back * 0.3;
      return;
    }
    const spot = { x: flight.x[best], y: flight.y[best], z: flight.z[best] };
    Object.assign(this.meet, spot, { at: this.now + flight.t[best], cue: this.now + flight.t[best] });
    good.goX = spot.x - good.racket * 0.35;
    good.goZ = spot.z + back * 0.4;
    good.quick = 1;
    const slip = L.slip * (1 + (ahead > 0 ? 1.6 : 0.8) * ahead) + 0.32 * rush ** 5 + (type === 'smash' ? 0.07 : 0) + 0.1 * this.heat;
    this.plan = { p: good, at: this.meet.at, grade: 'good', error: 0, serve: false, ...this.choose(good, spot, rush) };
    if (this.random() < slip) this.plan.fail = this.random() < 0.55 ? 'net' : 'out';
  }

  // The point of a flight where a person can best hit it: overhead when it drops from above, otherwise in front of the body. low = how far it may drop there
  meeting(f, back, low = 1.1) {
    let top = 0;
    for (let i = f.over; i < f.n; i++) top = Math.max(top, f.y[i]);
    for (let i = f.over; i < f.n; i++) {
      const falling = f.y[i] < f.y[i - 1], deep = f.z[i] * back;
      if (deep < 0.8) continue;
      if (deep > 6.1 || (falling && f.y[i] < (top > 2.5 ? 2.25 : low)) || (top <= 2.5 && deep > HOME)) return i;
    }
    return f.n - 8;
  }

  // The rival's answer
  choose(p, at, rush) {
    const L = p.level, r = this.random(), high = at.y > 1.95, close = Math.abs(at.z) < 5, to = this.pick(p), over = -p.back;
    let type = 'clear';
    if (rush < 0.8) {
      if (high && close && r < L.smash) type = 'smash';
      else if (r < L.smash + L.drop) type = 'drop';
      else if (at.y > 1.1 && r < L.smash + L.drop + 0.2 * L.corner) type = 'drive';
    }
    // From close to the net a soft smash or drive could only go up
    if ((type === 'smash' || type === 'drive') && Math.abs(at.z) < 3 * L.least - 1.4) type = this.random() < 0.5 ? 'drop' : 'clear';
    // Towards the person on Easy, away from them on Pro. Never closer to the lines than half a metre
    const side = this.half - 0.5, away = to.x > 0 ? -1 : 1, near = to.x + (this.random() - 0.5) * 1.6;
    const wide = (this.mode === 'coop' ? Math.sign(to.homeX) : away) * (0.5 + this.random() * 0.5) * side; // in doubles people stay in their half
    const x = clamp(this.random() < L.corner * 0.75 ? wide : near, -side, side);
    const z = { smash: 3.5 + L.corner * this.random(), drop: 1.5 + 0.4 * this.random(), drive: 4 + this.random(), clear: 4.3 + 1.5 * this.random() }[type];
    return { type, power: type === 'smash' ? 0.25 + 0.5 * L.corner * this.random() : 0.5, dir: 0, toX: x, toZ: over * z };
  }

  // Who a rival aims at. In doubles both people get their share.
  pick(p) {
    const them = this.players.filter((q) => q.side !== p.side);
    if (them.length === 1) return them[0];
    const [a, b] = them, fresh = a.stats.hits <= b.stats.hits ? a : b;
    return this.random() < 0.7 ? fresh : fresh === a ? b : a;
  }

  landed() {
    const { flight, hitter } = this, inside = Math.abs(flight.endX) <= this.half && Math.abs(flight.endZ) <= HALF && !flight.netted && flight.over >= 0;
    this.shuttle.live = false;
    this.shuttle.y = 0.04;
    this.emit('floor', { x: flight.endX, z: flight.endZ, inside, net: flight.netted });
    const side = inside ? hitter.side : 1 - hitter.side;
    if (inside) hitter.stats.winners++;
    this.score[side]++;
    this.pointsPlayed++;
    this.rallies++;
    this.serving = side;
    this.pending = this.plan = null;
    const over = this.score[side] >= this.to;
    this.phase = over ? 'over' : 'point';
    this.next = this.now + 1.5 / this.tempo;
    for (const p of this.players) if (p.human === null) { p.goX = p.homeX; p.goZ = p.back * HOME; p.quick = 0.6; }
    this.emit('point', { side, why: flight.netted ? 'net' : inside ? 'in' : 'out', player: hitter, shots: this.shots, over });
    if (over) this.emit('over', { side });
  }

  point() { this.slow = Math.min(1, this.slow + 0.03); if (this.now >= this.next) this.toServe(); }
  over() { this.slow = Math.min(1, this.slow + 0.02); }
}
const AIM = { x: 0, z: 0, set(x, z) { this.x = x; this.z = z; return this; } }, AWAY = { right: 0, back: 0 };
