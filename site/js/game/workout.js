// A 10, 15 or 20 minute workout: rallies at a changing pace, short strength breaks and rests, with a warm-up and a cool-down
// if wanted. Only the plan and its clock: gym.js shows it, and reps.js counts.
import { EXERCISES } from './reps.js';

const WARM = [
  { name: 'Arm circles', mood: 'coachCircles', tip: 'Big and slow, forward, then back' },
  { name: 'Side-steps', mood: 'coachSteps', tip: 'Light feet, left and right' },
  { name: 'Knee lifts', mood: 'coachKnees', tip: 'Stand tall, knees to hip height' },
  { name: 'Jumping jacks', mood: 'coachJacks', tip: 'Or step side to side instead' },
];
const COOL = [
  { name: 'Reach up', mood: 'coachReach', tip: 'Grow as tall as you can' },
  { name: 'Side bends', mood: 'coachSide', tip: 'Slowly, one side, then the other' },
  { name: 'Open your chest', mood: 'coachChest', tip: 'Arms wide, then hug yourself' },
  { name: 'Calf stretch', mood: 'coachLeg', tip: 'Back heel on the floor' },
  { name: 'Breathe', mood: 'coachBreathe', tip: 'In as the arms rise, out as they fall' },
];
const STRENGTH = [
  { name: 'Squats', mood: 'coachSquats', tip: 'Sit back, chest up' },
  { name: 'Knee lifts', mood: 'coachKnees', tip: 'Quick feet, knees high' },
  { name: 'Lunges', mood: 'coachLunges', tip: 'One long step, then change legs' },
  { name: 'Body twists', mood: 'coachTwists', tip: 'Arms wide, turn from the waist' },
  { name: 'Jumping jacks', mood: 'coachJacks', tip: 'Or step side to side instead' },
];
// What to do instead while the knees can't be seen, for each kind of part
const EASY = {
  warm: { name: 'Body twists', mood: 'coachTwists', tip: 'Arms wide, turn from the waist' },
  move: { name: 'Jumping jacks', mood: 'coachJacks', tip: 'Or step side to side instead' },
  cool: { name: 'Arm circles', mood: 'coachCircles', tip: 'Big and slow, forward, then back' },
};
const PATIENCE = 8; // seconds. The time of an exercise starts after two repeats, or after this long

// One round. tempo: how fast the shuttle flies
const ROUND = [
  { kind: 'play', name: 'Easy pace', say: 'Easy pace. Find your rhythm.', seconds: 70, tempo: 0.92 },
  { kind: 'play', name: 'Faster!', say: 'Faster now!', seconds: 50, tempo: 1.1 },
  { kind: 'play', name: 'Full speed!', say: 'Full speed! Give it everything!', seconds: 30, tempo: 1.22 },
  { kind: 'move', seconds: 30 },
  { kind: 'rest', name: 'Rest', say: 'Rest. Drink some water.', tip: 'Drink some water. Walk around a little', mood: 'coachBreathe', seconds: 30 },
];

export function plan({ minutes = 15, warm = true, cool = true }) {
  const list = [], part = (moves, kind, seconds) => moves.map((m) => ({ kind, say: `${m.name}. ${m.tip}.`, seconds: seconds / moves.length, tempo: 1, ...m }));
  const before = warm ? 120 : 0, after = cool ? 120 : 0, main = minutes * 60 - before - after, round = ROUND.reduce((a, b) => a + b.seconds, 0);
  const rounds = Math.max(1, Math.round(main / round)), fit = main / (rounds * round);
  if (warm) list.push(...part(WARM, 'warm', before));
  for (let i = 0; i < rounds; i++) {
    for (const b of ROUND) {
      const m = b.kind === 'move' ? STRENGTH[i % STRENGTH.length] : null;
      if (b.kind === 'rest' && i === rounds - 1) { list[list.length - 1].seconds += b.seconds * fit; continue; } // no rest right before the end
      list.push({ tempo: 1, ...b, ...(m && { ...m, say: `${m.name}! ${m.tip}.` }), seconds: b.seconds * fit, round: i + 1, rounds });
    }
  }
  if (cool) list.push(...part(COOL, 'cool', after));
  return list;
}

export class Workout {
  constructor(options) {
    this.list = plan(options);
    this.total = this.list.reduce((a, b) => a + b.seconds, 0);
    this.past = 0;   // seconds of the whole workout
    this.i = -1;
    this.spent = 0;  // seconds of this part
    this.count = 0;  // repeats in this part
    this.wait = 0;   // seconds that its time hasn't started yet
    this.patience = PATIENCE;
    this.done = false;
  }

  get part() { return this.list[Math.max(0, this.i)]; }
  get coached() { return this.i >= 0 && this.part.kind !== 'play'; }
  get left() { return Math.max(0, this.part.seconds - this.spent); }
  get next() { return this.list[this.i + 1] || null; }
  // The first two repeats are for trying: the time of this exercise hasn't started
  get trying() { return this.coached && !this.done && this.part.kind !== 'rest' && this.count < 2 && this.wait < this.patience; }
  // How many repeats make a good result: four out of five of the coach's
  get goal() { const p = this.part, how = p.kind !== 'rest' && EXERCISES[p.mood]; return how ? Math.max(1, Math.round((0.8 * (p.time ?? p.seconds) * how.each) / how.loop)) : 0; }

  // free: no rally is running, so the next part may begin. Gives the part that has just begun, or null.
  update(dt, free) {
    if (this.done) return null;
    if (this.trying) { this.wait += dt; return null; }
    if (this.i < 0 || this.spent < this.part.seconds) this.past = Math.min(this.total, this.past + dt); // the clock waits while a rally is finished
    this.spent += dt;
    if (this.i >= 0 && this.spent < this.part.seconds) return null;
    const next = this.list[this.i + 1];
    if (this.i >= 0 && this.part.kind === 'play' && (!next || next.kind !== 'play') && !free) return null; // finish the rally first
    if (!next) { this.done = true; return null; }
    this.i++;
    this.spent = this.count = this.wait = 0;
    return next;
  }

  // Another exercise for the rest of this part's time, one that the camera can follow without seeing the knees
  swap() {
    const easy = EASY[this.part.kind] || EASY.move;
    this.list[this.i] = { ...this.part, ...easy, say: `${easy.name}. ${easy.tip}.`, time: this.left }; // time: its goal counts from here, not for the whole part
    this.count = 0;
    return this.part;
  }
}
