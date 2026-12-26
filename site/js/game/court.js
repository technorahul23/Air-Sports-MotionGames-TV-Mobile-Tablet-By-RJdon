// A badminton match on screen: joins the rules, the athletes, the arena, the sound and the words on top.
import {
  PerspectiveCamera, Vector3, Quaternion, Group, Mesh, BufferGeometry, BufferAttribute, MeshBasicMaterial, DoubleSide,
} from '../../lib/three/three.module.js';
import { Arena } from './arena.js';
import { Effects } from './effects.js';
import { Athlete } from './athlete.js';
import { Match } from './badminton.js';
import { Replay } from './replay.js';
import { Gym } from './gym.js';
import './cricket-moves.js'; // also has the coach's movements
import { damp, smooth, blob, aim, lens } from './view.js';

const BLUE = '#3f86d0', ORANGE = '#d9703f', GOLD = '#c9a24a';
const RIVALS = { easy: ['PIP', 'MOMO'], medium: ['NOVA', 'KIKO'], pro: ['BLAZE', 'STORM'] };
const MEANS = { clear: 'High, to the back', drive: 'Flat and fast', drop: 'Soft, just over the net' };
const SHOTS = { smash: 'SMASH!', clear: 'HIGH CLEAR', drive: 'DRIVE', drop: 'DROP SHOT', serve: 'SERVE', low: 'SHORT SERVE' };
const HUES = { perfect: 0xffd34d, good: 0x35e09a, early: 0xff9a3c, late: 0xff9a3c, miss: 0xff4d5e }; // how good a hit was, shown where it happened
const UP = new Vector3(0, 1, 0), A = new Vector3(), B = new Vector3(), Q = new Quaternion(), POINT = new Vector3();

// The match camera. home: how far behind the net it stands, y: how high, room: at least this far behind the player, fov: its lens,
// low: from the middle of the picture down to where feet may still be, in radians
export const PLACES = {
  solo: { home: 11.6, y: 3.55, room: 5.4, fov: 44, low: 0.34 }, coop: { home: 11.8, y: 4.3, room: 5.4, fov: 44, low: 0.34 }, versus: { home: 11.4, y: 4, room: 5.2, fov: 56, low: 0.45 },
};
// It keeps its place, or the player and the whole court would grow and shrink at every shot. Only for someone right at the back line it goes
// back a little, and for a very high shuttle. deep: how far behind the net the player is, high: where the shuttle is
export function stand(e, place, deep, high, dt) {
  const far = Math.max(place.home, deep + place.room);
  e.far = damp(e.far || far, far, far > e.far ? 6 : 1.5, dt);
  e.over = damp(e.over || 0, Math.max(0, high - 4) * 0.2, 2, dt);
  return e.far + e.over;
}
// How high it looks: after the shuttle, but never past the player's feet
export const gaze = ({ y, low }, z, deep, over) => Math.min(1.35 + over, y - (z + 1.7) * Math.tan(Math.atan(y / (z - deep)) - low));

// Cork, band and sixteen feathers in one mesh, more than twice life size so it can be seen from the sofa
function shuttlecock() {
  const pos = [], col = [], idx = [];
  const add = (x, y, z, r, g, b) => { pos.push(x, y, z); col.push(r, g, b); return pos.length / 3 - 1; };
  const rings = [[0, 0.036, 0.9], [0.012, 0.031, 1], [0.024, 0.02, 1], [0.034, 0.0004, 1]].map(([y, r, c]) => Array.from({ length: 13 }, (_, i) => add(Math.cos(i * 0.5236) * r, y, Math.sin(i * 0.5236) * r, c, c * 0.97, c * 0.9)));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) idx.push(rings[k][i], rings[k + 1][i], rings[k][i + 1], rings[k][i + 1], rings[k + 1][i], rings[k + 1][i + 1]);
  for (let i = 0; i < 16; i++) { // each feather is a slim blade that widens and has a rounded end
    const a = (i / 16) * Math.PI * 2, wide = 0.2, tip = i % 2 ? 0.96 : 1;
    const at = (turn, y, r, c) => add(Math.cos(a + turn) * r, -y, Math.sin(a + turn) * r, c, c, Math.min(1, c * 1.04));
    const p = [at(-0.05, 0, 0.03, 0.75), at(0.05, 0, 0.03, 0.75), at(-0.09, 0.07, 0.058, 0.9), at(0.09, 0.07, 0.058, 0.9), at(-wide, 0.118, 0.079, tip), at(wide, 0.118, 0.079, tip), at(0, 0.142, 0.088, tip)];
    idx.push(p[0], p[1], p[2], p[2], p[1], p[3], p[2], p[3], p[4], p[4], p[3], p[5], p[4], p[5], p[6]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.scale(2.3, 2.3, 2.3);
  return new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, forceSinglePass: true }));
}

export class Court {
  constructor({ stage, sound, hud }) {
    Object.assign(this, { stage, sound, hud, onOver: null, state: 'demo', paused: false, lost: 0, clock: 0, stateAt: 0, t: 0, heat: 0, athletes: [], match: null, gym: null, lesson: null });
    this.arena = new Arena(stage);
    this.effects = new Effects(stage);
    this.near = new PerspectiveCamera(44, 16 / 9, 0.1, 120);
    this.far = new PerspectiveCamera(56, 8 / 9, 0.1, 120);
    this.eye = { x: 0, y: 5, z: 12, lx: 0, ly: 1, lz: 0, push: 0, shake: 0 };
    this.eye2 = { ...this.eye };
    this.cameras = [this.near];
    this.birdie = new Group();
    this.birdie.add(shuttlecock());
    this.birdieShade = blob(0.42, 0.6);
    stage.scene.add(this.birdie, this.birdieShade);
    this.spot = { x: 0, y: 1, z: 0, live: false }; // where the shuttle is drawn, also in the replay
    this.demo();
  }

  // The show behind the menus: two rivals who never tire
  demo() {
    this.cast({ mode: 'demo' }, [{ kit: 'blue', look: 1, name: 'NOVA', number: 7, hand: 'right' }, { kit: 'orange', look: 4, name: 'BLAZE', number: 11, hand: 'right' }]);
    this.state = 'demo';
    this.stateAt = 0;
    this.arena.show('match');
    this.hud.show(false);
    this.cameras = [this.near];
    this.match.to = Infinity;
    this.match.start(0);
  }

  // options: { mode, levels, hands, to, timing: { wait, lag } as remembered, effort, workout: { minutes, warm, cool } }
  play(options) {
    if (!options.timing && options.lag === 0) options = { ...options, timing: { wait: 0, lag: 0 } }; // mouse and keys
    const { mode, levels, hands } = options, rivals = RIVALS[levels[0]];
    const me = { kit: 'blue', look: 0, name: 'P1', number: 1, hand: hands[0] }, you = { kit: 'orange', look: 3, name: 'P2', number: 2, hand: hands[1] };
    const them = [{ kit: mode === 'coop' ? 'violet' : 'orange', look: { easy: 6, medium: 1, pro: 4 }[levels[0]], name: rivals[0], number: 7, hand: 'right' }, { kit: 'violet', look: 5, name: rivals[1], number: 11, hand: 'left' }];
    this.options = options;
    if (options.workout) options = { ...options, to: Infinity };
    this.cast(options, mode === 'solo' ? [me, them[0]] : mode === 'versus' ? [me, you] : [me, you, ...them]);
    this.split = mode === 'versus';
    this.cameras = this.split ? [this.near, this.far] : [this.near];
    this.names = [mode === 'coop' ? 'P1 + P2' : 'P1', mode === 'coop' ? 'RIVALS' : mode === 'versus' ? 'P2' : rivals[0]];
    this.colors = [BLUE, mode === 'coop' ? GOLD : ORANGE];
    this.hud.setup({ sport: 'badminton', split: this.split, names: this.names, colors: this.colors, to: Number.isFinite(this.match.to) ? this.match.to : 0, workout: !!options.workout });
    this.hud.score(0, 0, 0, '');
    this.arena.score(0, 0, 0);
    this.arena.show('intro');
    this.hud.show(false);
    this.sound.cheer(0.6);
    if (options.workout) this.gym = new Gym(this, options.workout);
    this.go('intro');
  }

  cast(options, who) {
    this.leave();
    this.match = new Match(options);
    const { stage } = this, near = stage.level === 'high' ? 2 : stage.rich && options.mode !== 'versus' ? 1.5 : 1; // a split screen draws everyone twice
    this.athletes = who.map((w, i) => new Athlete({ detail: near === 1.5 && i > 1 ? 1 : near, gear: 'racket', ...w }));
    for (const a of this.athletes) this.stage.scene.add(a.root);
    this.replay = new Replay(this.athletes);
    this.aimed = this.swish = this.way = null; // the rival's shot whose aim is shown, a swing still to be heard, and the step hint on screen
    this.hinted = -1;
    this.split = false;
    this.t = 0;
    this.listen();
  }

  leave() {
    for (const a of this.athletes) { this.stage.scene.remove(a.root); a.dispose(); }
    if (this.gym) this.gym.dispose();
    this.teach(null);
    this.athletes = [];
    this.gym = null;
    this.effects.confetti(false);
    this.effects.target(null);
    this.effects.bubble(null);
  }

  go(state) { this.state = state; this.stateAt = this.clock; }

  // What the rules report

  listen() {
    const m = this.match, { sound, hud, arena, effects } = this, demo = m.mode === 'demo';
    const pan = (x) => Math.max(-0.7, Math.min(0.7, x / 4));
    const half = (p) => (this.split ? p.side : null), who = (p) => (m.mode === 'coop' ? `P${(p.human ?? 0) + 1} ` : ''); // two people share one picture: say whose swing it was
    m.on('serve', ({ player }) => {
      this.replay.begin();
      this.note();
      if (demo) return;
      if (!m.matchPoint) arena.board(null); // the last point's word is gone when play goes on
      hud.rally(0);
      this.point(null);
      hud.prompt(player.human !== null ? (m.humans.length > 1 ? `P${player.human + 1}: swing to serve` : 'Swing to serve') : '', half(player));
      for (const a of this.athletes) a.mood('ready');
    });
    m.on('ready', (hit) => {
      const { p } = hit, late = hit.at - m.launched;
      if (hit.serve) POINT.set(m.shuttle.x, m.shuttle.y, m.shuttle.z);
      else m.flight.place(late, POINT);
      const kind = hit.serve ? 'serve' : hit.type || (POINT.y > 1.7 ? 'smash' : POINT.y < 1 ? 'clear' : 'drive');
      this.athletes[p.i].swing(kind, { at: hit.at, now: m.now, point: POINT, power: hit.power });
      if (!demo) this.swish = { at: hit.at - 0.15, power: 0.3 + 0.6 * hit.power, pan: pan(p.x) }; // the arm moves now, but is heard just before the hit
    });
    m.on('aim', (hit) => { if (!demo) this.aimed = hit; });
    m.on('contact', (hit) => {
      const kind = hit.serve ? 'serve' : hit.type || 'drive', quiet = demo ? 0.4 : 1, judged = hit.p.human !== null && !hit.serve, hue = judged ? HUES[hit.grade] : this.tint(hit.p);
      hit.heard = kind;
      sound.hit(kind, (0.4 + 0.6 * hit.power) * quiet, pan(hit.x));
      effects.spark(hit.x, hit.y, hit.z, hue, kind === 'smash' ? 1.8 : 0.6 + 0.6 * hit.power);
      if (judged) effects.pop(hit.x, hit.y, hit.z, hue);
      effects.trail(0).clear();
      if (judged) hud.timing(hit.error, who(hit.p) + hit.grade, half(hit.p));
      m.players.forEach((p, i) => { if (p.side !== hit.p.side) this.athletes[i].split(); }); // a little hop as the other side hits, like real players
    });
    const launched = (hit) => {
      const { p, kind } = hit, person = p.human !== null, name = who(p);
      effects.trail(0).color(kind === 'smash' ? 0xffd9a0 : 0xe8eef4);
      if (demo) return;
      if (m.shots > 1) hud.rally(m.shots);
      if (kind === 'smash') {
        if (hit.heard !== 'smash') sound.hit('smash', hit.power, pan(hit.x));
        this.stage.punch = person ? 1 : 0.5;
        this.eye.push = 1;
        if (person) { hud.call(`${name}${hit.jump ? 'JUMP SMASH!' : 'SMASH!'}`, { side: half(p), kind: 'smash', sub: `${Math.round(hit.speed)} km/h` }); arena.board(hit.jump ? 'JUMP SMASH!' : 'SMASH!'); arena.cheer(0.35, p.human); }
      } else if (person && !hit.serve) hud.call(name + SHOTS[kind], { side: half(p), kind: hit.grade === 'perfect' ? 'perfect' : 'info', sub: hit.low ? 'Too low to smash' : hit.placed ? 'In position' : MEANS[kind] });
      if (m.shots === 10 || m.shots === 20 || m.shots === 30) { arena.board(m.shots < 30 ? `RALLY ${m.shots}` : null); arena.cheer(0.7, -1); sound.cheer(0.5); }
      hud.prompt('', half(p));
    };
    m.on('launch', launched).on('bend', launched);
    m.on('whiff', ({ player, why, way }) => {
      const a = this.athletes[player.i];
      POINT.set(player.x + player.racket * 0.4, 1.9, player.z - player.back * 0.5);
      if (a.copying) a.tip(POINT); // the player's own swing is on screen already
      else a.swing('drive', { at: m.now + 0.05, now: m.now, point: POINT, power: 0.4 });
      sound.whoosh(0.5, pan(player.x));
      if (!why) return;
      effects.pop(POINT.x, POINT.y, POINT.z, HUES.miss);
      hud.call(who(player) + (way ? `STEP ${way.toUpperCase()}` : { early: 'TOO EARLY', late: 'TOO LATE', far: 'OUT OF REACH' }[why]), { side: half(player), kind: 'miss', sub: way ? 'It was out of reach' : '' });
    });
    m.on('floor', ({ x, z, net }) => {
      effects.puff(x, z);
      if (net) { arena.netHit(x, 0.8); if (!demo) sound.net(pan(x)); }
      if (!demo) sound.floor(pan(x));
    });
    m.on('point', ({ side, why, player, shots, over }) => {
      this.replay.end(shots + (over ? 0.5 : 0));
      const [a, b] = m.score, mine = m.players.some((p) => p.side === side && p.human !== null);
      this.athletes.forEach((q, i) => q.mood(m.players[i].side === side ? 'cheer' : 'sad'));
      if (demo) { if (a > 20 || b > 20) m.score = [0, 0]; return; }
      const big = Math.min(1, 0.3 + shots * 0.05);
      this.note();
      this.point(null);
      hud.prompt('');
      arena.score(a, b, side);
      arena.cheer(big, side);
      sound.ui(mine ? 'point' : 'lost');
      if (mine) sound.cheer(big); else sound.gasp(big);
      if (over) return;
      const word = this.split ? 'POINT!' : mine ? 'YOUR POINT!' : `POINT TO ${this.names[1]}`, how = why === 'net' ? 'Into the net' : why === 'out' ? 'It landed out' : mine ? 'They missed it' : 'You missed it';
      hud.call(word, { side: this.split ? side : null, team: side, kind: mine ? 'point' : 'info', sub: m.matchPoint ? 'MATCH POINT' : this.split ? (shots > 7 ? `Rally of ${shots}` : '') : how });
      arena.board(m.matchPoint ? 'MATCH POINT' : why === 'net' ? 'NET!' : why === 'out' ? 'OUT!' : mine ? 'POINT!' : null);
      sound.say(m.matchPoint ? `${a}, ${b}. Match point!` : `${a}, ${b}`);
    });
    m.on('over', ({ side }) => {
      const mine = m.players.some((p) => p.side === side && p.human !== null), word = m.mode === 'versus' ? `P${side + 1} WINS!` : mine ? 'YOU WIN!' : `${this.names[1]} WIN${m.mode === 'coop' ? '' : 'S'}`;
      hud.call(word, { side: null, team: side, kind: 'point', sub: m.score.join(' - '), big: true });
      arena.board(mine ? 'YOU WIN!' : null);
      arena.show('win');
      sound.ui(mine ? 'win' : 'lose');
      sound.cheer(1);
      sound.say(m.mode === 'versus' ? `Player ${side + 1} wins!` : mine ? 'You win!' : this.tight ? 'So close! Try again.' : 'Good try! Play again?');
      this.winner = side;
      this.go('won');
    });
  }

  // Which way to step, at the edge of the screen: 'left' 'right' 'forward' 'back', or null. With two people in one picture an arrow doesn't say who is meant, words do
  point(way, side = null) {
    if (way === this.way) return;
    this.way = way;
    if (this.match.mode === 'coop') this.hud.prompt(way ? `P${this.wayOf.human + 1}: step ${way}` : ''); else this.hud.step?.(way, side);
  }

  // How late this camera and these players usually are, for the next match. null when nobody played
  get timing() {
    const all = this.match.humans.map((p) => p.timing.saved), middle = (key) => all.reduce((sum, t) => sum + t[key], 0) / all.length;
    return all.length ? { wait: middle('wait'), lag: middle('lag') } : null;
  }

  note() { const m = this.match; this.hud.score(m.score[0], m.score[1], m.serving, m.matchPoint && Number.isFinite(m.to) ? 'MATCH POINT' : ''); }
  get tight() { const [a, b] = this.match.score; return Math.abs(a - b) <= 3; }
  tint(p) { return p.side === 0 ? (p.human === 1 ? 0xd9703f : 0x3f86d0) : this.match.mode === 'coop' ? 0xc9a24a : 0xd9703f; }

  // What the players do. at is in this page's milliseconds.

  swing({ player, at }) { if (this.playing && !this.coaching) this.match.swing(player, at / 1000 - this.lost); }
  shot({ player, type, power, dir }) { if (this.playing && !this.coaching) this.match.shot(player, type, power, dir); }
  moved({ player, kind, at }) {
    if (!this.playing) return;
    if (this.coaching) { this.gym.moved(player, kind); return; }
    if (kind === 'jump') this.match.jump(player, at / 1000 - this.lost);
  }
  get coaching() { return !!this.gym && this.gym.coaching; }
  get coach() { return this.gym ? this.gym.coach : null; }
  get playing() { return !this.paused && this.state === 'play'; }
  get busy() { return this.state === 'play' && !this.coaching && this.match.phase === 'rally'; }
  get standing() { const [a, b] = this.match.score; return this.state === 'demo' ? null : { a, b, names: this.names, colors: this.colors }; }

  pause(on, now) {
    if (on === this.paused) return;
    this.paused = on;
    if (on) this.pausedAt = now; else this.lost += (now - this.pausedAt) / 1000;
  }

  // A lesson on this court (lesson3d.js), or null to end it. It has update(now, dt, puppets), film(eye, camera, dt) and dispose()
  teach(lesson) {
    if (this.lesson) this.lesson.dispose();
    this.lesson = lesson;
    for (const a of this.athletes) a.root.visible = !lesson;
    if (lesson) { this.effects.target(null); this.effects.bubble(null); this.effects.trail(0).clear(); this.birdie.visible = this.birdieShade.visible = false; this.cameras = [this.near]; }
  }

  // Every frame. now in ms, dt in seconds, puppets: the real players' bodies
  update(now, dt, puppets) {
    if (this.lesson) {
      this.clock += dt;
      this.lesson.update(now, dt, puppets);
      this.lesson.film(this.eye, this.near, dt);
      this.arena.update(dt, now / 1000, 0.2);
      this.effects.update(dt, now / 1000);
      return;
    }
    const m = this.match, { arena, effects } = this;
    this.clock += this.paused ? 0 : dt;
    let since = this.clock - this.stateAt;
    if (!this.paused) {
      if (this.state === 'intro' && since > (this.options.short ? 1.4 : 3.4)) { this.go('play'); this.hud.show(true); this.hud.count(null); m.start(0); }
      if (this.state === 'replay') this.rerun(since, now, dt);
      else {
        if (this.gym && this.state === 'play') this.gym.train(dt);
        for (const p of m.humans) { const b = puppets[p.human], at = b.ahead ? b.ahead(now) : b; m.body(p.human, at.x, at.z ?? null); }
        if (this.coaching) { this.lost += dt; this.gym.lead(now, dt, puppets); } else {
          m.update(now / 1000 - this.lost);
          this.move(now, dt, puppets);
        }
      }
      since = this.clock - this.stateAt; // the last point may have ended the match just now
      if (this.state === 'won' && since > 4.2) { if (this.replay.seconds > 1.5) { this.go('replay'); this.hud.replay(true); effects.confetti(false); effects.trail(0).clear(); arena.board('REPLAY'); } else this.finish(); }
      if (this.state === 'won' && since > 0.5 && since - dt <= 0.5) effects.confetti(true);
    }
    this.heat = damp(this.heat, this.state === 'play' ? 0.25 + 0.5 * m.heat + (m.shots > 4 ? 0.15 : 0) + (m.matchPoint ? 0.2 : 0) : this.state === 'demo' ? 0.2 : 0.7, 1.5, dt);
    this.drawShuttle();
    this.film(this.clock - this.stateAt, dt);
    arena.update(dt, now / 1000, this.heat);
    effects.update(dt, now / 1000);
    this.sound.crowd(this.state === 'demo' ? 0.12 : this.paused ? 0.15 : this.heat);
  }

  // Athletes and markers follow the rules' positions
  move(now, dt, puppets) {
    const m = this.match, { effects, swish } = this, step = Math.max(0, m.now - this.t);
    this.t = m.now;
    if (!(now / 1000 - this.lost < m.hold)) Object.assign(this.spot, m.shuttle);
    m.players.forEach((p, i) => {
      const a = this.athletes[i], person = p.human !== null && this.state !== 'won';
      const face = (p.side ? Math.PI : 0) + Math.atan2(this.spot.x - p.x, 6 + Math.abs(p.z)) * (p.side ? 1 : -1) * 0.5;
      a.place(p.x, person ? Math.max(0, puppets[p.human].up) : 0, p.z, face);
      a.arms(person ? puppets[p.human].arms(now) : null);
      if (a.look) a.look(this.spot);
      a.update(person ? dt : step, m.now); // people never freeze: their steps and arms go on while the shuttle hangs on the strings
    });
    if (swish && m.now >= swish.at) { this.swish = null; this.sound.whoosh(swish.power, swish.pan); }
    if (this.state === 'play') this.replay.record(m.now, this.spot);
    const r = m.receiver, mine = this.state === 'play' && m.phase === 'rally' && r && r.human !== null && m.meet.at < Infinity;
    if (!mine) {
      effects.bubble(null);
      this.point(null, this.split && this.wayOf ? this.wayOf.side : null);
      // While the rival winds up, the wide ring lies where they are aiming
      const hit = this.aimed;
      if (hit && this.state === 'play' && (hit === m.pending || hit === m.plan)) effects.target(hit.toX, hit.toZ, this.tint(m.humans[m.humans.length > 1 && hit.toX > 0 ? 1 : 0]), 0);
      else { this.aimed = null; effects.target(null); }
      return;
    }
    // The rings close a little before the shuttle is there, because a swing is seen a little late
    const f = Math.min(1, (m.now - m.launched) / (m.meet.cue - m.launched)), hue = this.tint(r);
    effects.target(m.flight.endX, m.flight.endZ, hue, f);
    if (m.pending) effects.bubble(null); else effects.bubble(m.meet.x, m.meet.y, m.meet.z, hue, f); // after the swing, the hit itself shows how good it was
    // Which way to step, once a shot, until they are close enough
    const way = f > 0.1 && f < 0.95 ? m.hint(r) : null;
    if (this.hinted !== m.launched) { if (way) { this.hinted = m.launched; this.wayOf = r; this.point(way, this.split ? r.side : null); } }
    else if (this.way && way !== this.way) this.point(null, this.split ? r.side : null);
  }

  drawShuttle() {
    const { spot, birdie, effects } = this, seen = this.state !== 'won' && this.state !== 'done' && !this.coaching;
    birdie.visible = this.birdieShade.visible = seen;
    if (!seen) return;
    A.set(spot.x, spot.y, spot.z);
    B.copy(A).sub(birdie.position);
    const far = B.length();
    if (far > 0.004 && far < 3) { Q.setFromUnitVectors(UP, B.multiplyScalar(1 / far)); birdie.quaternion.slerp(Q, 0.5); } // cork first
    birdie.position.copy(A);
    birdie.scale.setScalar(this.state === 'replay' ? 0.55 : spot.live ? 1 : 0.7); // big only in flight, where it has to be seen from the sofa
    this.birdieShade.position.set(spot.x, 0.014, spot.z);
    this.birdieShade.scale.setScalar(1 + spot.y * 0.12);
    if (spot.live) effects.trail(0).add(spot.x, spot.y, spot.z);
  }

  rerun(since, now, dt) {
    const { seconds } = this.replay, before = this.shown || 0;
    this.shown = since < dt * 1.5 ? Math.max(0, seconds - 7.5) : before + dt * (seconds - before < 1.1 ? 0.35 : 1); // the last seven seconds, the end in slow motion
    if (this.shown >= seconds) { this.shown = 0; this.hud.replay(false); this.finish(); return; }
    this.replay.show(this.shown, this.spot);
  }

  finish() {
    const m = this.match;
    this.go('done');
    this.effects.confetti(false);
    this.effects.trail(0).clear();
    this.hud.show(false);
    this.arena.board(null);
    this.arena.show('match');
    this.onOver(this.result());
  }

  // The end screen. key and score: what is kept as a personal best
  result() {
    const m = this.match, [p, q] = m.humans.map((h) => h.stats), both = (key) => (q ? `${p[key]}, ${q[key]}` : String(p[key])), who = q ? ' P1, P2' : '';
    const won = m.players.some((h) => h.side === this.winner && h.human !== null), top = Math.round(Math.max(p.top, q ? q.top : 0));
    const hits = p.hits + (q ? q.hits : 0), swings = p.swings + (q ? q.swings : 0);
    if (this.gym) {
      const done = this.gym.stats ? this.gym.stats(3) : [];
      return {
        title: 'Workout done!', text: `${Math.round(this.gym.workout.total / 60)} minutes. Well played!`,
        score: { a: m.score[0], b: m.score[1], names: this.names, colors: this.colors, won: m.score[0] === m.score[1] ? -1 : m.score[0] > m.score[1] ? 0 : 1 },
        stats: [
          ...done,
          { label: 'Swings', value: String(swings), key: 'swings', score: swings },
          { label: 'Longest rally', value: String(m.longest), key: 'rally', score: m.longest },
          { label: 'Fastest smash', value: top ? `${top} km/h` : '–', key: 'smash', score: top },
          { label: 'Swings that hit', value: swings ? `${Math.round((100 * hits) / swings)}%` : '–' },
        ].slice(0, done.length ? done.length + 2 : 4),
      };
    }
    return {
      title: m.mode === 'versus' ? `Player ${this.winner + 1} wins!` : won ? 'You win!' : this.tight ? 'So close!' : 'Good try!',
      score: { a: m.score[0], b: m.score[1], names: this.names, colors: this.colors, won: this.winner },
      stats: [
        { label: 'Longest rally', value: String(m.longest), key: 'rally', score: m.longest },
        { label: 'Fastest smash', value: top ? `${top} km/h` : '–', key: 'smash', score: top },
        { label: `Perfect hits${who}`, value: both('perfect'), key: q ? null : 'perfect', score: p.perfect },
        { label: 'Swings that hit', value: swings ? `${Math.round((100 * hits) / swings)}%` : '–' },
      ],
    };
  }

  // The camera

  film(since, dt) {
    const m = this.match, e = this.eye, { spot } = this;
    e.push = Math.max(0, e.push - dt * 2.6);
    if (this.coaching && this.state === 'play') {
      this.cameras = [this.near];
      this.gym.film(e, this.near, dt);
    } else if (this.state === 'play' || (this.state === 'intro' && since > 0)) {
      const p = m.players[0], wide = this.split, pair = m.mode === 'coop', place = PLACES[m.mode] || PLACES.solo, { y, room, fov } = place;
      const mid = pair ? (m.players[0].x + m.players[1].x) / 2 : p.x;
      const f = this.state === 'intro' ? smooth((since - 0.2) / (this.options.short ? 1.1 : 3)) : 1; // sweeps in from high in the stands
      const deep = Math.max(m.depth(p), pair ? m.depth(m.players[1]) : 0), x = mid * 0.32, z = stand(e, place, deep, spot.y, dt), look = gaze(place, z, deep, e.over);
      aim(e, x + (1 - f) * -7, y + (1 - f) * 5.5 - e.push * 0.15, z + (1 - f) * -5 - Math.min(e.push * 0.8, z - deep - room + 0.5), mid * 0.18 + spot.x * 0.05, look, -1.7, this.state === 'intro' ? 60 : look < e.ly - 0.05 ? 10 : 5, dt); // quicker on the way down, or the feet of a player who runs to the back line leave the picture
      lens(this.near, e, fov);
      if (wide) {
        const q = m.players[1], back = m.depth(q), far = stand(this.eye2, place, back, spot.y, dt), down = gaze(place, far, back, this.eye2.over);
        aim(this.eye2, q.x * 0.32, y, -far + Math.min(e.push * 0.8, far - back - room + 0.5), q.x * 0.18 + spot.x * 0.05, down, 1.7, down < this.eye2.ly - 0.05 ? 10 : 5, dt);
        lens(this.far, this.eye2, fov);
      }
    } else if (this.state === 'won' || this.state === 'done') {
      this.cameras = [this.near];
      const p = m.players.find((q) => q.side === this.winner) || m.players[0], turn = -0.5 + (this.clock - this.stateAt) * 0.13, face = p.side ? 1 : -1;
      aim(e, p.x + Math.sin(turn) * 3.4, 1.25, p.z + Math.cos(turn) * 3.6 * face, p.x, 1.2, p.z, since < dt * 2 && this.state === 'won' ? 1000 : 4, dt);
      lens(this.near, e, 40);
    } else if (this.state === 'replay') {
      this.cameras = [this.near]; // one picture, also after a split screen
      aim(e, 5.6, 1.7, spot.z * 0.35 + 1.5, spot.x * 0.6, 1.2 + spot.y * 0.25, spot.z * 0.7, since < dt * 2 ? 1000 : 5, dt);
      lens(this.near, e, 46);
    } else { // behind the menus: a slow walk round the court
      const a = this.clock * 0.09;
      aim(e, Math.sin(a) * 6.3, 2.6 + Math.sin(a * 0.7) * 1.1, Math.cos(a) * 9.6, 0, 1.4, 0, 3, dt);
      lens(this.near, e, 46);
    }
  }

  dispose() {
    this.leave();
    this.stage.scene.remove(this.birdie, this.birdieShade);
    for (const m of [this.birdie.children[0], this.birdieShade]) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.arena.dispose();
    this.effects.dispose();
  }
}
