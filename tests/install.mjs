// Checks that the game can be installed, opens without internet, and goes over to a new version cleanly.
// "node install.mjs --fix" first writes the list of files in site/sw.js again. Do that after adding or removing a file in site/.
// --site=<folder> tests another copy of the website.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';

process.on('uncaughtException', (e) => { console.error(`FAIL install: ${e.message}`); process.exit(1); }); // one line is enough

const flag = (name) => (process.argv.find((a) => a.startsWith(`--${name}`)) || '').split('=').slice(1).join('=');
const SITE = flag('site') ? path.resolve(flag('site')) : fileURLToPath(new URL('../site', import.meta.url));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const read = (name) => readFileSync(path.join(SITE, name));

// Not kept on the device, on purpose
const LEFT_OUT = [/^sw\.js$/, /^_headers$/, /^icons\//, /(^|\/)LICENSE$/];
// The libraries as they were when VERSIONS.txt was last changed. Players fetch them again only when that file changes.
const PINNED = { notes: 'a3a280549ded', files: '47370a699004' };

// Part 1: the lists

const real = readdirSync(SITE, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => path.relative(SITE, path.join(e.parentPath || e.path, e.name)).replaceAll('\\', '/')).sort();
const lists = async () => {
  globalThis.addEventListener = () => {};
  globalThis.location = new URL('http://localhost/sw.js');
  return import(`${pathToFileURL(path.join(SITE, 'sw.js'))}?${Date.now()}`);
};
let { CODE, LIBS, CAMERA } = await lists();
const wanted = ['./', ...real.filter((f) => f !== 'index.html' && !LIBS.includes(f) && !CAMERA.includes(f) && !LEFT_OUT.some((r) => r.test(f)))];
if (process.argv.includes('--fix')) {
  const file = path.join(SITE, 'sw.js'), old = readFileSync(file, 'utf8');
  const text = old.replace(/(export const CODE = \[\n)[^\]]*\]/, (_, start) => `${start}${wanted.map((f) => `  '${f}',\n`).join('')}]`);
  if (text !== old) { writeFileSync(file, text); console.log('site/sw.js: the list of files is new'); }
  ({ CODE, LIBS, CAMERA } = await lists());
}
const listed = [...CODE, ...LIBS, ...CAMERA];
const forgotten = wanted.filter((f) => !listed.includes(f)), missing = listed.filter((f) => f !== './' && !real.includes(f));
assert.ok(!forgotten.length && !missing.length, `site/sw.js: not in its list: ${forgotten.join(', ') || 'none'}. In its list but gone: ${missing.join(', ') || 'none'}. Run "node install.mjs --fix"`);
assert.equal(new Set(listed).size, listed.length, 'a file is listed twice in site/sw.js');
for (const f of CODE.filter((n) => n.endsWith('.js'))) { // a file that is named somewhere but doesn't exist breaks the game too
  for (const [, to] of read(f).toString().matchAll(/(?:from|import\(?)\s*'(\.[^']+)'/g)) assert.ok(existsSync(path.join(SITE, path.dirname(f), to)), `${f} asks for ${to}, which isn't there`);
}
const print = (names) => names.reduce((h, n) => h.update(n).update(read(n)), createHash('sha256')).digest('hex').slice(0, 12);
const now = { notes: print(['lib/VERSIONS.txt']), files: print([...LIBS, ...CAMERA]) };
if (now.files !== PINNED.files) {
  assert.notEqual(now.notes, PINNED.notes, 'a library changed. Write that in lib/VERSIONS.txt too, or players keep the old one');
  assert.fail(`the libraries changed. If that is right, put this in install.mjs: PINNED = { notes: '${now.notes}', files: '${now.files}' }`);
}

// Part 2: what a browser needs before it offers to install

const manifest = JSON.parse(read('manifest.webmanifest'));
assert.ok(manifest.name && manifest.start_url === './' && manifest.scope === './' && !/landscape|portrait/.test(manifest.orientation), 'the manifest');
for (const { src, sizes, type } of [...manifest.icons, { src: 'icons/apple-touch-180.png', sizes: '180x180', type: 'image/png' }]) {
  const png = read(src);
  assert.equal(type, 'image/png');
  assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
}
const html = read('index.html').toString();
for (const needed of ['rel="manifest"', 'rel="apple-touch-icon"', 'rel="icon"']) assert.ok(html.includes(needed), `index.html has no ${needed}`);

// Part 3: a real browser, and a server that behaves like GitHub Pages: in a sub-folder, packed, and "keep this for ten minutes" on every file

const REAL = /VERSION = '([^']+)'/.exec(read('js/config.js'))[1];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain' };
const state = { version: REAL, broken: '', refused: 0, notes: '', log: [] };
// Every code file carries the version it was served with, so that a mixture shows
function body(name) {
  const file = read(name);
  if (name === 'lib/VERSIONS.txt') return Buffer.concat([file, Buffer.from(state.notes)]);
  if (name.startsWith('lib/') || !/\.(js|css|html)$/.test(name)) return file;
  const text = file.toString().replace(`VERSION = '${REAL}'`, `VERSION = '${state.version}'`);
  return Buffer.from(name.endsWith('.html') ? `${text}\n<!-- served:${state.version} -->` : `${text}\n/* served:${state.version} */`);
}
function serve(port = 0) {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const name = pathname.startsWith('/play/') ? pathname.slice(6) || 'index.html' : '';
    if (name === state.broken) state.refused++;
    if (!real.includes(name) || name === state.broken) { res.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not here</h1>'); return; }
    const pack = /\.(js|css|html|txt|webmanifest)$/.test(name), data = pack ? gzipSync(body(name)) : body(name), etag = `"${createHash('sha1').update(data).digest('hex')}"`, headers = { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream', 'cache-control': 'max-age=600', etag, ...(pack && { 'content-encoding': 'gzip', vary: 'Accept-Encoding' }) };
    const same = req.headers['if-none-match'] === etag;
    state.log.push({ name, bytes: same ? 0 : data.length });
    if (same) res.writeHead(304, headers).end(); else res.writeHead(200, headers).end(data);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
const stop = (server) => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });

let server = await serve();
const { port } = server.address(), address = `http://localhost:${port}/play/`;
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', // nothing outside this computer can be reached
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});

const until = (what, test, ms = 30000) => new Promise((ok, fail) => {
  const end = Date.now() + ms;
  (async function look() {
    if (await Promise.resolve(test()).catch(() => false)) ok(); // a page that is just opening again can't answer
    else if (Date.now() > end) fail(new Error(`waited too long: ${what}`));
    else setTimeout(look, 100);
  })();
});
async function visit({ press = false, query = '' } = {}) {
  const page = await browser.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (/^No tracking|^Tracking stopped/.test(m.text())) page.errors.push(m.text()); }); // then it fell back to a slower way
  await page.setViewport({ width: 1280, height: 720 });
  if (press) await page.evaluateOnNewDocument(() => addEventListener('DOMContentLoaded', () => setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })), 0)));
  await page.goto(address + query);
  return page;
}
const version = (page) => page.$eval('.version', (e) => e.textContent.replace('Version ', ''));
const shows = (page, v) => until(`the page shows version ${v}`, async () => (await version(page)) === v);
// Every code file as this page gets it: all of one version?
const versions = (page) => page.evaluate(async (names) => [...new Set(await Promise.all(names.map(async (n) => {
  const text = await (await fetch(n)).text();
  return (/served:([^ ]+) /.exec(text) || [])[1];
})))], CODE.filter((n) => n === './' || /\.(js|css)$/.test(n)));
const big = () => state.log.filter((q) => LIBS.includes(q.name) || CAMERA.includes(q.name));
const kept = (page) => page.evaluate(async () => { const all = []; for (const n of await caches.keys()) all.push(...(await (await caches.open(n)).keys()).map((r) => r.url)); return all; });

let step = '';
try {
  step = 'the first visit';
  let page = await visit();
  await shows(page, REAL);
  await until('the files are kept and used', () => page.evaluate(() => !!navigator.serviceWorker.controller));
  const cdp = await page.createCDPSession();
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [], 'Chrome would not offer to install it');
  assert.deepEqual((await cdp.send('Page.getAppManifest')).errors, [], 'the manifest');
  await until('the Install button shows', () => page.$eval('#install', (e) => !e.hidden));
  await until('the camera files are kept', async () => (await kept(page)).filter((u) => u.includes('mediapipe')).length === CAMERA.length, 60000);
  const first = state.log.findIndex((q) => CAMERA.includes(q.name)), last = state.log.findLastIndex((q) => !CAMERA.includes(q.name) && CODE.concat(LIBS).includes(q.name));
  assert.ok(first > last, 'the big camera files must come after everything else');
  const twice = state.log.filter((q) => q.bytes > 1e6).map((q) => q.name);
  assert.equal(new Set(twice).size, twice.length, 'a big file was downloaded twice');
  const total = Math.round(state.log.reduce((n, q) => n + q.bytes, 0) / 1e4) / 100;
  await page.close();

  step = 'without internet'; // the page, the 3D arena, the camera and the body tracker
  await stop(server);
  page = await visit();
  await shows(page, REAL);
  assert.deepEqual(await versions(page), [REAL]);
  await page.click('#cast');
  await until('the home screen without internet', () => page.evaluate(() => window.airsports.game.screen === 'home'), 60000);
  await until('the body tracker without internet', () => page.evaluate(() => (window.airsports.feed.stats?.fps ?? window.airsports.feed.phonePerf?.fps) > 0), 60000);
  assert.deepEqual(page.errors, []);
  if (flag('shot')) await page.screenshot({ path: flag('shot') });
  await page.close();

  step = 'a new version'; // used by itself when the page has just opened. The big files stay
  Object.assign(state, { version: 'T2', log: [] });
  server = await serve(port);
  page = await visit();
  await shows(page, 'T2');
  assert.deepEqual(await versions(page), ['T2']);
  assert.deepEqual(big(), [], 'the big files were fetched again');
  const update = Math.round(state.log.reduce((n, q) => n + q.bytes, 0) / 1e3);

  step = 'half an upload'; // the old version stays, whole
  Object.assign(state, { version: 'T3', broken: 'js/net.js' });
  await page.close();
  page = await visit({ press: true });
  await until('the half upload was refused', () => state.refused > 0 && page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && !r.waiting; }));
  await shows(page, 'T2');
  assert.deepEqual(await versions(page), ['T2']);
  await page.close();

  step = 'a new version during play'; // it waits until it is asked for, and also while a second window is in view
  state.broken = '';
  page = await visit({ press: true });
  await page.evaluate(async () => { window.its = await import('./js/install.js'); await window.its.ready; });
  assert.equal(await version(page), 'T2');
  assert.deepEqual(await versions(page), ['T2'], 'the page must keep its own files until it is opened again');
  const other = await visit({ press: true });
  assert.equal(await page.evaluate(() => window.its.useNew()), false, 'a game in another window would be interrupted');
  await other.close();
  await until('the other window is gone', () => page.evaluate(() => window.its.useNew()));
  await shows(page, 'T3');
  assert.deepEqual(await versions(page), ['T3']);
  const inside = await page.createCDPSession(); // the old worker dozes for 30 seconds before the new one takes its place. Don't wait for that
  await inside.send('ServiceWorker.enable');
  await inside.send('ServiceWorker.stopAllWorkers');
  await until('the old version is gone', async () => (await page.evaluate(async () => (await caches.keys()).length)) === 2);
  assert.deepEqual(await versions(page), ['T3']);

  step = 'new libraries'; // only now they are fetched again
  assert.deepEqual(big(), [], 'the big files were fetched again');
  Object.assign(state, { version: 'T4', notes: 'newer\n' });
  await page.close();
  page = await visit({ press: true });
  await page.evaluate(async () => { window.its = await import('./js/install.js'); await window.its.ready; window.its.useNew(); });
  await shows(page, 'T4');
  assert.deepEqual([...new Set(big().map((q) => q.name))].filter((n) => LIBS.includes(n)).sort(), [...LIBS].sort());

  step = '?nocache';
  await page.close();
  page = await visit({ query: '?nocache' });
  await until('?nocache clears everything', () => page.evaluate(async () => !navigator.serviceWorker.controller && !await navigator.serviceWorker.getRegistration() && !(await caches.keys()).length));
  await shows(page, 'T4');
  console.log(`PASS install: ${listed.length} files, ${total} MB on the first visit, ${update} KB for a new version, and it opens without internet`);
} catch (e) {
  console.error(`FAIL install, ${step}: ${e.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  await stop(server).catch(() => {});
}
