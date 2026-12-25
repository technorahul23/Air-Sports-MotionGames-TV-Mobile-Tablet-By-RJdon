// Where the players' movements come from: a phone or tablet over the link, this device's own camera, or mouse and keys.
// All three speak the same way: on('pose' 'start' 'shot' 'move' 'view' 'cue' 'state' 'press'), ask(), send().
import { Emitter, TvLink } from '../net.js';

// The camera is on another device. ask() tells it how many players there are, their hands, and what to do next.
export class LinkFeed extends TvLink {
  constructor() { super(); this.kind = 'link'; }
  ask(wish) { this.wish = { ...this.wish, ...wish, again: false, test: undefined }; this.send({ t: 'ask', ...wish }); }
  // A phone that connects again is told what the game wants
  message(m, conn) { super.message(m, conn); if (m.t === 'hello' && this.wish) this.send({ t: 'ask', ...this.wish }); }
}

// The camera is on this device. eyes.js does the seeing, in the background where the browser allows it.
export class CameraFeed extends Emitter {
  constructor(video) { super(); Object.assign(this, { kind: 'camera', state: 'starting', video, eyes: null, phonePerf: null, lags: [] }); }

  async start() {
    const { Eyes } = await import('../eyes.js');
    const eyes = new Eyes(this.video, { apart: true });
    this.eyes = eyes;
    for (const name of ['start', 'shot', 'move', 'view', 'trouble']) eyes.on(name, (e) => this.emit(name, e));
    eyes.on('frame', (f) => this.emit('pose', f.players, f.arrived, f.bodies));
    eyes.on('cue', (kind, words) => this.emit('cue', { kind, words }));
    eyes.on('perf', (p) => { this.phonePerf = p; });
    eyes.load();
    return this.open();
  }

  async open() {
    const ok = await this.eyes.openCamera();
    this.state = ok ? 'connected' : 'failed';
    this.emit('state', this.state);
    return ok;
  }

  close() { this.handlers = {}; if (this.eyes) this.eyes.close(); }
  ask(wish) { if (this.eyes) this.eyes.obey(wish); }
  save() { this.eyes.saveRecording(); }
  drawn(at) { this.lags.push(performance.now() - at); if (this.lags.length > 60) this.lags.shift(); }
  get stats() { const s = [...this.lags].sort((a, b) => a - b); return { ping: 0, path: 'this device', lag: Math.round(s[s.length >> 1] || 0) }; }
}

// No camera. Player 1: press the mouse and flick it down (smash), up (clear) or sideways (drive), or just click (drop); the
// pointer moves the player. Player 2: arrow keys move, Space swings: with Up a clear, with Down a drop, with a side arrow a drive.
export class KeysFeed extends Emitter {
  constructor(canvas) {
    super();
    Object.assign(this, { kind: 'keys', state: 'connected', stats: { ping: 0, path: 'mouse and keys', lag: 0 }, x: [0, 0], run: [0, 0], down: null, keys: {} });
    const at = () => performance.now(), side = (n) => Math.max(-1, Math.min(1, n));
    let id = 0;
    const lift = { clear: 0.8, smash: 0.3, drive: 0, drop: -0.5 }; // for cricket: how steeply the ball goes up
    const swing = (player, type, power, dir) => { const t = at(); this.emit('start', { player, id: ++id, at: t }); setTimeout(() => this.emit('shot', { player, id, type, power, dir, lift: lift[type], at: t }), type === 'drop' ? 60 : 30); };
    canvas.addEventListener('pointermove', (e) => { this.x[0] = side(e.clientX / innerWidth * 2.4 - 1.2); });
    canvas.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY, t: at() }; });
    addEventListener('pointerup', (e) => {
      if (!this.down) return;
      const dx = (e.clientX - this.down.x) / innerHeight, dy = (e.clientY - this.down.y) / innerHeight, far = Math.hypot(dx, dy), power = Math.min(1, 0.3 + far * 2);
      this.down = null;
      if (far < 0.03) swing(0, 'drop', 0.3, 0);
      else if (Math.abs(dx) > Math.abs(dy)) swing(0, 'drive', power, Math.sign(dx));
      else swing(0, dy > 0 ? 'smash' : 'clear', power, side(dx * 6));
    });
    addEventListener('keydown', (e) => {
      if (e.key === ' ' && !e.repeat) { const k = this.keys; swing(1, k.ArrowUp ? 'clear' : k.ArrowDown ? 'drop' : k.ArrowLeft || k.ArrowRight ? 'drive' : 'smash', 0.7, k.ArrowLeft ? -1 : k.ArrowRight ? 1 : 0); }
      this.keys[e.key] = true;
    });
    addEventListener('keyup', (e) => { this.keys[e.key] = false; });
  }
  start() { this.emit('state', 'connected'); }
  close() { this.handlers = {}; }
  step(dt) {
    this.run[0] = this.run[1] = (this.down && performance.now() - this.down.t > 250) || this.keys.ArrowUp ? 0.85 : 0; // cricket: hold the mouse button or the Up key to run
    this.x[1] = Math.max(-1, Math.min(1, this.x[1] + ((this.keys.ArrowRight ? 1 : 0) - (this.keys.ArrowLeft ? 1 : 0)) * dt * 1.8));
  }
  ask() {}
  send() {}
  drawn() {}
}
