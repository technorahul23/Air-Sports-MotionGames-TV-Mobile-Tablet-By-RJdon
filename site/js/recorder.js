// Saves body points, never video, so real swings can be replayed later with "node tests/replay.mjs file.json".
const LIMIT = 12 * 60 * 1000; // the shot test takes 5 to 7 minutes, or longer for someone who takes their time
const short = (n) => Math.round(n * 10000) / 10000;

export class Recorder {
  constructor(about, name) { this.name = name; this.closed = false; this.data = { app: 'Air Sports TV', about, frames: [], marks: [] }; this.t0 = null; }

  // Each frame is [milliseconds, aspect, [x, y, z, visibility] x 33 for each person]
  // Returns false once it's full or closed. It is then kept until someone presses save, because browsers may block a download nobody asked for.
  add(t, poses, aspect) {
    if (this.closed) return false;
    this.t0 ??= t;
    if (t - this.t0 > LIMIT) { this.closed = true; return false; }
    this.data.frames.push([Math.round((t - this.t0) * 10) / 10, short(aspect), ...poses.map((p) => p.flatMap((q) => [short(q.x), short(q.y), short(q.z), Math.round(q.visibility * 100) / 100]))]);
    return true;
  }

  mark(t, kind, detail) { if (!this.closed) this.data.marks.push({ t: Math.round(t - (this.t0 ?? t)), kind, ...detail }); }

  save() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(this.data)], { type: 'application/json' }));
    link.download = `${this.name}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return link.download;
  }
}
