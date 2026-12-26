// The camera itself: which picture to ask for, and "Sharp camera", a setting that is off by default.
// A phone keeps the 640 x 480 picture that works well there. A computer is asked for its wide picture: most webcams are 16:9, and 640 x 480 would cut off the sides.

export const isComputer = () => !matchMedia('(pointer: coarse)').matches;

// What to ask for, best first. resizeMode 'none': otherwise the browser may cut the wide picture out of a narrow one.
export function wishes(facing, wide) {
  const plain = { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
  if (!wide) return [plain];
  const exact = (width, height) => ({ width: { exact: width }, height: { exact: height }, resizeMode: { exact: 'none' }, frameRate: { min: 24, ideal: 30 } });
  return [exact(640, 360), exact(1280, 720), plain];
}

// Opens the camera with the first wish it can fulfil. ask: getUserMedia
export async function openPicture(ask, facing, wide) {
  const list = wishes(facing, wide);
  for (let i = 0; ; i++) {
    try { return await ask({ audio: false, video: list[i] }); } catch (e) {
      if (i === list.length - 1 || ['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(e.name)) throw e;
    }
  }
}

// Sharp camera. In room light a webcam holds each picture open for long, so a quick hand is a smear and fewer pictures come. This sets a short, fixed
// time by hand, and goes back to automatic when the camera refuses or the picture gets too dark. Webcams keep such settings after the browser closes,
// so the old ones are always given back: when the camera closes, when the page goes away, and, after a crash, at the next start.
const TIMES = [77, 155, 310]; // 1/128, 1/64 and 1/32 of a second. Browsers count in 0.0001 s
const LIGHT = 55, PACE = 27, BRIGHT = 150; // how light the player must be (0 to 255), pictures a second, and enough light for the shortest time
const MARK = 'camera before';

// The next thing to try. now: { time, gain }, gain 0 or 0.5 of what the camera can add. seen: { manual, light, fps } with that setting
export function next(now, seen) {
  if (!seen.manual) return { stop: 'refused' };
  if (seen.light >= LIGHT) return seen.fps >= PACE ? { stop: 'sharp' } : { stop: 'slow' }; // light enough, so a long exposure isn't what slows it
  if (!now.gain) return { time: now.time, gain: 0.5 };
  const longer = TIMES[TIMES.indexOf(now.time) + 1];
  return longer ? { time: longer, gain: now.gain } : { stop: 'dark' };
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const memory = {
  get() { try { return JSON.parse(localStorage.getItem(MARK)); } catch { return null; } },
  set(v) { try { if (v) localStorage.setItem(MARK, JSON.stringify(v)); else localStorage.removeItem(MARK); } catch { /* private window */ } },
};

export class SharpCamera {
  // look(ms): watches the picture for that long and tells { light, fps }. keep: remembers the old settings, also after a crash
  constructor(track, look, { keep = memory, wait = sleep } = {}) { Object.assign(this, { track, look, keep, wait, before: null, result: '', busy: null, turn: 0, giving: null }); }

  // One change, never mixed with size or speed, because browsers refuse that. Some cameras never answer
  async set(change, limit = 800) {
    try { return await Promise.race([this.track.applyConstraints({ advanced: [change] }).then(() => true), this.wait(limit).then(() => false)]); } catch { return false; }
  }

  // A crash left the camera on the short time: put that right first, whether or not the setting is on
  async repair() {
    const old = this.keep.get();
    if (!old) return;
    await this.set(old);
    await this.wait(600);
    this.keep.set(null);
  }

  // Finds the shortest time that is light enough. Gives 'sharp', or why not: 'refused', 'dark', 'slow', or 'off' when it was switched off meanwhile.
  // The search takes seconds. restore() ends its turn, and from then on it must not touch the camera any more, or the short time would stay for good
  sharpen() {
    if (this.busy) return this.busy;
    const mine = ++this.turn, run = Promise.resolve(this.giving).then(() => this.search(() => mine !== this.turn)).finally(() => { if (this.busy === run) this.busy = null; });
    return (this.busy = run);
  }

  async search(ended) {
    if (ended()) return 'off';
    const caps = this.track.getCapabilities?.() || {}, has = this.track.getSettings();
    if (!caps.exposureMode?.includes('manual') || !caps.exposureTime) { this.result = 'refused'; return this.quicker(caps, ended); }
    if (!this.before) {
      this.before = this.keep.get(); // still written down: the camera didn't take its old setting back the last time, so what it has now isn't the old one
      if (!this.before) {
        this.before = { exposureMode: has.exposureMode || 'continuous' };
        if (this.before.exposureMode === 'manual') this.before.exposureTime = has.exposureTime;
        if (Number.isFinite(has.exposureCompensation)) this.before.exposureCompensation = has.exposureCompensation;
      }
      this.keep.set(this.before);
    }
    const gain = caps.exposureCompensation, from = this.before.exposureCompensation ?? 0, first = (await this.look(600)).light;
    if (ended()) return 'off';
    let now = { time: first > BRIGHT ? TIMES[0] : TIMES[1], gain: 0 };
    for (let tries = 0; tries < 8; tries++) {
      const time = Math.min(caps.exposureTime.max, Math.max(caps.exposureTime.min, now.time)), change = { exposureMode: 'manual', exposureTime: time };
      if (gain) change.exposureCompensation = from + (gain.max - from) * now.gain;
      const ok = await this.set(change);
      if (ended()) return 'off';
      await this.wait(400);
      if (ended()) return 'off';
      const real = this.track.getSettings(), seen = await this.look(700);
      if (ended()) return 'off';
      const then = next(now, { ...seen, manual: ok && real.exposureMode === 'manual' && Math.abs(real.exposureTime - time) < time * 0.7 });
      if (!then.stop) { now = then; continue; }
      this.result = then.stop;
      if (then.stop !== 'sharp') await this.restore();
      return this.result;
    }
    await this.restore();
    return (this.result = 'dark');
  }

  // No short time by hand, but perhaps more pictures a second
  async quicker(caps, ended) {
    if (!(caps.frameRate?.max >= 50)) return this.result;
    const ask = (ideal) => Promise.race([this.track.applyConstraints({ frameRate: { ideal } }).then(() => true, () => false), this.wait(800).then(() => false)]);
    if (await ask(60)) {
      await this.wait(400);
      const { light, fps } = await this.look(1000);
      if (!ended() && light >= LIGHT && fps >= 40) return (this.result = 'sharp');
    }
    await ask(30);
    return this.result;
  }

  // The camera's own settings again. at once: the page is going away, so there is no time to look whether it worked, and the mark stays for the next start
  async restore(atOnce = false) {
    this.turn++;
    this.busy = null;
    const old = this.before;
    if (old && atOnce) { this.track.applyConstraints({ advanced: [old] }).catch(() => {}); return; }
    this.before = null;
    if (old) this.giving = this.set(old).then((ok) => { if (ok) this.keep.set(null); });
    await this.giving; // who closes the camera now has to wait until it's done
  }

  // For the speed numbers: '1/64 s', or nothing while the camera decides
  get text() { const s = this.before && this.track.getSettings(); return s && s.exposureMode === 'manual' && s.exposureTime ? `1/${Math.round(10000 / s.exposureTime)} s` : ''; }
}
