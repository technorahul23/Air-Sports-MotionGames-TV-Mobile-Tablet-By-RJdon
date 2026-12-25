// Badminton: the rules, the rivals and the timing. Nothing is drawn here, so whole matches can be tested without a screen.
// Metres and seconds. The near side is z > 0 and looks towards -z.
import { Flight, launch, NET, HALF, SINGLES, DOUBLES } from './shuttle.js';
import { Clock } from './clock.js';

// For people: window = how early or late a swing may be, rate = how fast the shuttle flies to them, least = the shortest time
// they get, ease = how much it slows down as it reaches them, reach, and assist = how much of the way their player runs by itself.
// For rivals: running speed, reaction time, how often they see a shot coming, how often they slip, and how much they like to
// smash, drop and aim for the corners.
export const LEVELS = {
  easy: { window: 0.25, rate: 0.72, least: 1.3, ease: 0.3, reach: 1.25, assist: 1, speed: 3.3, react: 0.42, read: 0.55, slip: 0.075, smash: 0.05, drop: 0.08, corner: 0.35 },
  medium: { window: 0.17, rate: 0.86, least: 1, ease: 0.38, reach: 1.1, assist: 0.6, speed: 4.1, react: 0.32, read: 0.7, slip: 0.04, smash: 0.32, drop: 0.2, corner: 0.8 },
  pro: { window: 0.11, rate: 1, least: 0.78, ease: 0.5, reach: 1, assist: 0.35, speed: 4.7, react: 0.26, read: 0.7, slip: 0.05, smash: 0.42, drop: 0.24, corner: 0.95 },
};
export const GAIN = 2.3;          // one real step sideways is a bigger one on court
const HOME = 3.9, SERVE = 2.5;    // where players wait, metres from the net
const FREEZE = 0.055;             // everything stops for a moment when racket meets shuttle
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

const player = (i, side, human, level, hand, homeX) => ({
  i, side, human, level: LEVELS[level], hand, homeX,
  back: side ? -1 : 1,                                        // the way to the player's own baseline, along z
  right: side ? -1 : 1,                                       // the way to the player's right, along x
  racket: (side ? -1 : 1) * (hand === 'left' ? -1 : 1),       // the way to the racket side
  x: homeX, z: (side ? -1 : 1) * HOME, vx: 0, vz: 0, up: 0,
  body: 0, jumped: -9, lag: 0,                                // from the camera: metres sideways, last jump, usual delay
  goX: homeX, goZ: (side ? -1 : 1) * HOME, quick: 1,
  stats: { swings: 0, hits: 0, perfect: 0, good: 0, smashes: 0, winners: 0, top: 0 },
});

export class Match {
  // mode: 'solo', 'coop', 'versus', or 'demo' (rivals only, behind the menus). lag: how late swings usually look, in seconds
  constructor({ mode = 'solo', levels = ['medium', 'medium'], hands = ['right', 'right'], to = 11, lag = 0.05, random = Math.random } = {}) {
    Object.assign(this, { mode, to, random, handlers: {} });
    const [a, b] = levels, mix = ['easy', 'medium', 'pro'][Math.round((['easy', 'medium', 'pro'].indexOf(a) + ['easy', 'medium', 'pro'].indexOf(b)) / 2)];
    this.players = {
      solo: () => [player(0, 0, 0, a, hands[0], 0), player(1, 1, null, a, 'right', 0)],
      versus: () => [player(0, 0, 0, a, hands[0], 0), player(1, 1, 1, b, hands[1], 0)],
      coop: () => [player(0, 0, 0, a, hands[0], -1.45), player(1, 0, 1, b, hands[1], 1.45), player(2, 1, null, mix, 'right', 1.45), player(3, 1, null, mix, 'left', -1.45)],
      demo: () => [player(0, 0, null, 'medium', 'right', 0), player(1, 1, null, 'medium', 'right', 0)],
    }[mode]();
    this.humans = this.players.filter((p) => p.human !== null);
    for (const p of this.humans) p.lag = lag;
    this.half = mode === 'coop' ? DOUBLES : SINGLES;
    this.clock = new Clock();
    this.flights = [new Flight(), new Flight()];
    this.flight = this.flights[0];
    this.shuttle = { x: 0, y: 1, z: 0, live: false };
    this.meet = { x: 0, y: 0, z: 0, at: 0 };    // where and when the receiver should hit it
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

  // What the camera sees: metres sideways from the middle of the player's space
  body(human, x) { const p = this.who(human); if (p) p.body = x; }
  jump(human, at) { const p = this.who(human); if (p) p.jumped = this.clock.at(at); }

  // A real swing has started. at is in the same real seconds as update().
  swing(human, at) {
    const p = this.who(human);
    if (!p || this.phase === 'over' || this.phase === 'wait') return;
    p.stats.swings++;
    if (this.phase === 'serve' && this.server === p && this.now >= this.serveAfter && !this.pending) {
      this.pending = { p, error: 0, grade: 'good', at: this.now + 0.04, type: null, power: 0.5, dir: 0, serve: true, asked: this.now };
      this.emit('ready', this.pending);
      return;
    }
    if (this.phase !== 'rally' || this.pending || this.receiver !== p) { this.emit('whiff', { player: p, why: '' }); return; }
    const error = this.clock.at(at) - p.lag - this.meet.at, window = this.window(p);
    if (Math.abs(error) < 0.4) p.lag = clamp(p.lag + 0.12 * clamp(error, -0.08, 0.08), -0.05, 0.4); // screens and cameras are late, each in their own way
    const gap = this.gap(p);
    if (Math.abs(error) > window || gap > p.level.reach) { this.emit('whiff', { player: p, why: gap > p.level.reach && Math.abs(error) <= window ? 'far' : error < 0 ? 'early' : 'late', error }); return; }
    const off = Math.abs(error) / window;
    this.pending = {
      p, error: error / window, grade: off < 0.35 ? 'perfect' : off < 0.7 ? 'good' : error < 0 ? 'early' : 'late',
      at: Math.max(this.now + 0.03, this.meet.at), type: null, power: 0.5, dir: 0, stretch: clamp((gap - 0.45) / (p.level.reach - 0.45), 0, 1), serve: false,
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

  // How far the player is from where the shuttle can be hit
  gap(p) { return Math.max(0, Math.abs(this.meet.x - p.racket * 0.35 - p.x) - 0.25); }

  update(real) {
    const still = real < this.hold;
    this.clock.tick(real, still ? 0 : this.slow);
    if (this.phase === 'wait') return;
    for (const p of this.players) this.run(p);
    this[this.phase](real);
  }

  // Every player runs smoothly to where they want to be. People choose their own place sideways, with a little help.
  run(p) {
    const dt = this.now - (p.t ?? this.now);
    p.t = this.now;
    if (!dt) { return; }
    const wide = this.half - 0.15;
    if (p.human !== null) {
      const own = clamp(p.homeX + p.body * GAIN * p.right, -wide, wide);
      const chase = this.phase === 'rally' && this.receiver === p && this.flight.over >= 0;
      p.goX = clamp(chase ? own + (this.meet.x - p.racket * 0.35 - own) * p.level.assist : own, -wide - 0.4, wide + 0.4);
      p.goZ = chase ? this.meet.z + p.back * 0.45 : p.back * (this.phase === 'serve' && this.server === p ? SERVE : HOME);
    }
    const top = p.human !== null ? 6 : p.level.speed * p.quick, k = p.human !== null ? 9 : 7;
    let ax = (p.goX - p.x) * k * k - p.vx * 2 * k, az = (p.goZ - p.z) * k * k - p.vz * 2 * k;
    const push = Math.hypot(ax, az), most = 34;
    if (push > most) { ax *= most / push; az *= most / push; }
    p.vx += ax * dt; p.vz += az * dt;
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > top) { p.vx *= top / speed; p.vz *= top / speed; }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }

  // Phases

  toServe() {
    this.phase = 'serve';
    this.slow = 1;
    this.pending = this.plan = this.receiver = this.hitter = this.blind = null;
    this.shots = 0;
    const team = this.players.filter((p) => p.side === this.serving);
    this.server = team[this.turn[this.serving]++ % team.length];
    for (const p of this.players) if (p.human === null) { p.goX = p.homeX; p.goZ = p.back * (p === this.server ? SERVE : HOME); p.quick = 1; }
    this.serveAfter = this.now + (this.server.human !== null ? 0.5 : 1.2 / this.tempo + 0.4 * this.random());
    this.emit('serve', { player: this.server });
  }

  serve(real) {
    const p = this.server, s = this.shuttle;
    s.live = false;
    if (!(real < this.hold)) { s.x = p.x + p.racket * 0.42; s.y = 0.95; s.z = p.z - p.back * 0.45; }
    if (p.human === null && !this.pending && this.now >= this.serveAfter) {
      const type = p.level.corner >= 1 && this.random() < 0.35 ? 'low' : 'serve';
      this.pending = { p, type, power: 0.5, dir: 0, grade: 'good', at: this.now + 0.3, error: 0, serve: true };
      this.emit('ready', this.pending);
    }
    this.contact(real);
  }

  rally(real) {
    const { flight, shuttle } = this, t = this.now - this.launched;
    if (!(real < this.hold)) flight.place(t, shuttle);
    const { plan } = this;
    if (plan && !this.pending && this.now >= plan.at - 0.35) { this.pending = plan; this.plan = null; this.emit('ready', plan); }
    if (this.contact(real)) return;
    if (this.finish && t > flight.time - 0.45 && !flight.netted) this.slow += (0.35 - this.slow) * 0.2; // the last shot of the match
    if (t >= flight.time) this.landed();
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
    const { p } = hit, r = this.random, over = -p.back, person = p.human !== null, clean = hit.grade === 'perfect' ? 1 : hit.grade === 'good' ? 0.6 : 0;
    let { type, power } = hit;
    const side = this.half - 0.25;
    let x, z;
    if (hit.serve) {
      type = person && type === 'drop' ? 'low' : type === 'low' ? 'low' : 'serve';
      const to = this.pick(p);
      x = person ? clamp(p.right * hit.dir * 1.4 + (r() - 0.5) * 0.8, -side, side) : clamp(to.x + (r() - 0.5) * 1.4 * p.level.corner, -side, side);
      z = over * (type === 'low' ? 2.6 + r() * 0.4 : person ? 4.4 + 1.2 * power : 4.2 + r());
    } else if (person) {
      if (type === 'smash' && from.y < 1.7) { type = 'drive'; hit.low = true; } // too low to hit down on
      if (hit.stretch) power *= 1 - 0.4 * hit.stretch;
      const jump = type === 'smash' && Math.abs(this.now - p.jumped) < 0.6;
      if (jump) power = Math.min(1, power + 0.25);
      hit.jump = jump;
      if (clean === 1) power = Math.min(1, power + 0.12);
      // The swing's direction aims it, and timing bends it: early pulls it further across, late leaves it straighter
      const across = Math.sign(hit.dir) || -Math.sign(p.racket * p.right);
      x = clamp(p.right * (hit.dir * 1.55 - across * hit.error * 0.9) + (r() - 0.5) * (0.9 - 0.6 * clean), -side, side);
      z = over * { smash: 4.1 + 1.7 * power, drive: 4.3 + 1.3 * power, clear: 4.6 + 1.3 * clean + 0.2 * r(), drop: 1.35 + 0.5 * (1 - clean) + 0.2 * r() }[type];
    } else { x = hit.toX; z = hit.toZ; }
    if (hit.fail === 'out') { if (r() < 0.6) z = over * (HALF + 0.35 + 0.7 * r()); else x = Math.sign(x || 1) * (this.half + 0.3 + 0.5 * r()); if (type === 'drop') type = 'clear'; }
    hit.kind = type;
    const flight = this.flight === this.flights[0] ? this.flights[1] : this.flights[0];
    launch(flight, type, from, AIM.set(x, z), power);
    if (hit.fail === 'net') this.intoNet(flight, from, x, z);
    this.flight = flight;
    this.launched = this.now;
    this.hitter = p;
    if (!bend) this.shots++;
    this.longest = Math.max(this.longest, this.shots);
    hit.speed = flight.speed * 3.6;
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
    this.meet.at = Infinity;
    flight.pace(1);
    this.finish = false;
    if (flight.netted || flight.over < 0) return;
    const team = this.players.filter((p) => p.side === side), people = team.filter((p) => p.human !== null);
    if (people.length) {
      const m = this.meeting(flight, back), x = flight.x[m];
      const p = people.length === 1 ? people[0] : people.reduce((a, b) => (Math.abs(a.homeX + a.body * GAIN - x) < Math.abs(b.homeX + b.body * GAIN - x) ? a : b));
      const { rate, ease, least } = p.level;
      flight.pace(Math.min(rate, flight.t[m] / least) * this.tempo * (1 + 0.25 * this.heat), m, ease, 0.14, 0.2);
      Object.assign(this.meet, { x, y: flight.y[m], z: flight.z[m], at: this.now + flight.t[m] });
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
      if (y > 2.6 || y < 0.3 || flight.z[i] * back > HALF + 0.3) continue;
      const need = Math.max(0, Math.hypot(flight.x[i] - good.racket * 0.35 - good.x, flight.z[i] + back * 0.4 - good.z) - arm);
      const can = L.speed * Math.max(0, flight.t[i] - react), hurry = need / (can || 0.001);
      if (hurry > 1) continue;
      const c = flight.t[i] * 0.5 + Math.abs(y - 2.2) * 0.35 + hurry * 0.7;
      if (c < cost) { cost = c; best = i; rush = hurry; }
    }
    this.receiver = good;
    const out = Math.abs(flight.endX) > this.half || Math.abs(flight.endZ) > HALF;
    if (best < 0 || (out && this.random() < 0.85)) { // can't get there, or sees that it's going out
      this.finish = this.score[from.side] === this.to - 1;
      good.quick = 1;
      good.goX = out ? good.x : flight.endX - good.racket * 0.4;
      good.goZ = out ? good.z : flight.endZ + back * 0.3;
      return;
    }
    const spot = { x: flight.x[best], y: flight.y[best], z: flight.z[best] };
    Object.assign(this.meet, spot, { at: this.now + flight.t[best] });
    good.goX = spot.x - good.racket * 0.35;
    good.goZ = spot.z + back * 0.4;
    good.quick = 1;
    const slip = L.slip * (1 + (ahead > 0 ? 1.6 : 0.8) * ahead) + 0.32 * rush ** 5 + (type === 'smash' ? 0.07 : 0) + 0.1 * this.heat;
    this.plan = { p: good, at: this.meet.at, grade: 'good', error: 0, serve: false, ...this.choose(good, spot, rush) };
    if (this.random() < slip) this.plan.fail = this.random() < 0.55 ? 'net' : 'out';
  }

  // The point of a flight where a person can best hit it: overhead when it drops from above, otherwise in front of the body
  meeting(f, back) {
    let top = 0;
    for (let i = f.over; i < f.n; i++) top = Math.max(top, f.y[i]);
    for (let i = f.over; i < f.n; i++) {
      const falling = f.y[i] < f.y[i - 1], deep = f.z[i] * back;
      if (deep < 0.8) continue;
      if (deep > 6.1 || (falling && f.y[i] < (top > 2.5 ? 2.25 : 1.1)) || (top <= 2.5 && deep > HOME)) return i;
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
    // Towards the person on Easy, away from them on Pro. Never closer to the lines than half a metre
    const side = this.half - 0.5, away = to.x > 0 ? -1 : 1, near = to.x + (this.random() - 0.5) * 1.6;
    const wide = (this.mode === 'coop' ? Math.sign(to.homeX) : away) * (0.5 + this.random() * 0.5) * side; // in doubles people stay in their half
    const x = clamp(this.random() < L.corner * 0.75 ? wide : near, -side, side);
    const z = { smash: 4 + this.random(), drop: 1.5 + 0.4 * this.random(), drive: 4.2 + this.random(), clear: 4.3 + 1.5 * this.random() }[type];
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
    this.next = this.now + 2.1 / this.tempo;
    for (const p of this.players) if (p.human === null) { p.goX = p.homeX; p.goZ = p.back * HOME; p.quick = 0.6; }
    this.emit('point', { side, why: flight.netted ? 'net' : inside ? 'in' : 'out', player: hitter, shots: this.shots, over });
    if (over) this.emit('over', { side });
  }

  point() { this.slow = Math.min(1, this.slow + 0.03); if (this.now >= this.next) this.toServe(); }
  over() { this.slow = Math.min(1, this.slow + 0.02); }
}
const AIM = { x: 0, z: 0, set(x, z) { this.x = x; this.z = z; return this; } };
