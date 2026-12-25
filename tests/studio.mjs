// Shows the 3D figure to the real tracker one picture at a time, on a made-up clock, so the result doesn't depend on how fast this computer is.
// node studio.mjs out.json --fps=20 --torso=0.17 --x=0 --side=right --do=everyday (or shots). Takes about 35 ms a picture.
// Also --only=drop,smash with --rounds=10, and --uneven: a 30 FPS camera whose pictures are sometimes skipped, as on a busy computer.
import { writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { serve } from './serve.mjs';

const option = (name, or) => (process.argv.find((a) => a.startsWith(`--${name}=`)) || `=${or}`).split('=')[1];
const o = { fps: Number(option('fps', 20)), torso: Number(option('torso', 0.17)), x: Number(option('x', 0)), side: option('side', 'right'), what: option('do', 'everyday'), swing: Number(option('swing', 0)), only: option('only', 'smash,clear,drive,backhand,drop').split(','), rounds: Number(option('rounds', 4)), uneven: process.argv.includes('--uneven') };
const web = await serve();
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 170000 });
const page = await browser.newPage();
await page.goto(`http://localhost:${web.address().port}`);
await page.evaluate(async (q) => {
  const { createPose } = await import('/js/pose.js'), { tracker } = await createPose(1);
  let clock = 0, canvas;
  const frames = [], next = [], make = document.createElement.bind(document);
  performance.now = () => clock;
  window.requestAnimationFrame = (f) => next.push(f);
  document.createElement = (n) => { const e = make(n); if (n === 'canvas') canvas ??= e; return e; };
  const figure = await import('/js/figure.mjs'), { NOTHING } = await import('/js/body.mjs');
  figure.setPeople([{ x: q.x, y: 0.03, torso: q.torso, side: q.side, shirt: 0x2f6fd0 }]);
  figure.stream();
  document.createElement = make;
  // The plan: stand for 1 second, then one thing after another
  const plan = [], did = [];
  let at = 1000;
  if (q.what === 'everyday') for (const [name, [, seconds]] of Object.entries(NOTHING)) { plan.push([at, () => { figure.idle(name); did.push({ name, at: clock }); }]); at += seconds * 1000 + 250; }
  else for (let i = 0; i < q.rounds; i++) for (const name of q.only) {
    const ms = q.swing || (name === 'drop' ? 200 + (45 * i) / (q.rounds - 1) : 250 + (75 * i) / (q.rounds - 1));
    plan.push([at, () => { did.push({ name, want: name === 'backhand' ? 'drive' : name, ms, at: figure.perform(name, ms) }); }]);
    at += 2037; // not a whole number of pictures, so that swings begin at every moment between two of them
  }
  const short = (n) => Math.round(n * 10000) / 10000, step = 1000 / q.fps, skipped = 30 / q.fps - 1; // the share of pictures that a busy computer skips
  window.more = async (count) => {
    for (let i = 0; i < count && clock < at; i++) {
      const luck = (frames.length * 0.618) % 1;
      clock += q.uneven ? (1000 / 30) * (luck < skipped ? 2 : 1) : step * (0.9 + 0.2 * luck); // real cameras aren't perfectly even
      while (plan.length && plan[0][0] <= clock) { const now = clock; clock = plan[0][0]; plan.shift()[1](); clock = now; } // begins at its own moment, not when the picture is taken
      next.splice(0).forEach((f) => f(clock));
      const { landmarks } = tracker.detectForVideo(canvas, clock);
      frames.push([Math.round(clock * 10) / 10, 1.3333, ...landmarks.map((p) => p.flatMap((k) => [short(k.x), short(k.y), short(k.z), Math.round(k.visibility * 100) / 100]))]);
    }
    return clock < at;
  };
  window.result = () => JSON.stringify({ app: 'Air Sports TV', about: { version: 'studio', count: 1, hands: [q.side, 'right'], fps: q.fps, uneven: q.uneven }, did, frames, marks: [] });
}, o);
while (await page.evaluate(() => window.more(100)));
writeFileSync(process.argv[2], await page.evaluate(() => window.result()));
await browser.close();
web.close();
