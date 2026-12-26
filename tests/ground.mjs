// Looks at a cricket match on screen: a made-up 3D person bats in front of the real detector, and the page checks every picture.
// "node ground.mjs [--balls 8] [--left] [--nets] [--steps] [--idle] [--late 300] [--level easy] [--shots folder]". The rules themselves are in cricket.mjs.
// --idle: nobody swings, --late: milliseconds after the ring, below 0 = before it. "--nets --balls 0 --late -900" checks the answer to swings that come much too early.
import { existsSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { serve } from './serve.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; }, has = (name) => process.argv.includes(`--${name}`);
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const options = { balls: Number(arg('balls', 8)), hand: has('left') ? 'left' : 'right', nets: has('nets') ? 3 : 0, steps: has('steps'), level: arg('level', 'medium'), seed: Number(arg('seed', 3)), idle: has('idle'), late: Number(arg('late', 0)), camera: 45 };
const shots = arg('shots', null);

const PAGE = `<!doctype html><html><head><link rel="stylesheet" href="css/style.css"><link rel="stylesheet" href="css/game.css"></head>
<body class="game" style="margin:0;background:#000"><canvas id="stage" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><div id="hud"></div></body></html>`;

// Runs inside the page. Everything goes by a made-up clock, 60 pictures a second, so the result doesn't depend on how fast this computer is.
async function inside(o) {
  const [{ Stage }, { Hud }, { Ground }, { Puppet }, { Pipeline }, bat, { random }] = await Promise.all(['/js/game/stage.js', '/js/game/hud.js', '/js/game/ground.js', '/js/game/puppet.js', '/js/pipeline.js', '/js/figure-bat.mjs', '/js/body.mjs'].map((f) => import(f)));
  let clock = 5000;
  Math.random = random(o.seed + 99);
  performance.now = () => clock;
  const rnd = random(o.seed), stage = new Stage(document.querySelector('#stage'), { level: 'tv', sharp: true }), hud = new Hud(document.querySelector('#hud'));
  const said = [], sound = new Proxy({}, { get: (_, name) => (name === 'say' ? (text) => { said.push(text); } : () => 0) }); // no sound here, but what is said counts
  const ground = new Ground({ stage, sound, hud }), puppets = [new Puppet(), new Puppet()];
  ground.onOver = () => { page.over = true; };
  const pipe = new Pipeline({ count: 1, hands: [o.hand, 'right'], sport: 'cricket' }), eye = new bat.Tracker(random(o.seed + 7), 1.75);
  const page = (window.page = { over: false, bad: [], words: [], said, hits: [], contact: null, most: { calls: 0, triangles: 0 }, foot: 0, bowler: 0, jump: 0, walk: [0, 0], lost: 0 });
  const wrong = (text) => { if (page.bad.length < 12 && !page.bad.some((b) => b.slice(0, 20) === text.slice(0, 20))) page.bad.push(text); };

  // The person: stands ready, lifts the bat while the bowler runs in, swings with the ring, and sometimes steps
  const turn = 60, start = bat.guard(turn), names = ['straight drive', 'pull', 'off drive', 'cut', 'lofted slog', 'straight drive', 'gentle push', 'on drive'];
  let plan = null, from = 0, ball = -1, name = '', walk = [0, 0], goal = [0, 0], knees = 0;
  const pose = (t) => {
    const b = plan ? plan.body(Math.min(plan.seconds, Math.max(0, (t - from) / 1000))) : { ...start };
    for (const k of [0, 1]) walk[k] += Math.max(-0.02, Math.min(0.02, goal[k] - walk[k]));
    b.x += walk[0] * (o.hand === 'left' ? -1 : 1); b.z += walk[1];
    if (knees && m.phase === 'field' && m.safe) { const s = Math.sin((t / 1000) * 2 * Math.PI * 1.6); b.stepR = 0.25 * Math.max(0, s); b.stepL = 0.25 * Math.max(0, -s); }
    return b;
  };
  const late = [];
  const see = (t) => { // one camera picture
    let points = eye.see(pose(t), t);
    if (o.hand === 'left') points = points.map((_, i) => { const twin = i < 11 ? i : i % 2 ? i + 1 : i - 1; return { ...points[twin], x: 1 - points[twin].x }; });
    const seen = pipe.frame(t + o.camera, [points], 4 / 3), players = seen.players[0] && seen.players[0].map((p) => ({ ...p })), body = { ...seen.bodies[0] };
    late.push({ at: t + o.camera + 33, run: () => { if (players) puppets[0].feed(players, body, t + o.camera); for (const e of seen.events) { if (e.kind === 'start') ground.swing(e); else ground.shot(e); } } }); // the tracker needs 33 ms
  };
  for (let t = 0; t < 5000; t += 33.3) pipe.frame(t, [eye.see(pose(t), t)], 4 / 3); // set-up
  if (!pipe.ready) wrong('the made-up person never got through the set-up');
  ground.play({ mode: 'solo', levels: [o.level, o.level], hands: [o.hand, 'right'], nets: o.nets, short: true });
  page.ground = ground;

  let next = clock, was = null, feet = null, caught = 0, bowled = 0, m = ground.match, hitAt = 0;
  const listen = () => {
    m = ground.match;
    m.on('runup', () => {
      ball++;
      name = names[ball % names.length];
      const s = bat.strokeSteps(name, turn, rnd), lift = s.steps[1];
      goal = [0, 0]; knees = 0;
      plan = bat.act(start, [[0.9, {}], lift]); from = clock;
      page.lifted = s;
    });
    m.on('tell', (b) => { if (o.steps) goal = [ball % 3 === 0 ? -0.3 : 0, b.full ? 0.45 : b.short ? -0.4 : 0]; });
    m.on('release', () => {
      if (o.idle) return;
      const s = page.lifted, stroke = s.steps[s.stroke], try1 = bat.act(plan.body(plan.seconds), [stroke]), middle = bat.truth(try1, 0).middle;
      const begin = Math.max(0, (m.cue.at - m.now) * 1000 - middle + (rnd() - 0.5) * 60 + o.late);
      plan = bat.act(plan.body(plan.seconds), [[begin / 1000, {}], ...s.steps.slice(s.stroke)]); from = clock;
    });
    m.on('stroke', (hit) => { page.hits.push({ name, shown: ground.shown, miss: hit.miss, error: +hit.error.toFixed(2), lead: Math.round((hit.at - m.now) * 1000), flat: hit.flat }); });
    m.on('contact', () => { hitAt = m.now; const h = page.hits.at(-1); h.past = +(m.ball.z - m.meet.z).toFixed(2); page.contact = { ball: ball }; });
    m.on('launch', (hit) => { const h = page.hits.at(-1); h.shown = ground.shown; h.end = m.play.end; h.dir = +hit.dir.toFixed(2); knees = m.play.end === 'field' ? 1 : 0; });
    m.on('catch', () => { caught = m.now; }).on('bowled', () => { bowled = m.now; });
    m.on('dead', ({ kind, how }) => { page.words.push(how || kind); knees = 0; });
    m.on('net', () => { page.words.push('net'); });
  };
  listen();

  const spot = ground.spot, V = Object.getPrototypeOf(ground.near.position).constructor, hand = new V(), sweet = new V();
  // One picture. until: stop at the first picture for which this is true
  const step = () => {
    clock += 1000 / 60;
    while (next <= clock) { see(next); next += 33.3; }
    while (late.length && late[0].at <= clock) late.shift().run();
    for (const a of document.getAnimations()) { if (a.playState !== 'paused') a.pause(); if (a.currentTime < a.effect.getComputedTiming().endTime) a.currentTime += 1000 / 60; else a.cancel(); } // the words on the made-up clock too
    const before = m.now;
    ground.update(clock, 1 / 60, puppets);
    stage.render(ground.cameras, 1 / 60);
    page.most.calls = Math.max(page.most.calls, stage.cost.calls); page.most.triangles = Math.max(page.most.triangles, stage.cost.triangles);
    if (ground.state === 'play' && before > 0) page.lost += 1 / 60 - (m.now - before);
    const dt = m.now - before, a = ground.batters[0], { bowler, keeper, field } = ground.men, since = m.now - m.since;
    // Nobody jumps: the bowler, and the batter's feet round the hit
    if (dt > 0.005 && ['runup', 'flight'].includes(m.phase)) {
      const v = was === null ? null : (bowler.z - was.z) / dt;
      if (v !== null) { page.bowler = Math.max(page.bowler, v); if (was.v !== null) page.jump = Math.max(page.jump, Math.abs(v - was.v)); }
      was = { z: bowler.z, v };
    } else if (dt > 0.005) was = null;
    const spots = a.feet.map((f) => [f.x, f.z]);
    if (feet && page.contact && Math.abs(m.now - hitAt) < 0.1) page.foot = Math.max(page.foot, ...spots.map((s, i) => Math.hypot(s[0] - feet[i][0], s[1] - feet[i][1])));
    feet = spots;
    if (m.phase === 'field' && m.pending === null && Math.abs(m.now - hitAt - 0.6) < 0.01 && !m.runner.on && !a.copying) wrong('0.6 s after a hit the arms are not the player\'s own');
    if (page.contact && page.contact.off === undefined && m.pending && m.pending.met) { a.tip(sweet); page.contact.off = page.hits.at(-1).off = +sweet.distanceTo(hand.set(spot.x, spot.y, spot.z)).toFixed(2); page.contact = { ...page.contact }; }
    if (m.phase === 'rest' && caught && m.now - caught > 0.3 && m.now - caught < 0.35) { const who = m.play.by >= 0 ? field[m.play.by] : keeper; who.tip(hand); if (hand.distanceTo(sweet.set(spot.x, spot.y, spot.z)) > 0.35) wrong(`0.3 s after a catch the ball is ${hand.distanceTo(sweet).toFixed(2)} m from the hand`); }
    if (m.phase === 'rest' && bowled && m.now - bowled > 1 && m.now - bowled < 1.05 && spot.y > 0.1) wrong(`a second after "bowled" the ball is still ${spot.y.toFixed(2)} m up`);
    if (m.phase === 'guard') caught = bowled = 0;
    if (m.phase === 'flight') { page.walk[0] = Math.max(page.walk[0], Math.abs(ground.walk.x)); page.walk[1] = Math.max(page.walk[1], Math.abs(ground.walk.z)); }
    // Nothing covers the ball while it is on its way
    if (['runup', 'flight', 'field'].includes(m.phase) && ground.state === 'play') for (const e of document.querySelectorAll('.h-call, .h-time, .h-prompt, .h-ball, .h-step, .h-rally')) {
      const r = e.getBoundingClientRect(), k = e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && Number(getComputedStyle(e).opacity) > 0.05;
      if (k && r.width && r.right > 0.27 * innerWidth && r.left < 0.73 * innerWidth && r.bottom > 0.14 * innerHeight && r.top < 0.84 * innerHeight) wrong(`"${e.textContent}" (${e.className}) covers the middle in "${m.phase}": ${[r.left / innerWidth, r.right / innerWidth, r.top / innerHeight, r.bottom / innerHeight].map((n) => Math.round(n * 100)).join(' ')}`);
    }
    if (![a.p[0], a.p[1], a.x, a.z, spot.x, spot.y, spot.z, ...ground.near.position.toArray()].every(Number.isFinite)) wrong('a broken number');
    // The bat hangs down behind the back foot while the player's hands are low
    if (m.phase === 'runup' && since > 0.3 && since < 0.32 && !m.nets) { a.tip(sweet); page.guard = Math.max(page.guard || 0, sweet.y); if (sweet.y > 0.6) wrong(`with low hands the bat is ${sweet.y.toFixed(2)} m up`); }
  };
  window.go = (when, most = 1500) => { const until = new Function('m', 'g', 'page', 't', 'left', `return ${when}`); for (let i = 0; i < most && !page.over; i++) { step(); if (until(m, ground, page, m.now - m.since, m.cue.at - m.now)) return true; } return false; };
  window.ballNo = () => ball;
}

const web = await serve(), browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 170000, args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const errors = [];
let failed = true;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) errors.push(m.text().slice(0, 300)); });
  const source = (await readFile(new URL('./bat.mjs', import.meta.url), 'utf8')).replace(/^import \{ fileURLToPath.*$/m, '').replace("'../site/js/bat.js'", "'/js/bat.js'").replace("'../site/js/body.js'", "'/js/body.js'").replace("'./body.mjs'", "'/js/body.mjs'").replace(/^if \(process\.argv\[1\].*$/m, '');
  await page.setRequestInterception(true);
  page.on('request', (q) => {
    const { pathname } = new URL(q.url());
    if (pathname === '/ground-test') q.respond({ contentType: 'text/html', body: PAGE });
    else if (pathname === '/js/figure-bat.mjs') q.respond({ contentType: 'text/javascript', body: source });
    else if (pathname === '/favicon.ico') q.respond({ status: 204 });
    else q.continue();
  });
  await page.goto(`http://localhost:${web.address().port}/ground-test`);
  await page.evaluate(inside, options);
  let n = 0;
  const go = (when, most) => page.evaluate((w, k) => window.go(w, k), when, most);
  const shot = async (name) => { if (!shots) return; mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${String(n++).padStart(2, '0')}-${name}.png`) }); };
  const total = options.balls + options.nets;
  for (let i = 0; i < total; i++) {
    if (!await go('m.phase === "guard" && t > 0.9')) break;
    if (i < 2) await shot('guard');
    await go('m.phase === "runup" && t > 1.9');
    if (i < 2) await shot('backlift');
    await go('left < 0.25 || m.phase === "rest"');
    if (i < 4) await shot('ring');
    const met = await go('(m.pending && m.pending.met) || m.phase === "rest"');
    if (met && i < 6) { await shot('contact'); await go('m.phase === "field" && m.now - m.hitAt > 0.08 || m.phase === "rest"'); await shot('after'); }
    await go('m.phase === "rest" || (m.phase === "field" && m.now - m.hitAt > 0.7)');
    if (i < 4) await shot('field');
    await go('m.phase === "rest" && t > 0.6');
    if (i < 6) await shot('rest');
  }
  const end = await page.evaluate(() => { const { bad, words, said, hits, most, foot, bowler, jump, guard, walk, lost } = window.page, m = window.page.ground.match; return { bad, words, said, hits, most, foot, bowler, jump, guard, walk, lost, score: `${m.side.runs}/${m.side.wickets}`, timing: window.page.ground.timing }; });
  const { bad, hits } = end, made = hits.filter((h) => !h.miss);
  if (process.argv.includes('--list') || shots) { console.log(end.words.join(', ')); console.log(end.said.join(' | ')); console.table(hits); console.log(end.most, 'walked', end.walk, 'timing', end.timing, end.score); }
  if (end.most.calls > 60 || end.most.triangles > 50000) bad.push(`over the drawing budget: ${end.most.calls} draws, ${end.most.triangles} triangles`);
  if (end.bowler > 7.5 || end.jump > 1.5) bad.push(`the bowler runs ${end.bowler.toFixed(1)} m/s and jumps by ${end.jump.toFixed(1)}`);
  if (end.lost > 0.085 * made.length + 0.2) bad.push(`the match stood still or ran slowly for ${end.lost.toFixed(2)} s in ${made.length} hits`); // only the hits, and the winning one
  if (end.foot > 0.35) bad.push(`a foot jumps ${end.foot.toFixed(2)} m in one picture round the hit`);
  if (options.steps ? Math.min(...end.walk) < 0.15 : Math.max(...end.walk) > 0.12) bad.push(`the player ${options.steps ? 'stepped' : 'stood still'}, and the batter moved ${end.walk.map((n) => n.toFixed(2)).join(' and ')} m to the side and forward`);
  if (options.late <= -600) { // much too early: no stroke, but the game says that it saw them
    const told = end.said.filter((s) => /^Too early/.test(s)).length, blind = end.said.filter((s) => /saw no swing/.test(s)).length;
    if (hits.length || (options.nets && told < options.nets - 1) || blind > 1) bad.push(`${hits.length} strokes for swings long before the ring, "Too early" said ${told} times and "I saw no swing" ${blind} times`);
  } else if (options.idle ? hits.length : hits.length < total * 0.6) bad.push(`only ${hits.length} swings were read in ${total} balls`);
  if (!options.late && made.length < hits.length * 0.6) bad.push(`only ${made.length} of ${hits.length} swings hit the ball`);
  const middle = [...made].sort((a, b) => a.past - b.past)[made.length >> 1];
  if (middle && middle.past > 0.3) bad.push(`the ball is hit ${middle.past} m past the bat`);
  const off = Math.max(0, ...made.map((h) => h.off || 0));
  if (off > 0.45) bad.push(`at a hit the bat is up to ${off} m from the ball`);
  if (errors.length) bad.push(errors[0]);
  for (const b of bad) console.log(`FAIL ${b}`);
  failed = bad.length > 0;
  if (!failed) console.log(`PASS cricket on screen: ${hits.length} swings in ${total} balls, ${made.length} hits, bat and ball at most ${off} m apart, ${end.most.calls} draws, ${Math.round(end.most.triangles / 1000)}k triangles`);
} catch (e) { console.log(`FAIL cricket on screen: ${e.stack} ${errors[0] || ''}`); } finally { await browser.close().catch(() => {}); web.close(); }
process.exit(failed ? 1 : 0);
