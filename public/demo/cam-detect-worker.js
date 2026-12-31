/* CamDetect worker (2026-12-30) — on-device object detection for the
   full-screen camera view. Runs YOLOX-Nano (Apache-2.0) through ONNX
   Runtime Web: WebGPU when the browser offers it, WASM otherwise. All
   inference happens on the USER's machine; frames never leave it.
   Detection only — the COCO class set has no face class and nothing
   here identifies anyone (see cam-detect-core.js header).

   Protocol:
     in : {type:'init'}                       load runtime + model
          {type:'frame', bitmap, threshold}   analyze one frame
     out: {type:'ready', provider, inputSize, inputName, outputName}
          {type:'model-error', message}
          {type:'detections', dets, inferMs, provider}
          {type:'frame-error', message}
   Frames arriving while one is in flight are DROPPED (the view always
   analyzes the freshest frame it can, never a backlog). */
'use strict';
importScripts('/vendor/ort/ort.all.min.js');
importScripts('/cam-detect-core.js');

const D = self.CICamDetect;
const MODEL_URL = '/assets/models/yolox_nano.onnx';
let session = null, inputName = null, outputName = null, inputSize = 416, provider = null;
let busy = false;

self.ort.env.wasm.wasmPaths = '/vendor/ort/';
self.ort.env.wasm.numThreads = Math.max(1, Math.min(4, (self.navigator && self.navigator.hardwareConcurrency) || 2));

async function init() {
  if (session) { self.postMessage({ type: 'ready', provider, inputSize, inputName, outputName }); return; }
  const providers = [];
  if (self.navigator && self.navigator.gpu) providers.push('webgpu');
  providers.push('wasm');
  let lastErr = null;
  for (const p of providers) {
    try {
      session = await self.ort.InferenceSession.create(MODEL_URL, { executionProviders: [p], graphOptimizationLevel: 'all' });
      provider = p; break;
    } catch (e) { lastErr = e; session = null; }
  }
  if (!session) {
    self.postMessage({ type: 'model-error', message: 'Detection model could not load (' + ((lastErr && lastErr.message) || 'runtime unavailable') + '). The feed still plays without the overlay.' });
    return;
  }
  inputName = session.inputNames[0];
  outputName = session.outputNames[0];
  self.postMessage({ type: 'ready', provider, inputSize, inputName, outputName });
}

async function analyze(bitmap, threshold) {
  const srcW = bitmap.width, srcH = bitmap.height;
  const lb = D.letterboxParams(srcW, srcH, inputSize);
  const cnv = new OffscreenCanvas(inputSize, inputSize);
  const ctx = cnv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, inputSize, inputSize);
  ctx.drawImage(bitmap, lb.padX, lb.padY, lb.w, lb.h);
  bitmap.close();
  const img = ctx.getImageData(0, 0, inputSize, inputSize).data;
  const n = inputSize * inputSize;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    input[i] = img[i * 4]; input[n + i] = img[i * 4 + 1]; input[2 * n + i] = img[i * 4 + 2];
  }
  const tensor = new self.ort.Tensor('float32', input, [1, 3, inputSize, inputSize]);
  const t0 = performance.now();
  const out = await session.run({ [inputName]: tensor });
  const inferMs = performance.now() - t0;
  const raw = out[outputName].data;
  const cands = D.decodeYolox(raw, inputSize, Math.min(threshold, 0.15));
  const kept = D.nms(cands, D.DEFAULT_IOU)
    .map(d => D.mapBoxToSource(d, lb))
    .filter(d => d.w > 1 && d.h > 1);
  return { dets: D.filterByThreshold(kept, threshold), inferMs };
}

self.onmessage = async (ev) => {
  const m = ev.data || {};
  if (m.type === 'init') { init(); return; }
  if (m.type === 'frame') {
    if (!session || busy) { try { m.bitmap && m.bitmap.close(); } catch {} return; }
    busy = true;
    try {
      const { dets, inferMs } = await analyze(m.bitmap, m.threshold != null ? m.threshold : D.DEFAULT_THRESHOLD);
      self.postMessage({ type: 'detections', dets, inferMs, provider });
    } catch (e) {
      self.postMessage({ type: 'frame-error', message: (e && e.message) || 'inference failed' });
    } finally { busy = false; }
  }
};
