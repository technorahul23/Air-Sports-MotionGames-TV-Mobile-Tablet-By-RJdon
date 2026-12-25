// The speed test's settings and rules. No browser code here, so it can be tested on its own.
export const PASS_FPS = 50;

// Tried in order. The first one that reaches PASS_FPS wins.
export const CONFIGS = [
  { id: '720', name: '720p', w: 1280, h: 720, smooth: true, lite: false },
  { id: '720-plain', name: '720p, no edge smoothing', w: 1280, h: 720, smooth: false, lite: false },
  { id: '540', name: '540p, lighter scene', w: 960, h: 540, smooth: false, lite: true },
];

export const passed = (run) => Math.round(run.fps) >= PASS_FPS;

// Turns the results into the choice from the table in GAME_PROMPT.md.
export function decide(webgl2, runs) {
  if (!webgl2) {
    return { mode: 'laptop', title: 'Use Laptop mode', text: 'This browser has no WebGL 2. Try TV Bro first. If it says the same, use a laptop on HDMI.' };
  }
  if (!runs.length) {
    return { mode: 'crashed', title: 'The 3D test crashed', text: 'Close other apps and run it again. If it crashes again, use Laptop mode.' };
  }
  const win = runs.find(passed);
  if (!win) {
    return { mode: 'laptop', title: 'Use Laptop mode', text: 'This screen is too slow for the game. No laptop? Use Cast mode.' };
  }
  const dips = win.slowest < 45 ? ` It dipped to ${win.slowest} for a second, so run it again to be sure.` : '';
  return win.lite
    ? { mode: 'tv540', title: 'TV mode works at 540p', text: 'With a lighter scene.' + dips }
    : { mode: 'tv720', title: 'TV mode works at 720p', text: 'This screen is fast enough for the game.' + dips };
}

// Counts frames in one-second buckets. Times are in milliseconds.
export class FrameMeter {
  constructor() { this.start = -1; this.last = 0; this.frames = 0; this.bucket = 0; this.count = 0; this.slowest = Infinity; this.latest = 0; }
  add(t) {
    if (this.start < 0) { this.start = this.last = t; return; }
    const b = Math.floor((t - this.start) / 1000);
    if (b > this.bucket) {
      this.latest = this.count;
      this.slowest = Math.min(this.slowest, b > this.bucket + 1 ? 0 : this.count);
      this.bucket = b;
      this.count = 0;
    }
    this.count++;
    this.frames++;
    this.last = t;
  }
  get fps() { return this.last > this.start ? (this.frames * 1000) / (this.last - this.start) : 0; }
}

export function median(list) {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1];
}
