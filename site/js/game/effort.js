// How much the players move: active time, swings, side-steps, jumps, and a rough number of calories.
// The numbers add up to about 6 kcal a minute in a normal match for someone of 65 kg, as in the tables for friendly badminton.
const COST = { swing: 0.07, step: 0.07, jump: 0.2, squat: 0.35, lunge: 0.35, knee: 0.1 }; // kcal each
const PLAY = 3.4 / 60, RUN = 6 / 60; // kcal a second, just playing, and more when running on the spot
const IDLE = 8; // seconds without moving before the time stops counting as active

export class Effort {
  constructor(count) {
    this.people = Array.from({ length: count }, () => ({ swing: 0, step: 0, jump: 0, squat: 0, lunge: 0, knee: 0, kcal: 0, active: 0, still: IDLE }));
    this.seconds = 0;
  }

  // kind: 'swing' 'step' 'jump' 'squat' 'lunge' 'knee'
  add(player, kind) {
    const p = this.people[player];
    if (!p || !(kind in COST)) return;
    p[kind]++;
    p.kcal += COST[kind];
    p.still = 0;
  }

  // Every frame while playing. puppets: the players' bodies. turn: who is playing when they take turns, or -1 when everyone is
  tick(dt, puppets, turn = -1) {
    this.seconds += dt;
    for (let i = 0; i < this.people.length; i++) {
      if (turn >= 0 && i !== turn) continue;
      const p = this.people[i], { run } = puppets[turn < 0 ? i : 0];
      p.still = run > 0.3 ? 0 : p.still + dt;
      if (p.still > IDLE) continue;
      p.active += dt;
      p.kcal += dt * (PLAY + RUN * run);
    }
  }

  sum(key) { let n = 0; for (const p of this.people) n += p[key]; return n; }
}
