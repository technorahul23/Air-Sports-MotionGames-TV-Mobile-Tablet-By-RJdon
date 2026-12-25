// Keeps the game on this device through sw.js: it opens quickly, also without internet, and can be installed like an app.
// A new version is fetched in the background and used at a quiet moment, never in the middle of a game.
import { VERSION } from './config.js';

const ROOT = new URL('../', import.meta.url).href;
const SOON = 3000; // just opened: opening again bothers nobody yet
const HOUR = 3600000;
const opened = performance.now();

let registration = null, pressed = false, calm = true, fetching = false, swapping = false, asked = 0;
let tell;
export const ready = new Promise((ok) => { tell = ok; }); // a new version is waiting. useNew() goes over to it

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ask = (worker, job, data) => new Promise((ok) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = (e) => ok(e.data);
  worker.postMessage({ job, data }, [port2]);
  setTimeout(ok, job === 'camera' ? 300000 : SOON); // it may be gone
});

export async function install() {
  const workers = navigator.serviceWorker;
  if (!workers) return; // no https, a private window, or an old browser: the game works the same, but needs the internet
  if (new URLSearchParams(location.search).has('nocache')) { await forget(); return; }
  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { pressed = true; calm = false; }, { capture: true, once: true });
  workers.addEventListener('message', (e) => moved(e.data)); // another window went over to a new version
  workers.addEventListener('controllerchange', async () => moved(await ask(workers.controller, 'version')));
  let known;
  try {
    known = await workers.getRegistration(ROOT);
    if (known && known.scope === ROOT) registration = known;
    else {
      known = null;
      if (document.readyState !== 'complete') await new Promise((ok) => addEventListener('load', ok, { once: true })); // the page itself comes first
      registration = await workers.register(`${ROOT}sw.js`, { type: 'module', updateViaCache: 'none' });
    }
  } catch (e) { console.warn('The game can\'t be kept on this device:', e); return; }
  registration.addEventListener('updatefound', follow);
  follow();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - asked > HOUR) lookForNew(); }); // an installed app can stay open for days
  const { active } = await workers.ready;
  if (known) await lookForNew();
  // A page straight from the internet: from now on its files are the kept ones, unless those are newer
  if (!workers.controller) { const version = await ask(active, 'claim', VERSION); if (!registration.installing && !registration.waiting) moved(version); }
  cameraFiles();
}

function follow() {
  const { installing } = registration;
  if (installing) installing.addEventListener('statechange', () => { if (installing.state === 'installed') arrived(); });
  arrived();
}

async function lookForNew() {
  asked = Date.now();
  try {
    await registration.update();
    if (registration.installing || registration.waiting || !registration.active) return;
    // Some browsers may compare only sw.js itself. Under another address it is new to them all.
    const newest = /VERSION = '([^']+)'/.exec(await (await fetch(`${ROOT}js/config.js`, { cache: 'no-store' })).text());
    if (newest && newest[1] !== await ask(registration.active, 'version')) await navigator.serviceWorker.register(`${ROOT}sw.js?v=${encodeURIComponent(newest[1])}`, { type: 'module', updateViaCache: 'none' });
  } catch { /* no internet, or half an upload. Next time */ }
}

async function arrived() {
  const { waiting, active } = registration;
  if (!waiting || !active) return; // the first visit
  const version = await ask(waiting, 'version');
  if (!version || version === VERSION) return; // this page is that version already
  tell();
  if (!pressed && performance.now() - opened < SOON && notJustNow()) useNew();
}

// This page belongs to another version than the files it would get from now on
function moved(version) {
  if (version && version !== VERSION && !swapping && (document.hidden || !pressed) && notJustNow()) location.reload();
}
// Never opens the page round and round by itself
function notJustNow() {
  try {
    if (Date.now() - Number(sessionStorage.getItem('swapped')) < 60000) return false;
    sessionStorage.setItem('swapped', String(Date.now()));
  } catch { return false; } // a private window
  return true;
}

// Goes over to the new version and opens the page again. False when there is none, or when the game is on in another window.
export async function useNew() {
  const waiting = registration && registration.waiting;
  if (swapping || !waiting) return swapping;
  swapping = true;
  const files = await ask(waiting, 'files');
  if (!files) { swapping = false; return false; }
  // Chrome may let the old worker doze for 30 seconds before it starts the new one. Until then the old one hands out the new files.
  await ask(registration.active, 'serve', files);
  await ask(waiting, 'start');
  location.reload();
  return true;
}

// Say true when a menu is up and false when play begins. The camera's big files are fetched only at quiet moments.
export function quiet(on) {
  calm = on;
  if (on) cameraFiles();
}
async function cameraFiles() {
  if (fetching || !registration || (navigator.connection && navigator.connection.saveData)) return;
  fetching = true;
  try {
    const devices = navigator.mediaDevices ? await navigator.mediaDevices.enumerateDevices() : [];
    if (!devices.some((d) => d.kind === 'videoinput')) return; // a TV: the phone is its camera
    do await idle(); while (calm && !document.hidden && await ask(registration.active, 'camera'));
  } catch { /* next time */ } finally { fetching = false; }
}
const idle = () => pause(2000).then(() => new Promise((ok) => (self.requestIdleCallback ? requestIdleCallback(ok, { timeout: 10000 }) : ok())));

// ?nocache takes everything away again, for when something looks stuck
async function forget() {
  const workers = navigator.serviceWorker, old = await workers.getRegistration(ROOT);
  if (!old || old.scope !== ROOT) return;
  const gone = await old.unregister();
  for (const name of await caches.keys()) if (name.startsWith(`airsports ${new URL(ROOT).pathname} `)) await caches.delete(name);
  if (gone && workers.controller) location.reload();
}

// The Install button. It shows only where installing is possible: where the browser offers it, and on iPhone and iPad, where it is done by hand.
let offer = null, changed = () => {};
const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isApp = () => navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; changed(); });
addEventListener('appinstalled', () => { offer = null; changed(); });

export const canInstall = () => !isApp() && (!!offer || apple);
// 'accepted', 'dismissed', or 'share' where the person has to use the Share menu
export async function askInstall() {
  if (!offer) return 'share';
  const mine = offer;
  offer = null; // a browser lets each offer be used once
  await mine.prompt();
  const { outcome } = await mine.userChoice;
  changed();
  return outcome;
}
export function installButton(button) {
  changed = () => { button.hidden = !canInstall(); };
  changed();
  button.addEventListener('click', async () => {
    if (await askInstall() === 'share') button.textContent = 'Tap Share, then Add to Home Screen';
  });
}
