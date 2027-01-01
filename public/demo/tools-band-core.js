/* GENERATED from src/tools/band-core.js by scripts/build-tools-band.mjs — do not edit here.
 * Browser build of the Band Conditions core: the terminator model
 * runs entirely on-device; only the Kp value (when the server feed
 * has one) comes from the app's own server. */
'use strict';
/* BAND CONDITIONS CORE (2026-12-30) — the propagation ESTIMATE engine
 * behind the Band Conditions tool (Tools suite, Signals group; form =
 * Option C "The Clock", the operator's pick — see
 * ux-exploration-2026-12-29/band-options-2026-12-30.md, whose
 * data-inputs audit is binding).
 *
 * WHAT THIS IS, PLAINLY: a documented RULE MODEL, not a propagation
 * engine. Nothing in the tree turns terminator + Kp into per-frequency
 * hourly quality — there is no MUF/LUF solver and no VOACAP-class
 * model in src/ — so this module implements the published
 * band-behaviour rules below, in the open, and every output it
 * produces is a MODEL ESTIMATE, never a measurement and never a
 * reception report. The pane labels it that way; do not relabel it.
 *
 * INPUTS (all real, all named at the call site):
 *   - Terminator / solar math, computed here: the NOAA
 *     fractional-year series (equation of time + declination),
 *     mirroring public/solar.js term for term so the server tests and
 *     the browser pane run the same sun. No network, no data file —
 *     the engine is fully offline-capable on terminator math alone.
 *   - The live planetary K index (Kp), when the server context
 *     provides it (src/feeds/swpc.js writes ctx.meta.kpIndex;
 *     src/tools/band-service.js reads it back). When Kp is absent the
 *     engine runs on terminator alone and the result says so
 *     (inputs.kpUsed === false).
 *   - F10.7 / sunspot number are NOT inputs: the SWPC feed does not
 *     carry them, so this model never displays or uses them.
 *
 * THE MODEL — every rule, with its basis:
 *   1. PATH SAMPLING. The great-circle path listener → station is
 *      sampled every ~400 km (9–41 points, endpoints included). HF
 *      skywave is controlled by the ionosphere over the path — above
 *      all near the hop reflection points — so the path, not just the
 *      endpoints, is scored. Hop count is reported as
 *      ceil(distance / 3500 km), the practical maximum single F-layer
 *      hop; it is context, not an input to the score.
 *   2. DARKNESS. At each sample, the sun's elevation is computed for
 *      the hour's midpoint (HH:30 UTC). A sample's darkness weight is
 *      1 when the sun is at or below −12° (end of nautical twilight —
 *      by then the D layer has dissipated and the F layer is in its
 *      night state), 0 when the sun is up, and a linear ramp between.
 *      Path darkness D is the mean weight over the samples.
 *   3. BEST-SUPPORTED FREQUENCY. Each darkness value maps to the
 *      frequency the path best supports, log-interpolated between two
 *      documented winter mid-latitude anchors:
 *        full dark (D = 1) → 4.5 MHz   (night MUF on a long path
 *                                       settles in the 3–6 MHz range;
 *                                       above it the F layer will
 *                                       not return the wave)
 *        full day  (D = 0) → 13 MHz    (daytime MUF on a long
 *                                       mid-latitude path, quiet sun)
 *      These anchors are heuristics, stated so they can be argued
 *      with and tuned — they are not fitted to measurements.
 *   4. QUALITY FALLS OFF IN LOG SPACE. A frequency's score is a
 *      Gaussian in ln(f / f_opt): sigma 0.50 below f_opt, 0.40 above
 *      it. The asymmetry is physical: overshooting the MUF fails
 *      hard (the wave is not reflected at all), while undershooting
 *      it degrades gradually (absorption and noise rise as f drops).
 *   5. LOW BANDS ON VERY LONG PATHS. Below 3.2 MHz on paths over
 *      5,000 km the score is multiplied by 0.80: per-hop absorption
 *      and the high atmospheric noise floor at those frequencies
 *      mean the lowest band is rarely the best copy on a
 *      intercontinental path even in full darkness (the worked
 *      example's "2680 is too low for this path" line).
 *   6. Kp. The planetary K index degrades paths that cross high
 *      latitudes (auroral absorption) and, when severe, everything:
 *        - if the path's maximum |latitude| is ≥ 55° and Kp > 3,
 *          f_opt is multiplied by max(0.60, 1 − 0.05·(Kp − 3));
 *        - Kp ≥ 6 multiplies every score by 0.85; Kp ≥ 8 by 0.75.
 *      Geographic latitude stands in for geomagnetic latitude — a
 *      stated simplification, conservative for the North Atlantic
 *      and North American paths this tool is used on. At Kp ≤ 3
 *      (quiet, the worked example) Kp changes nothing.
 *   7. LEVELS. Score → level: ≥ 0.85 BEST · ≥ 0.62 GOOD ·
 *      ≥ 0.38 FAIR · ≥ 0.16 POOR · below CLOSED. The labels are
 *      predicted COPY QUALITY for an average receiver and antenna —
 *      a big station will copy signals this model calls POOR, and
 *      no level is a promise that a specific transmission will be
 *      heard.
 *
 * Single source for server + browser, the morse-core pattern:
 * Node gets module.exports; the browser build
 * (public/tools-band-core.js, generated by
 * scripts/build-tools-band.mjs) gets window.CIBand.
 */

var DTR = Math.PI / 180, RTD = 180 / Math.PI;

var LEVELS = ['CLOSED', 'POOR', 'FAIR', 'GOOD', 'BEST'];
var LEVEL_MIN_SCORE = [0, 0.16, 0.38, 0.62, 0.85];

/* ---------- solar math (NOAA fractional-year series; mirrors
 * public/solar.js so both runtimes compute the same sun) ---------- */
function dayOfYear(d) {
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) -
    Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400e3);
}
function solarTerms(date) {
  var hour = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  var g = (2 * Math.PI / 365) * (dayOfYear(date) - 1 + (hour - 12) / 24);
  var eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
    0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eqtimeMin: eqtime, declRad: decl };
}
/* Sun elevation in degrees at (lat, lon) at `date` (UTC). Negative
 * below the horizon. */
function solarElevationDeg(lat, lon, date) {
  var t = solarTerms(date);
  var utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  var tst = utcMin + t.eqtimeMin + 4 * lon; // true solar time, minutes
  tst = ((tst % 1440) + 1440) % 1440;
  var haDeg = tst / 4 - 180; // hour angle; 0 at solar noon
  var cosZ = Math.sin(lat * DTR) * Math.sin(t.declRad) +
    Math.cos(lat * DTR) * Math.cos(t.declRad) * Math.cos(haDeg * DTR);
  cosZ = Math.max(-1, Math.min(1, cosZ));
  return 90 - Math.acos(cosZ) * RTD;
}
function sunState(elevDeg) {
  if (elevDeg > 0) return 'day';
  if (elevDeg <= -12) return 'night';
  return 'twilight';
}
/* Darkness weight of one sample: rule 2. */
function darknessWeight(elevDeg) {
  if (elevDeg >= 0) return 0;
  if (elevDeg <= -12) return 1;
  return -elevDeg / 12;
}

/* ---------- geometry ---------- */
function haversineKm(a, b) {
  var dLat = (b.lat - a.lat) * DTR, dLon = (b.lon - a.lon) * DTR;
  var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * DTR) * Math.cos(b.lat * DTR) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
function toVec(p) {
  return {
    x: Math.cos(p.lat * DTR) * Math.cos(p.lon * DTR),
    y: Math.cos(p.lat * DTR) * Math.sin(p.lon * DTR),
    z: Math.sin(p.lat * DTR),
  };
}
/* Great-circle samples from `from` to `to`, endpoints included:
 * rule 1 (~400 km spacing, clamped to 9–41 points). */
function samplePath(from, to) {
  var distKm = haversineKm(from, to);
  var n = Math.max(8, Math.min(40, Math.ceil(distKm / 400)));
  var va = toVec(from), vb = toVec(to);
  var dot = Math.max(-1, Math.min(1, va.x * vb.x + va.y * vb.y + va.z * vb.z));
  var omega = Math.acos(dot);
  var pts = [];
  for (var i = 0; i <= n; i++) {
    if (omega < 1e-9) { pts.push({ lat: from.lat, lon: from.lon }); continue; }
    var f = i / n;
    var sa = Math.sin((1 - f) * omega) / Math.sin(omega);
    var sb = Math.sin(f * omega) / Math.sin(omega);
    var x = sa * va.x + sb * vb.x, y = sa * va.y + sb * vb.y, z = sa * va.z + sb * vb.z;
    pts.push({ lat: Math.atan2(z, Math.sqrt(x * x + y * y)) * RTD, lon: Math.atan2(y, x) * RTD });
  }
  return { distanceKm: distKm, points: pts };
}

/* Path state at one instant: darkness + per-endpoint sun state. */
function pathStateAt(samples, date) {
  var sum = 0, maxAbsLat = 0;
  var states = samples.map(function (p) {
    var elev = solarElevationDeg(p.lat, p.lon, date);
    var dark = darknessWeight(elev);
    sum += dark;
    if (Math.abs(p.lat) > maxAbsLat) maxAbsLat = Math.abs(p.lat);
    return { lat: p.lat, lon: p.lon, elevDeg: elev, dark: dark };
  });
  return { darkness: samples.length ? sum / samples.length : 0, maxAbsLat: maxAbsLat, samples: states };
}

/* ---------- the score: rules 3–6 ---------- */
var FOPT_NIGHT_MHZ = 4.5, FOPT_DAY_MHZ = 13;
var SIGMA_BELOW = 0.50, SIGMA_ABOVE = 0.40;
function bestSupportedMHz(darkness, maxAbsLat, kp) {
  var f = Math.exp(darkness * Math.log(FOPT_NIGHT_MHZ) + (1 - darkness) * Math.log(FOPT_DAY_MHZ));
  if (kp != null && maxAbsLat >= 55 && kp > 3) f *= Math.max(0.60, 1 - 0.05 * (kp - 3));
  return f;
}
function scoreFrequency(freqKhz, ctx) {
  var fMHz = freqKhz / 1000;
  var fopt = bestSupportedMHz(ctx.darkness, ctx.maxAbsLat, ctx.kp);
  var ratio = Math.log(fMHz / fopt);
  var sigma = ratio <= 0 ? SIGMA_BELOW : SIGMA_ABOVE;
  var score = Math.exp(-(ratio * ratio) / (2 * sigma * sigma));
  if (fMHz < 3.2 && ctx.distanceKm > 5000) score *= 0.80; // rule 5
  if (ctx.kp != null) score *= (ctx.kp >= 8 ? 0.75 : ctx.kp >= 6 ? 0.85 : 1); // rule 6b
  var level = 0;
  for (var i = LEVEL_MIN_SCORE.length - 1; i >= 0; i--) {
    if (score >= LEVEL_MIN_SCORE[i]) { level = i; break; }
  }
  return { score: score, level: level, levelName: LEVELS[level], foptMHz: fopt };
}

/* ---------- hour formatting (everything on this pane is UTC) --- */
function fmtHour(offsetH) {
  var hh = ((Math.floor(offsetH) % 24) + 24) % 24;
  var s = String(hh).padStart(2, '0') + ':00 UTC';
  return offsetH >= 24 ? 'tomorrow ' + s : s;
}

/* ---------- the plain-language read for one frequency ----------
 * Built from the 48 hourly levels so the wording and the lanes can
 * never disagree: best window, fade window and reopening all come
 * from the same runs the cells are coloured by. */
function runsOf(levels, minLevel) {
  var runs = [], start = -1;
  for (var i = 0; i <= levels.length; i++) {
    var on = i < levels.length && levels[i] >= minLevel;
    if (on && start < 0) start = i;
    if (!on && start >= 0) { runs.push({ start: start, end: i }); start = -1; }
  }
  return runs;
}
function buildRead(freqKhz, levels, nowOffsetH, darknessNow) {
  var nowIdx = Math.max(0, Math.min(levels.length - 1, Math.floor(nowOffsetH)));
  var nowLevel = levels[nowIdx];
  var good = runsOf(levels, 3);
  var current = null, next = null;
  for (var i = 0; i < good.length; i++) {
    if (good[i].start <= nowIdx && nowIdx < good[i].end) current = good[i];
    else if (good[i].start > nowIdx && !next) next = good[i];
  }
  var bestWindow = null, fadeWindow = null, reopenHour = null, peakWindow = null;
  if (current) {
    bestWindow = current;
    // Fade: from the end of the good run until the band closes
    // outright or a new good run starts, whichever comes first.
    var fe = current.end;
    while (fe < levels.length && levels[fe] > 0 && !(next && fe >= next.start)) fe++;
    if (fe > current.end) fadeWindow = { start: current.end, end: fe };
    if (next) reopenHour = next.start;
  } else if (next) {
    bestWindow = next;
    reopenHour = next.start;
  }
  if (bestWindow) {
    // Peak = the BEST-level sub-run inside the best window.
    var ps = -1;
    for (var j = bestWindow.start; j <= bestWindow.end; j++) {
      var on4 = j < bestWindow.end && levels[j] >= 4;
      if (on4 && ps < 0) ps = j;
      if (!on4 && ps >= 0) { peakWindow = { start: ps, end: j }; break; }
    }
  }
  var sentences = [];
  var nowPhrase = [
    'is closed on this path right now',
    'is barely open right now — expect a weak, noisy copy at best',
    'is open right now, but only fair',
    'is open and good right now',
    'is the strongest band on this path right now',
  ][nowLevel];
  sentences.push(freqKhz + ' kHz ' + nowPhrase + '.');
  var darkPhrase = darknessNow >= 0.95 ? 'The whole path is in darkness.' :
    darknessNow >= 0.6 ? 'Most of the path is dark.' :
    darknessNow >= 0.35 ? 'The path is about half lit.' :
    darknessNow > 0.05 ? 'Most of the path is in daylight.' :
    'The whole path is in daylight.';
  sentences.push(darkPhrase);
  if (current) {
    if (peakWindow && peakWindow.end < current.end) {
      sentences.push('Peaks until ' + fmtHour(peakWindow.end) + ', and stays good until ' + fmtHour(current.end) + '.');
    } else {
      sentences.push('Best until ' + fmtHour(current.end) + '.');
    }
    if (fadeWindow) sentences.push('It fades from ' + fmtHour(fadeWindow.start) + ' to ' + fmtHour(fadeWindow.end) + '.');
    if (reopenHour != null) sentences.push('It reopens ' + fmtHour(reopenHour) + '.');
  } else if (next) {
    var peakTxt = peakWindow ? fmtHour(peakWindow.start) + '–' + fmtHour(peakWindow.end) : fmtHour(next.start) + '–' + fmtHour(next.end);
    sentences.push('It opens ' + fmtHour(next.start) + ' and peaks ' + peakTxt + '.');
  } else {
    var fair = runsOf(levels, 2);
    var up = null;
    for (var k = 0; k < fair.length; k++) if (fair[k].end > nowIdx && (!up || fair[k].start < up.start)) up = fair[k];
    if (up) sentences.push('It never reaches GOOD in the next two days on this model — the least-bad stretch is ' +
      fmtHour(Math.max(up.start, nowIdx)) + '–' + fmtHour(up.end) + ', at FAIR.');
    else sentences.push('It does not open at all in the next two days on this model.');
  }
  return {
    freqKhz: freqKhz, nowLevel: nowLevel, nowLevelName: LEVELS[nowLevel],
    bestWindow: bestWindow, fadeWindow: fadeWindow, reopenHour: reopenHour,
    peakWindow: peakWindow, sentences: sentences, summary: sentences.join(' '),
  };
}

/* ---------- the full assessment --------------------------------
 * assessPath({ from:{lat,lon}, to:{lat,lon}, freqsKhz:[kHz...],
 *              date: Date (the UTC day to open on),
 *              now: Date (defaults to `date`),
 *              kp: number|null })
 * Returns 48 hourly rows (the day + the next, so windows that run
 * past midnight resolve), the first 24 as displayHours, per-frequency
 * reads, endpoint sun states at `now`, and the inputs actually used.
 */
function assessPath(opts) {
  var from = opts.from, to = opts.to;
  var date = opts.date || new Date();
  var now = opts.now || date;
  var kp = (opts.kp == null || !isFinite(Number(opts.kp))) ? null : Number(opts.kp);
  var dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  var path = samplePath(from, to);
  var hours = [];
  var h, f;
  for (h = 0; h < 48; h++) {
    var t = new Date(dayStart + (h + 0.5) * 3600e3);
    var ps = pathStateAt(path.points, t);
    var levels = {}, scores = {};
    for (f = 0; f < opts.freqsKhz.length; f++) {
      var s = scoreFrequency(opts.freqsKhz[f], {
        darkness: ps.darkness, maxAbsLat: ps.maxAbsLat, distanceKm: path.distanceKm, kp: kp,
      });
      levels[opts.freqsKhz[f]] = s.level;
      scores[opts.freqsKhz[f]] = s.score;
    }
    hours.push({ hourOffset: h, utcHour: h % 24, darkness: ps.darkness, levels: levels, scores: scores });
  }
  var nowOffsetH = (now.getTime() - dayStart) / 3600e3;
  var nowState = pathStateAt(path.points, now);
  var freqs = {};
  for (f = 0; f < opts.freqsKhz.length; f++) {
    var khz = opts.freqsKhz[f];
    var lv = hours.map(function (row) { return row.levels[khz]; });
    freqs[khz] = buildRead(khz, lv, nowOffsetH, nowState.darkness);
  }
  function endpoint(p) {
    var elev = solarElevationDeg(p.lat, p.lon, now);
    return { lat: p.lat, lon: p.lon, elevDeg: elev, state: sunState(elev) };
  }
  return {
    model: 'terminator-kp-rules-v1',
    estimate: true, // a model estimate, never a measurement — the pane says so
    distanceKm: Math.round(path.distanceKm),
    hops: path.distanceKm > 0 ? Math.max(1, Math.ceil(path.distanceKm / 3500)) : 0,
    maxAbsLat: Math.round(nowState.maxAbsLat * 10) / 10,
    inputs: { kp: kp, kpUsed: kp != null, terminator: true, f107: false },
    evaluatedAt: now.toISOString(),
    nowOffsetH: nowOffsetH,
    darknessNow: nowState.darkness,
    endpoints: { from: endpoint(from), to: endpoint(to) },
    hours: hours,
    displayHours: hours.slice(0, 24),
    freqs: freqs,
  };
}

var api = {
  LEVELS: LEVELS,
  solarElevationDeg: solarElevationDeg,
  sunState: sunState,
  darknessWeight: darknessWeight,
  haversineKm: haversineKm,
  samplePath: samplePath,
  pathStateAt: pathStateAt,
  bestSupportedMHz: bestSupportedMHz,
  scoreFrequency: scoreFrequency,
  runsOf: runsOf,
  buildRead: buildRead,
  assessPath: assessPath,
  fmtHour: fmtHour,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.CIBand = api;
