// The guided test. For each shot: watch an example, try it, then ten on the beeps. Last comes a spell of everyday movement that must trigger nothing.
// Every shot starts with the hand in a ring. The beep waits until the hand rests there, so bringing the arm back is never taken for the answer.
import { pathOf } from './lesson.js';

// near: how far from the middle of the ring the hand may be, in torsos. From anywhere in it the swing must be read right:
// a clear that starts higher looks like a drive, and a drop that starts lower is too short to see.
export const STAGES = [
  { type: 'smash', title: 'Smash', like: 'Like throwing a ball hard at the floor', place: 'Hand up by your ear', how: 'Swing down hard', near: 0.3 },
  { type: 'clear', title: 'High clear', like: 'Like throwing a ball up high, underarm', place: 'Hand down by your thigh', how: 'Swing up over your head', near: 0.25 },
  { type: 'drive', title: 'Drive', like: 'Like swatting a fly off a wall, sideways', place: 'Hand out to the side', how: 'Swing flat across your chest', near: 0.35 },
  { type: 'drop', title: 'Drop', like: 'Like patting a shelf level with your ribs, and leaving your hand there', place: 'Hand by your shoulder', how: 'Tap quickly down to your ribs, then stop', near: 0.2 },
  { type: null, title: 'No swings', like: '', place: '', how: 'Stand, walk about, scratch your head' },
];
for (const s of STAGES) s.hint = s.place ? `${s.place}. ${s.how}` : s.how;
const NAMES = { smash: 'smash', clear: 'high clear', drive: 'drive', drop: 'drop' };
// What to change, by the shot that was asked for and the one that was read
const TIPS = {
  smash: { clear: 'Start high. Keep your hand by your ear', drive: 'Start higher, above your shoulder. Swing down', drop: 'Swing harder', missed: 'Swing faster' },
  clear: { smash: 'Start low, by your thigh', drive: 'Start lower, by your thigh. Go straight up', drop: 'Swing up, and harder', missed: 'Swing up faster' },
  drive: { smash: 'Start at chest height, not above', clear: 'Keep your hand at chest height', drop: 'Swing harder, right across', missed: 'Swing faster, right across' },
  drop: { smash: 'Much smaller and softer', clear: 'Go down, not up. Start at your shoulder', drive: 'Softer, and down, not sideways', missed: 'Tap quickly down to your ribs, then hold still' },
};
export const TRIES = 10;
const WATCH = 11500, TRY = 25000, NUDGE = 6000, LEARNED = 2, PRAISE = 1200; // practice ends after two right ones, or when the time is up
const READY = 5000, WINDOW = 2200, LATE = 250, SHOWN = 600, REST = 700, QUIET = 15000;
const STEADY = 500, UNEVEN = 1000; // the hand rests in the ring this long before a beep, and up to a second more, so the beep can't be guessed
const REMIND = 2500, PATIENCE = 8000; // no hand in the ring: say where it goes, and in the end beep anyway
const SETTLED = 250, FRESH = 1000, BACK = 3000; // a practice swing counts if the hand rested in the ring shortly before. Others soon after are the arm coming back
const AWAY = 1500; // paused for this long: the page was hidden, the phone was locked, or the player walked away
export const EARLY = 150; // a swing this long before its beep still counts

export class ShotTest {
  constructor(t, rnd = Math.random) {
    this.rnd = rnd;
    this.stage = 0;
    this.results = STAGES.map(() => []);
    this.extra = STAGES.map(() => 0);
    this.early = null;
    this.goAt = Infinity;
    this.last = t;
    this.show(t);
  }

  // A new shot begins with its example. The last part has none.
  show(t) {
    this.trial = [];
    this.from = t; // tells the screens to start the example from the beginning
    this.quiet = '';
    this.placed = false;
    this.since = Infinity; // in the ring since then
    this.rested = -Infinity; // last time the hand rested in the ring
    this.phase = STAGES[this.stage].type ? 'watch' : 'ready';
    this.until = t + (this.phase === 'watch' ? WATCH : READY);
  }

  get learned() { return this.trial.filter((g) => g === STAGES[this.stage].type).length >= LEARNED; }

  // Call often, with the playing hand's place: [x, y] in torsos from the middle of the shoulders, x outwards, or null when it isn't seen.
  // Not calling it for a while pauses the test: the page was hidden, or the player is out of view.
  // Returns 'stage', 'try', 'nudge', 'ready', 'place', 'go', 'back' or 'done' when something new begins.
  tick(t, hand) {
    const away = t - this.last;
    this.last = t;
    if (this.phase === 'done') return null;
    this.look(t, hand, away > AWAY);
    if (away > AWAY) { // start this part again, but keep what was scored. The try that was cut short is asked for again.
      this.early = null;
      if (this.phase === 'watch' || this.phase === 'try') { this.show(t); return 'stage'; }
      if (STAGES[this.stage].type ? this.results[this.stage].length >= TRIES : this.phase === 'rest') { this.phase = 'rest'; this.until = t + REST; return null; } // this part was finished
      this.phase = 'ready';
      this.until = t + READY;
      return 'back';
    }
    const { type } = STAGES[this.stage], got = this.results[this.stage];
    if (this.phase === 'try' && this.learned) this.until = Math.min(this.until, t + PRAISE);
    if (this.phase === 'go' && type && got.length === this.tries) this.until = Math.min(this.until, t + SHOWN); // answered: no need to wait
    if (this.phase === 'place') {
      const waited = t - this.asked;
      if (t - Math.max(this.since, this.asked) >= this.need || waited >= PATIENCE) return this.beep(t);
      if (this.placed || this.reminded || waited < REMIND) return null;
      this.reminded = true;
      return 'place';
    }
    if (t < this.until) {
      if (this.phase !== 'try' || this.learned || t - this.heard < NUDGE) return null;
      this.quiet = this.rested > this.heard ? 'missed' : 'unplaced'; // nothing for a while: say how to be seen, or where to start
      this.heard = t;
      return 'nudge';
    }
    if (this.phase === 'watch') { this.phase = 'try'; this.until = t + TRY; this.heard = t; return 'try'; }
    if (this.phase === 'try') { this.phase = 'ready'; this.until = t + READY; return 'ready'; }
    if (this.phase === 'go') {
      if (type && got.length < this.tries) got.push('missed');
      this.phase = 'rest';
      this.until = t + REST;
      return null;
    }
    if (type && got.length < TRIES) {
      this.phase = 'place';
      this.asked = t;
      this.need = STEADY + UNEVEN * this.rnd();
      this.reminded = false;
      return null;
    }
    if (this.phase === 'ready') return this.beep(t); // the last part
    this.dropEarly();
    if (++this.stage === STAGES.length) { this.phase = 'done'; return 'done'; }
    this.show(t);
    return 'stage';
  }

  // Is the hand in the ring? Shaky tracking at the edge mustn't make it flicker.
  look(t, hand, fresh) {
    const { type, near } = STAGES[this.stage], start = type && pathOf(type)[0];
    this.placed = !!hand && !!type && Math.hypot(hand[0] - start[0], hand[1] - start[1]) < near * (this.placed ? 1.2 : 1);
    this.since = !this.placed ? Infinity : fresh ? t : Math.min(this.since, t);
    if (t - this.since >= SETTLED) this.rested = t;
  }

  beep(t) {
    const { type } = STAGES[this.stage], got = this.results[this.stage];
    this.phase = 'go';
    this.goAt = t;
    this.tries = got.length + 1;
    this.until = t + (type ? WINDOW + LATE : QUIET);
    if (type && this.early && this.early.at >= t - EARLY) { got.push(this.early.type); this.early = null; }
    this.dropEarly();
    return 'go';
  }

  // at is when the player hit, so a message that arrives a little late still counts for the right beep.
  // Returns true when there is something to tell the player about a practice swing.
  shot(type, at) {
    if (this.phase === 'done' || this.phase === 'watch') return false;
    if (this.phase === 'try') {
      const started = at - this.rested < FRESH;
      if (this.learned || (!started && at - this.heard < BACK)) return false;
      this.heard = Math.max(this.heard, at);
      this.quiet = started ? '' : 'unplaced';
      if (started) this.trial.push(type);
      this.rested = -Infinity; // the next one has to start there again
      return true;
    }
    if (this.phase !== 'go') { this.dropEarly(); this.early = { type, at, rest: this.phase !== 'ready' }; return false; } // perhaps just before the beep
    const got = this.results[this.stage];
    if (!STAGES[this.stage].type) got.push(type);
    else if (got.length < this.tries && at >= this.goAt - EARLY && at <= this.goAt + WINDOW) got.push(type); // only the first swing after each beep counts
    else this.extra[this.stage]++;
    return false;
  }

  // A swing between beeps that wasn't early for the next one is an extra. While getting ready, people just move about.
  dropEarly() { if (this.early && this.early.rest) this.extra[this.stage]++; this.early = null; }

  get view() {
    const s = STAGES[Math.min(this.stage, STAGES.length - 1)];
    const trying = this.phase === 'try';
    const got = trying ? this.trial : this.results[Math.min(this.stage, STAGES.length - 1)];
    const last = (trying && this.quiet) || got[got.length - 1] || '', right = last === s.type, start = s.type && pathOf(s.type)[0];
    return {
      type: s.type, title: s.title, like: s.like, hint: s.hint, phase: this.phase, from: this.from,
      ring: start && ['try', 'ready', 'place', 'rest'].includes(this.phase) ? { x: start[0], y: start[1], r: s.near, in: this.placed } : null,
      tries: !s.type ? 0 : trying ? LEARNED : TRIES,
      marks: trying ? got.filter((g) => g === s.type).map(() => true) : got.map((g) => g === s.type),
      last, wait: this.phase === 'go' && got.length < this.tries,
      right, more: trying && right && !this.learned, read: NAMES[last] || '', tip: !s.type || !last || right ? '' : last === 'unplaced' ? s.place : TIPS[s.type][last],
    };
  }

  get summary() {
    return STAGES.map((s, i) => {
      const got = this.results[i];
      const wrong = {};
      for (const g of got) if (g !== s.type) wrong[g] = (wrong[g] || 0) + 1;
      const notes = Object.entries(wrong).map(([k, n]) => (k === 'missed' ? `${n} missed` : `${n} read as ${k}`));
      if (this.extra[i]) notes.push(`${this.extra[i]} other swing${this.extra[i] > 1 ? 's' : ''} between beeps`);
      const detail = notes.join(', ');
      const good = s.type ? got.filter((g) => g === s.type).length : 0;
      return { title: s.title, score: s.type ? `${good}/${TRIES}` : `${got.length} false`, ok: s.type ? good >= 9 : got.length === 0, detail };
    });
  }
}
