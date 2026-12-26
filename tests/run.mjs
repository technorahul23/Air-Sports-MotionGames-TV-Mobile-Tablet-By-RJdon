// Pairs the real TV and phone pages through a PeerJS server on this computer.
// "node run.mjs" runs every local scenario and the tests in the other files. Add names to run only those, or --shots to save pictures.
// "node run.mjs public" also checks the real PeerJS server.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { PeerServer } from 'peer';
import jsQR from 'jsqr';
import { serve } from './serve.mjs';
import { replay } from './replay.mjs';

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!only.length) { await import('./unit.mjs'); await import('./whole.mjs'); } // the rules first. When only some tests are asked for, only those run
const shots = process.argv.includes('--shots') ? fileURLToPath(new URL('./shots/', import.meta.url)) : null;
if (shots) mkdirSync(shots, { recursive: true });
// Recordings are kept with --keep, and whenever a swing was missed
const keep = process.argv.includes('--keep');
const save = (name, data) => { mkdirSync(new URL('./shots/', import.meta.url), { recursive: true }); writeFileSync(new URL(`./shots/${name}.json`, import.meta.url), JSON.stringify(data)); };
const chrome = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);

const web = await serve();
const PEER_PORT = 9000 + (process.pid % 900);
const peerServer = await new Promise((ok) => { let s; PeerServer({ port: PEER_PORT, host: '127.0.0.1', path: '/' }, (x) => { s = x; ok(s); }); });
const address = `http://localhost:${web.address().port}/?peerport=${PEER_PORT}&seconds=2&nocache`; // nocache: no service worker, so that the pages always come from this server and can be swapped for stand-ins
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--use-fake-device-for-media-stream=fps=30', '--use-fake-ui-for-media-stream', '--autoplay-policy=user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio'],
});

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'; // the first page tells a phone by this and by touch
const mine = new AsyncLocalStorage(); // the pages each scenario opened, closed when it ends so they can't slow the next one
const pageErrors = []; // printed if anything fails
// Every page gets its own profile, like a separate device. "profile" is another page: open one more on the same device.
async function device(viewport, before, profile = null) {
  const context = profile ? profile.browserContext() : await browser.createBrowserContext();
  if (!profile) mine.getStore().push(context);
  const page = await context.newPage();
  await page.setViewport(viewport);
  page.asked = [];
  page.errors = [];
  page.replies = [];
  page.on('response', (r) => { const h = new URL(r.url()).hostname; if (h) page.replies.push(h); });
  page.on('request', (r) => page.asked.push(new URL(r.url())));
  page.on('pageerror', (e) => { page.errors.push(e.message); if (!pageErrors.includes(e.message)) pageErrors.push(e.message); });
  if (before) await before(page);
  return page;
}
const text = (page, sel) => page.$eval(sel, (e) => (e.closest('[hidden]') ? '' : e.textContent));
const until = (page, sel, re, ms = 12000) => page.waitForFunction(
  (s, src) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]') && new RegExp(src).test(e.textContent); },
  { timeout: ms }, sel, re.source,
).catch(async () => { throw new Error(`${sel} never matched ${re}. It says "${await text(page, sel).catch(() => 'nothing')}"`); });

async function openTv({ draw = false, url = address, before } = {}) {
  const page = await device({ width: 1280, height: 720 }, async (p) => {
    if (before) await before(p);
    if (draw) return;
    await p.setRequestInterception(true); // only one scenario draws, to keep this computer responsive
    p.on('request', (r) => (r.url().endsWith('/scene.js') ? r.abort() : r.continue()));
  });
  await page.goto(url);
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'play');
  if (draw && shots) await page.screenshot({ path: shots + 'launch.png' });
  // The screen check is a small button. A remote control must be able to reach it
  for (let i = 0, on = 'play'; i < 6 && on !== 'check'; i++) { await page.keyboard.press({ enter: 'ArrowLeft', shots: 'ArrowRight' }[on] || 'ArrowDown'); on = await page.evaluate(() => document.activeElement.id); }
  assert.equal(await page.evaluate(() => document.activeElement.id), 'check', 'the arrow keys must reach the screen check');
  await page.keyboard.press('Enter');
  await until(page, '#letters', /^[A-Z]{4}$/);
  return page;
}

async function scanQr(tv, code = '#qr canvas') {
  const { data, size } = await tv.$eval(code, (c) => ({ data: [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data], size: c.width }));
  return jsQR(new Uint8ClampedArray(data), size, size).data;
}

// Only the figure, solo and public scenarios run the real tracker: six at once swamp this computer.
const NO_TRACKER = `export const createPose = async () => ({ delegate: 'none', gone: () => !!window.gone, tracker: { detectForVideo: () => ({ landmarks: [], close() {} }), setOptions: async () => {}, close() {} } });`;
async function openPhone(url, before, track = false, profile = null) {
  const page = await device({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, async (p) => {
    await p.setUserAgent(ANDROID);
    if (before) await before(p);
    if (track) return;
    await p.setRequestInterception(true);
    p.on('request', (r) => (r.url().endsWith('/js/pose.js') ? r.respond({ contentType: 'text/javascript', body: NO_TRACKER }) : r.continue()));
  }, profile);
  await page.goto(url);
  return page;
}

// Drags a finger across the pad and checks that the TV's dot ends up in the same place.
async function drag(phone, tv, x, y) {
  await phone.$eval('#fingers', (e) => { document.querySelector('#more').open = e.open = true; e.scrollIntoView({ block: 'center' }); });
  const measure = async () => (await phone.$('#pad')).boundingBox();
  let box = await measure();
  for (let same = 0; same < 3;) { await pause(100); const b = await measure(); same = b.y === box.y ? same + 1 : 0; box = b; } // still scrolling
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  await phone.touchscreen.touchStart(...at(0.5, 0.5));
  box = await measure(); // it holds still from here: nothing on the page changes while a finger is on it
  for (let i = 1; i <= 8; i++) await phone.touchscreen.touchMove(...at(0.5 + ((x - 0.5) * i) / 8, 0.5 + ((y - 0.5) * i) / 8));
  await tv.waitForFunction((fx, fy) => {
    const m = /translate3d\(([\d.]+)px, ([\d.]+)px/.exec(document.querySelector('#dot').style.transform);
    return !!m && Math.abs(m[1] / innerWidth - fx) < 0.02 && Math.abs(m[2] / innerHeight - fy) < 0.02;
  }, { timeout: 5000 }, x, y).catch(async () => { const [dot, spot] = [await tv.$eval('#dot', (e) => `${e.hidden} ${e.style.transform}`), await phone.evaluate((px, py) => { const e = document.querySelector('#pad'), top = document.elementFromPoint(px, py), n = document.querySelector('#advice'); return `${Math.round(e.getBoundingClientRect().y)}, touched ${e.classList.contains('used')}, on top ${top?.id || top?.parentElement?.id || top?.tagName}, notice ${!n.hidden}, status "${document.querySelector('#status').textContent}"`; }, ...at(0.5, 0.5))]; throw new Error(`the dot did not follow the finger: dot ${dot}, pad was ${JSON.stringify(box)}, is ${spot}`); });
  if (!drag.keepDown) await phone.touchscreen.touchEnd();
}
// A phone whose camera sees the 3D figure instead of a room
const withFigure = (page) => page.evaluateOnNewDocument(() => {
  navigator.mediaDevices.getUserMedia = async () => (window.figure = await import('/js/figure.mjs')).stream();
  window.blocked = [];
  addEventListener('securitypolicyviolation', (e) => window.blocked.push(e.blockedURI));
  const every = window.setInterval; // MediaPipe reports once a minute. Hurry it up, to see it being blocked.
  window.setInterval = (f, ms, ...a) => every(f, ms === 60000 ? 3000 : ms, ...a);
  const make = URL.createObjectURL;
  URL.createObjectURL = (b) => { if (b.type === 'application/json') b.text().then((s) => { window.saved = s; }); return make(b); };
});
// A tracker that sees one made-up person, whose hands go where the test says: window.swing('smash'), or 'bat' for a cricket stroke with both hands
const PERSON = `import { pose, shotPath, curve, ease, lerp, READY } from '/js/body.mjs';
  const GUARD = [0.1, 0.85], LIFTED = [0.35, -0.05], stroke = curve([LIFTED, [0.3, 0.6], [0, 0.95], [-0.5, 0.55]]);
  const bat = { end: 1600, hand: (t) => (t < 400 ? lerp(GUARD, LIFTED, ease(t / 400)) : t < 650 ? stroke(ease((t - 400) / 250)) : t < 1000 ? stroke(1) : lerp(stroke(1), GUARD, ease((t - 1000) / 600))) };
  let path = null, from = 0;
  window.swing = (name) => { path = name === 'bat' ? bat : shotPath(name, 0, 280); from = performance.now(); };
  window.stance = {}; // what else the test wants of them: { hand, other, x, y, torso }
  const look = () => {
    const s = performance.now() - from, hand = path && s < path.end ? path.hand(s) : path === bat ? GUARD : READY;
    if (window.dance) return window.dance(performance.now(), pose);
    return pose({ ...(path === bat ? { hand, other: [0.12 - hand[0], hand[1] - 0.05] } : { hand }), ...window.stance });
  };
  // window.busy: ms that each picture takes, as on a slow device
  export const createPose = async () => ({ delegate: 'none', gone: () => !!window.gone, tracker: { setOptions: async () => {}, close() {}, detectForVideo: () => { const end = performance.now() + (window.busy || 0); while (performance.now() < end); return { landmarks: [look()] }; } } });`;
// The game on a TV, with such a person in front of a paired phone. press() presses a button on the phone, by its first words
async function openGame(saved = {}) {
  const tv = await device({ width: 1280, height: 720 }, async (p) => {
    await withWords(p);
    await p.evaluateOnNewDocument((more) => { if (!localStorage.getItem('airsports')) localStorage.setItem('airsports', JSON.stringify({ settings: { graphics: 'tv' }, ...more })); }, saved);
  });
  await tv.goto(address);
  await tv.waitForFunction(() => document.activeElement && document.activeElement.id === 'play');
  await tv.keyboard.press('Enter');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.m-code')?.textContent.replace(/·/g, '')), { timeout: 30000 });
  if (shots) { await pause(1500); await tv.screenshot({ path: shots + 'game-pair.png' }); }
  const url = await scanQr(tv, '.m-qr canvas');
  assert.equal(new URL(url).hash, `#join=${await text(tv, '.m-code')}`);
  const phone = await personPhone(url);
  return { tv, phone, press: presser(phone) };
}
const personPhone = (url) => openPhone(url, async (p) => {
  await p.setRequestInterception(true);
  p.on('request', (q) => (q.url().endsWith('/js/pose.js') ? q.respond({ contentType: 'text/javascript', body: PERSON }) : q.continue()));
}, true);
function presser(phone) {
  return async (words, ms = 25000) => {
    await phone.waitForFunction((w) => { // on a busy computer the set-up screen offers "Play anyway", and anybody would press that
      const all = [...document.querySelectorAll('#remote button')].filter((b) => b.offsetParent), go = all.find((b) => /^Play anyway/.test(b.textContent));
      if (go && !window.pressed) { window.pressed = true; setTimeout(() => { window.pressed = false; }, 3000); go.click(); }
      return all.some((b) => b.textContent.startsWith(w));
    }, { timeout: ms }, words)
      .catch(async () => { throw new Error(`the phone never showed "${words}" but "${await text(phone, '#remote')}"`); });
    await phone.evaluate((w) => [...document.querySelectorAll('#remote button')].find((b) => b.offsetParent && b.textContent.startsWith(w)).click(), words);
  };
}
// Remembers every word drawn on a canvas
const withWords = (page) => page.evaluateOnNewDocument(() => {
  window.words = new Set();
  const { fillText } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.words.add(s); return fillText.call(this, s, ...a); };
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const screen = (tv, id, ms = 12000) => tv.waitForFunction((n) => window.airsports.game.screen === n, { timeout: ms }, id).catch(async () => { throw new Error(`the TV never showed the screen "${id}" but "${await tv.evaluate(() => window.airsports.game.screen)}"`); });
const clean = (...pages) => { for (const p of pages) assert.deepEqual(p.errors, []); };

const scenarios = {
  // The whole path: press play, scan, camera, pair, move the dot, speed test, report. Then a stranger tries to join.
  async pairing() {
    const tv = await openTv({ draw: true });
    const url = await scanQr(tv);
    assert.equal(new URL(url).hash, `#join=${await text(tv, '#letters')}`);
    const phone = await openPhone(url);
    await until(phone, '#status', /Connected to TV/);
    await until(phone, '#camera', /\d+×\d+, \d+ FPS/);
    await drag(phone, tv, 0.8, 0.3);
    assert.ok(await tv.evaluate(() => document.querySelector('#swap').hidden || !/testing/.test(document.querySelector('#r-speed').textContent)), 'the players view must not interrupt the speed test');
    await drag(phone, tv, 0.15, 0.85);
    await until(tv, '#r-link', /^direct, \d+ ms/);
    assert.doesNotMatch(await text(tv, '#r-link'), /slow link/);
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) await tv.keyboard.press(key);
    await tv.click('#sound');
    await until(tv, '#r-sound', /did you hear/);
    await tv.click('#heard');
    await until(tv, '#v-title', /works|Laptop/, 30000);
    await until(phone, '#report pre', /4 Speed: 720p.*draw calls/s);
    const report = await text(phone, '#report pre');
    assert.match(report, /arrows yes, OK yes, pointer yes/);
    assert.match(report, /Sound: heard/);
    const [, calls, triangles] = /\[(\d+) draw calls, (\d+) triangles\]/.exec(report).map(Number);
    if (!/540p/.test(report)) assert.ok(calls >= 52 && calls < 60 && triangles >= 44000 && triangles < 50000, `scene costs ${calls} calls, ${triangles} triangles`);
    assert.ok(!phone.asked.some((u) => /three|scene\.js|tv\.js/.test(u.pathname)), 'the phone must not load the 3D engine');
    assert.ok(!tv.asked.some((u) => /mediapipe|phone\.js/.test(u.pathname)), 'the TV must not load the phone page');
    const outside = [...phone.asked, ...tv.asked].filter((u) => !['localhost', ''].includes(u.hostname));
    assert.deepEqual(outside.map(String), [], 'nothing may load from another site');
    if (shots) {
      drag.keepDown = true;
      await drag(phone, tv, 0.62, 0.42);
      await tv.screenshot({ path: shots + 'tv.png' });
      await phone.screenshot({ path: shots + 'phone.png' });
    }
    const stranger = await openPhone(url);
    await until(stranger, '#help h3', /paired with another phone/);
    assert.match(await text(phone, '#status'), /Connected/);
    clean(tv, phone, stranger);
    return `scene ${calls} draw calls, ${triangles} triangles`;
  },

  // Rule 2: with the pose connection blocked, positions switch to the reliable one after 3 seconds.
  async blocked() {
    const tv = await openTv();
    const phone = await openPhone(await scanQr(tv), (p) => p.evaluateOnNewDocument(() => {
      const { createDataChannel, setRemoteDescription } = RTCPeerConnection.prototype;
      const stuck = new WeakSet();
      RTCPeerConnection.prototype.createDataChannel = function (label, o) { if (label === 'pose') stuck.add(this); return createDataChannel.call(this, label, o); };
      RTCPeerConnection.prototype.setRemoteDescription = function (d) { return stuck.has(this) ? new Promise(() => {}) : setRemoteDescription.call(this, d); };
    }));
    await until(phone, '#status', /Connected to TV/);
    const from = Date.now();
    await until(phone, '#path', /slow link/);
    const waited = Date.now() - from;
    await until(phone, '#advice', /Slow link/);
    await drag(phone, tv, 0.7, 0.6);
    await until(tv, '#r-link', /slow link/);
    clean(tv, phone);
    return `switched after ${(waited / 1000).toFixed(1)} s`;
  },

  // A locked phone needs one tap. A phone that is gone brings the QR code back, and a new phone can join.
  async dropouts() {
    const tv = await openTv();
    const url = await scanQr(tv);
    const phone = await openPhone(url);
    await until(phone, '#status', /Connected to TV/);
    const hide = (v) => phone.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true);
    await new Promise((r) => setTimeout(r, 3200));
    await hide(false);
    await until(phone, '#resume', /Tap to resume/);
    await phone.tap('#resume');
    await until(phone, '#status', /Connected to TV/);
    await phone.reload(); // the same phone may come straight back
    await until(phone, '#status', /Connected to TV/);
    await drag(phone, tv, 0.3, 0.3);
    await phone.close();
    await until(tv, '#linked', /Phone lost/);
    await until(tv, '#letters', /^[A-Z]{4}$/, 16000);
    const second = await openPhone(await scanQr(tv));
    await until(second, '#status', /Connected to TV/);
    await drag(second, tv, 0.6, 0.2);
    clean(tv, second);
  },

  // Graphics that crash during the speed test must never count as a pass.
  async crash() {
    const tv = await openTv({ draw: true, url: address.replace('seconds=2', 'seconds=8') }); // long enough to be still busy with it, also on a slow computer
    await tv.waitForSelector('#stage canvas');
    await new Promise((r) => setTimeout(r, 1000));
    await tv.$eval('#stage canvas', (c) => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await until(tv, '#v-title', /crashed/);
    assert.match(await text(tv, '#r-speed'), /graphics crashed/);
    clean(tv);
  },

  // Plain-English help, and typing the code by hand.
  async help() {
    const tv = await openTv();
    await until(tv, '#v-title', /crashed/); // the 3D scene is blocked here
    for (const [width, height] of [[1280, 720], [960, 540], [1920, 1080], [1536, 730]]) {
      await tv.setViewport({ width, height });
      const fits = await tv.evaluate(() => {
        document.querySelector('#r-speed').textContent = '720p: 31 FPS (slowest 28); 720p, no edge smoothing: 38 FPS (slowest 33); 540p, lighter scene: 47 FPS (slowest 41)';
        document.querySelector('#r-chip').textContent = 'Mali-G52 MC1, OpenGL ES 3.2 with a long name';
        const [a, b, c] = ['.results', '.pair', '.verdict'].map((q) => document.querySelector(q).getBoundingClientRect());
        return a.right <= b.left && a.bottom <= c.top && b.bottom <= c.top && c.bottom <= innerHeight * 0.955 && a.top >= innerHeight * 0.045;
      });
      assert.ok(fits, `panels overlap or leave the safe margin at ${width}x${height}`);
    }
    if (shots) await tv.screenshot({ path: shots + 'tv-waiting.png' });
    // Rule 3: "swing started" comes up to four times, and only the first copy counts.
    const heard = await tv.evaluate(async () => {
      const { TvLink } = await import('/js/net.js');
      const l = new TvLink(), got = [];
      l.on('start', (e) => got.push(`${e.player}:${e.id}`));
      for (const [player, id] of [[0, 1], [0, 1], [1, 1], [0, 1], [0, 2], [0, 1], [1, 1], [0, 2], [7, 3]]) l.swing({ player, id, at: 0 });
      return got.join(' ');
    });
    assert.equal(heard, '0:1 1:1 0:2');
    const odd = await tv.evaluate(async () => {
      const { PhoneLink, TvLink } = await import('/js/net.js');
      const { PONG } = await import('/js/packets.js');
      const p = new PhoneLink('AAAA');
      for (let id = 1; id < 5; id++) p.sendSwing({ kind: 'start', player: 0, id, at: 0 });
      p.message({ t: 'welcome', v: 'x' });
      const stale = p.repeats.length;
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      p.retry();
      delete document.hidden;
      // The phone's clock runs 1000 ms ahead, then stops for 5 s while it sleeps
      const l = new TvLink(), pong = (ahead, ping) => { const n = performance.now(); l.packet({ type: PONG, time: n - ping, clock: n - ping / 2 + ahead }); };
      for (let i = 0; i < 10; i++) pong(1000, 4);
      pong(-4000, 9);
      return { stale, state: p.state, off: Math.round(Math.abs(l.toLocal(performance.now() - 4000) - performance.now())) };
    });
    assert.deepEqual([odd.stale, odd.state], [0, 'paused']);
    assert.ok(odd.off < 20, `clock is ${odd.off} ms out after the phone slept`);
    const refuse = (p) => p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
    const phone = await openPhone(address, refuse);
    await phone.tap('#code');
    await phone.type('#letters', (await text(tv, '#letters')).toLowerCase());
    await phone.tap('form button');
    await until(phone, '#help h3', /camera is blocked/);
    await phone.tap('#skip');
    await until(phone, '#status', /Connected to TV/);
    assert.ok(!(await phone.$eval('#more', (e) => e.open)), 'the tools stay behind "More"');
    const off = await openPhone(address, (p) => p.evaluateOnNewDocument(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied by system', 'NotAllowedError')); }));
    await off.tap('#shots');
    await until(off, '#help h3', /turned off for this browser/);
    const lost = await openPhone(`${address}#join=AAAA`);
    await until(lost, '#help h3', /No TV is showing that code/, 15000);
    clean(tv, phone, lost);
  },

  // The game with a phone as camera and remote: scan, choose on the phone, stand in place, serve. Then the phone locks in the middle of the match.
  async game() {
    const { tv, phone, press } = await openGame();
    // On the first page the code was there already, and the game took over the same connection
    await press('Badminton');
    await press('How to play');
    await until(tv, '#menu', /from START to END/);
    if (shots) { await pause(600); await tv.screenshot({ path: shots + 'game-how.png' }); }
    await press('Back');
    await press('Start');
    await screen(tv, 'place');
    await tv.waitForFunction(() => document.querySelectorAll('.f-lights li').length === 3, { timeout: 15000 });
    if (shots) { await pause(1500); await tv.screenshot({ path: shots + 'game-place.png' }); await phone.screenshot({ path: shots + 'phone-place.png' }); }
    await press('Skip'); // the lesson on the court, only before the first match
    await until(phone, '#remote', /Game on/, 20000);
    const serving = () => until(tv, '.h-prompt', /Swing to serve/, 60000);
    await serving();
    await phone.evaluate(() => window.swing('drive'));
    await tv.waitForFunction(() => document.querySelector('.h-prompt').textContent !== 'Swing to serve', { timeout: 5000 }).catch(() => { throw new Error('the swing on the phone did not serve on the TV'); });
    if (shots) { await pause(600); await tv.screenshot({ path: shots + 'game-play.png' }); }
    // A locked phone stops the match. After one tap it goes on
    const hide = (v) => phone.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true);
    await pause(3200);
    await hide(false);
    await until(phone, '#resume', /Tap to resume/);
    await phone.tap('#resume');
    await until(phone, '#status', /Connected to TV/);
    await press('Pause').catch(() => {}); // already paused when the TV noticed first
    await press('Resume');
    await until(phone, '#remote', /Game on/, 8000);
    // The shot test: started on the phone, watched on the TV
    await press('Pause');
    await press('Change game');
    await press('Settings');
    await press('Shot test');
    await tv.waitForFunction(() => window.words.has('Watch: Smash'), { timeout: 20000 }).catch(() => { throw new Error('the TV never showed the lesson'); });
    if (shots) { await pause(1800); await tv.screenshot({ path: shots + 'game-learn.png' }); await phone.screenshot({ path: shots + 'game-remote.png' }); }
    await press('Stop');
    // The last game again, with exactly one press. Both screens show the same main button
    await until(phone, '.r-main', /Play badminton/i);
    assert.match(await tv.$eval('.m-home .m-btn.main', (e) => e.textContent), /Play badminton/i);
    if (shots) { await pause(700); await tv.screenshot({ path: shots + 'game-home.png' }); await phone.screenshot({ path: shots + 'phone-home.png' }); }
    await press('Play badminton');
    await screen(tv, 'place');
    await until(phone, '#remote', /Game on/, 40000);
    await press('Pause');
    await press('Change game');
    assert.ok(!phone.asked.some((u) => /three|scene\.js|app\.js/.test(u.pathname)), 'the phone must not load the 3D engine');
    assert.ok(!tv.asked.some((u) => /mediapipe|eyes\.js/.test(u.pathname)), 'the TV must not load the tracker');
    clean(tv, phone);
  },

  // The code stays the same at every visit, and a phone that has been paired once joins by itself.
  async remember() {
    const screen = { width: 1280, height: 720 }, light = (p) => p.evaluateOnNewDocument(() => { if (!localStorage.getItem('airsports')) localStorage.setItem('airsports', JSON.stringify({ settings: { graphics: 'tv' } })); });
    const letters = async (p) => { await p.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.f-code')?.textContent), { timeout: 15000 }); return text(p, '.f-code'); };
    const tv = await device(screen, light);
    await tv.goto(address);
    const code = await letters(tv), url = await scanQr(tv, '.f-qr canvas');
    assert.equal(new URL(url).hash, `#join=${code}`, 'the QR code is on the first page');
    assert.ok(!tv.asked.some((u) => /three|app\.js/.test(u.pathname)), 'the first page must not load the 3D engine');
    const phone = await openPhone(url);
    await until(phone, '#status', /Connected to TV/);
    await until(tv, '.f-scan', /Phone connected/);
    // The TV's page is opened again: the same code, and the phone is back without a touch
    await tv.reload();
    await until(tv, '.f-scan', /Phone connected/, 25000);
    assert.equal(await tv.$eval('.f-qr canvas', (c) => c.dataset.url), url, 'the code changed');
    // The game can begin from the phone. Both show the same main button: the last game
    await phone.waitForFunction(() => /Begin without sound/.test(document.querySelector('#remote').textContent));
    await phone.evaluate(() => [...document.querySelectorAll('#remote button')].find((b) => /Begin/.test(b.textContent)).click());
    await until(phone, '.r-main', /Play badminton/i, 60000);
    await until(tv, '.m-home .m-go', /Play badminton/i);
    // The phone's page is closed, and opened at the plain address
    await phone.close();
    const again = await openPhone(address, undefined, false, phone);
    await until(again, '#status', /Connected to TV/, 20000);
    // A second tab on the same computer can't have the same code
    const tab = await device(screen, light, tv);
    await tab.goto(address);
    assert.notEqual(await letters(tab), code, 'two tabs with one code');
    // The first tab is hidden, so forgotten: a page that opens in front of it takes the code over, and the phone with it
    const hide = (v) => tv.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true);
    await tab.reload();
    await until(tab, '.f-scan', /Phone connected/, 20000).catch(async (e) => { throw new Error(`the phone never came to the page in front. ${e.message}`); });
    assert.equal(await tab.$eval('.f-qr canvas', (c) => c.dataset.url), url, 'the page in front has another code than the phone knows');
    await tv.waitForFunction((old) => window.airsports.game.screen === 'pair' && window.airsports.feed.code !== old, { timeout: 10000 }, code).catch(() => { throw new Error('the hidden page kept the code'); });
    // Back to the first tab: it takes the code back
    await tab.close();
    await hide(false);
    await tv.waitForFunction((old) => window.airsports.game.screen === 'home' && window.airsports.feed.code === old, { timeout: 25000 }, code).catch(async () => { throw new Error(`the phone never came back to the first tab: ${JSON.stringify(await tv.evaluate(() => { const { feed, game } = window.airsports; return { screen: game.screen, code: feed.code, own: feed.own?.code, state: feed.state, lent: feed.lent, asked: feed.asked }; }))}, not ${code}. The phone says "${await text(again, '#status')}"`); });
    // The TV is off: the phone waits. Then the TV comes
    await tv.close();
    await until(again, '#status', /Open the game on the TV/, 40000);
    await until(again, '#open', /Use a phone as the camera/); // it may be open there without wanting a phone
    if (shots) await again.screenshot({ path: shots + 'phone-waiting.png' });
    const later = await device(screen, light, tv);
    await later.goto(address);
    await until(later, '.f-scan', /Phone connected/, 30000);
    // Another TV: the phone forgets this one and shows its two choices
    await later.close();
    await until(again, '#other', /Another TV/, 15000);
    await again.evaluate(() => document.querySelector('#other').click());
    await again.waitForFunction(() => document.querySelector('#launch') && !document.querySelector('#launch').hidden && document.querySelector('#code').offsetParent && !document.querySelector('#play').offsetParent, { timeout: 15000 });
    clean(tv, phone, again, tab, later);

    // The pairing server says nothing when it still counts the old page as online. Then there is a new code after 4 seconds, only for this visit.
    // On this computer's own address a phone could not open the page behind a QR code, so there are only the letters
    const quiet = async (answer) => {
      const page = await device(screen, async (p) => { await light(p); await p.evaluateOnNewDocument((how) => {
        localStorage.setItem('tv', JSON.stringify({ code: 'BCDF', token: 'mine' }));
        window.asked = [];
        window.Peer = class {
          constructor(id, o) {
            Object.assign(this, { id, open: false, ears: {} });
            window.asked.push({ code: id.slice(-4), token: o.token, at: performance.now() });
            if (!id.endsWith('BCDF')) setTimeout(() => { this.open = true; this.say('open'); }, 30);
            else if (how === 'taken') setTimeout(() => { this.say('error', { type: 'unavailable-id' }); this.destroy(); }, 30);
          }
          on(n, f) { (this.ears[n] ??= []).push(f); return this; }
          off() {}
          say(n, e) { for (const f of this.ears[n] || []) f(e); }
          destroy() { if (!this.destroyed) { this.destroyed = true; this.say('disconnected'); } }
        };
      }, answer); });
      await page.goto(`http://localhost:${web.address().port}/?nocache`);
      await page.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.f-code')?.textContent) && document.querySelector('.f-code').textContent !== 'BCDF', { timeout: 9000 });
      await pause(300);
      assert.match(await text(page, '.f-note'), /https address/);
      assert.ok(await page.$eval('.f-qr', (e) => e.hidden), 'a QR code that no phone can open');
      return page.evaluate(() => ({ asked: window.asked, saved: JSON.parse(localStorage.getItem('tv')).code, now: document.querySelector('.f-code').textContent }));
    };
    const silent = await quiet('silence'), waited = silent.asked.at(-1).at - silent.asked[0].at;
    assert.ok(waited > 3500 && waited < 5500 && silent.asked[0].token === 'mine' && !silent.asked.at(-1).token, `a new code after ${Math.round(waited)} ms: ${JSON.stringify(silent.asked)}`);
    assert.equal(silent.saved, 'BCDF', 'the old code gets its next chance at the next visit');
    const taken = await quiet('taken');
    assert.deepEqual(taken.asked.map((q) => q.code === 'BCDF'), [true, true, true, false], 'somebody else has the code: two more tries');
    assert.equal(taken.saved, taken.now, 'and then another one for good');
    return `same code ${code}, a new one after ${(waited / 1000).toFixed(1)} s of silence`;
  },

  // The lesson on the court: the coach shows it, the player does it, and is told at once. Also the lights, "Play anyway", and the raised hand.
  async lesson() {
    const { tv, phone, press } = await openGame();
    const stance = (o) => phone.evaluate((q) => { window.stance = q; }, o);
    // Tracking is far too slow: the light is red and says why. After ten seconds they may play all the same
    await phone.evaluate(() => { window.busy = 85; });
    await pause(3500);
    const from = Date.now();
    await phone.evaluate(() => [...document.querySelectorAll('#remote button')].find((b) => /^Play badminton/i.test(b.textContent)).click());
    await tv.waitForFunction(() => /charger|lamp/.test(document.querySelector('.f-lights .bad')?.textContent), { timeout: 15000 }).catch(async () => { throw new Error(`the camera light was not red: "${await text(tv, '.f-lights')}"`); });
    await until(phone, '#remote', /Play anyway/, 15000);
    const waited = Date.now() - from;
    assert.ok(waited > 9500, `"Play anyway" came after ${waited} ms already`);
    if (shots) { await pause(400); await tv.screenshot({ path: shots + 'place-slow.png' }); }
    await phone.evaluate(() => { window.busy = 0; [...document.querySelectorAll('#remote button')].find((b) => /^Play anyway/.test(b.textContent)).click(); });

    // The lesson opens by itself
    await tv.waitForFunction(() => window.airsports.game.screen === 'lesson' && !document.querySelector('.t-from').hidden, { timeout: 20000 });
    const words = await tv.evaluate(() => ['.t-from', '.t-to'].map((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return [e.textContent, r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight]; }));
    assert.deepEqual(words, [['1 START', true], ['2 END', true]]);
    await until(tv, '.f-lesson', /one quick move of your hand, from START to END/);
    await tv.evaluate(() => { // how long the answer takes, from the moment the swing arrives here
      window.took = [];
      let at = 0;
      window.airsports.feed.on('shot', () => { at = performance.now(); });
      new MutationObserver(() => { if (at && /yes|no/.test(document.querySelector('.f-answer').className)) { window.took.push(performance.now() - at); at = 0; } }).observe(document.querySelector('.f-lesson'), { subtree: true, childList: true, characterData: true, attributes: true });
      window.most = { calls: 0, triangles: 0 };
      setInterval(() => { const c = window.airsports.stage.cost; window.most.calls = Math.max(window.most.calls, c.calls); window.most.triangles = Math.max(window.most.triangles, c.triangles); }, 100);
    });
    const turn = (title) => tv.waitForFunction((w) => document.querySelector('.f-lesson h1').textContent === w && /Your turn/.test(document.querySelector('.f-answer').textContent), { timeout: 20000 }, title).catch(async () => { throw new Error(`"${title}: your turn" never came, but "${await text(tv, '.f-lesson')}"`); });
    const swing = async (name, answer) => { await phone.evaluate((n) => window.swing(n), name); await until(tv, '.f-lesson', answer, 6000); };
    await turn('Serve');
    await swing('clear', /Yes! That serves/);
    await turn('Smash');
    await pause(1100);
    await swing('drive', /That was a drive.*Start higher/);
    if (shots) await tv.screenshot({ path: shots + 'lesson-wrong.png' });
    await pause(2200);
    await swing('smash', /Yes! That's a smash.*Once more/);
    if (shots) await tv.screenshot({ path: shots + 'lesson-right.png' });
    await pause(1900);
    await phone.evaluate(() => window.swing('smash'));
    await turn('High clear');
    const { took, most } = await tv.evaluate(() => ({ took: window.took, most: window.most }));
    assert.ok(Math.max(...took) < 300, `the answers came after ${took.map(Math.round)} ms`);
    assert.ok(most.calls <= 60 && most.triangles <= 50000, `the lesson costs ${most.calls} draws and ${most.triangles} triangles`);
    // The other hand held up skips the rest, and the match begins
    await stance({ other: [0.4, -1.15] });
    await until(phone, '#remote', /Game on/, 8000).catch(() => { throw new Error('the other hand held up did not skip the lesson'); });
    await stance({});
    assert.ok(await tv.evaluate(() => document.querySelector('#teach').hidden && !window.airsports.game.lesson));

    // From the pause menu, with the score kept
    await until(tv, '.h-prompt', /Swing to serve/, 20000);
    await tv.evaluate(() => { window.airsports.game.venue.match.score = [3, 2]; });
    await press('Pause');
    await screen(tv, 'pause');
    await phone.evaluate(() => document.querySelector('#place').click()); // the camera has to find them again: first into place, then the lesson
    await tv.waitForFunction(() => window.airsports.game.view.phase === 'calibrate', { timeout: 3000 });
    await press('Show me the swings');
    await screen(tv, 'place', 1000);
    await until(tv, '.f-lesson', /START to END/, 12000);
    await tv.evaluate(() => { window.states = []; window.airsports.feed.on('state', (s) => window.states.push(s)); window.airsports.feed.events.close(); }); // the link breaks for a moment: the lesson goes on
    await tv.waitForFunction(() => window.states.includes('lost') && window.states.at(-1) === 'connected', { timeout: 10000 });
    await pause(500);
    await screen(tv, 'lesson', 500);
    await press('Done');
    await until(phone, '#remote', /Game on/, 10000);
    assert.deepEqual(await tv.evaluate(() => window.airsports.game.venue.match.score), [3, 2]);

    // Home again: a hand held up for two seconds starts the last game, scratching the head does not. This time without a lesson
    await press('Pause');
    await press('Change game');
    await screen(tv, 'home');
    await stance({ hand: [0.2, -0.6] });
    await pause(3000);
    await screen(tv, 'home', 500);
    await stance({ hand: [0.45, -1.15] });
    await screen(tv, 'place', 8000); // a raised hand starts the last game
    await stance({});
    await until(phone, '#remote', /Game on/, 40000);
    assert.ok(!(await tv.evaluate(() => window.airsports.game.lesson)), 'the lesson comes by itself only once');

    // A step towards the TV takes the hips out of the picture. That is part of the game: no pause at once, first a word
    await until(tv, '.h-prompt', /Swing to serve/, 20000);
    await stance({ torso: 0.3, y: 0.36 });
    await pause(2600);
    assert.ok(await tv.evaluate(() => window.airsports.game.playing), 'one step forward paused the match');
    await screen(tv, 'pause', 12000);
    await until(tv, '.m-pause', /Step back/, 1000);
    await stance({});
    await until(phone, '#remote', /Game on/, 15000); // being back is enough

    // After a match the delay of this kind of camera is kept, and the next match begins with it
    await tv.evaluate(() => window.airsports.game.venue.onOver({ title: 'Test', stats: [] }));
    const kept = await tv.evaluate(() => JSON.parse(localStorage.getItem('airsports')).lags.link);
    assert.ok(kept.wait >= 0 && kept.wait <= 0.3 && kept.lag >= 0 && kept.lag <= 0.3, `remembered ${JSON.stringify(kept)}`);
    await press('Rematch');
    const options = await tv.evaluate(() => { const { timing, short } = window.airsports.game.venue.options; return { timing, short }; });
    assert.deepEqual(options, { timing: kept, short: true });
    clean(tv, phone);
    return `"Play anyway" after ${(waited / 1000).toFixed(0)} s, answers after ${Math.round(Math.max(...took))} ms at most, ${most.calls} draws, ${Math.round(most.triangles / 1000)}k triangles`;
  },

  // Another phone in the middle of a match, and the ways back
  async switching() {
    const { tv, phone, press } = await openGame({ settings: { graphics: 'tv', hands: ['left', 'right'] }, taught: ['cricket'] });
    const act = (...a) => tv.evaluate((q) => window.airsports.press(...q), a);
    // Back on "Get in place" calls the lesson off: nobody may hear it on the home screen
    await press('Play badminton');
    await screen(tv, 'place');
    await tv.evaluate(() => { window.said = []; window.airsports.feed.on('cue', (c) => window.said.push(c.words)); });
    await press('Back');
    await screen(tv, 'home');
    await pause(6000);
    assert.deepEqual(await tv.evaluate(() => window.said), [], 'the lesson began behind the home screen');
    await screen(tv, 'home', 500);
    // The Back key on every page of the settings
    await press('Settings');
    assert.match(await text(tv, '#menu .m-settings'), /Use the big screen's camera/);
    if (shots) { await pause(600); await tv.screenshot({ path: shots + 'game-settings.png' }); await phone.screenshot({ path: shots + 'phone-settings.png' }); }
    await press('Camera tips');
    await screen(tv, 'help');
    await tv.keyboard.press('Escape');
    await screen(tv, 'settings');
    await tv.keyboard.press('Escape');
    await screen(tv, 'home');

    // A cricket match, and the phone is gone for good
    await press('Cricket');
    await press('Start');
    await until(phone, '#remote', /Game on/, 60000);
    await tv.evaluate(() => { window.first = window.airsports.game.venue.match; });
    await press('Pause');
    await screen(tv, 'pause');
    await phone.close();
    await act('link');
    await screen(tv, 'pair');
    await until(tv, '.m-pair', /Use this device's camera.*End this game/s);
    assert.doesNotMatch(await text(tv, '.m-pair'), /Screen check/, 'the screen check would throw the match away');
    await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.m-code').textContent.replace(/·/g, '')), { timeout: 15000 });
    if (shots) { await pause(600); await tv.screenshot({ path: shots + 'game-pair-paused.png' }); }
    await tv.keyboard.press('Escape');
    await screen(tv, 'pause');
    await act('resume');
    await screen(tv, 'pair');
    // On with this computer's own camera: that one is told what is being played, too. It sees nobody here, so the match waits
    await act('camera');
    await until(tv, '.m-pause', /The camera is back/, 20000);
    assert.deepEqual(await tv.evaluate(() => { const { count, hands, sport } = window.airsports.feed.eyes.setup; return { count, hands, sport }; }), { count: 1, hands: ['left', 'right'], sport: 'cricket' });
    await act('resume');
    await screen(tv, 'place');
    await tv.keyboard.press('Escape');
    await screen(tv, 'pause');
    await act('link');
    await screen(tv, 'pair');
    await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.m-code').textContent.replace(/·/g, '')), { timeout: 15000 });
    await pause(300);
    // A phone that has never been here: it's told what is being played, and sees the player in place before the match goes on
    const other = await personPhone(await scanQr(tv, '.m-qr canvas')), go = presser(other);
    await until(other, '#remote', /The camera is back/, 20000);
    await other.waitForFunction(() => JSON.parse(localStorage.getItem('setup'))?.hands.join() === 'left,right', { timeout: 5000 });
    await go('Resume');
    await until(other, '#remote', /Game on/, 40000);
    await tv.waitForFunction(() => window.airsports.game.playing, { timeout: 8000 }); // after three, two, one
    assert.ok(await tv.evaluate(() => { const { game } = window.airsports; return game.view.phase === 'play' && game.venue.match === window.first; }), 'the same match goes on');
    await tv.evaluate(() => { window.lifts = []; window.airsports.feed.on('shot', (e) => window.lifts.push(e.lift)); });
    for (let i = 0; i < 5 && !(await tv.evaluate(() => window.lifts.length)); i++) { await other.evaluate(() => window.swing('bat')); await pause(2000); }
    assert.ok(await tv.evaluate(() => window.lifts.length && window.lifts.every(Number.isFinite)), 'the new phone must read a bat and not a racket'); // only a bat has a lift

    // Mouse and keys have a card of their own, so the lesson and the practice balls are still to come for the camera
    await go('Pause');
    await go('Change game');
    await tv.evaluate(() => { const { settings, store } = window.airsports; settings.mode = 'coop'; store.taught.length = 0; });
    await go('Cricket');
    await go('Back');
    assert.doesNotMatch(await tv.evaluate(() => window.airsports.game.shown.items[0].sub), /Two/, 'cricket has no two on the same side');
    await act('keys');
    await act('cricket');
    await act('start');
    await screen(tv, 'how');
    await act('start');
    await tv.waitForFunction(() => window.airsports.game.playing, { timeout: 8000 });
    await tv.evaluate(() => window.airsports.game.venue.onOver({ title: 'Test', stats: [] }));
    assert.deepEqual(await tv.evaluate(() => window.airsports.store.taught), ['cricket keys', 'nets keys']);
    clean(tv, phone, other);
  },

  // Every page that takes the place of the first one leads back to it, by its own button and by the phone's Back button
  async back() {
    const page = await openPhone(address), first = () => page.waitForFunction(() => document.querySelector('#launch') && !document.querySelector('#launch').hidden, { timeout: 10000 });
    for (const [open, shown] of [['#code', '#letters'], ['#shots', '#picture'], ['#check', '#letters']]) {
      for (const way of ['button', 'phone']) {
        await first();
        await page.evaluate((q) => document.querySelector(q).click(), open);
        await page.waitForSelector(shown, { timeout: 15000 });
        const own = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((q) => q.offsetParent && q.textContent === 'Back'); if (b) b.id = 'way-out'; return !!b; });
        if (way === 'button' && own) await page.tap('#way-out');
        else { assert.ok(way === 'phone' || open === '#check', `no Back button behind ${open}`); await page.goBack().catch(() => {}); }
      }
    }
    await first();
    assert.equal(new URL(page.url()).origin, new URL(address).origin);
  },

  // A workout with a made-up person: their own figure beside the coach moves like a mirror, and the repeats are counted.
  async coach() {
    const { tv, phone, press } = await openGame({ taught: ['workout'] });
    await press('Workout');
    await press('Start');
    await until(phone, '#remote', /Game on/, 60000);
    await tv.waitForFunction(() => window.airsports.game.venue.coaching, { timeout: 20000 });
    const name = await tv.evaluate(() => window.airsports.game.venue.gym.workout.part.name), kcal = () => tv.evaluate(() => window.airsports.game.effort.people[0].swing);
    // Raise the right hand: the hand on the right of the screen goes up. The figure looks at the camera, so that is its left one
    const hands = () => tv.evaluate(() => { const { p } = window.airsports.game.venue.gym.me; return [p[10 * 3 + 1], p[15 * 3 + 1]]; });
    await phone.evaluate(() => { window.stance = { hand: [0.5, -1.1], other: [0.45, 1.05] }; });
    await pause(1500);
    const [right, left] = await hands();
    assert.ok(left > right + 0.7, `the wrong hand went up: right ${right.toFixed(2)} m, left ${left.toFixed(2)} m`);
    if (shots) await tv.screenshot({ path: shots + 'coach.png' });
    // Big circles with both arms, once every two seconds
    await phone.evaluate(() => { window.dance = (t, pose) => { const a = (t / 2000) * 2 * Math.PI, at = [0.42 + 0.5 * Math.abs(Math.sin(a)) + 0.12, -1.05 * Math.cos(a)]; return pose({ hand: at, other: at }); }; });
    const count = () => tv.evaluate(() => window.airsports.game.venue.gym.workout.count);
    const before = await count();
    await pause(9000);
    const after = await count();
    assert.ok(after >= before + 3, `${name}: ${after - before} repeats counted in 9 seconds of arm circles`);
    assert.equal(await kcal(), 0, 'the arms of an exercise are no swings');
    if (shots) await tv.screenshot({ path: shots + 'coach-circles.png' });
    clean(tv, phone);
    return `${name}: ${after - before} counted in 9 s`;
  },

  // Cricket with the phone: strokes with an empty hand must reach the batter on the TV.
  async innings() {
    const { tv, phone, press } = await openGame();
    await press('Cricket');
    await press('Start');
    await until(tv, '#menu', /both hands together/);
    await press('Play'); // the "How to play" card, only before the first game of a sport
    await until(phone, '#remote', /Game on/, 60000); // the stadium is built first
    assert.equal(await tv.evaluate(() => window.airsports.game.venue.options.nets), 3, 'the first match begins with three practice balls');
    const told = () => tv.evaluate(() => (/TOO EARLY|TOO LATE|PERFECT|A BIT|GOOD|EDGE/i.exec(`${document.querySelector('.h-call').textContent} ${document.querySelector('.h-time b')?.textContent}`) || [''])[0]);
    let word = '', swings = 0;
    for (const end = Date.now() + 60000; !word && Date.now() < end;) {
      swings++;
      await phone.evaluate(() => window.swing('bat'));
      for (let i = 0; i < 9 && !word; i++) { await pause(200); word = await told(); }
    }
    if (shots) await tv.screenshot({ path: shots + 'innings.png' });
    assert.ok(word, `${swings} strokes on the phone, and the batter never swung`);
    clean(tv, phone);
    return `"${word}" after ${swings} strokes`;
  },

  // The game on one device: its own camera, and the real tracker working in the background while the game draws.
  async alone() {
    const page = await device({ width: 1280, height: 720 }, async (p) => {
      await withFigure(p);
      await p.evaluateOnNewDocument(() => {
        if (!localStorage.getItem('airsports')) localStorage.setItem('airsports', JSON.stringify({ settings: { graphics: 'tv', perf: 'on', source: 'camera' } })); // who played alone the last time doesn't need the pairing server
        window.looked = 0; // pictures given to a tracker in a worker
        const { postMessage } = Worker.prototype;
        Worker.prototype.postMessage = function (m, ...a) { if (m && m.job === 'look') window.looked++; return postMessage.call(this, m, ...a); };
      });
    });
    await page.goto(address);
    await page.waitForFunction(() => !document.querySelector('#launch').hidden);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cast', 'the last way of playing is the lit button');
    await page.click('#cast');
    const press = async (words, ms = 40000) => {
      await page.waitForFunction((w) => {
        const all = [...document.querySelectorAll('#menu button')].filter((b) => b.offsetParent), go = all.find((b) => /^Play anyway/.test(b.textContent));
        if (go && !window.pressed) { window.pressed = true; go.click(); }
        return all.some((b) => b.textContent.startsWith(w));
      }, { timeout: ms }, words)
        .catch(async () => { throw new Error(`the game never showed "${words}" but "${await text(page, '#menu')}"`); });
      await page.evaluate((w) => [...document.querySelectorAll('#menu button')].find((b) => b.offsetParent && b.textContent.startsWith(w)).click(), words);
    };
    await press('Play badminton');
    await press('Skip', 90000); // the lesson on the court, only before the first match. On a busy computer "Play anyway" comes first, and is pressed
    await until(page, '.h-prompt', /Swing to serve/, 90000);
    await pause(1000);
    let tries = 0;
    for (let served = false; !served;) {
      assert.ok(tries++ < 3, `three swings and no serve. ${await text(page, '.h-perf')}`);
      await page.evaluate(() => window.figure.perform('drive', 300));
      served = await page.waitForFunction(() => document.querySelector('.h-prompt').textContent !== 'Swing to serve', { timeout: 2500 }).then(() => true, () => false);
    }
    await pause(1500);
    const speed = await text(page, '.h-perf');
    if (shots) await page.screenshot({ path: shots + 'alone.png' });
    // Tracking falls behind what the camera sends: the picture gives way. In a dim room, where the camera itself is slow, it doesn't
    const gave = await page.evaluate(async () => {
      const { feed, stage } = window.airsports, tries = [];
      let made = null;
      Object.defineProperty(feed, 'phonePerf', { get: () => made, set() {} });
      for (const [fps, camera] of [[22, 23], [22, 30]]) {
        let n = 0;
        made = { fps, camera, ms: 40, on: 'CPU' };
        stage.lower = () => { n++; };
        await new Promise((ok) => setTimeout(ok, 6500));
        tries.push(n);
      }
      return tries;
    });
    assert.deepEqual(gave, [0, 1], 'when the picture gives way to the tracker');
    assert.ok(await page.evaluate(() => window.looked) > 30, 'the tracker must work in the background');
    assert.ok(!page.asked.some((u) => /peerjs|\/pose\.js/.test(u.pathname)), 'no pairing, and no tracker on the page');
    assert.deepEqual(page.replies.filter((h) => h !== 'localhost'), [], 'nothing may leave for another site');
    clean(page);
    return `served with swing ${tries}. ${speed.replace(/\s+/g, ' ')}`;
  },

  // The real tracker watches a 3D figure play every shot, and the TV shows it.
  async figure() {
    const tv = await openTv({ before: withWords });
    const phone = await openPhone(await scanQr(tv), withFigure, true);
    await until(phone, '#status', /Connected to TV/);
    await phone.waitForFunction(() => !document.querySelector('#test').disabled, { timeout: 40000 });
    await tv.waitForFunction(() => { const b = document.querySelector('#swap'); return b && !b.hidden; }, { timeout: 20000 });
    await tv.click('#swap');
    await tv.waitForFunction(() => document.body.classList.contains('practice') && !document.querySelector('#players').hidden);
    await phone.evaluate(() => { document.querySelector('#more').open = true; });
    await phone.click('#record');
    const asked = [];
    for (let i = 0; i < 3; i++) {
      for (const name of ['smash', 'clear', 'drive', 'backhand', 'drop']) {
        const ms = name === 'drop' ? 220 : 280 + 20 * i;
        const at = await phone.evaluate((n, m) => window.figure.perform(n, m), name, ms);
        asked.push({ want: name === 'backhand' ? 'drive' : name, name, at });
        if (shots && name === 'smash' && i === 1) {
          await pause(1050);
          await Promise.all([tv.screenshot({ path: shots + 'tv-smash.png' }), phone.screenshot({ path: shots + 'phone-tracking.png' })]);
        }
        await pause(name === 'drop' ? 1700 : 1900);
      }
    }
    const from = await phone.evaluate(() => performance.now());
    await phone.evaluate(() => window.figure.idle('scratching my head'));
    await pause(6200);
    await phone.click('#record');
    await phone.waitForFunction(() => window.saved);
    const data = JSON.parse(await phone.evaluate(() => window.saved));
    const live = data.marks.filter((m) => m.kind === 'shot');
    const again = replay(data).shots;
    const zero = asked[0].at - (live[0] ? live[0].t : 0); // both start with the first swing
    const read = asked.map((a) => { const s = live.filter((m) => Math.abs(m.t + zero - a.at) < 700); return { ...a, got: s.map((q) => `${q.type} ${q.speed}`).join('+') || 'nothing', ok: s.length === 1 && s[0].type === a.want }; });
    const good = read.filter((r) => r.ok).length;
    const wild = live.filter((m) => m.t + zero > from).length;
    if (keep || good < asked.length || wild) save(`figure-${process.pid}`, { ...data, asked });
    const track = await text(tv, '#r-track').catch(() => '');
    const facts = `${good}/${asked.length} shots read, ${wild} false, ${data.frames.length} frames; ${await tv.$eval('#r-track', (e) => e.textContent)}`;
    if (good < asked.length || process.argv.includes('--list')) console.log(read.map((r) => `  ${r.name}: ${r.got}`).join('\n'));
    const times = data.frames.map((f) => f.t ?? f[0]), gaps = times.slice(1).map((v, i) => v - times[i]).sort((p, q) => q - p);
    const late = live.filter((m) => m.t + zero > from).map((m) => `${m.type} ${m.speed}, ${Math.round(m.t + zero - from)} ms in`).join('; ');
    assert.equal(wild, 0, `scratching the head made a swing (${late}). ${facts}. Longest gaps between frames ${gaps.slice(0, 5).map(Math.round)} ms`);
    assert.ok(good >= asked.length - 1, facts);
    assert.deepEqual(again.map((s) => s.type), live.map((s) => s.type), 'a replayed recording must read the same');
    const words = await tv.evaluate(() => [...window.words]);
    for (const w of ['SMASH!', 'CLEAR!', 'DRIVE!', 'DROP!']) assert.ok(words.includes(w), `the TV never showed ${w}`);
    const blocked = await phone.evaluate(() => window.blocked);
    assert.ok(blocked.some((u) => /googleapis/.test(u)), 'MediaPipe should have tried to report, and been blocked');
    assert.deepEqual(phone.replies.filter((h) => h !== 'localhost'), [], 'nothing may leave for another site');
    clean(tv, phone);
    return facts;
  },

  // Things people do at the wrong moment: press twice, change players while loading, lose the camera, stop half way.
  async mishaps() {
    const page = await device({ width: 390, height: 844 }, async (p) => {
      await withWords(p);
      await p.evaluateOnNewDocument(() => {
        const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.cameras = 0;
        navigator.mediaDevices.getUserMedia = (o) => ask(o).then((s) => { window.cameras++; return s; }); // a wish that this camera can't fulfil opens nothing
        const make = URL.createObjectURL;
        URL.createObjectURL = (b) => { if (b.type === 'application/json') b.text().then((s) => { window.saved = s; }); return make(b); };
      });
      await p.setRequestInterception(true);
      p.on('request', (r) => (r.url().endsWith('/js/pose.js') ? r.respond({ contentType: 'text/javascript', body: `import { pose } from '/js/body.mjs';
        export const createPose = async (n) => { window.loading = true; window.gone = false; window.trackers = (window.trackers || 0) + 1; await new Promise((ok) => setTimeout(ok, 1500)); let count = n;
          return { delegate: 'none', gone: () => !!window.gone, tracker: { setOptions: async (o) => { count = window.looksFor = o.numPoses; }, close() {},
            detectForVideo: () => ({ landmarks: (count === 2 ? [0.36, -0.36] : [0]).map((x) => pose({ x })), close() {} }) } }; };` }) : r.continue()));
    });
    await page.goto(address);
    await page.waitForFunction(() => !document.querySelector('#launch').hidden);
    await page.evaluate(() => { const b = document.querySelector('#shots'); b.click(); b.click(); });
    await page.waitForFunction(() => window.loading);
    await page.select('#count', '2');
    await page.waitForFunction(() => !document.querySelector('#test').disabled, { timeout: 12000 }).catch(() => { throw new Error('two players chosen while loading never got ready'); });
    assert.equal(await page.evaluate(() => window.looksFor), 2);
    assert.equal(await page.evaluate(() => window.cameras), 1, 'a double press must open one camera');

    // A phone may take the graphics away from the tracker, which then finds nobody without any error
    await page.evaluate(() => { window.gone = true; });
    await page.waitForFunction(() => window.trackers === 2 && !window.gone, { timeout: 5000 }).catch(() => { throw new Error('tracking never started again after the graphics were lost'); });
    await page.waitForFunction(() => !document.querySelector('#test').disabled);

    await page.click('#test');
    await page.waitForFunction(() => window.words.has('Put your hand in the ring'), { timeout: 30000 }); // past the example
    await page.click('#picture');
    await page.click('#test');
    await page.waitForFunction(() => window.saved, { timeout: 3000 }).catch(() => { throw new Error('stopping half way lost the recording'); });

    await page.evaluate(() => { document.querySelector('#more').open = true; });
    await page.click('#dim');
    await page.evaluate(() => { const t = document.querySelector('#video').srcObject.getVideoTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); });
    await until(page, '#help h3', /camera/i);
    assert.ok(await page.$eval('#dark', (e) => e.hidden), 'the dimmed screen must not hide the message');
    await page.click('#again');
    await page.waitForFunction(() => window.cameras === 2 && document.querySelector('#help').hidden && document.querySelector('#video').srcObject.getVideoTracks()[0].readyState === 'live');
    clean(page);
  },

  // The advice must name the right cause: a camera that sends few pictures needs light, a busy device needs a charger.
  async slow() {
    const said = [];
    for (const [fps, busy, want] of [[10, 0, /Only \d+ pictures a second\. Turn on more light/], [30, 85, /Tracking is slow, \d+ a second\. Plug in/]]) {
      const other = await puppeteer.launch({ executablePath: chrome, headless: true, args: [`--use-fake-device-for-media-stream=fps=${fps}`, '--use-fake-ui-for-media-stream', '--mute-audio'] });
      try {
        const page = await other.newPage();
        await withWords(page);
        await page.setRequestInterception(true);
        page.on('request', (q) => (q.url().endsWith('/js/pose.js') ? q.respond({ contentType: 'text/javascript', body: `import { pose } from '/js/body.mjs';
          export const createPose = async () => ({ delegate: 'none', gone: () => !!window.gone, tracker: { setOptions: async () => {}, close() {},
            detectForVideo: () => { const end = performance.now() + ${busy}; while (performance.now() < end); return { landmarks: [pose({})], close() {} }; } } });` }) : q.continue()));
        await page.goto(address);
        await page.waitForFunction(() => !document.querySelector('#launch').hidden);
        await page.click('#shots');
        await page.waitForFunction((re) => [...window.words].some((w) => new RegExp(re).test(w)), { timeout: 15000 }, want.source)
          .catch(async () => { throw new Error(`${fps} FPS camera, ${busy} ms a frame: "${await text(page, '#camera')}", "${await text(page, '#tracking')}"`); });
        said.push(await text(page, '#camera'));
      } finally { await other.close(); }
    }
    return said.join(' and ');
  },

  // Alone, with no TV: a dark room, the guided test, then two players.
  async solo() {
    const page = await device({ width: 1100, height: 820 }, async (p) => { await withFigure(p); await withWords(p); await p.evaluateOnNewDocument(() => localStorage.setItem('airsports', JSON.stringify({ settings: { source: 'camera' } }))); });
    await page.goto(address);
    await page.waitForFunction(() => !document.querySelector('#launch').hidden);
    await page.click('#shots');
    const says = (w, ms = 40000) => page.waitForFunction((x) => [...window.words].some((q) => q.includes(x)), { timeout: ms }, w).catch(async () => {
      const seen = await page.evaluate(() => [...window.words].join(' | ')), speed = await text(page, '#tracking');
      if (await page.$eval('#test', (e) => /Stop/.test(e.textContent))) { // keep what the tracker saw
        await page.evaluate(() => { window.saved = null; document.querySelector('#test').click(); });
        await page.waitForFunction(() => window.saved, { timeout: 3000 }).then(async () => save(`solo-${process.pid}`, JSON.parse(await page.evaluate(() => window.saved))), () => {});
      }
      throw new Error(`never said "${w}" but "${seen}" at ${speed}`);
    });
    await page.waitForFunction(() => window.figure);
    await page.evaluate(() => window.figure.setLight(0.02));
    await says('Too dark');
    await page.evaluate(() => window.figure.setLight(1));
    await says('Hold still');
    await page.waitForFunction(() => !document.querySelector('#test').disabled, { timeout: 45000 }); // with too few pictures a second it waits 20 seconds before it begins all the same
    await page.click('#test');
    // Watch, practise with one wrong shot, then swing on the first two beeps and skip the third. The hand waits in the ring each time.
    await says('Watch: Smash');
    if (shots) { await pause(1800); await page.screenshot({ path: shots + 'watch.png' }); }
    await says('Put your hand in the ring');
    await page.evaluate(() => window.figure.hold('smash'));
    await says('Now swing!');
    const trial = async (name, answer) => { await page.evaluate((n) => { window.words.clear(); window.figure.perform(n, 250); }, name); await says(answer, 6000); await pause(1500); };
    await trial('drive', 'read as a drive');
    await says('Start higher');
    if (shots) await page.screenshot({ path: shots + 'practice.png' });
    await trial('smash', 'Once more');
    await trial('smash', 'Now 10 times');
    await page.evaluate(() => { window.words.clear(); });
    for (let i = 0; i < 2; i++) {
      await says('SWING!', 12000);
      await page.evaluate(() => { window.figure.perform('smash', 250); }); // brisk: gentle swings are the figure test's job
      await pause(1500);
      if (i === 1) { if (shots) await page.screenshot({ path: shots + 'shot-test.png' }); break; }
      await page.evaluate(() => { window.figure.hold('clear'); }); // the hand hangs down: no beep until it's back in the ring
      await pause(900);
      await page.evaluate(() => { window.words.clear(); });
      await pause(3000);
      const seen = await page.evaluate(() => [...window.words]);
      assert.ok(seen.includes('Put your hand in the ring') && !seen.includes('SWING!'), `with the hand down it said ${seen.join(' | ')}`);
      await page.evaluate(() => { window.figure.hold('smash'); });
    }
    // After a miss "SWING!" stays up, so wait until it has really gone before looking for the next one
    for (let gone = false; !gone;) { await page.evaluate(() => { window.words.clear(); }); await pause(200); gone = !(await page.evaluate(() => window.words.has('SWING!'))); }
    await says('No swing seen', 9000);
    await page.click('#picture');
    await page.evaluate(() => { document.querySelector('#more').open = true; });
    await page.click('#record'); // the test records itself
    await page.waitForFunction(() => window.saved);
    const data = JSON.parse(await page.evaluate(() => window.saved));
    const { table } = replay(data);
    if (keep || table.smash.join() !== 'smash,smash,missed') save(`solo-${process.pid}`, data);
    assert.deepEqual(table.smash, ['smash', 'smash', 'missed'], `the test read ${table.smash}`);
    await page.click('#test');
    // Two players, 1.5 m or more apart. Player 1 is on the picture's right.
    await page.evaluate(() => window.figure.setPeople([{ x: 0.36, y: 0.03, torso: 0.17, side: 'right', shirt: 0x2f6fd0 }, { x: -0.36, y: 0.05, torso: 0.15, side: 'right', shirt: 0xc04a2a, skin: 0x8a5a3c }]));
    await page.select('#count', '2');
    await page.waitForFunction(() => document.querySelector('#test').disabled);
    await page.waitForFunction(() => !document.querySelector('#test').disabled, { timeout: 45000 });
    await page.evaluate(() => { window.saved = null; });
    await page.click('#record');
    const asked = [[1, 'smash'], [0, 'drive'], [1, 'clear'], [0, 'smash'], [1, 'drive'], [0, 'clear'], [1, 'smash'], [0, 'smash']];
    for (const [who, name] of asked) {
      await page.evaluate((n, w) => { window.figure.perform(n, 300, w); }, name, who);
      await pause(1150);
      if (shots && name === 'smash' && who === 1) await page.screenshot({ path: shots + 'two-players.png' });
      await pause(650);
    }
    const speed = await text(page, '#tracking');
    await page.click('#record');
    await page.waitForFunction(() => window.saved);
    const pair = JSON.parse(await page.evaluate(() => window.saved));
    pair.marks = pair.marks.filter((m) => m.kind === 'shot');
    const read = pair.marks.map((m) => `${m.player}${m.type}`), want = asked.map(([w, n]) => `${w}${n}`);
    const right = want.filter((q) => { const i = read.indexOf(q); if (i >= 0) read.splice(i, 1); return i >= 0; }).length;
    if (keep || right < want.length) save(`pair-${process.pid}`, pair);
    assert.ok(right >= want.length - 1 && read.length <= 1, `two players: ${right}/${want.length} right at ${speed}. Read ${pair.marks.map((m) => `${m.player}${m.type}`)}`);
    assert.ok(!page.asked.some((u) => /peerjs/.test(u.pathname)), 'no pairing without a TV');
    clean(page);
    return `two players: ${right}/${want.length} shots at ${speed}`;
  },

  // Only when asked for by name: pairs through the real PeerJS server, as on the TV. Needs the internet.
  async public() {
    const tv = await openTv({ url: `http://localhost:${web.address().port}/?nocache` });
    const phone = await openPhone(await scanQr(tv), undefined, true);
    await until(phone, '#status', /Connected to TV/, 25000);
    await drag(phone, tv, 0.7, 0.6);
    await until(tv, '#r-link', /(direct|relayed), \d+ ms/);
    assert.doesNotMatch(await text(phone, '#path'), /slow link/);
    clean(tv, phone);
    return await text(phone, '#path');
  },
};

// Tests in files of their own: made-up players, recordings, whole matches, and installing. Each runs in its own process.
const file = (name) => fileURLToPath(new URL(`${name.replace('-rules', '')}.mjs`, import.meta.url)); // coach.mjs has the counting rules, the scenario "coach" is the same in a browser
const SCRIPTS = ['tracking', 'recordings', 'badminton', 'bat', 'motion', 'cricket', 'camera', 'whole-body', 'coach-rules', 'ground', 'look', 'install'].filter((n) => existsSync(file(n))); // install has a browser and a server of its own
const LIMIT = 240000; // ms. Nothing here takes this long, so it hangs

const names = [...Object.keys(scenarios).filter((n) => n !== 'public'), ...SCRIPTS, 'public'].filter((n) => (only.length ? only.includes(n) : n !== 'public'));
const unknown = only.filter((n) => !names.includes(n));
let failed = unknown.length;
if (failed) console.log(`FAIL there is no test called ${unknown.join(', ')}`);
const drawing = ['pairing', 'crash', 'game', 'lesson', 'switching', 'coach', 'innings', 'remember'], tracking = ['figure', 'solo', 'alone']; // each kind takes turns on the graphics chip
const one = (name) => mine.run([], async () => {
  const from = Date.now(), opened = mine.getStore();
  const took = () => `${((Date.now() - from) / 1000).toFixed(0)} s`;
  let timer;
  try {
    const note = await Promise.race([scenarios[name](), new Promise((_, no) => { timer = setTimeout(() => no(new Error('it hangs')), LIMIT); })]);
    console.log(`PASS ${name} (${took()})${note ? ' ' + note : ''}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name} (${took()}) ${e.message.split('\n').slice(0, 4).join(' | ')}`);
  }
  clearTimeout(timer);
  await Promise.all(opened.map((c) => c.close().catch(() => {})));
});
const script = (name) => new Promise((ok) => execFile(process.execPath, [file(name)], { timeout: LIMIT, maxBuffer: 1e8 }, (error, out, err) => {
  const lines = out.trim().split('\n'), last = lines[lines.length - 1];
  if (error) { failed++; console.log(`FAIL ${name}\n  ${[...lines, ...err.trim().split('\n')].filter(Boolean).slice(-12).join('\n  ')}`); }
  else console.log(/^PASS/.test(last) ? last : `PASS ${name}${last ? `: ${last}` : ''}`);
  ok();
}));
const chosen = (list) => list.filter((n) => names.includes(n));
const inTurn = async (list, run = one) => { for (const n of chosen(list)) await run(n); };
try {
  await Promise.all([
    inTurn(SCRIPTS.filter((n, i) => n !== 'install' && i % 2), script), inTurn(SCRIPTS.filter((n, i) => n !== 'install' && !(i % 2)), script), // two at a time, so that the browsers still get their share
    ...names.filter((n) => scenarios[n] && !drawing.includes(n) && !tracking.includes(n)).map(one),
    inTurn(drawing),
  ]);
  await inTurn(['install'], script);
  await inTurn(tracking); // last and alone, so their speeds mean something
} finally {
  await browser.close().catch(() => {});
  web.close();
  peerServer.close();
}
if (failed && pageErrors.length) console.log(`page errors: ${pageErrors.slice(0, 4).join(' | ')}`);
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
