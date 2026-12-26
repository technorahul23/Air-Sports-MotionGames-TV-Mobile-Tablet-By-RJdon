// Plays every sport from Start to the end screen in a test browser, four times as fast, with made-up players who swing, miss and run.
// "node matches.mjs [name]". It checks that every match ends, that nothing on screen gets a broken number, that no words cover the
// middle of the screen while something is in the air, that the player's feet stay in the picture, and the drawing budget.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { serve } from './serve.mjs';

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const GAMES = [
  { name: 'badminton alone', sport: 'badminton', mode: 'solo', to: 3 }, { name: 'badminton same side', sport: 'badminton', mode: 'coop', to: 4, rival: 'pro', still: true }, { name: 'badminton split screen', sport: 'badminton', mode: 'versus', to: 3 },
  { name: 'badminton, standing still', sport: 'badminton', mode: 'solo', to: 4, rival: 'pro', still: true }, { name: 'cricket alone', sport: 'cricket', mode: 'solo' }, { name: 'cricket taking turns', sport: 'cricket', mode: 'versus', left: true }, { name: 'cricket, nobody swings', sport: 'cricket', mode: 'solo', idle: true },
  { name: 'badminton with real arms', sport: 'badminton', mode: 'solo', to: 2, arms: true }, { name: 'workout', sport: 'workout', fast: 8 }, { name: 'badminton, best graphics', sport: 'badminton', mode: 'solo', to: 2, level: 'high' },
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
function people({ idle, arms, still }) { // still: they never take a step
  const { feed, game } = airsports, plan = [], x = [0, 0], due = [null, null], z = [0, 0], seen = (window.seen = { broken: '', calls: 0, triangles: 0, frames: 0, covered: '', feet: '', steps: 0, needed: 0, asked: {}, looked: 0, words: {}, low: 9 });
  let id = 1000;
  const hit = (player, type, power, lift) => {
    const at = performance.now();
    feed.emit('start', { player, id: ++id, at });
    if (Math.random() > 0.08) { const mine = id; plan.push([at + 60, () => feed.emit('shot', { player, id: mine, type, power, dir: Math.random() * 1.6 - 0.8, lift, at })]); } // the rest gets lost on the way
  };
  // Words over the place where the shuttle or the ball flies: 27% to 73% of the width and 14% to 84% of the height, in split screen a narrower part of each half
  const look = (g) => {
    seen.looked++;
    const split = g.cameras.length > 1, views = split ? [[0, 0.5], [0.5, 0.5]] : [[0, 1]], [from, to] = split ? [0.38, 0.62] : [0.27, 0.73];
    for (const e of document.querySelectorAll('#hud .h-call, #hud .h-prompt, #hud .h-time, #hud .h-step, #hud .h-rally, #hud .h-count, #hud .h-ball, #hud .h-body, #hud .h-bar, #hud .h-tag, #hud .h-cricket, #hud .h-burn')) {
      const r = e.getBoundingClientRect();
      if (!r.width || Number(getComputedStyle(e).opacity) < 0.05) continue;
      const name = e.className.split(' ').slice(0, 2).join(' ');
      seen.words[name] = (seen.words[name] || 0) + 1;
      for (const [x, w] of views) if (r.right > (x + w * from) * innerWidth && r.left < (x + w * to) * innerWidth && r.bottom > 0.14 * innerHeight && r.top < 0.84 * innerHeight) seen.covered ||= `${name} "${e.textContent.trim()}" at ${Math.round((100 * r.left) / innerWidth)}-${Math.round((100 * r.right) / innerWidth)}% x ${Math.round((100 * r.top) / innerHeight)}-${Math.round((100 * r.bottom) / innerHeight)}%`;
    }
  };
  // Where a person's feet are drawn, from the top (0) to the bottom (1) of their picture
  const feet = (g, m) => {
    for (const p of m.humans) {
      const camera = g.cameras[g.cameras.length > 1 ? p.side : 0], at = camera.position.clone().set(p.x, 0, p.z).project(camera), down = 0.5 - at.y / 2;
      seen.low = Math.min(seen.low, 1 - down);
      if (down > 0.99) seen.feet ||= `${(p.z * p.back).toFixed(1)} m behind the net, ${down.toFixed(2)} of the height down, camera at ${camera.position.z.toFixed(1)} m`;
    }
  };
  // A body in front of a camera, as the tracker sends it: x to the player's left, y down, in picture heights. The right arm waves.
  // A swing that misses must show this arm, not a ready-made stroke
  const body = Array.from({ length: 13 }, () => ({ x: 0, y: 0, ok: true })), state = { x: 0, up: 0, crouch: 0, lean: 0, knees: true, run: 0, z: 0, stir: false };
  const wave = (now) => {
    const a = now / 300, at = [[0, -0.36], [0.09, -0.25], [-0.09, -0.25], [0.15, -0.14], [-0.17, -0.25 - 0.1 * Math.sin(a)], [0.17, -0.03], [-0.2 + 0.05 * Math.cos(a), -0.3 - 0.18 * Math.sin(a)], [0.05, 0], [-0.05, 0], [0.05, 0.2], [-0.05, 0.2], [0.05, 0.38], [-0.05, 0.38]];
    for (let i = 0; i < 13; i++) { body[i].x = at[i][0]; body[i].y = at[i][1]; }
    feed.emit('pose', [body], now, [state]);
  };
  if (arms) {
    Object.assign(seen, { air: 0, canned: 0, copied: 0 });
    const g = game.venue;
    g.match.on('whiff', ({ player }) => { const a = g.athletes[player.i]; seen.air++; if (a.copying) seen.copied++; if (a.move && a.at > g.match.now) seen.canned++; }); // the court's own answer to it came first
  }
  if (still) { // two people near the side lines, or together they reach nearly everything
    if (feed.z) feed.z[0] = feed.z[1] = 0;
    if (game.venue.match.mode === 'coop') { feed.x[0] = -0.8; feed.x[1] = 0.8; }
  }
  let waved = 0, tried = -1;
  const step = () => {
    window.requestAnimationFrame(step);
    const now = performance.now(), g = game.venue, m = g.match;
    if (arms && now - waved > 33) { waved = now; wave(now); }
    if (arms && m.phase === 'rally' && m.receiver && m.receiver.human === null && tried !== m.launched && m.now - m.launched > 0.35) { tried = m.launched; hit(0, 'drive', 0.5); } // out of turn
    for (const p of plan.splice(0)) if (p[0] <= now) p[1](); else plan.push(p);
    seen.frames++;
    if (g.state === 'won') seen.won = Math.max(seen.won || 0, g.clock - g.stateAt); // the winner's moment must really be shown
    if (g.state === 'replay' && g.cameras.length > 1) seen.broken ||= 'the replay in a split screen';
    seen.calls = Math.max(seen.calls, airsports.stage.cost.calls); seen.triangles = Math.max(seen.triangles, airsports.stage.cost.triangles);
    const numbers = [...g.cameras.flatMap((c) => [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.fov]), g.spot.x, g.spot.y, g.spot.z];
    for (const a of [...(g.athletes || []), ...(g.coach ? [g.coach] : []), ...(g.gym && g.gym.me ? [g.gym.me] : []), ...(g.batters || []), ...(g.others || [])]) numbers.push(a.root.position.x, a.root.position.z, a.p[0], a.p[1], a.p[30]);
    if (!seen.broken && numbers.some((n) => !Number.isFinite(n))) seen.broken = `${g.state}, ${m.phase}, number ${numbers.findIndex((n) => !Number.isFinite(n))} of ${numbers.length}`;
    if (!game.playing || g.state !== 'play' || g.coaching) return;
    if (g.busy && seen.frames % 10 === 0) look(g);
    if (idle) return;
    if (game.sport === 'cricket') {
      feed.keys.ArrowUp = m.phase === 'field';
      const cue = m.meet.cue ?? m.cue?.at ?? m.meet.at; // when the ring closes
      if (m.phase === 'flight' && cue < Infinity && due[0] !== cue) { due[0] = cue; if (Math.random() > 0.08) plan.push([now + (cue - m.now) * 1000 - 20 + 160 * (Math.random() - 0.5), () => hit(0, 'smash', 0.3 + 0.7 * Math.random(), Math.random() * 1.6 - 0.8)]); }
      return;
    }
    if (m.phase === 'rally') feet(g, m);
    if (g.way) { // what the screen says about it: an arrow, or words with a name when two people share the picture
      seen.steps++;
      const text = [...document.querySelectorAll(m.mode === 'coop' ? '#hud .h-prompt' : '#hud .h-step')].filter((e) => e.getBoundingClientRect().width).map((e) => e.textContent.trim()).join(', ');
      seen.asked[text] = (seen.asked[text] || 0) + 1;
    }
    if (m.phase === 'rally' && m.receiver && m.receiver.human !== null && m.meet.cue < Infinity && m.now - m.launched > 0.2 && m.now < m.meet.cue - 0.2 && m.hint(m.receiver)) seen.needed++; // the shuttle would stay out of reach
    for (const p of m.humans) {
      const h = p.human;
      if (m.phase === 'serve' && m.server === p) { if (!(now - due[h] < 2500)) { due[h] = now; plan.push([now + 900, () => hit(h, 'clear', 0.7)]); } continue; }
      if (m.phase !== 'rally' || m.receiver !== p) continue;
      const want = Math.max(-1.1, Math.min(1.1, ((m.meet.x - 0.45 * p.right - (p.homeX || 0)) * p.right) / 2.3));
      if (!still) feed.x[h] = x[h] += Math.max(-0.05, Math.min(0.05, want - x[h]));
      if (feed.z && !still) feed.z[h] = z[h] += Math.max(-0.03, Math.min(0.03, Math.max(-0.7, Math.min(0.7, (3.45 - Math.abs(m.meet.z)) / 2.5)) - z[h])); // and forward and back
      if (p.did === m.launched || m.now < m.meet.cue - 0.02) continue;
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
    page.on('response', (r) => { if (r.status() === 404) errors.push(`missing file: ${r.url()}`); });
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
      press('level0', g.sport === 'cricket' ? 'medium' : g.rival || 'easy');
      if (g.rival && g.mode === 'coop') press('level1', g.rival);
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
    if (game.sport !== 'workout' && !(end.won > 3.5)) bad.push(`the winner was shown for ${(end.won || 0).toFixed(1)} s`);
    if (end.broken) bad.push(`a broken number: ${end.broken}`);
    if (end.covered) bad.push(`words over the middle of the screen: ${end.covered}`);
    if (end.feet) bad.push(`a player's feet out of the picture: ${end.feet}`);
    if (!end.looked && game.sport !== 'cricket') bad.push('never looked at the screen during a rally');
    if (game.sport === 'badminton' && end.needed > 4 && !end.steps) bad.push(`no step hint was ever shown, but in ${end.needed} pictures one was needed`); // never on Easy, where the computer gets there
    if (game.still && !end.steps) bad.push('someone who stood still was never told to step');
    const odd = Object.keys(end.asked).find((text) => !(game.mode === 'coop' ? /^P[12]: step (left|right|forward|back)$/ : /left|right|forward|back/i).test(text));
    if (odd !== undefined) bad.push(`a step hint says "${odd}"`);
    if (!game.level && (end.calls > 60 || end.triangles > 50000)) bad.push(`over the drawing budget: ${end.calls} draws, ${end.triangles} triangles`);
    if (game.arms && !(end.air > 0 && end.copied === end.air && !end.canned)) bad.push(`${end.air} misses, the real arm was followed in ${end.copied}, a ready-made stroke in ${end.canned}`);
    if (errors.length) bad.push(errors[0]);
    if (bad.length) console.log(`FAIL ${game.name}: ${bad.join('; ')}`); else console.log(`PASS ${game.name}: "${end.title}" ${end.score}, at most ${end.calls} draws, ${Math.round(end.triangles / 1000)}k triangles, ${end.looked} looks at the middle${end.low < 9 ? `, feet at least ${Math.round(100 * end.low)}% above the edge` : ''}`);
    if (process.argv.includes('--list')) console.log('  ', JSON.stringify(end.words), 'frames with a step hint:', end.steps, 'needed:', end.needed, JSON.stringify(end.asked));
    return !bad.length;
  } catch (e) { console.log(`FAIL ${game.name}: ${e.message.slice(0, 200)} ${errors[0] || ''}`); return false; } finally { await browser.close().catch(() => {}); }
}

const web = await serve(), left = [...wanted];
let failed = 0;
await Promise.all(Array.from({ length: 2 }, async () => { while (left.length) if (!await play(left.shift(), web)) failed++; }));
web.close();
process.exit(failed ? 1 : 0);
