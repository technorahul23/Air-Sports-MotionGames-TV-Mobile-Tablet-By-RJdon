// Keeps the game on this device, so it opens quickly and also without internet. js/install.js starts this.
// A version is whole or not there at all: every file is fetched before it is used, and a page never gets files of two versions.
// Added or removed a file in site/? Run "node install.mjs --fix" in tests/, which writes the CODE list. Without --fix it only complains.
import { VERSION } from './js/config.js'; // browsers compare this file as well, so a new VERSION is enough to be noticed

const PAGE = './';
export const CODE = [
  './',
  'css/flow.css',
  'css/game.css',
  'css/style.css',
  'js/bat.js',
  'js/body.js',
  'js/calibrate.js',
  'js/camera.js',
  'js/check.js',
  'js/config.js',
  'js/eyes.js',
  'js/game/app.js',
  'js/game/arena.js',
  'js/game/art.js',
  'js/game/athlete-body.js',
  'js/game/athlete-moves.js',
  'js/game/athlete-skin.js',
  'js/game/athlete.js',
  'js/game/audio.js',
  'js/game/badminton.js',
  'js/game/clock.js',
  'js/game/court.js',
  'js/game/cricket-moves.js',
  'js/game/cricket.js',
  'js/game/effects.js',
  'js/game/effort.js',
  'js/game/feed.js',
  'js/game/ground.js',
  'js/game/gym.js',
  'js/game/hud.js',
  'js/game/lesson3d.js',
  'js/game/look.js',
  'js/game/menu.js',
  'js/game/puppet.js',
  'js/game/remote.js',
  'js/game/replay.js',
  'js/game/reps.js',
  'js/game/shuttle.js',
  'js/game/stadium-parts.js',
  'js/game/stadium.js',
  'js/game/stage.js',
  'js/game/store.js',
  'js/game/timing.js',
  'js/game/view.js',
  'js/game/workout.js',
  'js/install.js',
  'js/lesson.js',
  'js/lobby.js',
  'js/main.js',
  'js/motion.js',
  'js/net.js',
  'js/packets.js',
  'js/phone.js',
  'js/pipeline.js',
  'js/pose.js',
  'js/practice.js',
  'js/recorder.js',
  'js/scene.js',
  'js/shottest.js',
  'js/sound.js',
  'js/swing.js',
  'js/tracker-worker.js',
  'js/tracker.js',
  'js/tv.js',
  'js/ui.js',
  'lib/VERSIONS.txt',
  'manifest.webmanifest',
];
// Fetched again only when lib/VERSIONS.txt changes
export const LIBS = [
  'lib/peerjs/peerjs.min.js',
  'lib/qrcode/qrcode.js',
  'lib/three/three.core.js',
  'lib/three/three.module.js',
];
// 20 MB, and only a device with a camera needs them. They are kept when they are first used, or when install.js asks at a quiet moment.
export const CAMERA = [
  'lib/mediapipe/vision_bundle.js',
  'lib/mediapipe/vision_wasm_internal.js',
  'lib/mediapipe/pose_landmarker_lite.task',
  'lib/mediapipe/vision_wasm_internal.wasm',
];

const HOME = new URL('./', location).pathname; // the site may live in a sub-folder, next to other sites
const MINE = `airsports ${HOME} `;
const CODE_BOX = `${MINE}code ${VERSION}`;
const NEXT = `${MINE}next`; // while a newer worker is about to take over, this one hands out the newer one's files. See JOBS.serve

let boxes = null; // [the code, the libraries]
const open = () => (boxes ??= openBoxes().catch((e) => { boxes = null; throw e; }));
async function openBoxes() {
  const next = await caches.match('box', { cacheName: NEXT }), code = await caches.open(next ? await next.text() : CODE_BOX);
  return [code, await caches.open(await libBox(code))];
}
async function libBox(code) {
  const pinned = await (await code.match('lib/VERSIONS.txt')).text();
  let n = 0;
  for (let i = 0; i < pinned.length; i++) n = (n * 31 + pinned.charCodeAt(i)) >>> 0;
  return `${MINE}lib ${n.toString(36)}`;
}
// A server may say "it depends on the browser" about a file. Here it never does.
const find = (box, name) => box.match(name, { ignoreVary: true });

// Always asks the server whether its own copy is still the newest one. Error pages, and answers from elsewhere, are refused.
async function get(name) {
  const answer = await fetch(name, { cache: 'no-cache' });
  const page = /html/.test(answer.headers.get('content-type'));
  if (answer.status !== 200 || answer.type !== 'basic' || page !== (name === PAGE)) throw new Error(`${name} did not arrive: ${answer.status}`);
  // Kept under our own rules: a browser must ask here every time, or a page that opens again would use old files from its memory.
  // A new answer also forgets that it was redirected, which browsers refuse for a page.
  const headers = new Headers(answer.headers);
  headers.set('cache-control', 'no-cache');
  return new Response(answer.body, { headers });
}

// Six at a time, so a slow TV can still do other things
async function each(names, work) {
  const left = [...names];
  await Promise.all(Array.from({ length: 6 }, async () => { while (left.length) await work(left.shift()); }));
}

addEventListener('install', (event) => event.waitUntil((async () => {
  const fresh = await caches.open(CODE_BOX);
  await each(CODE, async (name) => fresh.put(name, await get(name)));
  const libs = await caches.open(await libBox(fresh));
  await each(LIBS, async (name) => { if (!await find(libs, name)) await libs.put(name, await get(name)); });
  // Was something uploaded in the meantime? Then this is a mixture. The next visit tries again.
  const now = await (await fetch('js/config.js', { cache: 'no-store' })).text();
  if (!now.includes(`'${VERSION}'`)) throw new Error('A newer version arrived during the download');
})()));

addEventListener('activate', (event) => event.waitUntil((async () => {
  const keep = [CODE_BOX, await libBox(await caches.open(CODE_BOX))];
  for (const name of await caches.keys()) if (name.startsWith(MINE) && !keep.includes(name)) await caches.delete(name);
  boxes = null;
})()));

addEventListener('fetch', (event) => {
  const { request } = event, { origin, pathname, searchParams } = new URL(request.url);
  // Other websites, PeerJS and questions about the newest version are none of our business
  if (request.method !== 'GET' || origin !== location.origin || !pathname.startsWith(HOME)) return;
  if (request.cache === 'no-store' || request.headers.has('range') || searchParams.has('nocache')) return;
  const rest = pathname.slice(HOME.length), name = rest === '' || rest === 'index.html' ? PAGE : rest;
  if (CODE.includes(name)) event.respondWith(open().then(([code]) => find(code, name)).catch(() => null).then((kept) => kept || fetch(request)));
  else if (LIBS.includes(name) || CAMERA.includes(name)) event.respondWith(library(name, event).catch(() => fetch(request)));
});

// Two may want the same big file at once: the tracker, and install.js. The second one waits for the first one's copy.
const coming = new Map();
async function library(name, event) {
  const [, libs] = await open();
  const kept = await find(libs, name);
  if (kept) return kept;
  if (coming.has(name)) {
    await coming.get(name);
    return (await find(libs, name)) || get(name);
  }
  let done;
  coming.set(name, new Promise((ok) => { done = ok; }));
  event.waitUntil(coming.get(name));
  const end = () => { coming.delete(name); done(); };
  try {
    const answer = await get(name);
    libs.put(name, answer.clone()).catch(() => {}).then(end); // a full disk is no reason to stop playing
    return answer;
  } catch (e) { end(); throw e; }
}

const windows = async (but) => (await clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((w) => w.id !== but.id && new URL(w.url).pathname.startsWith(HOME));
const JOBS = {
  version: () => VERSION,
  // A page that came from the internet, on the first visit. From now on its files come from here, if they are the same version.
  claim: (version) => { if (version === VERSION) clients.claim(); return VERSION; },
  // Going over to a new version takes three steps. The new worker says where its files are, but not while somebody may be playing in another window.
  async files(_, { source }) {
    const others = await windows(source);
    return others.some((w) => w.visibilityState === 'visible') ? '' : CODE_BOX;
  },
  // The old worker hands out those files from now on. Forgotten windows open again.
  async serve(files, { source }) {
    await (await caches.open(NEXT)).put('box', new Response(files)); // written down, because a worker can be stopped at any moment
    boxes = null;
    for (const w of await windows(source)) w.postMessage(files.slice(`${MINE}code `.length));
    return true;
  },
  // The new worker takes over as soon as the browser lets it
  start: () => { skipWaiting(); return true; },
  // Fetches one of the camera's files. Returns whether to ask again.
  async camera(_, event) {
    const [, libs] = await open();
    for (const name of CAMERA) {
      if (await find(libs, name)) continue;
      const answer = await library(name, event);
      if (coming.has(name)) await coming.get(name);
      return !!answer && !!await find(libs, name);
    }
    return false;
  },
};
addEventListener('message', (event) => {
  const { job, data } = event.data;
  event.waitUntil((async () => {
    let result = false;
    try { result = await JOBS[job](data, event); } catch (e) { console.warn(e); }
    event.ports[0].postMessage(result);
  })());
});
