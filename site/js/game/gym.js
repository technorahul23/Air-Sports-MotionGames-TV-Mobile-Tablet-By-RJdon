// The coached parts of a workout on the court: the plan's clock, the coach, and beside the coach the player's own athlete, who
// moves like a mirror: raise your right hand and the hand on the right of the screen goes up. Counts, praises and helps.
import { Vector3, Mesh, PlaneGeometry, MeshBasicMaterial, CanvasTexture, SRGBColorSpace } from '../../lib/three/three.module.js';
import { Athlete } from './athlete.js';
import { Workout } from './workout.js';
import { Reps, seesKnees } from './reps.js';
import { aim, lens } from './view.js';
import './cricket-moves.js'; // also has the coach's movements

const SIDE = 0.95, NEAR = 1.1;      // metres: how far both stand from the middle, and from the net
const STEP = 0.8, MOST = 0.45;      // how far the player's figure goes for a metre of the player's, and at most
const GLIDE = 14;                   // how quickly it gets there: the camera's pictures come in steps, the figure must not
const NAMES = 6;                    // seconds that the names are over their heads, whenever an exercise begins
const BLIND = 2, GIVE_UP = 8;       // seconds without knees until it says so, and until another exercise comes
const PAUSE = 6, AGAIN = 15;        // seconds between two lines of advice, and before the same one again
const LOST = 'I can\'t see you. Step into view', KNEES = 'Step back until I can see your knees';
const TRY = 'Do two, then the time starts', HOLD = 'Hold it, then the time starts';
const CHEERS = ['', 'Five! Well done', 'Ten! Great', 'Fifteen! Keep going', 'Twenty! Strong', 'Twenty-five! Super', 'Thirty! Amazing'];
const A = new Vector3();

// A name over somebody's head, so that it's clear at once who is who
function label(text, plate, ink) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 256; c.height = 128;
  g.fillStyle = plate;
  g.fillRect(8, 4, 240, 84);
  g.beginPath(); g.moveTo(104, 88); g.lineTo(152, 88); g.lineTo(128, 118); g.fill(); // points down at the head
  g.fillStyle = ink;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = "700 58px Bahnschrift, 'Roboto Condensed', 'sans-serif-condensed', system-ui, sans-serif";
  g.fillText(text, 128, 49);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const m = new Mesh(new PlaneGeometry(0.46, 0.23), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  m.visible = false;
  return m;
}

export class Gym {
  // court: the Court it runs on. plan: { minutes, warm, cool }
  constructor(court, plan) {
    const detail = court.stage.level === 'high' ? 2 : court.stage.rich ? 1.5 : 1, { options } = court, t = options && options.timing;
    this.court = court;
    this.workout = new Workout(plan);
    this.coach = new Athlete({ detail, gear: 'none', kit: 'coach', look: 3, name: 'COACH', number: 1 });
    this.me = new Athlete({ detail, gear: 'none', kit: 'blue', look: 0, name: 'P1', number: 1 }); // always right-handed: the mirror does the rest
    this.names = [label('YOU', '#1477d4', '#ffffff'), label('COACH', '#eef2f6', '#101c2b')];
    this.coach.root.visible = this.me.root.visible = false;
    court.stage.scene.add(this.coach.root, this.me.root, ...this.names);
    this.reps = new Reps();
    this.keys = !!options && (t ? !t.wait && !t.lag : options.lag === 0); // mouse and keys: there is nobody to copy or to look for
    if (this.keys) this.workout.patience = 0;
    this.done = {};       // name -> how many repeats, or seconds
    this.card = { name: '', seconds: 0, count: 0, goal: 0, tip: '', note: '' };
    this.shown = false;
    this.t = 0;           // seconds of training, without the pauses
    this.gone = 0;        // seconds that nobody was seen, and that the knees weren't
    this.blind = this.back = 0; // and that they were seen again
    this.noKnees = false; // the knees stayed out of view once: the next time it doesn't wait that long
    this.line = '';       // what it says now, until when, and when it said each line
    this.until = this.saidAt = -99;
    this.said = {};
    this.lapAt = 0;
    this.named = 0;       // when the names came up
    this.x = 0;           // metres the player's figure stands to the side of its place
  }

  get coaching() { return this.workout.coached; }
  get resting() { return this.coaching && this.workout.part.kind === 'rest'; }

  // The camera side saw a step, a jump, a squat, a lunge or a knee
  moved(player, kind) { if (player === 0 && !this.workout.done && this.coaching && this.reps.moved(kind, this.t)) this.tick(false); }

  // The workout's plan: what comes next, and the strip with the time and the calories
  train(dt) {
    const w = this.workout, c = this.court, { hud, sound, match: m } = c, before = Math.ceil(w.left), was = this.coaching, part = w.update(dt, m.phase !== 'rally');
    const { effort } = c.options, kcal = effort ? Math.round(effort.sum('kcal')) : 0;
    this.t += dt;
    const now = w.part;
    hud.burn({ time: Math.ceil(w.total - w.past), kcal, note: w.i < 0 || this.coaching ? '' : `${now.name} · ${Math.ceil(w.left)} s${now.rounds ? ` · round ${now.round} of ${now.rounds}` : ''}` });
    if (w.done) { hud.coach?.(null); c.winner = 0; c.go('done'); hud.prompt(''); hud.show(false); sound.ui('win'); sound.say('Workout done. Well played!'); c.arena.cheer(1, -1); c.onOver(c.result()); return; }
    if (part) {
      m.tempo = part.tempo;
      c.arena.board(null);
      sound.ui('go');
      sound.music(part.kind === 'play' ? 'match' : 'rest', part.kind === 'play' ? part.tempo - 0.55 : 0.5);
      if (effort) effort.coached = this.coaching;
      if (this.coaching) {
        sound.say(this.t < 1 && !this.keys ? `Copy me, like in a mirror. ${part.say}` : part.say);
        hud.prompt('');
        hud.rally(0);
        c.effects.target(null); c.effects.bubble(null); c.effects.trail(0).clear();
        this.begin(part);
      } else {
        sound.say(part.say);
        hud.coach?.(null);
        this.shown = false;
        hud.call(part.name, { side: null, kind: 'point' });
        hud.prompt(m.phase === 'serve' && m.server.human !== null ? 'Swing to serve' : '');
        if (was) hud.rally(0);
      }
      this.show(this.coaching);
    } else if (this.coaching && w.left <= 3 && Math.ceil(w.left) !== before) sound.ui('count');
  }

  // The match's players make room for the coach and the mirror, and the other way round
  show(on) {
    this.coach.root.visible = this.me.root.visible = on;
    if (!on) for (const n of this.names) n.visible = false;
    for (const a of this.court.athletes) a.root.visible = !on;
  }

  begin(part) {
    this.coach.mood(part.mood);
    this.reps.start(part.kind === 'rest' ? '' : part.mood);
    this.blind = this.back = 0;
    this.line = '';
    this.lapAt = this.named = this.t;
  }

  // Every frame while coaching
  lead(now, dt, puppets) {
    const { coach, me, court: c, workout: w } = this, body = puppets[0], t = c.clock;
    c.spot.live = false;
    if (w.done) { this.bow(dt, t); return; }
    const track = body.whole ? body.whole(now, true) : null;
    if (track && this.keys) this.keys = false; // there is a camera after all
    A.set(c.eye.x, 1.55, c.eye.z);
    coach.place(SIDE, 0, NEAR, Math.PI);
    coach.look(A);
    coach.update(dt, t);
    me.mood(track ? 'stand' : 'idle');
    const side = body.ahead ? body.ahead(now).x : body.x;
    this.x += (Math.max(-MOST, Math.min(MOST, side * STEP)) - this.x) * (1 - Math.exp(-GLIDE * dt));
    me.place(-SIDE + this.x, track ? track.up : 0, NEAR, Math.PI);
    me.look(A);
    me.whole?.(track);
    me.update(dt, t);
    this.name(0, me); this.name(1, coach);
    for (let n = this.reps.next(track, body.x, this.t, dt); n > 0; n--) this.tick(true);
    const { effort } = c.options;
    if (effort && track && this.reps.still < 0.5) effort.keep(0);
    if (!this.keys) this.watch(track, body, dt);
    this.tell();
  }

  name(i, who) {
    const n = this.names[i], left = NAMES - (this.t - this.named);
    n.visible = left > 0;
    if (!n.visible) return;
    n.material.opacity = Math.min(1, left * 2);
    n.position.set(who.x, who.y + 1.98, NEAR);
  }

  // One more. paid: nobody else has counted its calories yet
  tick(paid) {
    const w = this.workout, { part } = w, { how } = this.reps, { sound, options } = this.court, n = ++w.count;
    this.done[part.name] = (this.done[part.name] || 0) + 1;
    if (paid && options.effort && !how.hold && part.mood !== 'coachKnees') options.effort.add(0, 'rep'); // the camera side pays for the knees
    if (n === w.goal) sound.ui('perfect'); else if (!how.hold) sound.ui('move');
    if (n % 5 === 0) this.say(how.hold ? `${n} seconds. Hold it` : CHEERS[n / 5] || `${n}! Keep going`, 1.8);
    else if (n === w.goal) this.say('You made it! Keep going', 1.8);
  }

  // One line of advice at a time, not too often, and never while an exercise begins or ends
  say(text, seconds = 4) {
    const { t, workout: w } = this;
    if (t - this.saidAt < PAUSE || t - (this.said[text] ?? -99) < AGAIN || w.spent + w.wait < 3 || w.left < 4) return;
    this.saidAt = this.said[text] = t;
    this.line = text;
    this.until = t + seconds;
    this.court.sound.say(text);
  }

  // What the player should change
  watch(track, body, dt) {
    const { reps, workout: w, t } = this, { how } = reps, { sound } = this.court;
    if (!track) {
      const before = this.gone;
      this.gone = how ? before + dt : 0; // in a rest they may fetch some water. If they are still away after it, the second begins then
      if (before < 1 && this.gone >= 1) sound.say(LOST);
      return;
    }
    this.gone = 0;
    if (!how) return;
    if (how.knees) {
      const before = this.blind;
      this.back = seesKnees(track, body) ? this.back + dt : 0;
      this.blind = this.back > 0.4 ? 0 : before + (this.back ? 0 : dt); // at the picture's edge they come and go
      if (!this.blind && this.back > 1) this.noKnees = false;
      if (before < BLIND && this.blind >= BLIND && !this.noKnees) sound.say(KNEES);
      if (this.blind > (this.noKnees ? BLIND : BLIND + GIVE_UP) && w.left > 5) {
        this.noKnees = true;
        const part = w.swap();
        this.begin(part);
        sound.ui('go');
        sound.say(`I can't see your knees, so let's do something else. ${part.say}`);
        this.saidAt = t;
        return;
      }
      if (this.blind > 0.5) return; // no other advice until they are back
    }
    if (reps.still > 4) { this.say(w.part.tip); return; }
    if (t - this.lapAt < 1.25 * how.loop) return;
    this.lapAt = t;
    if (reps.lack) this.say(reps.lack);
    reps.lap();
  }

  // The card with the exercise. Only when something on it is new
  tell() {
    const { card: k, workout: w, reps } = this, { part } = w, rest = !reps.how, blind = this.blind >= BLIND;
    const lost = this.gone > 0.2 && !rest;
    const seconds = Math.ceil(w.left), count = rest || blind || (this.keys && !reps.how.event) ? null : w.count, tip = part.tip || '';
    const note = lost ? LOST : blind ? KNEES : this.t < this.until && this.line !== tip ? this.line : w.trying && w.wait > 3 ? (reps.how.hold ? HOLD : TRY) : w.left < 4 && w.next ? `Next: ${w.next.name}` : '';
    if (this.shown && k.name === part.name && k.seconds === seconds && k.count === count && k.note === note) return;
    this.shown = true;
    Object.assign(k, { name: part.name, seconds, count, goal: rest ? null : w.goal, tip, note });
    this.court.hud.coach?.(k);
  }

  // The workout is over: the camera of the end screen goes round the first player of the match. There both of them celebrate
  bow(dt, t) {
    const p = this.court.match.players[0], { coach, me } = this;
    if (!this.bowed) { this.bowed = true; for (const n of this.names) n.visible = false; me.whole?.(null); me.look(null); coach.look(null); me.mood('cheer'); coach.mood('clap'); }
    me.place(p.x, 0, p.z, 0);
    coach.place(p.x + 1.1, 0, p.z + 0.3, 0.25);
    me.update(dt, t);
    coach.update(dt, t);
  }

  // For the end screen: all repeats together, then the exercises with the most to be proud of. most: how many lines at most
  stats(most = 3) {
    const hold = (name) => name === 'Calf stretch', hard = { Squats: 9, Lunges: 9, 'Knee lifts': 2, 'Jumping jacks': 3 }; // a squat is worth more than an arm circle
    const names = Object.keys(this.done).filter((n) => !hold(n)), all = names.reduce((sum, n) => sum + this.done[n], 0);
    if (!all) return [];
    names.sort((a, b) => this.done[b] * (hard[b] || 1) - this.done[a] * (hard[a] || 1));
    return [{ label: 'Exercise repeats', value: String(all) }, ...names.map((n) => ({ label: n, value: String(this.done[n]) }))].slice(0, most);
  }

  // The camera stands still, straight in front, so that the only things that move are the two people. A little to the left, because the
  // card with the exercise is wider than the one with the count
  film(e, camera, dt) {
    const far = 4.8 * Math.max(1, 1.6 / camera.aspect);
    aim(e, -0.12, 1.25, NEAR + far, -0.12, 1.04, NEAR, 3, dt);
    lens(camera, e, 34);
  }

  dispose() {
    this.court.hud.coach?.(null);
    this.court.stage.scene.remove(this.coach.root, this.me.root, ...this.names);
    this.coach.dispose();
    this.me.dispose();
    for (const n of this.names) { n.geometry.dispose(); n.material.map.dispose(); n.material.dispose(); }
  }
}
