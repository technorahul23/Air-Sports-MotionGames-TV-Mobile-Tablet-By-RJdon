// Finds bodies in the background, so that a 3D game on the same page never waits for it. Started by tracker.js.
// It must be started from a blob: address. Only then do the page's rules about other websites hold in here too,
// and MediaPipe tries to report its use to Google. It isn't a module, because MediaPipe's loader needs importScripts.
'use strict';

let tracker = null, last = Promise.resolve(), newest = null, lost = false; // lost: the device took the graphics away. MediaPipe says nothing then and finds nobody

// A second lock on the same door: only our own site can be asked for anything
const ask = self.fetch;
self.fetch = (what, how) => {
  const { origin } = new URL(what.url || what, self.origin);
  return origin === self.origin ? ask(what, how) : Promise.reject(new TypeError(`Blocked: ${origin}`));
};

async function load({ files, count, delegate }) {
  const { PoseLandmarker } = await import(`${files}vision_bundle.js`);
  const canvas = new OffscreenCanvas(1, 1);
  canvas.addEventListener('webglcontextlost', () => { lost = true; });
  tracker = await PoseLandmarker.createFromOptions({ wasmLoaderPath: `${files}vision_wasm_internal.js`, wasmBinaryPath: `${files}vision_wasm_internal.wasm` }, {
    baseOptions: { modelAssetPath: `${files}pose_landmarker_lite.task`, delegate },
    canvas,
    runningMode: 'VIDEO',
    numPoses: count,
  });
}

function look({ picture, t }) {
  const from = performance.now();
  try {
    if (lost) throw new Error('graphics lost');
    const { landmarks } = tracker.detectForVideo(picture, t);
    return { landmarks, t, ms: performance.now() - from };
  } finally { picture.close(); } // the camera soon stops when nobody gives its pictures back
}

// Does one thing after another, in the order they came, and answers each
function next(id, work) {
  last = last.then(work).then((result) => self.postMessage({ id, result }), (error) => self.postMessage({ id, error: String((error && error.message) || error) }));
}

// While it looks at one picture, newer ones arrive. Only the last of them counts: this message comes after all of theirs.
const { port1, port2 } = new MessageChannel();
port1.onmessage = () => {
  const one = newest;
  newest = null;
  next(one.id, () => look(one));
};

self.onmessage = ({ data }) => {
  const { id, job } = data;
  if (job === 'load') next(id, () => load(data));
  else if (job === 'count') next(id, () => tracker.setOptions({ numPoses: data.count }));
  else {
    if (newest) {
      newest.picture.close();
      self.postMessage({ id: newest.id, result: null });
    } else port2.postMessage(0);
    newest = data;
  }
};
