/* CamDetect — camera intelligence overlay core (2026-12-30).
   Pure logic shared by the full-screen camera view (camview.js), its
   detection Web Worker (cam-detect-worker.js) and the QA node tests.
   No DOM, no fetch — UMD so the tests require the exact shipped code.

   WHAT THIS IS: on-device object DETECTION over public camera feeds.
   YOLOX-Nano (Apache-2.0, Megvii) exported to ONNX, run client-side by
   ONNX Runtime Web. The model emits the 80 COCO object classes — there
   is no face class in COCO and nothing here identifies anyone: no facial
   recognition, no plate reading, no re-identification. Boxes, labels,
   counts. That line is architectural, not a setting.

   DECODE (YOLOX, per the official ONNX demo): the raw head output is
   [anchors, 85] = cx, cy, w, h (log-space for w/h), objectness, then 80
   class scores. Anchors sit on stride-8/16/32 grids over the square
   model input. score(cls) = objectness * classScore. Per-class NMS.
   The model input is letterboxed; boxes are mapped back to source
   pixels here so callers never redo the math. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CICamDetect = api;
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : null), function () {
  'use strict';

  /* The 80 COCO classes, in the model's own order. */
  const COCO_CLASSES = [
    'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat', 'traffic light',
    'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow',
    'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
    'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard',
    'tennis racket', 'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple',
    'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
    'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote', 'keyboard', 'cell phone',
    'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear',
    'hair drier', 'toothbrush',
  ];
  const NUM_CLASSES = COCO_CLASSES.length; // 80
  const STRIDES = [8, 16, 32];
  const DEFAULT_THRESHOLD = 0.3;
  const DEFAULT_IOU = 0.45;
  /* Tracking IDs are only honest when frames arrive fast enough that an
     IoU match between consecutive samples is meaningful. Below this
     measured rate the view runs per-frame detection and says so. */
  const TRACK_MIN_FPS = 2;

  /* Anchor grid centres for a square model input, in the head's own
     order (stride-major: all stride-8 cells, then 16, then 32). */
  function yoloxGrids(inputSize) {
    const grids = [], strides = [];
    for (const s of STRIDES) {
      const n = inputSize / s;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { grids.push(x, y); strides.push(s); }
    }
    return { grids: Float32Array.from(grids), strides: Float32Array.from(strides), anchors: strides.length };
  }

  /* Letterbox: fit srcW x srcH into the square model input, centred. */
  function letterboxParams(srcW, srcH, inputSize) {
    const scale = Math.min(inputSize / srcW, inputSize / srcH);
    const w = Math.round(srcW * scale), h = Math.round(srcH * scale);
    return { scale, w, h, padX: (inputSize - w) / 2, padY: (inputSize - h) / 2, inputSize };
  }

  /* Decode the raw YOLOX head output into candidate detections in MODEL
     input coordinates. raw is a Float32Array of anchors*85. Exports
     differ on whether objectness/class scores leave the graph already
     sigmoided (the official release ONNX) or as logits — detect the
     regime from the value range and normalize, so both decode right. */
  function decodeYolox(raw, inputSize, scoreThr) {
    const { grids, strides, anchors } = yoloxGrids(inputSize);
    const out = [];
    const row = NUM_CLASSES + 5;
    /* Regime call must be noise-tolerant: the official release export
       emits sigmoided probabilities whose objectness column carries
       float dust like -0.0000x — a strict "any value outside [0,1]"
       test flips it to logits mode, sigmoids probabilities a second
       time, and every anchor collapses to a ~0.3 score (measured on
       the real model, 2026-12-30). True logits range far outside
       [0,1] (background class logits sit at -4 and below), so call it
       logits only on a decisive excursion. */
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < anchors; i++) {
      const o = i * row;
      for (let c = 4; c < row; c++) { const v = raw[o + c]; if (v < mn) mn = v; if (v > mx) mx = v; }
    }
    const logits = mn < -0.05 || mx > 1.05;
    const sig = v => 1 / (1 + Math.exp(-v));
    for (let i = 0; i < anchors; i++) {
      const o = i * row;
      const obj = logits ? sig(raw[o + 4]) : raw[o + 4];
      if (obj < 1e-4) continue;
      let best = -1, bestCls = -1;
      for (let c = 0; c < NUM_CLASSES; c++) {
        const s = obj * (logits ? sig(raw[o + 5 + c]) : raw[o + 5 + c]);
        if (s > best) { best = s; bestCls = c; }
      }
      if (best < scoreThr) continue;
      const gx = grids[i * 2], gy = grids[i * 2 + 1], st = strides[i];
      const cx = (raw[o] + gx) * st, cy = (raw[o + 1] + gy) * st;
      const w = Math.exp(raw[o + 2]) * st, h = Math.exp(raw[o + 3]) * st;
      out.push({ x: cx - w / 2, y: cy - h / 2, w, h, cls: bestCls, label: COCO_CLASSES[bestCls], score: best });
    }
    return out;
  }

  function iou(a, b) {
    const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
    const iw = Math.max(0, x2 - x1), ih = Math.max(0, y2 - y1);
    const inter = iw * ih, union = a.w * a.h + b.w * b.h - inter;
    return union > 0 ? inter / union : 0;
  }

  /* Per-class non-maximum suppression. Input boxes are copied, sorted by
     score desc; the result keeps that order. */
  function nms(dets, iouThr) {
    const sorted = dets.slice().sort((a, b) => b.score - a.score);
    const kept = [];
    for (const d of sorted) {
      let suppressed = false;
      for (const k of kept) if (k.cls === d.cls && iou(k, d) > iouThr) { suppressed = true; break; }
      if (!suppressed) kept.push(d);
    }
    return kept;
  }

  /* Map a detection from model-input coordinates back to source pixels. */
  function mapBoxToSource(det, lb) {
    return {
      ...det,
      x: (det.x - lb.padX) / lb.scale,
      y: (det.y - lb.padY) / lb.scale,
      w: det.w / lb.scale,
      h: det.h / lb.scale,
    };
  }

  function filterByThreshold(dets, thr) { return dets.filter(d => d.score >= thr); }

  /* Counts by class label, most frequent first, ties by label. */
  function countByClass(dets) {
    const m = new Map();
    for (const d of dets) m.set(d.label, (m.get(d.label) || 0) + 1);
    return [...m.entries()].map(([label, n]) => ({ label, n }))
      .sort((a, b) => b.n - a.n || (a.label < b.label ? -1 : 1));
  }

  /* Frame-age honesty line. Snapshot cameras analyze a still that may be
     seconds old; the line names the analyzed frame's age, never "live"
     unless the frame is genuinely fresh from a stream. */
  function frameAgeText(nowMs, frameMs, mode) {
    if (frameMs == null) return 'no frame analyzed yet';
    const age = Math.max(0, Math.round((nowMs - frameMs) / 1000));
    if (mode === 'stream') return age <= 1 ? 'analyzing live stream frames' : `analyzed frame · ${age}s old`;
    return `analyzed frame · ${age}s ago`;
  }

  function trackingAllowed(measuredFps) { return measuredFps >= TRACK_MIN_FPS; }

  /* Greedy IoU tracker: assign each current detection the id of the
     best-overlapping previous detection of the same class (IoU >= 0.3),
     else a fresh id. Pure: prev is [{...det, id}], nextId is a counter
     the caller owns. Returns { dets, nextId }. */
  function trackIds(prev, dets, nextId) {
    const used = new Set();
    const out = dets.map(d => {
      let bestId = null, bestIou = 0.3;
      for (const p of prev) {
        if (p.cls !== d.cls || used.has(p.id)) continue;
        const v = iou(p, d);
        if (v >= bestIou) { bestIou = v; bestId = p.id; }
      }
      if (bestId != null) { used.add(bestId); return { ...d, id: bestId }; }
      return { ...d, id: nextId++ };
    });
    return { dets: out, nextId };
  }

  /* ---------- full-screen view state machine ----------
     The view never destroys the board: opening records the board-side
     state it must hand back (which card was open, for which camera) and
     CLOSE returns it verbatim as `restore`. Feed/model failures move to
     named degraded states — the feed itself keeps showing whenever it
     can; only the overlay is ever "unavailable". */
  function feedKind(rec) {
    if (!rec) return 'none';
    if (rec.imageUrl) return 'snapshot';
    if (rec.streamUrl) return 'stream';
    return 'none';
  }

  function initialState() {
    return {
      open: false, rec: null, restore: null,
      feed: 'idle',           // idle | loading | live | down | none
      feedMode: null,         // 'snapshot' | 'stream' (active mode; snapshot is the default when both exist)
      model: 'idle',          // idle | loading | ready | unavailable
      provider: null, inferMs: null,
      detectOn: true, paused: false,
      threshold: DEFAULT_THRESHOLD,
      dets: [], counts: [], frameAt: null, tracked: false,
      note: '',
    };
  }

  function reduce(state, action) {
    const s = { ...state };
    switch (action.type) {
      case 'OPEN': {
        const kind = feedKind(action.rec);
        return {
          ...initialState(),
          open: true, rec: action.rec, restore: action.restore || null,
          threshold: state.threshold != null ? state.threshold : DEFAULT_THRESHOLD,
          detectOn: state.detectOn !== false,
          feed: kind === 'none' ? 'none' : 'loading',
          feedMode: kind === 'none' ? null : kind,
          model: state.model === 'ready' ? 'ready' : 'loading',
          provider: state.provider || null,
          note: kind === 'none' ? 'This catalog entry carries no live feed — only a source page.' : '',
        };
      }
      case 'FRAME_OK':
        s.feed = 'live'; s.frameAt = action.at; s.note = action.note || ''; break;
      case 'FRAME_FAIL':
        /* Keep the last good frame on screen; only a view that never got
           one is "down". */
        s.feed = s.frameAt != null ? 'live' : 'down';
        s.note = action.message || 'Feed unreachable — retrying.'; break;
      case 'STREAM_MODE':
        if (s.rec && s.rec.streamUrl) { s.feedMode = 'stream'; s.feed = 'loading'; s.dets = []; s.counts = []; s.frameAt = null; s.tracked = false; }
        break;
      case 'SNAPSHOT_MODE':
        if (s.rec && s.rec.imageUrl) { s.feedMode = 'snapshot'; s.feed = 'loading'; s.dets = []; s.counts = []; s.frameAt = null; s.tracked = false; }
        break;
      case 'MODEL_READY':
        s.model = 'ready'; s.provider = action.provider || null; break;
      case 'MODEL_FAIL':
        s.model = 'unavailable'; s.note = action.message || 'Detection model unavailable.'; break;
      case 'DETECTIONS':
        s.dets = action.dets || []; s.counts = countByClass(s.dets);
        s.inferMs = action.inferMs != null ? action.inferMs : s.inferMs;
        s.tracked = !!action.tracked; break;
      case 'TOGGLE_DETECT':
        s.detectOn = !s.detectOn; if (!s.detectOn) { s.dets = []; s.counts = []; } break;
      case 'SET_THRESHOLD':
        s.threshold = Math.min(0.9, Math.max(0.05, Number(action.value) || DEFAULT_THRESHOLD)); break;
      case 'PAUSE': s.paused = true; break;
      case 'RESUME': s.paused = false; break;
      case 'CLOSE':
        return { ...initialState(), threshold: s.threshold, detectOn: s.detectOn, model: s.model, provider: s.provider, restore: s.restore };
      default: break;
    }
    return s;
  }

  /* Should the view hand a fresh frame to the worker right now? */
  function shouldAnalyze(state) {
    return !!(state.open && state.detectOn && !state.paused && state.model === 'ready' && state.feed === 'live');
  }

  /* What the overlay canvas shows: detections only while detection is on
     and the model is up; otherwise the plain feed, by design. */
  function overlayVisible(state) { return !!(state.open && state.detectOn && state.model === 'ready'); }

  return {
    COCO_CLASSES, NUM_CLASSES, STRIDES, DEFAULT_THRESHOLD, DEFAULT_IOU, TRACK_MIN_FPS,
    yoloxGrids, letterboxParams, decodeYolox, iou, nms, mapBoxToSource,
    filterByThreshold, countByClass, frameAgeText, trackingAllowed, trackIds,
    feedKind, initialState, reduce, shouldAnalyze, overlayVisible,
  };
});
