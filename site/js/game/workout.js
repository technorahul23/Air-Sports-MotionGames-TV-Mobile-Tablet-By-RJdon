// A 10, 15 or 20 minute workout: rallies at a changing pace, short strength breaks and rests, with a warm-up and a cool-down
// if wanted. Only the plan and its clock; court.js shows it.

const WARM = [
  { name: 'Arm circles', mood: 'coachCircles', tip: 'Big and slow, forward, then back' },
  { name: 'Side-steps', mood: 'coachSteps', event: 'step', tip: 'Light feet, left and right' },
  { name: 'Knee lifts', mood: 'coachKnees', event: 'knee', tip: 'Stand tall, knees to hip height' },
  { name: 'Jumping jacks', mood: 'coachJacks', event: 'jump', tip: 'Or step side to side instead' },
];
const COOL = [
  { name: 'Reach up', mood: 'coachReach', tip: 'Grow as tall as you can' },
  { name: 'Side bends', mood: 'coachSide', tip: 'Slowly, one side, then the other' },
  { name: 'Open your chest', mood: 'coachChest', tip: 'Arms wide, then hug yourself' },
  { name: 'Calf stretch', mood: 'coachLeg', tip: 'Back heel on the floor' },
  { name: 'Breathe', mood: 'coachBreathe', tip: 'In as the arms rise, out as they fall' },
];
const STRENGTH = [
  { name: 'Squats', mood: 'coachSquats', event: 'squat', tip: 'Sit back, chest up' },
  { name: 'Knee lifts', mood: 'coachKnees', event: 'knee', tip: 'Quick feet, knees high' },
  { name: 'Lunges', mood: 'coachLunges', event: 'lunge', tip: 'One long step, then change legs' },
  { name: 'Body twists', mood: 'coachTwists', tip: 'Turn from the waist' },
  { name: 'Jumping jacks', mood: 'coachJacks', event: 'jump', tip: 'Or step side to side instead' },
];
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
    this.count = 0;  // squats, lunges and so on in this part
    this.done = false;
  }

  get part() { return this.list[Math.max(0, this.i)]; }
  get coached() { return this.i >= 0 && this.part.kind !== 'play'; }
  get left() { return Math.max(0, this.part.seconds - this.spent); }

  // free: no rally is running, so the next part may begin. Gives the part that has just begun, or null.
  update(dt, free) {
    if (this.done) return null;
    if (this.i < 0 || this.spent < this.part.seconds) this.past = Math.min(this.total, this.past + dt); // the clock waits while a rally is finished
    this.spent += dt;
    if (this.i >= 0 && this.spent < this.part.seconds) return null;
    const next = this.list[this.i + 1];
    if (this.i >= 0 && this.part.kind === 'play' && (!next || next.kind !== 'play') && !free) return null; // finish the rally first
    if (!next) { this.done = true; return null; }
    this.i++;
    this.spent = 0;
    this.count = 0;
    return next;
  }

  // A squat, a lunge, a knee. true when it counts here
  moved(kind) { if (this.coached && this.part.event === kind) { this.count++; return true; } return false; }
}
