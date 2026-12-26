// A cricket match on screen: joins the rules, the athletes, the stadium, the sound and the words on top. The same shape as court.js.
import { PerspectiveCamera, Vector3, Mesh, SphereGeometry, MeshBasicMaterial, BufferAttribute } from '../../lib/three/three.module.js';
import { Stadium } from './stadium.js';
import { Effects } from './effects.js';
import { Athlete, KITS, LOOKS } from './athlete.js';
import { Match, STUMPS, BALLS_EACH, WICKETS, RUN_UP, bowlerZ, stride } from './cricket.js';
import { Replay } from './replay.js';
import { damp, smooth, blob, aim, lens } from './view.js';
import './cricket-moves.js';

const BLUE = '#3f86d0', ORANGE = '#d9703f', HUE = [0x3f86d0, 0xd9703f];
const TEAMS = { easy: 'PIXELS', medium: 'METEORS', pro: 'NIGHTHAWKS' };
const STAND = 8.62;       // where a batter waits, metres from the middle
const RING = 0.6;         // seconds the ring takes to close, the same for every ball, so it can be learned
const GRADE = { perfect: 0xffd34d, good: 0x35e09a, early: 0xff9a3c, late: 0xff9a3c }; // nothing flashes for a miss: it would look like a hit
const TIMED = { perfect: 'Perfect', good: 'Good', early: 'A bit early', late: 'A bit late' };
const BEFORE = ['guard', 'runup', 'flight'];           // before the hit
const STRAIGHT = ['batDrive', 'batLoft', 'batBlock']; // these meet the ball in nearly the same way, so one can turn into another after the hit
const NETS = ['1. Both hands together at your back hip', '2. Lift them up to your shoulder', '3. Swing down and through when the ring closes'];
const POINT = new Vector3(), TIP = new Vector3();
const limit = (n, low, high) => Math.min(high, Math.max(low, n));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function leather() {
  const g = new SphereGeometry(1, 14, 10), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const seam = Math.abs(p.getX(i)) < 0.16, light = 0.86 + 0.14 * p.getY(i); c.set(seam ? [0.75, 0.2, 0.25] : [light, light, light * 0.97], i * 3); }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return new Mesh(g, new MeshBasicMaterial({ vertexColors: true }));
}

export class Ground {
  constructor({ stage, sound, hud }) {
    Object.assign(this, { stage, sound, hud, onOver: null, onTurn: null, told: '', state: 'demo', paused: false, lost: 0, clock: 0, stateAt: 0, t: 0, heat: 0, match: null, men: null });
    this.arena = new Stadium(stage);
    this.effects = new Effects(stage, { ring: 0.68 });
    this.near = new PerspectiveCamera(38, 16 / 9, 0.2, 190);
    this.cameras = [this.near];
    this.eye = { x: 0, y: 9, z: 30, lx: 0, ly: 1, lz: 0, fov: 40 };
    this.leather = leather();
    this.shade = blob(0.5, 0.55);
    stage.scene.add(this.leather, this.shade);
    this.spot = { x: 0, y: 1, z: -20, live: false }; // where the ball is drawn, also in the replay
    this.held = 0;                                   // how much of the ball's place is a fielder's hand
    this.walk = { x: 0, z: 0, home: null, seen: false }; // how far the player's own steps move the batter, and where they stood when this ball began
    this.wide = 0;                                   // how far the batter has stepped out for the stroke
    this.shown = '';                                 // the stroke that is being shown
    this.slowly = 0;                                 // the clock of the partner who shows the swing in practice
    this.muster();
    this.demo();
  }

  // Everyone on the field, made once: a pair of batters in blue and one in orange, and the fielding side in violet
  muster() {
    const { scene } = this.stage, detail = this.stage.level === 'high' ? 2 : 1, near = this.stage.rich ? 1.5 : detail, far = detail < 2 ? 0.7 : detail; // the shapes go where people look: to the batters, not to the far fielders
    const grown = LOOKS.map((_, i) => i).filter((i) => !LOOKS[i].kid), team = (name) => (KITS[`${name}Cricket`] ? `${name}Cricket` : name); // only adults play
    const man = (gear, kit, look, name, number, hand = 'right', d = detail) => { const a = new Athlete({ detail: d, gear, kit, look: grown[look % grown.length], name, number, hand }); scene.add(a.root); return a; };
    this.men = {
      pairs: [null, null],
      make: (i, hand) => {
        const old = this.men.pairs[i];
        if (old && old.hand === hand) return old;
        if (old) for (const a of old.list) { scene.remove(a.root); a.dispose(); }
        const kit = team(i ? 'orange' : 'blue'), list = [man('bat', kit, i ? 3 : 0, `P${i + 1}`, i + 1, hand, near), man('bat', kit, i ? 5 : 4, 'ACE', 8 + i, hand)]; // the same hand, because the partner shows the swing in practice
        return (this.men.pairs[i] = { hand, list });
      },
      bowler: man('none', team('violet'), 2, 'BOLT', 10), keeper: man('none', 'violetKeeper', 0, 'MITTS', 1), umpire: man('none', 'umpire', 4, '', 0),
      field: [1, 5, 3, 0, 4, 2, 1].map((look, i) => man('none', team('violet'), look, ['ZIG', 'DOT', 'RAY', 'MO', 'TIK', 'BO', 'JET'][i], [3, 5, 7, 11, 18, 23, 45][i], 'right', far)),
    };
    const { bowler, keeper, umpire, field } = this.men;
    this.others = [bowler, keeper, umpire, ...field];
  }

  // The show behind the menus: a match that plays itself
  demo() {
    this.cast({ mode: 'demo', levels: ['easy', 'easy'], hands: ['right', 'right'] });
    this.state = 'demo';
    this.stateAt = this.clock;
    this.arena.show('match');
    this.hud.show(false);
    this.match.start();
  }

  // options: { mode, levels, hands, timing: { wait, lag } of this camera and screen, 0 for mouse and keys, nets: practice balls first }
  play(options) {
    const { mode, levels } = options;
    this.options = options;
    this.names = ['P1', mode === 'versus' ? 'P2' : TEAMS[levels[0]]];
    this.cast(options);
    this.hud.setup({ sport: 'cricket', split: false, names: this.names, colors: [BLUE, ORANGE], to: 0, workout: false });
    this.note();
    this.hud.show(false);
    this.arena.show('intro');
    this.sound.cheer(0.7);
    this.go('intro');
  }

  cast(options) {
    this.effects.confetti(false);
    this.effects.target(null);
    this.effects.bubble(null);
    this.match = new Match(options);
    this.t = this.match.now;
    this.nags = 0;
    this.hud.tag('');
    this.hud.step(null);
    this.bot = options.mode === 'demo' || options.bot ? { at: null } : null; // bats by itself, for the menus and for tests
    this.takeGuard();
    this.replay = new Replay([...this.batters, ...this.others]);
    this.listen();
  }

  // The right pair of batters for this innings
  takeGuard() {
    const { human } = this.match, hand = this.match.hands[human];
    this.batters = this.men.make(human, hand).list;
    this.men.pairs.forEach((p) => { if (p) for (const a of p.list) a.root.visible = p.list === this.batters; });
    for (const a of this.batters) a.arms(null);
  }

  go(state) { this.state = state; this.stateAt = this.clock; }

  // What the rules report

  listen() {
    const m = this.match, { sound, hud, arena, effects, men } = this, demo = m.mode === 'demo';
    const call = (text, more) => { if (!demo) hud.call(text, { side: null, team: m.human, ...more }); };
    const say = (text) => { if (!demo) sound.say(text); };
    m.on('guard', ({ nets }) => {
      arena.reset();
      arena.spot(null);
      arena.board(null);
      this.cut = true;                     // everyone is somewhere else now, so the picture cuts too
      this.held = this.wide = 0;
      this.walk.home = null;               // every ball starts from the crease again
      this.wins = this.big = this.ran = false;
      for (const a of this.batters) { a.stop(); a.mood('ready'); }
      if (!nets) this.batters[1].mood('partner'); // in practice the partner stands beside the player and shows the swing
      this.showAt = this.slowly + 1.1;
      men.bowler.stop();
      men.bowler.mood('bowler'); men.keeper.mood('keeper'); men.umpire.mood('umpire');
      for (const a of men.field) a.mood('field');
      this.replay.begin();
      this.note();
      if (demo) return;
      hud.step(null);
      hud.tag(nets ? `Practice ${m.practice - nets + 1}/${m.practice}` : '');
      const { lag, base, judged } = m.timing[m.human];
      this.nag = !nets && judged > 3 && lag > base + 0.12 && this.nags++ < 3; // looks at the ball and not at the ring
      if (m.left === 1 && !nets) { call('LAST BALL', { kind: 'point', sub: this.need() }); arena.board('LAST BALL'); }
    });
    m.on('runup', () => { this.bowled = false; men.bowler.mood('run'); });
    m.on('tell', (b) => {
      arena.spot(b.pitchX, b.pitch, b.kind === 'spin' ? 0xa9c8dc : b.kind === 'yorker' ? 0xe0826a : 0xf0d890, 1);
      if (demo || m.nets) return;
      if (m.level.tell > 0.5) hud.tag(`${b.name} ${b.kmh} km/h`);
      if (m.level.tell > 0.5 && this.walk.seen && m.side.hits > 1 && (b.full || b.short)) hud.step(b.full ? 'forward' : 'back'); // one thing at a time: first the swing
    });
    m.on('release', (b) => {
      effects.trail(0).clear();
      effects.trail(0).color(0xfff2c8);
      sound.whoosh(b.kind === 'spin' ? 0.25 : 0.5, 0);
      if (this.bot) this.bot.at = m.cue.at + (Math.random() - 0.5) * 0.17;
      if (m.nets) this.batters[1].swing('batDrive', { at: this.slowly + b.time - m.lead, now: this.slowly }); // the partner swings with the ring
    });
    m.on('bounce', ({ x, z }) => { effects.puff(x, z); if (!demo) sound.bounceBall(); });
    m.on('stroke', (hit) => {
      POINT.set(m.meet.x, m.meet.y, m.meet.z);
      this.shown = hit.miss ? 'batMiss' : this.stroke(hit);
      this.batters[0].swing(this.shown, { at: hit.at, now: m.now, point: hit.miss ? null : POINT, power: hit.power });
      if (demo) return;
      sound.whoosh(0.8, 0);
      hud.step(null);
      if (!hit.miss) return;
      hud.tag('');
      call(hit.error < 0 ? 'TOO EARLY' : 'TOO LATE', { kind: 'miss', sub: hit.error < 0 ? 'Wait until the ring closes' : 'Swing as soon as the ring closes' });
      if (m.nets) say(hit.error < 0 ? 'Too early. Wait until the ring closes.' : 'Too late. Swing as soon as the ring closes.');
    });
    m.on('contact', (hit) => {
      const good = 1 - 0.75 * Math.abs(hit.error), { x, y, z } = m.ball;
      sound.bat(good, demo ? 0.3 : 0.4 + 0.6 * hit.power);
      effects.pop(x, y, z, GRADE[hit.grade], 0.6); // small, so that the bat and the ball can be seen in it
      arena.spot(null);
      effects.bubble(null);
      if (demo) return;
      hud.timing(hit.error, TIMED[hit.grade]);
      hud.tag('');
    });
    const flies = (hit) => { // where it goes, or goes after all
      const { play } = m;
      this.big = play.end !== 'field' && hit.grade !== 'early' && hit.grade !== 'late';
      this.wins = !demo && !m.nets && play.end !== 'field' && m.need !== null && (play.end === 'six' ? 6 : 4) >= m.need;
      this.fielded = '';
      this.turnTo = hit.angle;
      this.follow(hit);
    };
    m.on('bend', flies).on('launch', (hit) => {
      flies(hit);
      effects.trail(0).color(hit.grade === 'perfect' ? 0xffd27a : 0xffffff);
      if (this.big) this.stage.punch = 1;
      // The timing bar has said the rest already
      const sub = hit.feet ? 'Good feet' : '';
      if (hit.edge) call('EDGE!', { kind: 'info', sub }); else if (hit.grade === 'perfect') call('PERFECT!', { kind: 'perfect', sub }); else if (sub) call('GOOD FEET', { kind: 'info' });
      if (hit.grade === 'perfect') { arena.cheer(0.4, m.human); if (!demo) sound.cheer(0.4); }
    });
    // A practice ball is over: one sentence about it
    m.on('net', ({ hit, left }) => {
      this.note();
      if (!hit && m.hasty) { call('TOO EARLY', { kind: 'miss', sub: 'Wait until the ring closes' }); say('Too early. Wait until the ring closes.'); return; } // it was seen, long before the ball came
      if (!hit) { call('NO SWING SEEN', { kind: 'miss', sub: 'Lift your hands to your shoulder first' }); say('I saw no swing. Lift your hands to your shoulder first.'); return; }
      if (hit.miss) return; // said already
      const { grade, angle } = hit, where = angle < -25 ? 'left' : angle > 25 ? 'right' : 'straight';
      call(grade === 'early' ? 'A BIT EARLY' : grade === 'late' ? 'A BIT LATE' : 'GOOD!', { kind: grade === 'perfect' ? 'perfect' : 'point', sub: `Hands finish ${where}: the ball goes ${where}` });
      say(grade === 'early' ? 'A hit, but a bit early.' : grade === 'late' ? 'A hit, but a bit late.' : left === m.practice - 1 ? 'Good! That is the swing.' : 'Good! The ball goes where your hands finish.');
    });
    m.on('ready', () => { hud.tag(''); call('NOW IT COUNTS', { kind: 'point', sub: this.need() || plural(BALLS_EACH, 'ball') }); say('Now it counts.'); sound.cheer(0.5); });
    m.on('pick', () => { if (!demo && m.play.thrown === false && this.runs) sound.gasp(0.2); });
    m.on('drop', () => { this.ran = true; call('DROPPED!', { kind: 'point' }); sound.gasp(0.7); say('Dropped! Run!'); });
    m.on('catch', () => { if (!demo) sound.catchBall(); });
    m.on('off', () => { sound.ui('move'); });
    m.on('stay', () => { call('NO! STAY', { kind: 'miss' }); });
    m.on('turn', () => { call('BACK!', { kind: 'miss', sub: 'Keep running on the spot to score' }); });
    m.on('run', ({ runs }) => { call(plural(runs, 'RUN'), { kind: 'point' }); arena.board(runs < 4 ? ['', '1 RUN', '2 RUNS', '3 RUNS'][runs] : 'RUN!'); arena.cheer(0.3, m.human); if (!demo) { sound.ui('point'); sound.clap(0.5); } });
    m.on('rope', ({ six, x, z }) => {
      const far = Math.round(m.carry());
      call(six ? 'SIX!' : 'FOUR!', { kind: six ? 'smash' : 'point', sub: six ? `${far} metres` : '' });
      arena.rope(Math.atan2(x, -z));
      arena.board(six ? 'SIX!' : 'FOUR!');
      arena.cheer(six ? 1 : 0.8, m.human);
      if (!demo) sound.cheer(six ? 1 : 0.75);
      say(six ? 'Six! What a hit!' : 'Four runs!');
      men.umpire.mood(six ? 'signalSix' : 'signalFour');
      this.batters[1].mood('cheer');
    });
    m.on('bowled', ({ x, y, v }) => { arena.stumps(0, x * 6, 1.2 + y, v * 0.35); if (!demo) sound.stumps(); effects.puff(x, STUMPS); });
    m.on('runout', ({ end }) => { arena.stumps(end, 0.6, 1.4, end ? -5 : 5); if (!demo) sound.stumps(); });
    m.on('keeper', () => { if (!demo) sound.catchBall(); });
    m.on('dead', ({ kind, how, runs }) => {
      hud.tag('');
      hud.step(null);
      this.replay.end({ six: 6, four: 4, out: how === 'caught' || how === 'bowled' ? 2 : 1, runs: runs * 0.8, dot: 0 }[kind]);
      this.note();
      const hasty = m.hasty && !m.tried; // the only swing at this ball came long before it
      if (kind === 'dot' && hasty) call('TOO EARLY', { kind: 'miss', sub: 'Wait until the ring closes' });
      if (kind !== 'out') { if (kind === 'dot' && !demo) sound.clap(0.2); return; }
      const word = { bowled: 'BOWLED!', caught: 'CAUGHT!', 'run out': 'RUN OUT!' }[how];
      const why = { bowled: hasty ? 'You swung too early' : 'It hit the stumps', caught: 'Before it bounced', 'run out': 'The ball was faster' }[how], lives = WICKETS - m.side.wickets;
      call(word, { kind: 'miss', team: 1 - m.human, sub: m.left && lives ? `${why}. ${plural(lives, 'out')} left` : why });
      arena.board(word);
      arena.cheer(0.6, 1 - m.human);
      if (!demo) sound.gasp(1);
      say({ bowled: 'Bowled!', caught: 'Caught!', 'run out': 'Run out!' }[how]);
      this.batters[0].mood('sad');
      men.umpire.mood('signalOut');
      men.bowler.mood('cheerRun'); men.keeper.mood('appeal');
      men.field.forEach((a, i) => a.mood(i % 2 ? 'appeal' : 'cheerRun'));
    });
    m.on('over', () => { call('OVER', { kind: 'info', sub: this.need() || `${m.side.runs} for ${m.side.wickets}` }); arena.board('OVER'); });
    m.on('change', (s) => {
      call('INNINGS OVER', { kind: 'point', sub: `Player 2 needs ${s.runs + 1}`, big: true });
      say(`${s.runs} runs. Player 2 needs ${s.runs + 1} to win.`);
      sound.cheer(0.6);
      this.go('change');
    });
    m.on('end', ({ won, tie }) => {
      if (demo) { this.demo(); return; }
      const two = m.mode === 'versus', mine = two || won, words = tie ? 'IT\'S A TIE!' : two ? `P${won ? 2 : 1} WINS!` : won ? 'YOU WIN!' : m.need <= 4 ? 'SO CLOSE!' : 'GOOD TRY!';
      this.winner = tie ? -1 : won ? m.human : 1 - m.human;
      this.tie = tie;
      call(words, { kind: 'point', team: Math.max(0, this.winner), sub: won && m.left ? `${plural(m.left, 'ball')} left` : '', big: true });
      arena.board(mine && !tie ? 'YOU WIN!' : 'WELL PLAYED');
      if (mine) arena.show('win');
      arena.cheer(1, this.winner);
      sound.ui(mine ? 'win' : 'lose');
      sound.cheer(1);
      say(tie ? 'It\'s a tie!' : two ? `Player ${won ? 2 : 1} wins!` : won ? 'You win!' : m.need <= 4 ? 'So close! Try again.' : 'Good try! Play again?');
      if (won) for (const a of this.batters) { a.stop(); a.mood('cheer'); }
      this.go('won');
    });
  }

  // Which stroke looks right. At the start of a swing only this is known: does the bat come round flat, or straight down. Which way a flat one goes, the ball decides
  stroke(hit) {
    const m = this.match, side = m.meet.x * m.off, round = m.meet.y > 0.55 ? 'batPull' : m.meet.y < 0.35 ? 'batSweep' : 'batFlick';
    if (!hit.known) return hit.flat ? (side > 0.2 ? 'batCut' : round) : side < -0.2 ? 'batFlick' : 'batDrive';
    if (hit.power < 0.3) return 'batBlock';
    if (hit.lift > 0.6 && hit.power > 0.6) return 'batLoft';
    return hit.dir * m.off > 0.45 ? 'batCut' : hit.dir * m.off < -0.45 ? round : 'batDrive';
  }
  // The real swing is known only after the hit: a big one or a push then ends like one. The others would jump, so they stay, and only the ball bends
  follow(hit) {
    const kind = this.stroke(hit);
    if (!hit.known || kind === this.shown || !STRAIGHT.includes(kind) || !STRAIGHT.includes(this.shown)) return;
    if (this.batters[0].restyle(kind) !== false) this.shown = kind;
  }

  need() { const m = this.match; return m.target === null ? '' : `${m.need} needed, ${plural(m.left, 'ball')} left`; }
  note() {
    const m = this.match, s = m.side, over = Math.floor((s.balls - (this.state === 'play' && m.phase === 'rest' ? 1 : 0)) / 6);
    this.arena.score({ name: this.state === 'demo' || !this.names ? 'AIR SPORTS' : this.names[m.human], runs: s.runs, wickets: s.wickets, over: m.over, target: m.target });
    if (m.mode === 'demo') return;
    this.hud.cricket({ name: m.mode === 'versus' ? this.names[m.human] : `P1 v ${this.names[1]}`, runs: s.runs, wickets: s.wickets, over: m.over, balls: s.log.slice(Math.max(0, over) * 6), need: m.nets ? 'Practice, it doesn\'t count' : this.need() || `${plural(m.left, 'ball')} left`, target: m.target });
  }

  // What the players do. at is in this page's milliseconds. They take turns in front of the camera, so whoever moves is batting.

  // flat: see bat.js
  swing({ at, flat = false }) { if (this.playing) this.match.swing(this.match.human, at / 1000 - this.lost, flat); }
  shot({ power, dir, lift = 0.3 }) {
    if (!this.playing) return;
    const m = this.match, hit = m.pending;
    m.shot(m.human, power, dir, lift);
    if (!hit) return;
    if (hit.met) { this.follow(hit); return; }
    // Before the hit another stroke can take over. From a pull to a cut even at the last moment: a bat that goes the other way than the ball looks worse than a quick hand
    const kind = this.stroke(hit), late = STRAIGHT.includes(kind) && STRAIGHT.includes(this.shown) ? 0.06 : 0.025;
    if (hit.at - m.now <= late) return;
    this.shown = kind;
    POINT.set(m.meet.x, m.meet.y, m.meet.z);
    this.batters[0].swing(kind, { at: hit.at, now: m.now, point: POINT, power });
  }
  moved() {}
  // How late swings get here and are made, to remember for the next match with this camera. For two players: the middle
  get timing() {
    const all = this.match.timing.filter((t) => t.judged), n = all.length || 1, sum = (name) => (all.length ? all : [this.match.timing[0]]).reduce((a, t) => a + t.saved[name], 0) / n;
    return { wait: sum('wait'), lag: sum('lag') };
  }
  get playing() { return !this.paused && this.state === 'play'; }
  get busy() { return this.state === 'play' && !['guard', 'rest'].includes(this.match.phase); }
  get standing() {
    const m = this.match, [p, q] = m.innings;
    if (this.state === 'demo') return null;
    return { a: `${p.runs}/${p.wickets}`, b: q ? `${q.runs}/${q.wickets}` : m.target === null ? '–' : m.target - 1, names: this.names, colors: [BLUE, ORANGE] };
  }

  pause(on, now) {
    if (on === this.paused) return;
    this.paused = on;
    if (on) this.pausedAt = now; else this.lost += (now - this.pausedAt) / 1000;
  }

  // The second player stands ready
  second() {
    this.hud.setup({ sport: 'cricket', names: this.names, colors: [ORANGE, BLUE], to: 0 }); // the plate with the name in their colour
    this.match.second();
    this.takeGuard();
    for (const a of this.batters) { a.stop(); a.mood('ready'); } // the rules said 'guard' while the first pair was still in
    this.batters[1].mood('partner');
    this.replay.athletes.splice(0, 2, ...this.batters);
    this.go('play');
    this.hud.show(true);
    this.note();
  }

  // Every frame. now in ms, dt in seconds, puppets: the real players' bodies
  update(now, dt, puppets) {
    const m = this.match, { arena, effects } = this;
    this.clock += this.paused ? 0 : dt;
    let since = this.clock - this.stateAt;
    if (!this.paused) {
      if (this.state === 'intro' && since > (this.options.short ? 1.7 : 4.2)) { this.go('play'); this.hud.show(true); arena.show('match'); m.start(); }
      if (this.state === 'replay') this.rerun(since, dt);
      else {
        this.legs(puppets);
        this.steps(now, dt, puppets);
        if (m.phase === 'field') m.slow = this.wins && m.now - m.hitAt < 0.1 ? 0.5 : 1; // only the hit that wins the match gets a moment of slow motion
        m.update(now / 1000 - this.lost);
        this.move(now, puppets);
      }
      since = this.clock - this.stateAt; // the last ball may have ended the innings just now
      if (this.state === 'change' && since > 3.4 && !this.asked) { this.asked = true; this.hud.show(false); this.onTurn(m.target); }
      if (this.state !== 'change') this.asked = false;
      if (this.state === 'won' && since > 0.5 && since - dt <= 0.5 && this.winner >= 0 && (m.mode === 'versus' || this.winner === 0)) effects.confetti(true);
      if (this.state === 'won' && since > 4.4) { if (this.replay.seconds > 1.5) { this.go('replay'); this.hud.replay(true); this.men.pairs.forEach((p) => { if (p) for (const a of p.list) a.root.visible = this.replay.best.who.includes(a); }); effects.confetti(false); effects.trail(0).clear(); arena.board('REPLAY'); arena.show('match'); arena.reset(); this.cut = true; } else this.finish(); }
    }
    this.heat = damp(this.heat, this.state === 'demo' ? 0.2 : this.state === 'won' ? 0.9 : m.phase === 'field' ? 0.75 : 0.3 + (m.left < 4 ? 0.2 : 0) + (m.phase === 'runup' || m.phase === 'flight' ? 0.15 : 0), 1.8, dt);
    this.drawBall();
    this.film(this.clock - this.stateAt, dt);
    arena.update(dt, now / 1000, this.heat);
    effects.update(dt, now / 1000);
    this.sound.crowd(this.state === 'demo' ? 0.12 : this.paused ? 0.15 : this.heat);
  }

  // Running on the spot, or the bot's own legs, and what to tell the player about it
  legs(puppets) {
    const m = this.match, { bot, hud } = this, open = m.phase === 'field' && m.play.end === 'field' && !m.play.catch && !m.nets;
    if (bot) {
      if (bot.at !== null && m.phase === 'flight' && m.now >= bot.at) { bot.at = null; m.swing(m.human, performance.now() / 1000 - this.lost); m.shot(m.human, 0.45 + Math.random() * 0.55, (Math.random() - 0.5) * 1.6, Math.random() * 1.3 - 0.3); }
      m.body(m.human, open && (m.runner.on || (m.now - m.hitAt > 0.5 && m.margin() > 0.35)) ? 0.8 : 0);
    } else m.body(m.human, puppets[0].run, puppets[0].stir);
    if (this.state !== 'play' || m.mode === 'demo') { this.told = ''; return; }
    const t = m.now - m.since, before = BEFORE.includes(m.phase) && !m.swung;
    let word = '';
    if (open && m.now - m.hitAt > 0.25) word = m.safe ? 'RUN! On the spot' : 'STAY';
    else if (before && m.nets) word = NETS[m.phase === 'flight' || (m.phase === 'runup' && t > 1.2) ? 2 : m.phase === 'runup' ? 1 : 0];
    else if (before && this.nag) word = 'Swing earlier: with the ring, not with the ball';
    else if (before && m.side.hits < 2) word = m.side.balls || m.practice ? 'Swing when the ring closes' : 'Pretend to hold a bat. Swing when the ring closes';
    if (word === this.told) return;
    this.told = word;
    hud.prompt(word);
    if (m.nets && m.nets === m.practice && word) this.sound.say(word.slice(3));
    if (/^RUN/.test(word)) { this.arena.board('RUN!'); if (!this.ran) { this.ran = true; this.sound.say('Run!', true); } } else if (word === 'STAY') this.arena.board(null);
  }

  // The batter goes where the player steps: to the sides, and forward or back from where they stood when this ball began.
  // Not too far to the off side, or the batter would hide the ball
  steps(now, dt, puppets) {
    const m = this.match, p = puppets[0], { walk } = this, { off, phase, runner } = m, real = this.state === 'play' && !this.bot && p.live(now), at = real ? p.ahead(now) : null;
    walk.seen = !!at && at.z !== null && at.z !== undefined;
    let x = 0, z = 0;
    if (at) x = off * limit(at.x * off, -0.45, 0.2);
    if (walk.seen) {
      walk.home = walk.home === null ? at.z : phase === 'guard' ? damp(walk.home, at.z, 3, dt) : walk.home;
      z = at.z - walk.home;
    }
    m.feet(m.human, x, z);
    if (runner.on || this.state !== 'play') x = z = 0;
    walk.x = damp(walk.x, x, 14, dt);
    walk.z = damp(walk.z, stride(z), 14, dt);
  }

  // Athletes follow the rules' positions
  move(now, puppets) {
    const m = this.match, { men, batters, arena, spot } = this, step = Math.max(0, m.now - this.t), { runner, off, phase } = m, t = m.now - m.since;
    this.t = m.now;
    if (m.ball.live) Object.assign(spot, m.ball);
    spot.live = m.ball.live;

    // The two batters. They pass each other in the middle
    const s = smooth(runner.s) * 0.35 + runner.s * 0.65, along = runner.way ? s * 2 - 1 : 1 - s * 2, wide = Math.min(1, runner.on ? 1 : runner.way ? 0.8 : 0);
    this.lane = this.cut ? wide : damp(this.lane ?? 0, wide, 6, step);
    this.wide = Math.max(phase === 'flight' ? smooth((m.now - m.cue.at + 0.35) / 0.4) : 0, damp(this.wide, 0, 6, step)); // the front foot goes out just before the ring closes
    const mine = this.state === 'play' && !this.bot && !runner.on && !(phase === 'rest' && m.result.kind === 'out'); // the player's own hands move the bat, before the hit and after it
    batters.forEach((a, i) => {
      const back = runner.back ? -1 : 1, z = STAND * along * (i ? -1 : 1) - (i ? 0 : this.walk.z), x = i ? off * (-1.9 + 0.5 * this.lane) : -off * (0.62 - 1.7 * this.lane) + this.walk.x, dir = back * (runner.way ? 1 : -1) * (i ? -1 : 1);
      const face = runner.on ? yawTo(0, dir) : i || runner.way ? yawTo(-x, i === (runner.way ? 1 : 0) ? -1 : 1) : 0;
      if (i && m.practice && (m.nets || (phase === 'rest' && m.result.kind === 'net'))) { this.show(a, step, off); return; }
      a.place(x, 0, z, face);
      if (runner.on && !this.away) a.stop(); // off they go: the end of the stroke would hold them back
      if (runner.on) a.mood('batRun'); else if (phase === 'field') a.mood(i ? 'partner' : 'ready');
      a.arms(!i && mine ? puppets[0].arms(now) : null);
      if (!i) a.brace(this.wide);
      a.look(spot);
    });
    this.away = runner.on;
    if (runner.on && runner.s > 0.82 && this.slid !== m.runs) { this.slid = m.runs; for (const a of batters) a.swing('batSlide', { at: m.now + 0.12, now: m.now }); }
    if (!runner.on) this.slid = -1;

    // The bowler: walks back, runs in, bowls, follows through
    const b = m.next, { bowler, keeper, umpire } = men, side = b.from + 0.55;
    if (phase === 'guard' || phase === 'wait') { const left = Math.max(0, m.waiting - 0.2 - t); bowler.place(side + 0.5, 0, bowlerZ(b.kind, 0) + left * 0.5, left ? 0.3 : Math.PI); }
    else if (phase === 'runup') {
      const f = Math.min(1, t / RUN_UP), left = RUN_UP - t;
      bowler.place(side + 0.5 * (1 - f), 0, bowlerZ(b.kind, t), Math.PI);
      if (!this.bowled && left < 0.9) { this.bowled = true; m.fly(b, 0, POINT); bowler.swing(b.kind === 'spin' ? 'bowlSpin' : 'bowlPace', { at: m.now + left, now: m.now, point: POINT, power: 0.9 }); }
      this.ranAt = m.since;
    } else {
      const since = m.now - (this.ranAt ?? m.now) - RUN_UP;
      bowler.place(side + 1.1 * (1 - Math.exp(-1.6 * Math.max(0, since))), 0, bowlerZ(b.kind, RUN_UP + since), Math.PI);
    }
    bowler.look(spot);

    // The keeper goes to where the ball will pass
    const back = b.keeperZ + 0.5, take = phase === 'flight' && !m.pending ? 1 : 0;
    this.kx = damp(this.kx ?? 0.8, take ? b.hitX * 0.8 : off * 0.9, 5, step);
    keeper.place(this.kx, 0, back + 0.6, 0);
    if (phase === 'flight' && !b.taken && t > b.keeperAt - 0.35 && !b.bowls && !m.pending) { b.taken = true; m.fly(b, b.keeperAt, POINT); keeper.swing('keeperTake', { at: m.since + b.keeperAt, now: m.now, point: POINT }); }
    keeper.look(spot);
    umpire.place(b.from > 0 ? -1 : 1, 0, -12.9, yawTo(b.from > 0 ? 1 : -1, 20));
    umpire.look(spot);

    // The fielders
    const { play } = m;
    men.field.forEach((a, i) => {
      const f = m.fielders[i], fast = Math.hypot(f.vx, f.vz) > 2.2;
      a.place(f.x, 0, f.z, fast ? yawTo(f.vx, f.vz) : yawTo(spot.x - f.x, spot.z - f.z));
      a.look(spot);
      if (phase === 'field') a.mood(fast ? 'run' : 'stand');
    });
    if (phase === 'field' && play.end === 'field' && play.by >= 0) {
      const a = men.field[play.by], into = m.now - m.hitAt;
      if (this.fielded === '' && into > play.at - 0.45) { this.fielded = 'take'; POINT.set(play.x, play.y, play.z); a.swing(play.y > 1.1 && (play.catch || play.dropped) ? 'catchHigh' : play.catch || play.dropped ? 'catchLow' : 'pickUp', { at: m.hitAt + play.at, now: m.now, point: POINT }); }
      if (this.fielded === 'take' && !play.catch && into > play.at + 0.12 && into > play.throwAt - 0.42) { this.fielded = 'throw'; a.swing('throwIn', { at: m.hitAt + play.throwAt, now: m.now }); }
    }
    for (const a of batters) if (a !== this.showing) a.update(step, m.now);
    this.showing = null;
    for (const a of this.others) a.update(step, m.now);

    // A caught or fielded ball is in the hand, until it is thrown
    const inHand = play && play.end === 'field' && play.taken && !play.thrown && (phase === 'field' || phase === 'rest') && !(play.dropped && m.now - m.hitAt < play.throwAt - 0.45);
    this.held = inHand ? damp(this.held, 1, 22, step) : damp(this.held, 0, 14, step);
    if (play && spot.live && this.held > 0.01) {
      (play.by >= 0 ? men.field[play.by] : keeper).tip(TIP);
      spot.x += (TIP.x - spot.x) * this.held; spot.y += (TIP.y - spot.y) * this.held; spot.z += (TIP.z - spot.z) * this.held;
    }
    if (this.state === 'play') this.replay.record(m.now, spot);

    // The ring that asks for the swing: it hangs in front of the bat and closes when the ball flies through it. From there to the bat
    // the ball needs as long as the camera and the screen do
    const left = m.cue.at - m.now;
    if (phase === 'flight' && !m.swung && left < RING) this.effects.bubble(m.cue.x, m.cue.y, m.cue.z, HUE[m.human], limit(1 - left / RING, 0, 1)); else this.effects.bubble(null);
    arena.focus(phase === 'field' ? spot.x * 0.8 : 0, phase === 'field' ? spot.z * 0.8 : 6);
  }

  // Practice: the partner stands beside the player and shows the swing, first slowly, then in time with the ring
  show(a, step, off) {
    const m = this.match, slow = m.phase === 'guard' || m.phase === 'runup';
    this.showing = a;
    this.slowly += step * (slow ? 0.5 : 1);
    a.place(off * 2.6, 0, 7.5, 0);
    a.mood('ready');
    a.arms(null);
    a.look(this.spot);
    if (slow && this.slowly >= this.showAt && !(m.phase === 'runup' && m.now - m.since > 0.5)) { this.showAt = this.slowly + 2.2; a.swing('batDrive', { at: this.slowly + 0.62, now: this.slowly }); }
    a.update(step * (slow ? 0.5 : 1), this.slowly);
  }

  drawBall() {
    const { spot, leather: ball, shade, match: m, effects, state } = this;
    const hand = state !== 'replay' && (m.phase === 'runup' || m.phase === 'guard');
    ball.visible = shade.visible = (spot.live || hand) && state !== 'won' && state !== 'done' && state !== 'change';
    if (!ball.visible) return;
    if (hand) { const a = this.men.bowler; a.tip(TIP); ball.position.copy(TIP); } else ball.position.set(spot.x, spot.y, spot.z);
    const far = ball.position.distanceTo(this.near.position);
    ball.scale.setScalar(hand ? 0.05 : Math.max(0.062, Math.min(0.34, far * 0.0042))); // never too small to follow from the sofa
    ball.rotation.x = -this.t * 14;
    shade.position.set(ball.position.x, 0.03, ball.position.z);
    shade.scale.setScalar(Math.max(0.5, far * 0.03));
    if (spot.live && !hand) effects.trail(0).add(spot.x, spot.y, spot.z);
  }

  rerun(since, dt) {
    const { seconds } = this.replay, before = this.shown || 0, from = Math.max(0, seconds - 7);
    this.shown = since < dt * 1.5 ? from : before + dt * (before > from + 1.6 && before < from + 2.6 ? 0.45 : 1);
    if (this.shown >= seconds) { this.shown = 0; this.hud.replay(false); this.finish(); return; }
    this.replay.show(this.shown, this.spot);
  }

  finish() {
    this.go('done');
    this.takeGuard(); // the replay may have shown the other pair
    this.effects.confetti(false);
    this.effects.trail(0).clear();
    this.hud.show(false);
    this.arena.board(null);
    this.arena.show('match');
    this.onOver(this.result());
  }

  // The end screen. key and score: what is kept as a personal best
  result() {
    const m = this.match, [p, q] = m.innings, two = m.mode === 'versus', won = this.winner === 0, both = (f) => (q ? `${f(p)}, ${f(q)}` : String(f(p))), who = q ? ' P1, P2' : '';
    const hits = p.hits + (q ? q.hits : 0), swings = p.swings + (q ? q.swings : 0), far = Math.max(p.longest, q ? q.longest : 0);
    const short = m.need;
    return {
      title: this.tie ? 'It\'s a tie!' : two ? `Player ${this.winner + 1} wins!` : won ? 'You win!' : short <= 4 ? 'So close!' : 'Good try!',
      text: two ? '' : this.tie ? `Level with the ${this.names[1]}` : won ? `Beat the ${this.names[1]} with ${plural(m.left, 'ball')} left` : `${plural(short, 'run')} short of the ${this.names[1]}`,
      score: { ...this.standing, won: this.winner },
      stats: [
        { label: `Runs${who}`, value: both((s) => s.runs), key: two ? null : 'runs', score: p.runs },
        { label: `Fours and sixes${who}`, value: both((s) => s.fours + s.sixes), key: two ? null : 'boundaries', score: p.fours + p.sixes },
        { label: 'Longest six', value: far ? `${far} m` : '–', key: 'six', score: far },
        { label: 'Swings that hit', value: swings ? `${Math.round((100 * hits) / swings)}%` : '–' },
      ],
    };
  }

  // The camera

  film(since, dt) {
    const m = this.match, e = this.eye, { spot, state, near } = this, { off, phase } = m, cut = this.cut ? 1000 : 0, t = m.now - m.since;
    this.cut = false;
    let fov = 38;
    if (state === 'demo') { // a slow flight round the ground
      const a = this.clock * 0.05 + 0.6, r = 25 + 9 * Math.sin(a * 1.3);
      aim(e, Math.sin(a) * r, 8 + 5 * Math.sin(a * 0.9), Math.cos(a) * r, 0, 2.5, 0, since < dt * 2 ? 1000 : 1.5, dt);
      fov = 46;
    } else if (state === 'intro') { // down from the roof to behind the batter
      const f = smooth((since - 0.3) / (this.options.short ? 1.4 : 3.7)), a = (1 - f) * 1.9, r = 15.6 + (1 - f) * 30;
      aim(e, Math.sin(a) * r + 0.5 * off * f, 2.5 + (1 - f) * 15, Math.cos(a) * r, 0, 1 + (1 - f) * 4, -8 * f, 60, dt);
      fov = 38 + (1 - f) * 14;
    } else if (state === 'replay') { // low, beside the pitch
      aim(e, off * 5.2, 1.4, 12.5, spot.x * 0.5, 1 + spot.y * 0.5, Math.min(4, spot.z * 0.6), since < dt * 2 ? 1000 : 4, dt);
      fov = 46;
    } else if (state === 'won' || state === 'done') {
      const p = this.winner === 0 || m.mode === 'versus' || state === 'done' ? this.batters[0] : this.men.bowler, a = -0.5 + since * 0.12;
      aim(e, p.x + Math.sin(a) * 4, 1.5, p.z - Math.cos(a) * 4.2 * (p === this.men.bowler ? -1 : 1), p.x, 1.3, p.z, since < dt * 2 && state === 'won' ? 1000 : 4, dt);
      fov = 42;
    } else if (phase === 'field' || (phase === 'rest' && m.play)) {
      const into = m.now - m.hitAt, out = phase === 'rest' && m.result.kind === 'out', far = Math.hypot(spot.x, spot.z);
      if (into > 0 && phase === 'field') { // turns round the pitch until the ball flies away from the camera, and rises
        const want = m.now - m.hitAt < 0.12 ? 0 : (this.turnTo * Math.PI) / 180, now = this.angle ?? 0;
        let gap = want - now;
        gap = Math.atan2(Math.sin(gap), Math.cos(gap));
        this.angle = now + gap * (1 - Math.exp(-2.4 * dt));
      }
      const a = this.angle ?? 0, up = smooth(into / 1.6), r = 15.6 + 6.4 * up, high = 2.5 + 6.3 * up, near2 = Math.min(1, far / 14);
      if (out && t > 0.9 && m.result.how === 'caught') { const p = m.play.by >= 0 ? this.men.field[m.play.by] : this.men.keeper; aim(e, p.x * 0.88, 1.6, p.z * 0.88 + 2.5, p.x, 1.9, p.z, this.closed ? 3 : 1000, dt); this.closed = true; fov = 40; } else {
        aim(e, -Math.sin(a) * r + 0.5 * off * (1 - near2), high, Math.cos(a) * r, spot.x * 0.5 * near2, 0.9 + Math.min(18, spot.y) * 0.5, -8 * (1 - near2) + spot.z * 0.5 * near2, into < 0.1 ? 8 : 5.5, dt);
        fov = 38 + 4 * up - Math.min(8, Math.max(0, far - 25) * 0.24);
        this.closed = false;
      }
    } else if (phase === 'rest' && m.result.how === 'bowled') { // bowled: a close look at the stumps, from the side where the batter doesn't stand
      aim(e, off * 2.3, 0.95, 6.9, 0, 0.6, STUMPS, t < dt * 2 ? 1000 : 1, dt);
      fov = 40;
    } else {
      this.angle = 0;
      const lean = phase === 'flight' ? 1 : 0;
      aim(e, 0.5 * off, 2.5, 15.6 - lean * 0.35, m.meet.x * 0.3 * lean, 1, -8, cut || 5, dt);
      fov = 38 - lean * 1.5;
    }
    e.fov = cut || since < dt * 2 ? fov : damp(e.fov, fov, 4, dt);
    lens(near, e, Math.round(e.fov * 20) / 20);
  }

  dispose() {
    const { scene } = this.stage;
    for (const a of [...this.others, ...this.men.pairs.flatMap((p) => (p ? p.list : []))]) { scene.remove(a.root); a.dispose(); }
    scene.remove(this.leather, this.shade);
    for (const m of [this.leather, this.shade]) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.arena.dispose();
    this.effects.dispose();
  }
}
