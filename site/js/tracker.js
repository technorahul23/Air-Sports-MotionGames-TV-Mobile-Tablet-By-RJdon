// The body tracker. With a 3D game on the same page it works in the background (a worker), so the game never waits for it.
// Where a browser can't do that, or it breaks down later, the tracker goes on by itself in the next best way, at worst on the page.

const FILES = new URL('../lib/mediapipe/', import.meta.url).href;
const MOST = 4; // pictures on their way at once. A camera has few to lend, and stops when they are all out

// count: how many players. only: 'GPU' or 'CPU'. apart: false stays on the page, for pages that have nothing else to draw.
// Gives { delegate, apart, busy, detect(video, t), setCount(n), close() }. Offer it every picture: detect promises { landmarks, t, ms },
// or null when it can't look now or when a newer picture took this one's turn.
export async function createTracker(count, { only, apart = true } = {}) {
  const chips = (first, second) => (only ? [only] : [first, second]), able = apart && self.Worker && self.OffscreenCanvas;
  // A computer has processor cores to spare, but its graphics chip is busy with the game: tracking there makes the game stutter.
  // A phone's processor is too slow for this, its graphics chip isn't.
  const behind = matchMedia('(pointer: coarse)').matches ? chips('GPU', 'CPU') : chips('CPU', 'GPU');
  const ways = [...(able ? behind.map((chip) => [inBackground, chip]) : []), ...chips('GPU', 'CPU').map((chip) => [onPage, chip])];
  let now = null, closed = false, using = null, began = 0;

  async function next() {
    for (now = null; ;) {
      const [way, chip] = using = ways.shift();
      try {
        const players = count, found = await way(players, chip);
        if (closed) { found.close(); return; }
        if (players !== count) await found.setCount(count); // it changed while this was loading
        now = found;
        began = performance.now();
        return;
      } catch (e) {
        if (!ways.length) throw e;
        console.warn(`No tracking ${way === onPage ? 'on the page' : 'in the background'} with the ${chip}:`, e);
      }
    }
  }
  await next();

  return {
    get delegate() { return now ? now.delegate : 'none'; },
    get apart() { return !!now && now.apart; },
    get busy() { return !now || now.busy; },
    async detect(video, t) {
      const mine = now;
      if (!mine) return null;
      try { return await mine.detect(video, t); } catch (e) {
        if (now !== mine) return null; // it is being replaced already
        if (/graphics lost/.test(e.message) && performance.now() - began > 5000) ways.unshift(using); // the same way works again with new graphics, unless they're lost again at once
        if (!ways.length) throw e;
        console.warn('Tracking stopped, trying another way:', e);
        mine.close();
        await next();
        return null;
      }
    },
    async setCount(n) {
      count = n;
      if (now) await now.setCount(n);
    },
    close() {
      closed = true;
      if (now) now.close();
      now = null;
    },
  };
}

async function inBackground(count, delegate) {
  // A blob: worker obeys the page's Content-Security-Policy. One with an address of its own would be free to call other websites.
  const address = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(new URL('tracker-worker.js', import.meta.url).href)})`], { type: 'text/javascript' }));
  const worker = new Worker(address), asked = new Map();
  let ids = 0, broken = null, closed = false;

  const ask = (job, data, give) => new Promise((done, fail) => {
    asked.set(++ids, { done, fail });
    worker.postMessage({ id: ids, job, ...data }, give);
  });
  worker.onmessage = ({ data: { id, result, error } }) => {
    const one = asked.get(id);
    asked.delete(id);
    if (!one) return;
    if (error) one.fail(new Error(error)); else one.done(result);
  };
  worker.onerror = (e) => {
    e.preventDefault();
    broken = new Error(e.message || 'The worker could not start');
    for (const { fail } of asked.values()) fail(broken);
    asked.clear();
  };

  try { await ask('load', { files: FILES, count, delegate }, []); } catch (e) { worker.terminate(); throw e; } finally { URL.revokeObjectURL(address); }

  return {
    delegate,
    apart: true,
    busy: false, // a newer picture is always welcome
    async detect(video, t) {
      const picture = closed || asked.size >= MOST ? null : await take(video);
      if (picture && !closed && !broken) return ask('look', { picture, t }, [picture]);
      if (picture) picture.close(); // it ended meanwhile
      if (broken) throw broken;
      return null;
    },
    setCount: (n) => ask('count', { count: n }, []),
    close() {
      closed = true;
      worker.terminate();
      for (const { done } of asked.values()) done(null);
      asked.clear();
    },
  };
}

// The camera's newest picture, without copying it where the browser can
const take = self.VideoFrame ? async (video) => new VideoFrame(video, { timestamp: 0 }) : (video) => createImageBitmap(video);

async function onPage(count, only) {
  const { createPose } = await import('./pose.js');
  const { tracker, delegate, gone } = await createPose(count, only);
  return {
    delegate,
    apart: false,
    busy: false,
    async detect(video, t) {
      if (this.busy) return null;
      if (gone()) throw new Error('graphics lost');
      const from = performance.now(), { landmarks } = tracker.detectForVideo(video, t);
      return { landmarks, t, ms: performance.now() - from };
    },
    async setCount(n) {
      this.busy = true;
      try { await tracker.setOptions({ numPoses: n }); } finally { this.busy = false; }
    },
    close() { tracker.close(); },
  };
}
