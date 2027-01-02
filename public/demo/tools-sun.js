/* SUN & DARKNESS — Tools suite pane (FIELD group, 2026-12-30).
 * the operator's pick: Option C (The Planner) as the home view + Option A
 * (The Day Strip) as the drill-in — selecting a night in the week
 * view opens that night's full banded day strip with its figures.
 * Mocks: ux-exploration-2026-12-29/sun-a.png + sun-c.png; figures +
 * decision: sun-options-2026-12-30.md.
 *
 * GENERATED STRUCTURE: the compute core below is inlined verbatim
 * from src/tools/sun-core.js (the single source — NOAA solar math
 * generalized to the twilight zeniths + the SunCalc lunar module);
 * the pane code follows it. Fully offline, BASE only, no AI tier.
 * Mount hook: window.CISunPane(pane, toolDef) — wired by the tools
 * integration pass (see ux-exploration-2026-12-29/wiring-sun.md).
 * Styles: tools-sun.css. Removable: delete this file + tools-sun.css
 * + src/tools/sun-core.js + src/tools/sun.test.js + the wiring. */
(function () {
  'use strict';
// SUN & DARKNESS CORE (2026-12-30) — sun + moon planning math for the
// Tools suite's Sun & Darkness pane (FIELD group; the operator's pick:
// Option C planner home + Option A day-strip drill-in, see
// ux-exploration-2026-12-29/sun-options-2026-12-30.md).
//
// Environment-free: this file is the single source for BOTH the Node
// side (tests, any future server consumer) and the browser build
// served inside public/tools-sun.js (the core is inlined there under
// window.CISunCore). Everything is computed — no data feed, no API,
// no storage — so the tool is fully offline and BASE-only.
//
// SOLAR: NOAA fractional-year math, the same formulas as the shipped
// public/solar.js (which stays untouched and authoritative for the
// globe/board). sunTimes() below mirrors solar.js sunTimes() exactly;
// timeAtZenith() is that file's own hour-angle formula generalized to
// an arbitrary zenith — the "small add" the options doc's reuse audit
// called for: civil 96°, nautical 102°, astronomical 108°, golden-hour
// bounds 94° (sun at −4°) and 84° (sun at +6°). Accuracy ~1–2 minutes,
// the same class solar.js declares for itself.
//
// LUNAR: phase, illumination and moonrise/set are SunCalc algorithms
// (Vladimir Agafonkin, BSD-2-Clause; https://github.com/mourner/suncalc)
// — the one genuine add, per the reuse audit: solar.js has no lunar
// math. Implemented here from those published algorithms, zero
// dependencies, equally offline.
//
// DATE FRAME: a "civil date" (y, m, d) names the calendar date in the
// DISPLAY frame (the place's local day as the pane presents it). Solar
// terms are evaluated at UTC noon of that date — the exact convention
// the options doc's worked example was computed under — and every
// returned event is an absolute Date instant. Display formatting takes
// an explicit frame offset (minutes east of UTC) so the pane and the
// tests format the same instants the same way.

var DTR = Math.PI / 180, RTD = 180 / Math.PI;

/* ---------------- solar (NOAA, as shipped in public/solar.js) ---------------- */

function dayOfYear(y, m, d) {
  return Math.floor((Date.UTC(y, m, d) - Date.UTC(y, 0, 0)) / 86400e3);
}
// NOAA fractional-year terms for the civil date (y, m 0-based, d),
// evaluated at UTC noon — identical inputs to solar.js terms() run on
// a UTC-noon date: equation of time (minutes) + declination (rad).
function termsForDate(y, m, d) {
  var hour = 12;
  var g = (2 * Math.PI / 365) * (dayOfYear(y, m, d) - 1 + (hour - 12) / 24);
  var eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
    0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  return { eqtime: eqtime, decl: decl };
}
// Hour-angle pass at an arbitrary zenith for the civil date.
// Returns { am, pm } as Date instants on the date's UTC day, or null
// when the sun never crosses that zenith on this date (the honest
// answer at high latitude — callers name it, never invent a time).
function timeAtZenith(lat, lon, y, m, d, zenithDeg) {
  var t = termsForDate(y, m, d);
  var cosH = Math.cos(zenithDeg * DTR) / (Math.cos(lat * DTR) * Math.cos(t.decl)) -
    Math.tan(lat * DTR) * Math.tan(t.decl);
  if (cosH < -1 || cosH > 1) return null;
  var ha = Math.acos(cosH) * RTD;
  var riseMin = 720 - 4 * (lon + ha) - t.eqtime;
  var setMin = 720 - 4 * (lon - ha) - t.eqtime;
  return {
    am: new Date(Date.UTC(y, m, d) + riseMin * 60000),
    pm: new Date(Date.UTC(y, m, d) + setMin * 60000),
    hourAngleDeg: ha,
  };
}
// Mirror of public/solar.js sunTimes() for the civil date (y, m, d):
// zenith 90.833°. Returns { polar: 'day'|'night' } when the sun never
// sets / never rises on this date.
function sunTimes(lat, lon, y, m, d) {
  var t = termsForDate(y, m, d);
  var cosH = Math.cos(90.833 * DTR) / (Math.cos(lat * DTR) * Math.cos(t.decl)) -
    Math.tan(lat * DTR) * Math.tan(t.decl);
  if (cosH < -1) return { polar: 'day' };
  if (cosH > 1) return { polar: 'night' };
  var ha = Math.acos(cosH) * RTD;
  var riseMin = 720 - 4 * (lon + ha) - t.eqtime;
  var setMin = 720 - 4 * (lon - ha) - t.eqtime;
  return {
    sunrise: new Date(Date.UTC(y, m, d) + riseMin * 60000),
    sunset: new Date(Date.UTC(y, m, d) + setMin * 60000),
    dayLengthMin: Math.round(8 * ha),
  };
}

var ZENITH = { sunrise: 90.833, civil: 96, nautical: 102, astro: 108, goldenLow: 94, goldenHigh: 84 };

/* ---------------- lunar (SunCalc algorithms, BSD) ---------------- */

var DAY_MS = 86400000, J1970 = 2440588, J2000 = 2451545;
function toDays(date) { return date.valueOf() / DAY_MS - 0.5 + J1970 - J2000; }
var OBLIQUITY = DTR * 23.4397;
function sunCoords(d) {
  var M = DTR * (357.5291 + 0.98560028 * d);
  var L = M + DTR * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + DTR * 102.9372 + Math.PI;
  return {
    dec: Math.asin(Math.sin(L) * Math.sin(OBLIQUITY)),
    ra: Math.atan2(Math.sin(L) * Math.cos(OBLIQUITY), Math.cos(L)),
  };
}
function moonCoords(d) {
  var L = DTR * (218.316 + 13.176396 * d),       // mean longitude
      M = DTR * (134.963 + 13.064993 * d),       // mean anomaly
      F = DTR * (93.272 + 13.229350 * d);        // mean distance
  var l = L + DTR * 6.289 * Math.sin(M),           // longitude
      b = DTR * 5.128 * Math.sin(F),             // latitude
      dt = 385001 - 20905 * Math.cos(M);         // distance to moon in km
  return {
    ra: Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l)),
    dec: Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l)),
    dist: dt,
  };
}
// { fraction (0..1 lit), phase (0..1, 0 = new, 0.5 = full), angle }
function moonIllumination(date) {
  var d = toDays(date), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  var phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  var angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return {
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI,
    angle: angle,
  };
}
function moonAlt(date, lat, lon) {
  var d = toDays(date), m = moonCoords(d);
  var lw = DTR * -lon, phi = DTR * lat;
  var sidereal = DTR * (280.16 + 360.9856235 * d) - lw;
  var H = sidereal - m.ra;
  return Math.asin(Math.sin(phi) * Math.sin(m.dec) + Math.cos(phi) * Math.cos(m.dec) * Math.cos(H));
}
// Moonrise/set within the UTC day (y, m, d) — SunCalc's quadratic
// interpolation over 2-hour steps. Either may be absent (the moon
// does not rise or set every day); absence is returned as a missing
// field, never filled in.
function moonTimesForUtcDay(lat, lon, y, m, d) {
  var t = new Date(Date.UTC(y, m, d));
  var hc = 0.133 * DTR;
  var h0 = moonAlt(t, lat, lon) - hc, h1, h2, rise, set, a, b, xe, ye, dd, roots, x1, x2, dx;
  for (var i = 1; i <= 24; i += 2) {
    h1 = moonAlt(new Date(t.valueOf() + i * 3600000), lat, lon) - hc;
    h2 = moonAlt(new Date(t.valueOf() + (i + 1) * 3600000), lat, lon) - hc;
    a = (h0 + h2) / 2 - h1; b = (h2 - h0) / 2; xe = -b / (2 * a);
    ye = (a * xe + b) * xe + h1; dd = b * b - 4 * a * h1; roots = 0;
    if (dd >= 0) {
      dx = Math.sqrt(dd) / (Math.abs(a) * 2); x1 = xe - dx; x2 = xe + dx;
      if (Math.abs(x1) <= 1) roots++; if (Math.abs(x2) <= 1) roots++;
      if (x1 < -1) x1 = x2;
    }
    if (roots === 1) { if (h0 < 0) rise = i + x1; else set = i + x1; }
    else if (roots === 2) { rise = i + (ye < 0 ? x2 : x1); set = i + (ye < 0 ? x1 : x2); }
    if (rise !== undefined && set !== undefined) break;
    h0 = h2;
  }
  var out = {};
  if (rise !== undefined) out.rise = new Date(t.valueOf() + rise * 3600000);
  if (set !== undefined) out.set = new Date(t.valueOf() + set * 3600000);
  return out;
}
// Phase-name bands — the same table the options doc's figures were
// published with.
var PHASE_NAMES = [[0.0339, 'New Moon'], [0.2161, 'Waxing Crescent'], [0.2839, 'First Quarter'],
  [0.4661, 'Waxing Gibbous'], [0.5339, 'Full Moon'], [0.7161, 'Waning Gibbous'],
  [0.7839, 'Last Quarter'], [0.9661, 'Waning Crescent'], [1.0001, 'New Moon']];
function phaseName(phase) {
  for (var i = 0; i < PHASE_NAMES.length; i++) if (phase < PHASE_NAMES[i][0]) return PHASE_NAMES[i][1];
  return 'New Moon';
}

/* ---------------- composed reports ---------------- */

function nextDate(y, m, d) {
  var t = new Date(Date.UTC(y, m, d) + DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}
function prevDate(y, m, d) {
  var t = new Date(Date.UTC(y, m, d) - DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}

// Every solar + lunar event for one civil date. Missing crossings are
// null (named by the caller), polar state is explicit.
function dayEvents(lat, lon, y, m, d) {
  var st = sunTimes(lat, lon, y, m, d);
  var mt = moonTimesForUtcDay(lat, lon, y, m, d);
  var out = {
    y: y, m: m, d: d,
    polar: st.polar || null,
    sunrise: st.sunrise || null, sunset: st.sunset || null,
    dayLengthMin: st.dayLengthMin != null ? st.dayLengthMin : null,
    civilDawn: null, civilDusk: null, nauticalDawn: null, nauticalDusk: null,
    astroDawn: null, astroDusk: null,
    goldenAmStart: null, goldenAmEnd: null, goldenPmStart: null, goldenPmEnd: null,
    moonrise: mt.rise || null, moonset: mt.set || null,
  };
  if (!st.polar) {
    var civ = timeAtZenith(lat, lon, y, m, d, ZENITH.civil);
    var nau = timeAtZenith(lat, lon, y, m, d, ZENITH.nautical);
    var ast = timeAtZenith(lat, lon, y, m, d, ZENITH.astro);
    var gLow = timeAtZenith(lat, lon, y, m, d, ZENITH.goldenLow);   // sun at −4°
    var gHigh = timeAtZenith(lat, lon, y, m, d, ZENITH.goldenHigh); // sun at +6°
    if (civ) { out.civilDawn = civ.am; out.civilDusk = civ.pm; }
    if (nau) { out.nauticalDawn = nau.am; out.nauticalDusk = nau.pm; }
    if (ast) { out.astroDawn = ast.am; out.astroDusk = ast.pm; }
    if (gLow) { out.goldenAmStart = gLow.am; out.goldenPmEnd = gLow.pm; }
    if (gHigh) { out.goldenAmEnd = gHigh.am; out.goldenPmStart = gHigh.pm; }
  }
  return out;
}

// The night that begins on civil date (y, m, d): sunset that evening
// through sunrise the next morning, with the TRUE-DARK window
// (astronomical dusk → next astronomical dawn) at its centre.
// darkMinutes is null when there is no true dark — noDark says why:
//   'polar-day'    the sun never sets on the start date
//   'polar-night'  the sun never rises (dark around the clock is a
//                  different statement; the pane words it plainly)
//   'no-astro'     the sun sets but never drops 18° below the horizon
function nightReport(lat, lon, y, m, d) {
  var ev = dayEvents(lat, lon, y, m, d);
  var nx = nextDate(y, m, d);
  var evNext = dayEvents(lat, lon, nx.y, nx.m, nx.d);
  var rep = {
    y: y, m: m, d: d,
    sunset: ev.sunset, sunriseNext: evNext.sunrise,
    darkStart: null, darkEnd: null, darkMinutes: null, noDark: null,
    moonAtDarkStart: null, moonriseInNight: null,
    evening: ev, morning: evNext,
  };
  if (ev.polar === 'day' || evNext.polar === 'day') { rep.noDark = 'polar-day'; return rep; }
  if (ev.polar === 'night') { rep.noDark = 'polar-night'; return rep; }
  if (!ev.astroDusk || !evNext.astroDawn) { rep.noDark = 'no-astro'; return rep; }
  rep.darkStart = ev.astroDusk;
  rep.darkEnd = evNext.astroDawn;
  rep.darkMinutes = Math.round((rep.darkEnd - rep.darkStart) / 60000);
  var ill = moonIllumination(rep.darkStart);
  rep.moonAtDarkStart = { phase: ill.phase, fraction: ill.fraction, name: phaseName(ill.phase) };
  // The night's moonrise: a rise strictly inside the dark window if
  // one happens there, else a rise between sunset and next sunrise.
  // (The options doc's "moonrise (tonight) 12:53 AM" is exactly this:
  // the rise that falls inside the night, not the calendar day's.)
  var rises = [];
  [ev, evNext].forEach(function (e) { if (e.moonrise) rises.push(e.moonrise); });
  var inDark = rises.filter(function (r) { return r >= rep.darkStart && r <= rep.darkEnd; });
  var inNight = rises.filter(function (r) {
    return rep.sunset && rep.sunriseNext && r >= rep.sunset && r <= rep.sunriseNext;
  });
  rep.moonriseInNight = inDark[0] || inNight[0] || null;
  return rep;
}

/* ---------------- strip geometry (shared by pane + tests) ---------------- */

// Option A band ladder for one civil date over an arbitrary axis
// [axisStartMs, axisEndMs] (the pane passes local midnight → local
// midnight). Levels, deepest first: 'dark' (below −18°), 'astro'
// (−18..−12), 'nautical' (−12..−6), 'civil' (−6..0), 'golden' (the
// −4°..+6° bands at both ends of the day), 'day'. Boundaries come
// from the day's real events; a missing crossing simply never
// changes the level (e.g. no astro dawn → the night band stays at
// 'astro' depth until nautical dawn). Returns [{from, to, level}]
// in ms, clipped to the axis, zero-length segments dropped.
function dayStripSegments(ev, axisStartMs, axisEndMs) {
  if (ev.polar === 'day') return [{ from: axisStartMs, to: axisEndMs, level: 'day' }];
  if (ev.polar === 'night') return [{ from: axisStartMs, to: axisEndMs, level: 'dark' }];
  var steps = []; // [instant, levelAfter]
  function push(date, level) { if (date) steps.push([date.valueOf(), level]); }
  push(ev.astroDawn, 'astro');
  push(ev.nauticalDawn, 'nautical');
  push(ev.civilDawn, 'civil');
  push(ev.goldenAmStart, 'golden');
  push(ev.goldenAmEnd, 'day');
  push(ev.goldenPmStart, 'golden');
  push(ev.goldenPmEnd, 'civil');
  push(ev.civilDusk, 'nautical');
  push(ev.nauticalDusk, 'astro');
  push(ev.astroDusk, 'dark');
  steps.sort(function (a, b) { return a[0] - b[0]; });
  // Starting level: the depth the night is at before the first
  // morning crossing — one rung shallower than the first crossing's
  // own band when the deeper crossing is missing.
  var startLevel = 'dark';
  if (!ev.astroDawn) {
    if (ev.nauticalDawn) startLevel = 'astro';
    else if (ev.civilDawn) startLevel = 'nautical';
    else if (ev.sunrise) startLevel = 'civil';
  }
  var segs = [], cur = axisStartMs, level = startLevel;
  steps.forEach(function (s) {
    if (s[0] <= axisStartMs) { level = s[1]; return; }
    if (s[0] >= axisEndMs) return;
    if (s[0] > cur) { segs.push({ from: cur, to: s[0], level: level }); cur = s[0]; }
    level = s[1];
  });
  if (cur < axisEndMs) segs.push({ from: cur, to: axisEndMs, level: level });
  return segs.filter(function (s) { return s.to > s.from; });
}

// Option C row strip: noon-to-noon, simplified to three levels per
// the options doc (day / twilight shoulder / true dark). Evening
// events from the night's start date, morning events from the next.
function plannerSegments(rep, axisStartMs, axisEndMs) {
  var ev = rep.evening, evN = rep.morning;
  if (rep.noDark === 'polar-day' || (ev.polar === 'day' && evN.polar === 'day')) {
    return [{ from: axisStartMs, to: axisEndMs, level: 'day' }];
  }
  var steps = [];
  function push(date, level) { if (date) steps.push([date.valueOf(), level]); }
  if (rep.noDark === 'polar-night') {
    return [{ from: axisStartMs, to: axisEndMs, level: 'dark' }];
  }
  push(ev.sunset, 'twilight');
  push(ev.astroDusk, 'dark');
  push(evN.astroDawn, 'twilight');
  push(evN.sunrise, 'day');
  steps.sort(function (a, b) { return a[0] - b[0]; });
  var segs = [], cur = axisStartMs, level = 'day';
  steps.forEach(function (s) {
    if (s[0] <= axisStartMs) { level = s[1]; return; }
    if (s[0] >= axisEndMs) return;
    if (s[0] > cur) { segs.push({ from: cur, to: s[0], level: level }); cur = s[0]; }
    level = s[1];
  });
  if (cur < axisEndMs) segs.push({ from: cur, to: axisEndMs, level: level });
  return segs.filter(function (s) { return s.to > s.from; });
}

/* ---------------- formatting (12-hour, frame-offset based) ---------------- */

// "7:17 AM" for an instant in the frame whose offset east of UTC is
// offsetMin minutes. Pure UTC math — same answer in Node and browser.
function fmtTime(date, offsetMin) {
  if (!date) return null;
  var t = new Date(date.valueOf() + offsetMin * 60000);
  var h = t.getUTCHours(), min = t.getUTCMinutes();
  var ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return h + ':' + (min < 10 ? '0' : '') + min + ' ' + ap;
}
// "10 h 52 m" from a minute count.
function fmtDuration(totalMin) {
  if (totalMin == null || !isFinite(totalMin)) return null;
  var m = Math.round(totalMin);
  return Math.floor(m / 60) + ' h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + ' m';
}
var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateLabel(y, m, d) {
  var wd = WEEKDAYS[new Date(Date.UTC(y, m, d)).getUTCDay()];
  return wd + ', ' + MONTHS[m] + ' ' + d;
}

var CISunCore = {
  termsForDate: termsForDate,
  timeAtZenith: timeAtZenith,
  sunTimes: sunTimes,
  ZENITH: ZENITH,
  moonCoords: moonCoords,
  moonIllumination: moonIllumination,
  moonTimesForUtcDay: moonTimesForUtcDay,
  phaseName: phaseName,
  dayEvents: dayEvents,
  nightReport: nightReport,
  dayStripSegments: dayStripSegments,
  plannerSegments: plannerSegments,
  nextDate: nextDate,
  prevDate: prevDate,
  fmtTime: fmtTime,
  fmtDuration: fmtDuration,
  dateLabel: dateLabel,
};

if (typeof module !== 'undefined' && module.exports) module.exports = CISunCore;
if (typeof window !== 'undefined') window.CISunCore = CISunCore;

/* ---------------- the pane ----------------
 * Home view = Option C, The Planner: seven noon-to-noon nights,
 * tonight first, each row a simplified strip (day / twilight
 * shoulder / true dark) with its window, length and moon.
 * Selecting a night opens Option A, The Day Strip for that date:
 * the full banded 24-hour strip (true dark, three twilight depths,
 * golden-hour caps, day), a NOW line when the date is today, and
 * the day's figures in stat rows beneath.
 *
 * Location comes from the board's own context, the way the other
 * panes get it: the per-user HOME setting (CIHome) first, then the
 * board viewport centre (window.__boardMap). Neither is ever
 * invented — with no location the pane says so plainly and offers
 * the shipped gazetteer (/api/places). There is NO built-in default
 * place: a public build seeds no home (src/home.js), and this pane
 * honours that. Times are shown in THIS DEVICE's timezone — the
 * board's own sun section uses the same convention — and the pane
 * says so on its face. */

/* TL-8 (FIX-2): the shipped gazetteer (/api/places) carries countries and
   regions only — no cities at all — so the place search could never match
   the very example its placeholder promises ("e.g. Lisbon" returned zero
   rows; the filter itself was fine, the data had nothing to match).
   National capitals (GeoNames cities15000, fcode PPLC — the same import
   the nav layer uses, src/data via scripts/import-geonames-cities.mjs)
   are therefore shipped with this pane as a search index: real city
   coordinates, pickable exactly like gazetteer rows. Non-capital cities
   are layered in from /api/nav/suggest where that route exists. */
var SUN_CAPITALS = [
    ["Abu Dhabi",24.4512,54.397,"United Arab Emirates"],["Abuja",9.0579,7.4951,"Nigeria"],["Accra",5.556,-0.1969,"Ghana"],["Adamstown",-25.066,-130.1015,"Pitcairn"],
    ["Addis Ababa",9.025,38.7469,"Ethiopia"],["Algiers",36.7323,3.0875,"Algeria"],["Alofi",-19.0529,-169.9196,"Niue"],["Amman",31.9552,35.945,"Jordan"],
    ["Amsterdam",52.374,4.8897,"The Netherlands"],["Andorra la Vella",42.5078,1.5211,"Andorra"],["Ankara",39.9199,32.8543,"Turkey"],["Antananarivo",-18.9137,47.5361,"Madagascar"],
    ["Apia",-13.8333,-171.7667,"Samoa"],["Ashgabat",37.95,58.3833,"Turkmenistan"],["Asmara",15.3381,38.9318,"Eritrea"],["Astana",51.1801,71.446,"Kazakhstan"],
    ["Asunción",-25.2865,-57.647,"Paraguay"],["Athens",37.9838,23.7278,"Greece"],["Avarua",-21.2075,-159.7755,"Cook Islands"],["Baghdad",33.3406,44.4009,"Iraq"],
    ["Baku",40.3777,49.892,"Azerbaijan"],["Bamako",12.6091,-7.9752,"Mali"],["Bandar Seri Begawan",4.8903,114.9401,"Brunei"],["Bangkok",13.754,100.5014,"Thailand"],
    ["Bangui",4.3612,18.555,"Central African Republic"],["Banjul",13.4527,-16.578,"Gambia"],["Basse-Terre",15.9971,-61.7321,"Guadeloupe"],["Basseterre",17.2955,-62.725,"Saint Kitts and Nevis"],
    ["Beijing",39.9075,116.3972,"China"],["Beirut",33.8933,35.5016,"Lebanon"],["Belgrade",44.804,20.4651,"Serbia"],["Belmopan",17.2538,-88.764,"Belize"],
    ["Berlin",52.5244,13.4105,"Germany"],["Bern",46.9481,7.4474,"Switzerland"],["Bishkek",42.87,74.59,"Kyrgyzstan"],["Bissau",11.8636,-15.5977,"Guinea-Bissau"],
    ["Bogotá",4.6097,-74.0817,"Colombia"],["Brasília",-15.7797,-47.9297,"Brazil"],["Bratislava",48.1482,17.1067,"Slovakia"],["Brazzaville",-4.2661,15.2832,"Republic of the Congo"],
    ["Bridgetown",13.1073,-59.6202,"Barbados"],["Brussels",50.8505,4.3488,"Belgium"],["Bucharest",44.4323,26.1063,"Romania"],["Budapest",47.4984,19.0404,"Hungary"],
    ["Buenos Aires",-34.6131,-58.3772,"Argentina"],["Cairo",30.0626,31.2497,"Egypt"],["Canberra",-35.2835,149.1281,"Australia"],["Caracas",10.488,-66.8792,"Venezuela"],
    ["Castries",13.9957,-61.0061,"Saint Lucia"],["Cayenne",4.9381,-52.3346,"French Guiana"],["Charlotte Amalie",18.3419,-64.9307,"U.S. Virgin Islands"],["Chisinau",47.009,28.8594,"Moldova"],
    ["Ciudad de la Paz",1.5925,10.8236,"Equatorial Guinea"],["Cockburn Town",21.4612,-71.1419,"Turks and Caicos Islands"],["Colombo",6.9355,79.8487,"Sri Lanka"],["Conakry",9.538,-13.6773,"Guinea"],
    ["Copenhagen",55.6759,12.5655,"Denmark"],["Dakar",14.6937,-17.4441,"Senegal"],["Damascus",33.5102,36.2913,"Syria"],["Dhaka",23.7104,90.4074,"Bangladesh"],
    ["Dili",-8.5586,125.5736,"Timor Leste"],["Djibouti",11.589,43.145,"Djibouti"],["Dodoma",-6.1722,35.7395,"Tanzania"],["Doha",25.2855,51.531,"Qatar"],
    ["Douglas",54.15,-4.4833,"Isle of Man"],["Dublin",53.3331,-6.2489,"Ireland"],["Dushanbe",38.5358,68.779,"Tajikistan"],["Flying Fish Cove",-10.4217,105.6791,"Christmas Island"],
    ["Fort-de-France",14.6037,-61.0742,"Martinique"],["Freetown",8.4871,-13.2356,"Sierra Leone"],["Funafuti",-8.5243,179.1942,"Tuvalu"],["Gaborone",-24.6545,25.9086,"Botswana"],
    ["George Town",19.2866,-81.3744,"Cayman Islands"],["Georgetown",6.8045,-58.1553,"Guyana"],["Gibraltar",36.1447,-5.3526,"Gibraltar"],["Gitega",-3.4271,29.9246,"Burundi"],
    ["Grytviken",-54.2811,-36.5092,"South Georgia and the South Sandwich Islands"],["Guatemala City",14.6407,-90.5133,"Guatemala"],["Gustavia",17.895,-62.851,"Saint Barthelemy"],["Hagåtña",13.4757,144.7489,"Guam"],
    ["Hamilton",32.2949,-64.783,"Bermuda"],["Hanoi",21.0245,105.8412,"Vietnam"],["Harare",-17.8277,31.0534,"Zimbabwe"],["Havana",23.133,-82.383,"Cuba"],
    ["Helsinki",60.1695,24.9354,"Finland"],["Hong Kong",22.2783,114.1747,"Hong Kong"],["Honiara",-9.4333,159.95,"Solomon Islands"],["Islamabad",33.7215,73.0433,"Pakistan"],
    ["Jakarta",-6.2146,106.8451,"Indonesia"],["Jamestown",-15.9249,-5.7182,"Saint Helena"],["Juba",4.8517,31.5825,"South Sudan"],["Kabul",34.5281,69.1723,"Afghanistan"],
    ["Kampala",0.3163,32.5822,"Uganda"],["Kathmandu",27.7017,85.3206,"Nepal"],["Khartoum",15.5518,32.5324,"Sudan"],["Kigali",-1.95,30.0588,"Rwanda"],
    ["Kingston",17.997,-76.7936,"Jamaica"],["Kingston",-29.0546,167.9663,"Norfolk Island"],["Kingstown",13.1553,-61.2274,"Saint Vincent and the Grenadines"],["Kinshasa",-4.3276,15.3136,"Democratic Republic of the Congo"],
    ["Kralendijk",12.15,-68.2667,"Bonaire, Saint Eustatius and Saba "],["Kuala Lumpur",3.1412,101.6865,"Malaysia"],["Kuwait City",29.367,47.9743,"Kuwait"],["Kyiv",50.4547,30.5238,"Ukraine"],
    ["Libreville",0.3924,9.4536,"Gabon"],["Lilongwe",-13.9669,33.7873,"Malawi"],["Lima",-12.0432,-77.0282,"Peru"],["Lisbon",38.7251,-9.1498,"Portugal"],
    ["Ljubljana",46.0511,14.5051,"Slovenia"],["Lomé",6.1287,1.2215,"Togo"],["London",51.5085,-0.1257,"United Kingdom"],["Longyearbyen",78.2233,15.6469,"Svalbard and Jan Mayen"],
    ["Luanda",-8.8368,13.2343,"Angola"],["Lusaka",-15.4067,28.2871,"Zambia"],["Luxembourg",49.6098,6.1327,"Luxembourg"],["Macau",22.2006,113.5461,"Macao"],
    ["Madrid",40.4165,-3.7026,"Spain"],["Majuro",7.0897,171.3803,"Marshall Islands"],["Male",4.1752,73.5092,"Maldives"],["Mamoudzou",-12.7823,45.2288,"Mayotte"],
    ["Managua",12.1328,-86.2504,"Nicaragua"],["Manama",26.2279,50.5857,"Bahrain"],["Manila",14.6042,120.9822,"Philippines"],["Maputo",-25.9655,32.5832,"Mozambique"],
    ["Mariehamn",60.0973,19.9348,"Aland Islands"],["Marigot",18.0682,-63.083,"Saint Martin"],["Maseru",-29.3167,27.4833,"Lesotho"],["Mata-Utu",-13.2816,-176.1745,"Wallis and Futuna"],
    ["Mbabane",-26.3167,31.1333,"Eswatini"],["Mexico City",19.4285,-99.1277,"Mexico"],["Minsk",53.9002,27.5665,"Belarus"],["Mogadishu",2.0371,45.3438,"Somalia"],
    ["Monaco",43.7372,7.4215,"Monaco"],["Monrovia",6.3005,-10.7969,"Liberia"],["Montevideo",-34.9033,-56.1882,"Uruguay"],["Moroni",-11.7022,43.2551,"Comoros"],
    ["Moscow",55.752,37.6178,"Russia"],["Muscat",23.5841,58.4078,"Oman"],["N'Djamena",12.1067,15.0444,"Chad"],["Nairobi",-1.2833,36.8167,"Kenya"],
    ["Nassau",25.0582,-77.3431,"Bahamas"],["Nay Pyi Taw",19.745,96.1297,"Myanmar"],["New Delhi",28.6214,77.2148,"India"],["Ngerulmud",7.5008,134.6238,"Palau"],
    ["Niamey",13.5137,2.1098,"Niger"],["Nicosia",35.1728,33.354,"Cyprus"],["Nouakchott",18.0858,-15.9785,"Mauritania"],["Nouméa",-22.2741,166.4488,"New Caledonia"],
    ["Nuku‘alofa",-21.1368,-175.2011,"Tonga"],["Nuuk",64.1835,-51.7216,"Greenland"],["Oranjestad",12.524,-70.027,"Aruba"],["Oslo",59.9127,10.7461,"Norway"],
    ["Ottawa",45.4112,-75.6981,"Canada"],["Ouagadougou",12.3657,-1.5339,"Burkina Faso"],["Pago Pago",-14.2781,-170.7025,"American Samoa"],["Palikir",6.9248,158.1611,"Micronesia"],
    ["Panama City",8.9936,-79.5197,"Panama"],["Papeete",-17.5347,-149.5684,"French Polynesia"],["Paramaribo",5.8664,-55.1668,"Suriname"],["Paris",48.8534,2.3488,"France"],
    ["Philipsburg",18.026,-63.0458,"Sint Maarten"],["Phnom Penh",11.5625,104.916,"Cambodia"],["Plymouth",16.7055,-62.2129,"Montserrat"],["Podgorica",42.4412,19.2631,"Montenegro"],
    ["Port Louis",-20.1619,57.4989,"Mauritius"],["Port Moresby",-9.4772,147.1509,"Papua New Guinea"],["Port of Spain",10.6667,-61.5189,"Trinidad and Tobago"],["Port-Vila",-17.7365,168.3137,"Vanuatu"],
    ["Port-au-Prince",18.5435,-72.3388,"Haiti"],["Port-aux-Français",-49.3492,70.2194,"French Southern Territories"],["Porto-Novo",6.4965,2.6036,"Benin"],["Prague",50.088,14.4208,"Czechia"],
    ["Praia",14.9315,-23.5125,"Cabo Verde"],["Pretoria",-25.7449,28.1878,"South Africa"],["Pristina",42.6727,21.1669,"Kosovo"],["Pyongyang",39.0339,125.7543,"North Korea"],
    ["Quito",-0.2298,-78.525,"Ecuador"],["Rabat",34.0132,-6.8326,"Morocco"],["Reykjavík",64.1355,-21.8954,"Iceland"],["Riga",56.946,24.1059,"Latvia"],
    ["Riyadh",24.6877,46.7219,"Saudi Arabia"],["Road Town",18.4269,-64.6208,"British Virgin Islands"],["Rome",41.8919,12.5113,"Italy"],["Roseau",15.3017,-61.3881,"Dominica"],
    ["Saint George's",12.0529,-61.7523,"Grenada"],["Saint Helier",49.188,-2.1049,"Jersey"],["Saint John’s",17.121,-61.8433,"Antigua and Barbuda"],["Saint Peter Port",49.4598,-2.5353,"Guernsey"],
    ["Saint-Denis",-20.8823,55.4504,"Reunion"],["Saint-Pierre",46.7791,-56.1773,"Saint Pierre and Miquelon"],["Saipan",15.2123,145.7545,"Northern Mariana Islands"],["San José",9.9339,-84.0849,"Costa Rica"],
    ["San Juan",18.4663,-66.1057,"Puerto Rico"],["San Marino",43.9367,12.4464,"San Marino"],["San Salvador",13.6893,-89.1872,"El Salvador"],["Sanaa",15.3545,44.2065,"Yemen"],
    ["Santiago",-33.4569,-70.6483,"Chile"],["Santo Domingo",18.4719,-69.8923,"Dominican Republic"],["Sarajevo",43.8486,18.3564,"Bosnia and Herzegovina"],["Seoul",37.566,126.9784,"South Korea"],
    ["Singapore",1.2897,103.8501,"Singapore"],["Skopje",41.9965,21.4314,"North Macedonia"],["Sofia",42.6975,23.3241,"Bulgaria"],["Stanley",-51.6938,-57.857,"Falkland Islands"],
    ["Stockholm",59.3294,18.0687,"Sweden"],["Sucre",-19.0333,-65.2627,"Bolivia"],["Suva",-18.1368,178.4253,"Fiji"],["São Tomé",0.3376,6.7299,"Sao Tome and Principe"],
    ["Taipei",25.0531,121.5264,"Taiwan"],["Tallinn",59.437,24.7535,"Estonia"],["Tarawa",1.3278,172.977,"Kiribati"],["Tashkent",41.2647,69.2163,"Uzbekistan"],
    ["Tbilisi",41.6914,44.8341,"Georgia"],["Tegucigalpa",14.0818,-87.2068,"Honduras"],["Tehran",35.6944,51.4215,"Iran"],["The Valley",18.217,-63.0578,"Anguilla"],
    ["Thimphu",27.4661,89.6419,"Bhutan"],["Tirana",41.3274,19.8187,"Albania"],["Tokyo",35.6895,139.6917,"Japan"],["Tripoli",32.8874,13.1873,"Libya"],
    ["Tunis",36.819,10.1658,"Tunisia"],["Tórshavn",62.0097,-6.7716,"Faroe Islands"],["Ulan Bator",47.9077,106.8832,"Mongolia"],["Vaduz",47.1415,9.5215,"Liechtenstein"],
    ["Valletta",35.8997,14.5148,"Malta"],["Vatican City",41.9027,12.4541,"Vatican"],["Victoria",-4.62,55.455,"Seychelles"],["Vienna",48.2085,16.3721,"Austria"],
    ["Vientiane",17.9667,102.6,"Laos"],["Vilnius",54.6892,25.2798,"Lithuania"],["Warsaw",52.2298,21.0118,"Poland"],["Washington",38.8951,-77.0364,"United States"],
    ["Wellington",-41.2866,174.7756,"New Zealand"],["West Island",-12.1568,96.8225,"Cocos Islands"],["Willemstad",12.1225,-68.8864,"Curacao"],["Windhoek",-22.5594,17.0832,"Namibia"],
    ["Yamoussoukro",6.8205,-5.2767,"Ivory Coast"],["Yaoundé",3.8667,11.5167,"Cameroon"],["Yaren",-0.5508,166.9252,"Nauru"],["Yerevan",40.1776,44.5126,"Armenia"],
    ["Zagreb",45.8144,15.978,"Croatia"]
].map(function (r) { return { name: r[0], lat: r[1], lon: r[2], kind: 'capital', country: r[3] }; });

var sunState = { place: null, placeSource: '', view: 'week', selKey: null, places: null, placesTried: false, suggestFor: '', suggest: [], suggestTimer: 0 };

function sunEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}
function sunFmtT(date) { return date ? CISunCore.fmtTime(date, -date.getTimezoneOffset()) : null; }
function sunKey(y, m, d) { return y + '-' + m + '-' + d; }
function sunToday() { var n = new Date(); return { y: n.getFullYear(), m: n.getMonth(), d: n.getDate() }; }
// Small moon disc: the lit region is sampled numerically from the
// terminator ellipse (the mock round's method) — correct at the
// quarter points by construction.
function sunMoonDisc(phase, size) {
  var r = 50, cx = 50, cy = 50, pts = [], i, y, xt, xl, s = phase <= 0.5 ? 1 : -1, k = Math.cos(2 * Math.PI * phase);
  for (i = 0; i <= 20; i++) { y = -r + (2 * r * i) / 20; xt = s * k * Math.sqrt(Math.max(0, r * r - y * y)); pts.push((cx + xt).toFixed(1) + ',' + (cy + y).toFixed(1)); }
  for (i = 20; i >= 0; i--) { y = -r + (2 * r * i) / 20; xl = (phase <= 0.5 ? 1 : -1) * Math.sqrt(Math.max(0, r * r - y * y)); pts.push((cx + xl).toFixed(1) + ',' + (cy + y).toFixed(1)); }
  return '<svg class="tzs-disc" width="' + size + '" height="' + size + '" viewBox="0 0 100 100" aria-hidden="true">' +
    '<circle cx="50" cy="50" r="48" fill="rgba(147,167,186,.13)" stroke="rgba(232,240,242,.25)" stroke-width="2"/>' +
    '<polygon points="' + pts.join(' ') + '" fill="#e8f0f2"/></svg>';
}
function sunStripHtml(segs, axis0, axis1, nowMs) {
  var span = axis1 - axis0, out = '<div class="tzs-strip">';
  segs.forEach(function (sg) {
    var l = ((sg.from - axis0) / span * 100), w = ((sg.to - sg.from) / span * 100);
    out += '<div class="tzs-seg tzs-' + sg.level + '" style="left:' + l.toFixed(2) + '%;width:' + w.toFixed(2) + '%"></div>';
  });
  if (nowMs != null && nowMs >= axis0 && nowMs <= axis1) {
    out += '<div class="tzs-now" style="left:' + ((nowMs - axis0) / span * 100).toFixed(2) + '%"><span>NOW</span></div>';
  }
  return out + '</div>';
}
var SUN_LEGEND_WEEK = '<div class="tzs-legend"><span><i class="tzs-sw tzs-day"></i>DAY</span><span><i class="tzs-sw tzs-twilight"></i>TWILIGHT</span><span><i class="tzs-sw tzs-dark"></i>TRUE DARK</span></div>';
var SUN_LEGEND_DAY = '<div class="tzs-legend"><span><i class="tzs-sw tzs-dark"></i>TRUE DARK</span><span><i class="tzs-sw tzs-astro"></i>ASTRONOMICAL</span><span><i class="tzs-sw tzs-nautical"></i>NAUTICAL</span><span><i class="tzs-sw tzs-civil"></i>CIVIL</span><span><i class="tzs-sw tzs-golden"></i>GOLDEN HOUR</span><span><i class="tzs-sw tzs-day"></i>DAY</span></div>';
var NO_DARK_TEXT = {
  'polar-day': 'Polar day — the sun does not set on this date, so there is no night to measure.',
  'polar-night': 'Polar night — the sun never rises on this date; it is dark around the clock, not a dusk-to-dawn window.',
  'no-astro': 'No true dark this night — the sun sets, but never drops the full 18° below the horizon.',
};

function paneSun(pane, t) {
  var C = CISunCore, st = sunState;
  pane.innerHTML =
    '<p class="tools-note">Sunrise, twilight, the truly-dark window and the moon — computed <b>entirely on this device</b> ' +
    '(NOAA solar math, SunCalc lunar algorithms). Nothing is fetched and nothing is stored. All times are in <b>this device\u2019s timezone</b>.</p>' +
    '<div class="tzs-placebar" id="tzs-placebar"></div>' +
    '<div class="tzs-picker" id="tzs-picker" hidden></div>' +
    '<div class="tzs-body" id="tzs-body"><div class="tools-plainline">Finding the place to compute for\u2026</div></div>';
  var bodyEl = pane.querySelector('#tzs-body');
  var barEl = pane.querySelector('#tzs-placebar');
  var pickEl = pane.querySelector('#tzs-picker');

  function renderBar() {
    if (!st.place) { barEl.innerHTML = ''; return; }
    barEl.innerHTML =
      '<div class="tzs-place-main"><span class="tzs-place-name">' + sunEsc(st.place.name) + '</span>' +
      '<span class="tzs-place-meta">' + Math.abs(st.place.lat).toFixed(2) + '°' + (st.place.lat >= 0 ? 'N' : 'S') + ' · ' +
      Math.abs(st.place.lon).toFixed(2) + '°' + (st.place.lon >= 0 ? 'E' : 'W') + ' · ' + sunEsc(st.placeSource) + '</span></div>' +
      '<button type="button" class="tools-btn" id="tzs-change">CHANGE PLACE</button>';
    barEl.querySelector('#tzs-change').addEventListener('click', function () {
      pickEl.hidden = !pickEl.hidden;
      if (!pickEl.hidden) renderPicker();
    });
  }

  function renderPicker() {
    var rows = '';
    var curPlace = st.homePlace || st.viewPlace;
    var curSrc = st.homePlace ? 'your home setting' : 'the centre of the board behind this tile';
    rows += '<button type="button" class="tzs-pick tzs-current" data-pick="current"' + (curPlace ? '' : ' disabled') + '><span>◎ CURRENT LOCATION — USE WHERE I AM</span><span class="tzs-pick-meta">' + (curPlace ? sunEsc(curSrc) : 'no location is set on this board yet') + '</span></button>';
    rows += '<div class="tzs-searchrow"><input class="tools-input tzs-search" id="tzs-search" type="text" placeholder="Type to find a place — e.g. Lisbon" value="' + sunEsc(st.pickQuery || '') + '" aria-label="Search places"></div>';
    if (st.homePlace) rows += '<button type="button" class="tzs-pick" data-pick="home"><span>HOME — ' + sunEsc(st.homePlace.name || 'Home') + '</span><span class="tzs-pick-meta">your home setting</span></button>';
    if (st.viewPlace) rows += '<button type="button" class="tzs-pick" data-pick="view"><span>BOARD VIEW CENTRE</span><span class="tzs-pick-meta">the middle of the board behind this tile</span></button>';
    if (st.places === null && !st.placesTried) {
      rows += '<div class="tzs-pick-note">Loading the gazetteer\u2026</div>';
      st.placesTried = true;
      fetch('/api/places').then(function (r) { return r.json(); }).then(function (j) {
        st.places = (j.places || []).filter(function (p) { return isFinite(Number(p.lat)) && isFinite(Number(p.lon)); });
        if (!pickEl.hidden) renderPicker();
      }).catch(function () {
        st.places = [];
        if (!pickEl.hidden) renderPicker();
      });
    }
    var q = String(st.pickQuery || '').trim().toLowerCase();
    var allPlaces = (st.places && st.places.length) ? st.places.concat(SUN_CAPITALS) : SUN_CAPITALS;
    if (allPlaces.length) {
      var sorted = allPlaces.slice().sort(function (a, b) {
        var ka = a.kind === 'country' ? 0 : 1, kb = b.kind === 'country' ? 0 : 1;
        return ka - kb || String(a.name).localeCompare(String(b.name));
      }).filter(function (pl) { return !q || String(pl.name).toLowerCase().indexOf(q) >= 0; }).slice(0, 160);
      var sug = (q.length >= 3 && st.suggestFor === q) ? (st.suggest || []) : [];
      if (q && !sorted.length && !sug.length) rows += '<div class="tzs-pick-note">No shipped place matches “' + sunEsc(st.pickQuery) + '”.</div>';
      rows += sorted.map(function (p, i) {
        var meta = p.kind === 'capital' ? 'capital · ' + (p.country || '') : (p.kind || '');
        return '<button type="button" class="tzs-pick" data-pick="place" data-idx="' + i + '"><span>' + sunEsc(p.name) + '</span>' +
          '<span class="tzs-pick-meta">' + sunEsc(meta) + '</span></button>';
      }).join('');
      pickEl._sorted = sorted;
      if (sug.length) {
        rows += '<div class="tzs-pick-note">FROM PLACE SEARCH</div>' + sug.map(function (p, i) {
          return '<button type="button" class="tzs-pick" data-pick="suggest" data-idx="' + i + '"><span>' + sunEsc(p.name) + '</span>' +
            '<span class="tzs-pick-meta">' + sunEsc(p.addressLine || p.category || 'place') + '</span></button>';
        }).join('');
        pickEl._suggest = sug;
      }
    } else if (st.places) {
      rows += '<div class="tzs-pick-note">The gazetteer could not be loaded, so there are no shipped places to offer right now.</div>';
    }
    pickEl.innerHTML = rows || '<div class="tzs-pick-note">No places available.</div>';
    var searchEl = pickEl.querySelector('#tzs-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        st.pickQuery = searchEl.value;
        var pos = searchEl.selectionStart;
        renderPicker();
        var again = pickEl.querySelector('#tzs-search');
        if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
        /* TL-8: layer live place search (GeoNames cities via the nav
           layer) over the shipped lists — debounced, race-guarded by the
           query string, and silently absent where the route does not
           exist (e.g. the static demo snapshot). */
        var qv = String(st.pickQuery || '').trim().toLowerCase();
        if (qv.length >= 3 && st.suggestFor !== qv) {
          clearTimeout(st.suggestTimer);
          st.suggestTimer = setTimeout(function () {
            fetch('/api/nav/suggest?q=' + encodeURIComponent(qv) + '&limit=6').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
              if (!j || !Array.isArray(j.results)) return;
              if (String(st.pickQuery || '').trim().toLowerCase() !== qv) return; // query moved on
              st.suggestFor = qv;
              st.suggest = j.results.filter(function (x) { return isFinite(Number(x.lat)) && isFinite(Number(x.lon)); }).slice(0, 6);
              if (!pickEl.hidden) renderPicker();
            }).catch(function () {});
          }, 300);
        }
      });
    }
    pickEl.querySelectorAll('[data-pick]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-pick');
        if (k === 'current') { if (st.homePlace) setPlace(st.homePlace, 'current location — your home setting'); else if (st.viewPlace) setPlace(st.viewPlace, 'current location — board view centre'); }
        else if (k === 'home' && st.homePlace) setPlace(st.homePlace, 'your home setting');
        else if (k === 'view' && st.viewPlace) setPlace(st.viewPlace, 'board view centre');
        else if (k === 'place') {
          var p = (pickEl._sorted || [])[Number(b.getAttribute('data-idx'))];
          if (p) setPlace({ lat: Number(p.lat), lon: Number(p.lon), name: p.name }, 'from the shipped gazetteer');
        }
        else if (k === 'suggest') {
          var sp = (pickEl._suggest || [])[Number(b.getAttribute('data-idx'))];
          if (sp) setPlace({ lat: Number(sp.lat), lon: Number(sp.lon), name: sp.name }, 'from place search');
        }
        pickEl.hidden = true;
      });
    });
  }

  function setPlace(p, source) {
    st.place = { lat: p.lat, lon: p.lon, name: p.name || 'Place' };
    st.placeSource = source;
    st.view = 'week'; st.selKey = null;
    renderBar(); render();
  }

  function render() {
    if (!st.place) {
      bodyEl.innerHTML = '<div class="tools-plainline"><b>No location is available to this pane yet.</b><br>' +
        'No home is set for this install and the board view could not be read, so there is nothing honest to compute for. ' +
        'Pick a place and the figures are computed for it on the spot:</div>';
      pickEl.hidden = false;
      renderPicker();
      return;
    }
    if (st.view === 'day' && st.selKey) renderDay();
    else renderWeek();
  }

  function renderWeek() {
    var place = st.place, today = sunToday(), nowMs = Date.now();
    var rows = '';
    for (var i = 0; i < 7; i++) {
      var dt = new Date(Date.UTC(today.y, today.m, today.d + i));
      var y = dt.getUTCFullYear(), m = dt.getUTCMonth(), d = dt.getUTCDate();
      var rep = C.nightReport(place.lat, place.lon, y, m, d);
      var axis0 = new Date(y, m, d, 12).getTime();
      var nx = C.nextDate(y, m, d);
      var axis1 = new Date(nx.y, nx.m, nx.d, 12).getTime();
      var segs = C.plannerSegments(rep, axis0, axis1);
      var tonight = i === 0;
      var win, dur, moon;
      if (rep.noDark) {
        win = rep.noDark === 'polar-night' ? 'Dark around the clock' : 'No true dark';
        dur = '—';
        moon = '';
      } else {
        win = sunFmtT(rep.darkStart) + ' \u2192 ' + sunFmtT(rep.darkEnd);
        dur = C.fmtDuration(rep.darkMinutes);
        moon = '<span class="tzs-moon">' + sunMoonDisc(rep.moonAtDarkStart.phase, 18) +
          '<span>' + Math.round(rep.moonAtDarkStart.fraction * 100) + '%</span></span>';
      }
      rows += '<button type="button" class="tzs-row' + (tonight ? ' tonight' : '') + '" data-night="' + sunKey(y, m, d) + '">' +
        '<span class="tzs-row-top"><span class="tzs-row-date">' + C.dateLabel(y, m, d) + '</span>' +
        (tonight ? '<span class="tzs-tag">TONIGHT</span>' : '') +
        '<span class="tzs-row-win">' + win + '</span><span class="tzs-row-dur">' + dur + '</span>' + moon + '</span>' +
        sunStripHtml(segs, axis0, axis1, nowMs) +
        (rep.noDark ? '<span class="tzs-row-note">' + NO_DARK_TEXT[rep.noDark] + '</span>' : '') +
        '</button>';
    }
    bodyEl.innerHTML =
      '<div class="tzs-cap">SEVEN NIGHTS · NOON TO NOON · TAP A NIGHT FOR ITS FULL DAY</div>' +
      '<div class="tzs-rows">' + rows + '</div>' + SUN_LEGEND_WEEK +
      '<p class="tzs-foot">True dark = the sun more than 18° below the horizon (astronomical night). Moon % is the lit fraction at the moment darkness falls.</p>';
    bodyEl.querySelectorAll('[data-night]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = b.getAttribute('data-night').split('-');
        st.selKey = { y: Number(p[0]), m: Number(p[1]), d: Number(p[2]) };
        st.view = 'day';
        render();
      });
    });
  }

  function statRow(k, v) {
    return '<div class="cell"><div class="k">' + k + '</div><div class="v">' + (v == null ? '—' : v) + '</div></div>';
  }

  function renderDay() {
    var place = st.place, sel = st.selKey;
    var ev = C.dayEvents(place.lat, place.lon, sel.y, sel.m, sel.d);
    var rep = C.nightReport(place.lat, place.lon, sel.y, sel.m, sel.d);
    var axis0 = new Date(sel.y, sel.m, sel.d, 0).getTime();
    var nx = C.nextDate(sel.y, sel.m, sel.d);
    var axis1 = new Date(nx.y, nx.m, nx.d, 0).getTime();
    var isToday = sunKey(sel.y, sel.m, sel.d) === sunKey(sunToday().y, sunToday().m, sunToday().d);
    var segs = C.dayStripSegments(ev, axis0, axis1);
    var head =
      '<div class="tzs-dayhead"><button type="button" class="tools-btn" id="tzs-back">\u2190 WEEK</button>' +
      '<span class="tzs-daytitle">' + C.dateLabel(sel.y, sel.m, sel.d) + ' \u00B7 ' + sunEsc(place.name) + '</span></div>';
    if (ev.polar) {
      bodyEl.innerHTML = head + '<div class="tools-plainline"><b>' +
        (ev.polar === 'day' ? 'Polar day — the sun does not set on this date at this latitude.' : 'Polar night — the sun does not rise on this date at this latitude.') +
        '</b></div>' + moonBlock(ev, rep, sel);
      wireBack();
      return;
    }
    var darkLine = rep.noDark
      ? '<div class="tzs-nodark">' + NO_DARK_TEXT[rep.noDark] + '</div>'
      : statRow('TRUE DARK', sunFmtT(rep.darkStart) + ' \u2192 ' + sunFmtT(rep.darkEnd)) + statRow('DARK LENGTH', C.fmtDuration(rep.darkMinutes));
    var gh = function (a, b) { return a && b ? sunFmtT(a) + ' \u2013 ' + sunFmtT(b) : null; };
    bodyEl.innerHTML = head +
      sunStripHtml(segs, axis0, axis1, isToday ? Date.now() : null) + SUN_LEGEND_DAY +
      '<div class="tzs-stats">' + darkLine +
        statRow('SUNRISE', sunFmtT(ev.sunrise)) + statRow('SUNSET', sunFmtT(ev.sunset)) +
        statRow('DAY LENGTH', C.fmtDuration(ev.dayLengthMin)) + '</div>' +
      '<div class="tzs-stats">' +
        statRow('ASTRO DAWN', sunFmtT(ev.astroDawn)) + statRow('NAUTICAL DAWN', sunFmtT(ev.nauticalDawn)) +
        statRow('CIVIL DAWN', sunFmtT(ev.civilDawn)) + statRow('GOLDEN HOUR AM', gh(ev.goldenAmStart, ev.goldenAmEnd)) +
        statRow('GOLDEN HOUR PM', gh(ev.goldenPmStart, ev.goldenPmEnd)) + statRow('CIVIL DUSK', sunFmtT(ev.civilDusk)) +
        statRow('NAUTICAL DUSK', sunFmtT(ev.nauticalDusk)) + statRow('ASTRO DUSK', sunFmtT(ev.astroDusk)) + '</div>' +
      moonBlock(ev, rep, sel);
    wireBack();
  }

  function moonBlock(ev, rep, sel) {
    var atDark = rep && rep.moonAtDarkStart;
    var ill = atDark || (function () {
      var i2 = CISunCore.moonIllumination(new Date(Date.UTC(sel.y, sel.m, sel.d, 17)));
      return { phase: i2.phase, fraction: i2.fraction, name: CISunCore.phaseName(i2.phase) };
    })();
    var rise = rep && rep.moonriseInNight ? rep.moonriseInNight : ev.moonrise;
    return '<div class="tzs-moonblock">' + sunMoonDisc(ill.phase, 44) +
      '<div class="tzs-moonfacts"><div class="tzs-moonname">' + ill.name + ' \u00B7 ' + Math.round(ill.fraction * 100) + '% LIT</div>' +
      '<div class="tzs-moonmeta">' + (atDark ? 'at the moment darkness falls' : 'at midday — this night has no true-dark moment to read at') + '</div>' +
      '<div class="tzs-moonmeta">Moonrise ' + (rise ? sunFmtT(rise) + (rep && rep.moonriseInNight ? ' (inside this night)' : '') : '— none this date') +
      ' \u00B7 Moonset ' + (ev.moonset ? sunFmtT(ev.moonset) : '— none this date') + '</div></div></div>';
  }

  function wireBack() {
    var b = bodyEl.querySelector('#tzs-back');
    if (b) b.addEventListener('click', function () { st.view = 'week'; st.selKey = null; render(); });
  }

  /* Resolve the starting place: home setting, then board centre. */
  (async function () {
    try { st.homePlace = window.CIHome ? await CIHome.ready : null; } catch (e) { st.homePlace = null; }
    try {
      if (window.__boardMap && window.__boardMap.getCenter) {
        var c = window.__boardMap.getCenter();
        if (c && isFinite(c.lat) && isFinite(c.lng)) st.viewPlace = { lat: c.lat, lon: c.lng, name: 'Board view centre' };
      }
    } catch (e) { /* board not ready — home or picker still work */ }
    if (st.place) { renderBar(); render(); return; }
    if (st.homePlace) setPlace(st.homePlace, 'your home setting');
    else if (st.viewPlace) setPlace(st.viewPlace, 'board view centre');
    else { renderBar(); render(); }
  })();

  /* Keep the NOW line honest while the pane sits open. */
  var tick = setInterval(function () {
    if (!document.contains(pane)) { clearInterval(tick); return; }
    if (st.place) render();
  }, 60000);
}

window.CISunPane = paneSun;
})();
