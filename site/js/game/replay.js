// Remembers how a rally looked, 30 times a second, and plays the best one again from another camera.
import { POSE } from './athlete.js';

const RATE = 30, LONGEST = 12; // only the last 12 seconds of a long rally

export class Replay {
  constructor(athletes) {
    this.athletes = athletes;
    this.size = 4 + athletes.length * POSE;          // the shuttle's place and whether it flies, then every athlete
    this.length = RATE * LONGEST;
    this.tapes = [0, 1].map(() => ({ data: new Float32Array(this.size * this.length), n: 0, worth: 0 }));
    this.take = this.tapes[0];                        // being recorded
    this.best = null;
  }

  begin() { this.take = this.tapes.find((t) => t !== this.best); this.take.n = 0; this.next = 0; }

  record(time, shuttle) {
    if (time < this.next) return;
    this.next = Math.max(this.next + 1 / RATE, time);
    const { data } = this.take, o = (this.take.n++ % this.length) * this.size;
    data[o] = shuttle.x; data[o + 1] = shuttle.y; data[o + 2] = shuttle.z; data[o + 3] = shuttle.live ? 1 : 0;
    for (let i = 0; i < this.athletes.length; i++) this.athletes[i].save(data, o + 4 + i * POSE);
  }

  // Keep this rally if it was worth more than the best so far
  end(worth) { if (this.take.n > RATE && (!this.best || worth > this.best.worth)) { this.best = this.take; this.best.worth = worth; this.best.who = [...this.athletes]; } }

  get seconds() { return this.best ? Math.min(this.best.n, this.length) / RATE - 0.1 : 0; }

  // Shows the best rally at this many seconds from its start. shuttle gets its place.
  show(time, shuttle) {
    const { data, n } = this.best, first = Math.max(0, n - this.length), at = Math.min(time * RATE, Math.min(n, this.length) - 1.001);
    const k = Math.floor(at), f = at - k, a = ((first + k) % this.length) * this.size, b = ((first + k + 1) % this.length) * this.size;
    shuttle.live = data[a + 3] > 0;
    const g = shuttle.live && data[b + 3] > 0 ? f : 0;
    shuttle.x = data[a] + (data[b] - data[a]) * g; shuttle.y = data[a + 1] + (data[b + 1] - data[a + 1]) * g; shuttle.z = data[a + 2] + (data[b + 2] - data[a + 2]) * g;
    for (let i = 0; i < this.athletes.length; i++) this.best.who[i].load(data, a + 4 + i * POSE, data, b + 4 + i * POSE, f);
  }
}
