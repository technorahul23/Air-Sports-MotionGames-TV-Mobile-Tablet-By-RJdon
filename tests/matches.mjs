// Plays every sport from Start to the end screen in a test browser, four times as fast, with made-up players who swing, miss and run.
// "node matches.mjs [name]". It checks that every match ends, that nothing on screen gets a broken number, and the drawing budget.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { serve } from './serve.mjs';

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const GAMES = [
  { name: 'badminton alone', sport: 'badminton', mode: 'solo', to: 3 }, { name: 'badminton same side', sport: 'badminton', mode: 'coop', to: 3 }, { name: 'badminton split screen', sport: 'badminton', mode: 'versus', to: 3 },
  { name: 'cricket alone', sport: 'cricket', mode: 'solo' }, { name: 'cricket taking turns', sport: 'cricket', mode: 'versus', left: true }, { name: 'cricket, nobody swings', sport: 'cricket', mode: 'solo', idle: true },
  { name: 'workout', sport: 'workout', fast: 8 }, { name: 'badminton, best graphics', sport: 'badminton', mode: 'solo', to: 2, level: 'high' },
];
const wanted = GAMES.filter((g) => !process.argv[2] || g.name.includes(process.argv[2]));

// Runs inside the page: a clock that can run faster, and players who press the right thing at about the right time
function speedUp() {
  const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window);
  let from = real(), base = from, k = 1;
  performance.now = () => base + (real() - from) * k;
  Object.defineProperty(window, 'speed', { get: () => k, set: (v) => { base = performance.now(); from = real(); k = v; } });
  window.requestAnimationFrame = (f) => raf(() => f(performance.now()));
  window.setTimeout = (f, ms, ...more) => later(f, (ms || 0) / k, ...more);
}
function people({ idle }) {
  const { feed, game } = airsports, plan = [], x = [0, 0], due = [null, null], seen = (window.seen = { broken: '', calls: 0, triangles: 0, frames: 0 });
  let id = 1000;
  const hit = (player, type, power, lift) => {
    const at = performance.now();
    feed.emit('start', { player, id: ++id, at });
    if (Math.random() > 0.08) { const mine = id; plan.push([at + 60, () => feed.emit('shot', { player, id: mine, type, power, dir: Math.random() * 1.6 - 0.8, lift, at })]); } // the rest gets lost on the way
  };
  const step = () => {
    window.requestAnimationFrame(step);
    const now = performance.now(), g = game.venue, m = g.match;
    for (const p of plan.splice(0)) if (p[0] <= now) p[1](); else plan.push(p);
    seen.frames++;
    seen.calls = Math.max(seen.calls, airsports.stage.cost.calls); seen.triangles = Math.max(seen.triangles, airsports.stage.cost.triangles);
    const numbers = [...g.cameras.flatMap((c) => [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.fov]), g.spot.x, g.spot.y, g.spot.z];
    for (const a of [...(g.athletes || []), ...(g.coach ? [g.coach] : []), ...(g.batters || []), ...(g.others || [])]) numbers.push(a.root.position.x, a.root.position.z, a.p[0], a.p[1], a.p[30]);
    if (!seen.broken && numbers.some((n) => !Number.isFinite(n))) seen.broken = `${g.state}, ${m.phase}, number ${numbers.findIndex((n) => !Number.isFinite(n))} of ${numbers.length}`;
    if (!game.playing || g.state !== 'play' || g.coaching || idle) return;
    if (game.sport === 'cricket') {
      feed.keys.ArrowUp = m.phase === 'field';
      if (m.phase === 'flight' && due[0] !== m.meet.at) { due[0] = m.meet.at; if (Math.random() > 0.08) plan.push([now + (m.meet.at - m.now) * 1000 - 20 + 160 * (Math.random() - 0.5), () => hit(0, 'smash', 0.3 + 0.7 * Math.random(), Math.random() * 1.6 - 0.8)]); }
      return;
    }
    for (const p of m.humans) {
      const h = p.human;
      if (m.phase === 'serve' && m.server === p) { if (!(now - due[h] < 2500)) { due[h] = now; plan.push([now + 900, () => hit(h, 'clear', 0.7)]); } continue; }
      if (m.phase !== 'rally' || m.receiver !== p) continue;
      const want = Math.max(-1.1, Math.min(1.1, ((m.meet.x - 0.45 * p.right - (p.homeX || 0)) * p.right) / 2.3));
      feed.x[h] = x[h] += Math.max(-0.05, Math.min(0.05, want - x[h]));
      if (p.did === m.launched || m.now < m.meet.at - 0.02) continue;
      p.did = m.launched;
      if (Math.random() > 0.2) plan.push([now + Math.random() * 60, () => hit(h, m.meet.y > 1.9 ? 'smash' : ['drive', 'drop', 'clear'][Math.floor(Math.random() * 3)], 0.4 + 0.6 * Math.random())]);
    }
  };
  step();
}

async function play(game, web) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--use-angle=d3d11', '--ignore-gpu-blocklist'] }), errors = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 960, height: 540 });
    page.on('pageerror', (e) => errors.push(e.stack || e.message));
    page.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/WebSocket|peerjs|ERR_/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.evaluateOnNewDocument(speedUp);
    await page.evaluateOnNewDocument((level) => localStorage.setItem('airsports', JSON.stringify({ settings: { graphics: level } })), game.level || 'tv');
    await page.goto(`http://localhost:${web.address().port}/?peerport=9&nocache`);
    await page.waitForSelector('#launch:not([hidden])');
    await page.click('#play');
    await page.waitForFunction(() => window.airsports && airsports.game.screen === 'pair', { timeout: 60000 });
    await page.evaluate((g) => {
      const { press } = airsports;
      airsports.stage.watch = () => {};
      press('keys'); press(g.sport);
      if (g.mode) press('mode', g.mode); else press('minutes', '10');
      press('level0', g.sport === 'cricket' ? 'medium' : 'easy');
      press('hand0', 'right'); press('hand1', g.left ? 'left' : 'right');
      press('start');
      if (airsports.game.screen === 'how') press('start'); // the first time, the sport is explained
    }, game);
    await page.waitForFunction((g) => airsports.game.playing && airsports.game.venue.state !== 'demo' && airsports.game.sport === (g.sport === 'cricket' ? 'cricket' : 'badminton'), { timeout: 60000 }, game);
    await page.evaluate(people, game);
    await page.evaluate((g) => { if (g.to) airsports.game.venue.match.to = g.to; window.speed = g.fast || 4; }, game);
    const until = Date.now() + 200000;
    let screen = null;
    while (Date.now() < until && screen !== 'results' && !errors.length) {
      await new Promise((r) => setTimeout(r, 500));
      screen = await page.evaluate(() => { const { game, press } = airsports; if (game.screen === 'help' && game.between && game.shown.items.length) press('start'); return game.screen; });
    }
    const end = await page.evaluate(() => { const g = airsports.game.venue; return { ...seen, state: `${g.state}, ${g.match.phase}`, title: airsports.game.shown?.title || '', score: JSON.stringify(g.match.score || g.match.innings.map((i) => `${i.runs}/${i.wickets}`)) }; });
    const bad = [];
    if (screen !== 'results') bad.push(`never reached the end screen (${end.state})`);
    if (end.broken) bad.push(`a broken number: ${end.broken}`);
    if (!game.level && (end.calls > 60 || end.triangles > 50000)) bad.push(`over the drawing budget: ${end.calls} draws, ${end.triangles} triangles`);
    if (errors.length) bad.push(errors[0]);
    if (bad.length) console.log(`FAIL ${game.name}: ${bad.join('; ')}`); else console.log(`PASS ${game.name}: "${end.title}" ${end.score}, at most ${end.calls} draws, ${Math.round(end.triangles / 1000)}k triangles`);
    return !bad.length;
  } catch (e) { console.log(`FAIL ${game.name}: ${e.message.slice(0, 200)} ${errors[0] || ''}`); return false; } finally { await browser.close().catch(() => {}); }
}

const web = await serve(), left = [...wanted];
let failed = 0;
await Promise.all(Array.from({ length: 2 }, async () => { while (left.length) if (!await play(left.shift(), web)) failed++; }));
web.close();
process.exit(failed ? 1 : 0);
