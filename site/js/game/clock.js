// A match's own time, for both sports. It stops at contact and slows at big moments, so a swing's real time has to be looked up.
export class Clock {
  constructor() { this.real = new Float64Array(256); this.own = new Float64Array(256); this.i = 0; this.now = 0; }
  tick(real, rate) {
    const last = this.real[this.i];
    if (last) this.now += Math.min(0.1, Math.max(0, real - last)) * rate;
    this.i = (this.i + 1) & 255;
    this.real[this.i] = real;
    this.own[this.i] = this.now;
  }
  at(real) {
    for (let k = 0; k < 255; k++) {
      const b = (this.i - k) & 255, a = (b - 1) & 255;
      if (!this.real[a]) return this.own[b];
      if (this.real[a] > real) continue;
      const f = (real - this.real[a]) / (this.real[b] - this.real[a] || 1);
      return this.own[a] + (this.own[b] - this.own[a]) * Math.min(f, 1) + Math.max(0, real - this.real[b]);
    }
    return this.own[(this.i + 1) & 255];
  }
}
