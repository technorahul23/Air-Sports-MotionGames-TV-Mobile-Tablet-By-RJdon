// A badminton match on screen: joins the rules, the athletes, the arena, the sound and the words on top.
import {
  PerspectiveCamera, Vector3, Quaternion, Group, Mesh, BufferGeometry, BufferAttribute, MeshBasicMaterial, DoubleSide,
} from '../../lib/three/three.module.js';
import { Arena } from './arena.js';
import { Effects } from './effects.js';
import { Athlete } from './athlete.js';
import { Match } from './badminton.js';
import { Replay } from './replay.js';
import { Workout } from './workout.js';
import './cricket-moves.js'; // also has the coach's movements
import { damp, smooth, blob, aim, lens } from './view.js';

const BLUE = '#2aa8ff', ORANGE = '#ff8a1f', VIOLET = '#a06bff';
const RIVALS = { easy: ['PIP', 'MOMO'], medium: ['NOVA', 'KIKO'], pro: ['BLAZE', 'STORM'] };
const MEANS = { clear: 'High, to the back', drive: 'Flat and fast', drop: 'Soft, just over the net' };
const SHOTS = { smash: 'SMASH!', clear: 'HIGH CLEAR', drive: 'DRIVE', drop: 'DROP SHOT', serve: 'SERVE', low: 'SHORT SERVE' };
const UP = new Vector3(0, 1, 0), A = new Vector3(), B = new Vector3(), Q = new Quaternion(), POINT = new Vector3();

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
    Object.assign(this, { stage, sound, hud, onOver: null, state: 'demo', paused: false, lost: 0, clock: 0, stateAt: 0, t: 0, heat: 0, athletes: [], match: null });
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

  // options: { mode, levels, hands, to, lag, effort, workout: { minutes, warm, cool } }
  play(options) {
    const { mode, levels, hands } = options, rivals = RIVALS[levels[0]];
    const me = { kit: 'blue', look: 0, name: 'P1', number: 1, hand: hands[0] }, you = { kit: 'orange', look: 3, name: 'P2', number: 2, hand: hands[1] };
    const them = [{ kit: mode === 'coop' ? 'violet' : 'orange', look: { easy: 6, medium: 1, pro: 4 }[levels[0]], name: rivals[0], number: 7, hand: 'right' }, { kit: 'violet', look: 5, name: rivals[1], number: 11, hand: 'left' }];
    this.options = options;
    if (options.workout) options = { ...options, to: Infinity };
    this.cast(options, mode === 'solo' ? [me, them[0]] : mode === 'versus' ? [me, you] : [me, you, ...them]);
    this.split = mode === 'versus';
    this.cameras = this.split ? [this.near, this.far] : [this.near];
    this.names = [mode === 'coop' ? 'P1 + P2' : 'P1', mode === 'coop' ? 'RIVALS' : mode === 'versus' ? 'P2' : rivals[0]];
    this.colors = [BLUE, mode === 'coop' ? VIOLET : ORANGE];
    this.hud.setup({ sport: 'badminton', split: this.split, names: this.names, colors: this.colors, to: Number.isFinite(this.match.to) ? this.match.to : 0, workout: !!options.workout });
    this.hud.score(0, 0, 0, '');
    this.arena.score(0, 0, 0);
    this.arena.show('intro');
    this.hud.show(false);
    this.sound.cheer(0.6);
    if (options.workout) {
      this.workout = new Workout(options.workout);
      this.coach = new Athlete({ detail: this.stage.level === 'high' ? 2 : 1, gear: 'none', kit: 'coach', look: 3, name: 'COACH', number: 1 });
      this.coach.root.visible = false;
      this.stage.scene.add(this.coach.root);
    }
    this.go('intro');
  }

  cast(options, who) {
    this.leave();
    this.match = new Match(options);
    const detail = this.stage.level === 'high' ? 2 : 1;
    this.athletes = who.map((w) => new Athlete({ detail, gear: 'racket', ...w }));
    for (const a of this.athletes) this.stage.scene.add(a.root);
    this.replay = new Replay(this.athletes);
    this.swung = this.athletes.map(() => null);
    this.split = false;
    this.t = 0;
    this.listen();
  }

  leave() {
    for (const a of this.athletes) { this.stage.scene.remove(a.root); a.dispose(); }
    if (this.coach) { this.stage.scene.remove(this.coach.root); this.coach.dispose(); }
    this.athletes = [];
    this.workout = this.coach = null;
    this.effects.confetti(false);
    this.effects.target(null);
    this.effects.bubble(null);
  }

  go(state) { this.state = state; this.stateAt = this.clock; }

  // What the rules report

  listen() {
    const m = this.match, { sound, hud, arena, effects } = this, demo = m.mode === 'demo';
    const pan = (x) => Math.max(-0.7, Math.min(0.7, x / 4));
    const half = (p) => (this.split ? p.side : null);
    m.on('serve', ({ player }) => {
      this.replay.begin();
      this.note();
      if (demo) return;
      hud.rally(0);
      hud.prompt(player.human !== null ? (m.humans.length > 1 ? `P${player.human + 1}: swing to serve` : 'Swing to serve') : '', half(player));
      for (const a of this.athletes) a.mood('ready');
    });
    m.on('ready', (hit) => {
      const { p } = hit, late = hit.at - m.launched;
      if (hit.serve) POINT.set(m.shuttle.x, m.shuttle.y, m.shuttle.z);
      else m.flight.place(late, POINT);
      const kind = hit.serve ? 'serve' : hit.type || (POINT.y > 1.7 ? 'smash' : POINT.y < 1 ? 'clear' : 'drive');
      this.athletes[p.i].swing(kind, { at: hit.at, now: m.now, point: POINT, power: hit.power });
      if (!demo) sound.whoosh(0.3 + 0.6 * hit.power, pan(p.x));
    });
    m.on('contact', (hit) => {
      const kind = hit.serve ? 'serve' : hit.type || 'drive', quiet = demo ? 0.4 : 1;
      hit.heard = kind;
      sound.hit(kind, (0.4 + 0.6 * hit.power) * quiet, pan(hit.x));
      effects.spark(hit.x, hit.y, hit.z, this.tint(hit.p), kind === 'smash' ? 1.8 : 0.6 + 0.6 * hit.power);
      effects.trail(0).clear();
      if (hit.p.human !== null && !hit.serve) hud.timing(hit.error, hit.grade, half(hit.p));
      m.players.forEach((p, i) => { if (p.side !== hit.p.side) this.athletes[i].split(); }); // a little hop as the other side hits, like real players
    });
    const launched = (hit) => {
      const { p, kind } = hit, person = p.human !== null, name = `P${(p.human ?? 0) + 1}`;
      effects.trail(0).color(kind === 'smash' ? 0xffd27a : 0xbfe6ff);
      if (demo) return;
      if (m.shots > 1) hud.rally(m.shots);
      if (kind === 'smash') {
        if (hit.heard !== 'smash') sound.hit('smash', hit.power, pan(hit.x));
        this.stage.punch = person ? 1 : 0.5;
        this.eye.push = 1;
        if (person) { hud.call(`${name} ${hit.jump ? 'JUMP SMASH!' : 'SMASH!'}`, { side: half(p), kind: 'smash', sub: `${Math.round(hit.speed)} km/h` }); arena.board(hit.jump ? 'JUMP SMASH!' : 'SMASH!'); arena.cheer(0.35, p.human); }
      } else if (person && !hit.serve) hud.call(hit.grade === 'perfect' ? 'PERFECT!' : SHOTS[kind], { side: half(p), kind: hit.grade === 'perfect' ? 'perfect' : 'info', sub: hit.low ? 'Too low to smash' : hit.grade === 'perfect' ? SHOTS[kind] : MEANS[kind] });
      if (m.shots === 10 || m.shots === 20 || m.shots === 30) { hud.call(`RALLY ${m.shots}!`, { side: null, kind: 'point' }); arena.board(m.shots < 30 ? `RALLY ${m.shots}` : null); arena.cheer(0.7, -1); sound.cheer(0.5); }
      hud.prompt('', half(p));
      this.sent = person ? null : m.receiver;
    };
    m.on('launch', launched).on('bend', launched);
    m.on('whiff', ({ player, why }) => {
      const a = this.athletes[player.i];
      POINT.set(player.x + player.racket * 0.4, 1.9, player.z - player.back * 0.5);
      a.swing('drive', { at: m.now + 0.05, now: m.now, point: POINT, power: 0.4 });
      sound.whoosh(0.5, pan(player.x));
      if (why) hud.call({ early: 'TOO EARLY', late: 'TOO LATE', far: 'STEP CLOSER' }[why], { side: half(player), kind: 'miss' });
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
      hud.call(word, { side: null, kind: 'point', sub: m.score.join(' - ') });
      arena.board(mine ? 'YOU WIN!' : null);
      arena.show('win');
      sound.ui(mine ? 'win' : 'lose');
      sound.cheer(1);
      sound.say(m.mode === 'versus' ? `Player ${side + 1} wins!` : mine ? 'You win!' : this.tight ? 'So close! Try again.' : 'Good try! Play again?');
      this.winner = side;
      this.go('won');
    });
  }

  note() { const m = this.match; this.hud.score(m.score[0], m.score[1], m.serving, m.matchPoint && Number.isFinite(m.to) ? 'MATCH POINT' : ''); }
  get tight() { const [a, b] = this.match.score; return Math.abs(a - b) <= 3; }
  tint(p) { return p.side === 0 ? (p.human === 1 ? 0xff8a1f : 0x2aa8ff) : this.match.mode === 'coop' ? 0xa06bff : 0xff8a1f; }

  // What the players do. at is in this page's milliseconds.

  swing({ player, at }) { if (this.playing && !this.coaching) this.match.swing(player, at / 1000 - this.lost); }
  shot({ player, type, power, dir }) { if (this.playing && !this.coaching) this.match.shot(player, type, power, dir); }
  moved({ player, kind, at }) {
    if (!this.playing) return;
    if (this.workout && this.workout.coached) { if (this.workout.moved(kind)) { this.sound.ui('move'); this.hud.prompt(`${this.workout.part.name}: ${this.workout.count}`); } return; }
    if (kind === 'jump') this.match.jump(player, at / 1000 - this.lost);
  }
  get coaching() { return !!this.workout && this.workout.coached; }
  get playing() { return !this.paused && this.state === 'play'; }
  get busy() { return this.state === 'play' && !this.coaching && this.match.phase === 'rally'; }
  get standing() { const [a, b] = this.match.score; return this.state === 'demo' ? null : { a, b, names: this.names, colors: this.colors }; }

  pause(on, now) {
    if (on === this.paused) return;
    this.paused = on;
    if (on) this.pausedAt = now; else this.lost += (now - this.pausedAt) / 1000;
  }

  // Every frame. now in ms, dt in seconds, puppets: the real players' bodies
  update(now, dt, puppets) {
    const m = this.match, { arena, effects } = this;
    this.clock += this.paused ? 0 : dt;
    const since = this.clock - this.stateAt;
    if (!this.paused) {
      if (this.state === 'intro' && since > 3.4) { this.go('play'); this.hud.show(true); this.hud.count(null); m.start(0); }
      if (this.state === 'replay') this.rerun(since, now, dt);
      else {
        if (this.workout && this.state === 'play') this.train(dt);
        for (const p of m.humans) m.body(p.human, puppets[p.human].x);
        if (this.coaching) { this.lost += dt; this.lead(dt); } else {
          m.update(now / 1000 - this.lost);
          this.move(now, puppets);
        }
      }
      if (this.state === 'won' && since > 4.2) { if (this.replay.seconds > 1.5) { this.go('replay'); this.hud.replay(true); effects.confetti(false); effects.trail(0).clear(); arena.board('REPLAY'); } else this.finish(); }
      if (this.state === 'won' && since > 0.5 && since - dt <= 0.5) effects.confetti(true);
    }
    this.heat = damp(this.heat, this.state === 'play' ? 0.25 + 0.5 * m.heat + (m.shots > 4 ? 0.15 : 0) + (m.matchPoint ? 0.2 : 0) : this.state === 'demo' ? 0.2 : 0.7, 1.5, dt);
    this.drawShuttle();
    this.film(since, dt);
    arena.update(dt, now / 1000, this.heat);
    effects.update(dt, now / 1000);
    this.sound.crowd(this.state === 'demo' ? 0.12 : this.paused ? 0.15 : this.heat);
  }

  // The workout's plan: what comes next, and the strip with the time and the calories
  train(dt) {
    const w = this.workout, { hud, sound, match: m } = this, before = Math.ceil(w.left), was = this.coaching, part = w.update(dt, m.phase !== 'rally');
    const { effort } = this.options, kcal = effort ? Math.round(effort.sum('kcal')) : 0;
    hud.burn({ time: Math.ceil(w.total - w.past), kcal, note: w.i < 0 ? '' : `${w.part.name} · ${Math.ceil(w.left)} s${w.part.rounds ? ` · round ${w.part.round} of ${w.part.rounds}` : ''}` });
    if (w.done) { this.winner = 0; this.go('done'); hud.prompt(''); hud.show(false); sound.ui('win'); sound.say('Workout done. Well played!'); this.arena.cheer(1, -1); this.onOver(this.result()); return; }
    if (part) {
      m.tempo = part.tempo;
      this.arena.board(null);
      sound.ui('go');
      sound.say(part.say);
      sound.music(part.kind === 'play' ? 'match' : 'rest', part.kind === 'play' ? part.tempo - 0.55 : 0.5);
      hud.call(part.name, { side: null, kind: part.kind === 'play' ? 'point' : 'info' });
      hud.prompt(part.tip || (part.kind === 'play' && m.phase === 'serve' && m.server.human !== null ? 'Swing to serve' : ''));
      this.coach.root.visible = this.coaching;
      if (this.coaching) {
        this.coach.mood(part.mood);
        this.effects.target(null); this.effects.bubble(null); this.effects.trail(0).clear();
        for (const a of this.athletes) a.arms(null);
      } else if (was) hud.rally(0);
    } else if (this.coaching && w.left <= 3 && Math.ceil(w.left) !== before) sound.ui('count');
  }

  // The coach stands in front of the camera and shows the exercise; the players watch from the sides
  lead(dt) {
    const c = this.coach, t = this.clock;
    c.place(0, 0, 1.1, Math.PI);
    c.look(A.set(this.eye.x, 1.6, this.eye.z));
    c.update(dt, t);
    this.athletes.forEach((a, i) => { a.place(i ? 2.5 : -2.5, 0, 0.2, Math.PI + (i ? 0.4 : -0.4)); a.mood('idle'); a.look(null); a.update(dt, t); });
    this.spot.live = false;
  }

  // Athletes and markers follow the rules' positions
  move(now, puppets) {
    const m = this.match, { effects } = this, step = Math.max(0, m.now - this.t);
    this.t = m.now;
    if (!(now / 1000 - this.lost < m.hold)) Object.assign(this.spot, m.shuttle);
    m.players.forEach((p, i) => {
      const a = this.athletes[i], person = p.human !== null && this.state !== 'won';
      const face = (p.side ? Math.PI : 0) + Math.atan2(this.spot.x - p.x, 6 + Math.abs(p.z)) * (p.side ? 1 : -1) * 0.5;
      a.place(p.x, person ? Math.max(0, puppets[p.human].up) : 0, p.z, face);
      a.arms(person ? puppets[p.human].arms(now) : null);
      if (a.look) a.look(this.spot);
      a.update(step, m.now);
    });
    if (this.state === 'play') this.replay.record(m.now, this.spot);
    const r = m.receiver, mine = this.state === 'play' && m.phase === 'rally' && r && r.human !== null && m.meet.at < Infinity;
    if (!mine) { effects.target(null); effects.bubble(null); if (this.hinted) { this.hud.prompt('', this.split ? this.hinted.side : null); this.hinted = null; } return; }
    const f = Math.min(1, (m.now - m.launched) / (m.meet.at - m.launched)), hue = this.tint(r);
    effects.target(m.flight.endX, m.flight.endZ, hue, f);
    effects.bubble(m.meet.x, m.meet.y, m.meet.z, hue, f);
    // Say which way to step when the shuttle is going where they can't reach
    const own = r.homeX + r.body * 2.3 * r.right, way = (m.meet.x - own) * r.right, far = f > 0.25 && f < 0.95 && Math.abs(way) * (1 - r.level.assist) > r.level.reach - 0.3;
    if (far && this.hinted !== r) { this.hinted = r; this.hud.prompt(way > 0 ? 'Step right ▶' : '◀ Step left', this.split ? r.side : null); }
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
    if (this.workout) {
      return {
        title: 'Workout done!', text: `${Math.round(this.workout.total / 60)} minutes. Well played!`,
        score: { a: m.score[0], b: m.score[1], names: this.names, colors: this.colors, won: m.score[0] >= m.score[1] ? 0 : 1 },
        stats: [
          { label: 'Swings', value: String(swings), key: 'swings', score: swings },
          { label: 'Longest rally', value: String(m.longest), key: 'rally', score: m.longest },
          { label: 'Fastest smash', value: top ? `${top} km/h` : '–', key: 'smash', score: top },
          { label: 'Swings that hit', value: swings ? `${Math.round((100 * hits) / swings)}%` : '–' },
        ],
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
      aim(e, Math.sin(this.clock * 0.25) * 0.8, 1.7, 7.4, 0, 1.08, 1, 3, dt);
      lens(this.near, e, 34);
    } else if (this.state === 'play' || (this.state === 'intro' && since > 0)) {
      const p = m.players[0], wide = this.split, pair = m.mode === 'coop';
      const mid = pair ? (m.players[0].x + m.players[1].x) / 2 : p.x, tall = Math.max(0, spot.y - 4) * 0.32;
      const f = this.state === 'intro' ? smooth((since - 0.2) / 3) : 1; // sweeps in from high in the stands
      const x = mid * 0.32, y = wide ? 4 : pair ? 4.3 : 3.55, z = wide ? 10.9 : pair ? 11.4 : 10.3;
      aim(e, x + (1 - f) * -7, y + (1 - f) * 5.5 - e.push * 0.15, z + (1 - f) * -5 - e.push * 0.8, mid * 0.18 + spot.x * 0.05, 1.35 + tall, -1.7, this.state === 'intro' ? 60 : 5, dt);
      lens(this.near, e, wide ? 56 : 44);
      if (wide) {
        const q = m.players[1];
        aim(this.eye2, q.x * 0.32, 4, -10.9 + e.push * 0.8, q.x * 0.18 + spot.x * 0.05, 1.35 + tall, 1.7, 5, dt);
        lens(this.far, this.eye2, 56);
      }
    } else if (this.state === 'won' || this.state === 'done') {
      this.cameras = [this.near];
      const p = m.players.find((q) => q.side === this.winner) || m.players[0], turn = -0.5 + (this.clock - this.stateAt) * 0.13, face = p.side ? 1 : -1;
      aim(e, p.x + Math.sin(turn) * 3.4, 1.5, p.z + Math.cos(turn) * 3.6 * face, p.x, 1.25, p.z, since < dt * 2 && this.state === 'won' ? 1000 : 4, dt);
      lens(this.near, e, 40);
    } else if (this.state === 'replay') {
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
