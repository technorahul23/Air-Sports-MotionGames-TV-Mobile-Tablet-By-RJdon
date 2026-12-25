// The MediaPipe body tracker. Only the device with the camera loads this file.
import { PoseLandmarker } from '../lib/mediapipe/vision_bundle.js';

const file = (name) => new URL(`../lib/mediapipe/${name}`, import.meta.url).href;

// numPoses must match the number of players: looking for a missing second person slows every frame.
export async function createPose(numPoses, only) {
  const engine = { wasmLoaderPath: file('vision_wasm_internal.js'), wasmBinaryPath: file('vision_wasm_internal.wasm') };
  let failure;
  for (const delegate of only ? [only] : ['GPU', 'CPU']) {
    try {
      const canvas = document.createElement('canvas'); // our own, so that we hear when the device takes its graphics away: MediaPipe says nothing and finds nobody
      let lost = false;
      canvas.addEventListener('webglcontextlost', () => { lost = true; });
      const tracker = await PoseLandmarker.createFromOptions(engine, {
        baseOptions: { modelAssetPath: file('pose_landmarker_lite.task'), delegate },
        canvas,
        runningMode: 'VIDEO',
        numPoses,
      });
      return { tracker, delegate, gone: () => lost };
    } catch (e) { failure = e; }
  }
  throw failure;
}
