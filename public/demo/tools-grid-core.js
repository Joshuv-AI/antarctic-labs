/* GENERATED from src/tools/grid-core.js by scripts/build-tools-grid.mjs — do not edit here.
 * Browser build of the Grid Converter core: every conversion runs
 * entirely on-device; the coordinates never leave the user's machine. */
'use strict';
// GRID CONVERTER CORE (2026-12-30) — coordinate conversion between
// decimal lat/lon, DMS, MGRS, Maidenhead and Plus Codes (Open
// Location Code), for the Tools suite's Grid Converter (Signals
// group, Form C "The Bench" — the operator's pick). BASE only, fully
// offline: the whole tool is arithmetic on published standards
// (WGS84 / UTM series, the Maidenhead locator system, the Open
// Location Code spec). No model, no network, no AI tier.
//
// Environment-free, zero-dependency, single source for BOTH the
// server (tests, any future endpoint) and the browser pane —
// public/tools-grid-core.js is GENERATED from this file by
// scripts/build-tools-grid.mjs, the same pattern as morse-core.js.
//
// CORRECTNESS NOTE (the boundary trap): both worked-example points
// in the options doc sit exactly on Plus Code cell boundaries in
// longitude, where naive floating-point arithmetic mis-buckets the
// low-order digits (e.g. a remainder that is exactly 0.0001° divided
// by a 0.000025° grid column floors to 3 instead of 4). The Plus
// Code and Maidenhead encoders therefore run on EXACT rational
// arithmetic: a coordinate is turned into a BigInt fraction from
// its shortest round-trip decimal string (String(x)), so the value
// converted is the decimal the user typed, not the binary double
// nearest to it. In-range coordinates are never pre-processed with
// float wrap/clamp math before that conversion. MGRS/UTM uses the
// standard Snyder series in doubles (its cell digits have wide
// margins) plus a Newton refinement in the inverse so the UTM
// forward→inverse round-trip is exact to 0.0000 m.

/* ================= exact rationals (BigInt) ================= */
function bgcd(a, b) {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b !== 0n) { const r = a % b; a = b; b = r; }
  return a === 0n ? 1n : a;
}
function rat(num, den) {
  if (den === undefined) den = 1n;
  if (den < 0n) { num = -num; den = -den; }
  const g = bgcd(num, den);
  return { n: num / g, d: den / g };
}
function decToRat(x) {
  // Exact rational from the number's shortest round-trip decimal
  // string — String(40.7128) is "40.7128", so the fraction is the
  // typed decimal exactly, not the double's binary expansion.
  let s = String(x);
  let neg = false;
  if (s.charAt(0) === '-') { neg = true; s = s.slice(1); }
  let exp = 0;
  const ei = s.indexOf('e');
  if (ei >= 0) { exp = parseInt(s.slice(ei + 1), 10); s = s.slice(0, ei); }
  const di = s.indexOf('.');
  let digits, scale;
  if (di >= 0) { digits = s.slice(0, di) + s.slice(di + 1); scale = s.length - di - 1; }
  else { digits = s; scale = 0; }
  digits = digits.replace(/^0+(?=\d)/, '');
  let num = BigInt(digits || '0');
  let den = 10n ** BigInt(scale);
  if (exp > 0) num *= 10n ** BigInt(exp);
  else if (exp < 0) den *= 10n ** BigInt(-exp);
  if (neg) num = -num;
  return rat(num, den);
}
function rAdd(a, b) { return rat(a.n * b.d + b.n * a.d, a.d * b.d); }
function rSub(a, b) { return rat(a.n * b.d - b.n * a.d, a.d * b.d); }
function rMulInt(a, k) { return rat(a.n * BigInt(k), a.d); }
function rDivInt(a, k) { return rat(a.n, a.d * BigInt(k)); }
function rCmp(a, b) {
  const l = a.n * b.d, r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
}
// floor(a / b) for a, b >= 0 rationals -> Number (digit-sized).
function rFloorDiv(a, b) {
  return Number((a.n * b.d) / (a.d * b.n));
}
function rToNum(a) { return Number(a.n) / Number(a.d); }

/* ================= shared helpers ================= */
const DEG = Math.PI / 180;
function clampLat(lat) { return Math.max(-90, Math.min(90, lat)); }
function wrapLon(lon) {
  // Only called on out-of-range input; in-range values pass through
  // untouched so their decimal string stays exact (see header).
  if (lon >= -180 && lon < 180) return lon;
  return ((lon + 540) % 360) - 180;
}
function validLatLon(lat, lon) {
  return isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}
// Spherical helpers — the same math family as public/globe-measure.js
// havKm()/bearingDeg(), re-implemented here so the core stays
// environment-free (the task's reuse rule: core never imports
// browser files).
// NAMES (fix lane 2026-12-31): these helpers are gridHavKm/gridBearingDeg
// in source, NOT havKm/bearingDeg. The generated browser build is a
// classic script: a top-level `function havKm` here silently OVERWROTE
// board.js's global havKm (the [lat,lon]-array form) on every page that
// loads both — board measure totals went NaN and the M6 dossier
// gesture's distance check never passed. The GridCore export keeps the
// havKm/bearingDeg property names, so consumers are unchanged.
function gridHavKm(a, b) {
  const R = 6371;
  const dLa = (b.lat - a.lat) * DEG, dLo = (b.lon - a.lon) * DEG;
  const s = Math.sin(dLa / 2) * Math.sin(dLa / 2) +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function gridBearingDeg(a, b) {
  const dLo = (b.lon - a.lon) * DEG, la1 = a.lat * DEG, la2 = b.lat * DEG;
  const y = Math.sin(dLo) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}
function leg(a, b) {
  const km = gridHavKm(a, b);
  return {
    km, mi: km * 0.621371192, nm: km / 1.852,
    bearing: gridBearingDeg(a, b), backBearing: gridBearingDeg(b, a),
  };
}
function metersPerDegLat(lat) {
  const p = lat * DEG;
  return 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
}
function metersPerDegLon(lat) {
  const p = lat * DEG;
  return 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
}

/* ================= decimal + DMS ================= */
function formatDecimal(lat, lon) {
  return lat.toFixed(6) + ', ' + lon.toFixed(6);
}
function dmsPart(v, posH, negH) {
  const hemi = v >= 0 ? posH : negH;
  let a = Math.abs(v);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = ((a - d) * 60 - m) * 60;
  s = Math.round(s * 10) / 10;
  if (s >= 60) { s = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  const sStr = (s < 10 ? '0' : '') + s.toFixed(1);
  return { d, m, s: sStr, hemi };
}
function formatDMS(lat, lon, compact) {
  const la = dmsPart(lat, 'N', 'S'), lo = dmsPart(lon, 'E', 'W');
  if (compact) {
    return la.d + '°' + la.m + '′' + la.s + '″' + la.hemi + '·' +
           lo.d + '°' + lo.m + '′' + lo.s + '″' + lo.hemi;
  }
  return la.d + '° ' + la.m + '′ ' + la.s + '″ ' + la.hemi + ' · ' +
         lo.d + '° ' + lo.m + '′ ' + lo.s + '″ ' + lo.hemi;
}
// Parse a DMS string: two components, each degrees [minutes
// [seconds]] with a hemisphere letter (before or after), e.g.
// "28° 48′ 46.4″ N · 81° 19′ 20.6″ W", the compact form, ASCII
// quotes, or space-separated "28 48 46.4 N 81 19 20.6 W".
// Returns {lat, lon} or null.
function parseDMS(str) {
  const norm = String(str).replace(/[′’]/g, "'").replace(/[″“]/g, '"');
  let parts = [];
  const re = /(?:([NSEW])\s*)?(-?\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*'\s*)?(?:(\d+(?:\.\d+)?)\s*"\s*)?([NSEW])?/gi;
  let m;
  while ((m = re.exec(norm)) !== null) {
    const hemi = (m[1] || m[5] || '').toUpperCase();
    let v = Math.abs(parseFloat(m[2])) +
      (m[3] ? parseFloat(m[3]) / 60 : 0) + (m[4] ? parseFloat(m[4]) / 3600 : 0);
    if (parseFloat(m[2]) < 0) v = -v;
    if (hemi === 'S' || hemi === 'W') v = -Math.abs(v);
    if (hemi === 'N' || hemi === 'E') v = Math.abs(v);
    parts.push({ v, hemi });
  }
  if (parts.length !== 2) {
    // Space-separated fallback: "28 48 46.4 N 81 19 20.6 W"
    parts = [];
    const re2 = /(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*([NSEW])/gi;
    while ((m = re2.exec(norm)) !== null) {
      let v = Math.abs(parseFloat(m[1])) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
      if (parseFloat(m[1]) < 0) v = -v;
      const hemi = m[4].toUpperCase();
      if (hemi === 'S' || hemi === 'W') v = -Math.abs(v);
      parts.push({ v, hemi });
    }
  }
  if (parts.length !== 2) return null;
  let lat = null, lon = null;
  for (const p of parts) {
    if (p.hemi === 'N' || p.hemi === 'S') { if (lat !== null) return null; lat = p.v; }
    else if (p.hemi === 'E' || p.hemi === 'W') { if (lon !== null) return null; lon = p.v; }
  }
  if (lat === null && lon === null) { lat = parts[0].v; lon = parts[1].v; }
  if (lat === null || lon === null) return null;
  return validLatLon(lat, lon) ? { lat, lon } : null;
}

/* ================= UTM + MGRS ================= */
const WGS_A = 6378137, WGS_F = 1 / 298.257223563, K0 = 0.9996;
const ECC2 = WGS_F * (2 - WGS_F);
const ECCP2 = ECC2 / (1 - ECC2);
function utmZone(lat, lon) {
  let zone = Math.floor((lon + 180) / 6) + 1;
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32; // Norway
  if (lat >= 72 && lat <= 84) { // Svalbard
    if (lon >= 0 && lon < 9) zone = 31;
    else if (lon >= 9 && lon < 21) zone = 33;
    else if (lon >= 21 && lon < 33) zone = 35;
    else if (lon >= 33 && lon < 42) zone = 37;
  }
  return zone;
}
function bandLetter(lat) {
  const bands = 'CDEFGHJKLMNPQRSTUVWX';
  let i = Math.floor((lat + 80) / 8);
  if (i < 0) i = 0;
  if (i > 19) i = 19;
  return bands[i];
}
// UTM forward (Snyder series). Returns null outside the UTM
// latitude range (-80..84) — the polar regions are UPS territory
// and MGRS is honestly undefined there.
function latLonToUtm(lat, lon, zoneOpt) {
  if (lat < -80 || lat > 84) return null;
  const zone = zoneOpt || utmZone(lat, lon);
  const phi = lat * DEG, lam = lon * DEG;
  const lam0 = ((zone - 1) * 6 - 180 + 3) * DEG;
  const sinP = Math.sin(phi), cosP = Math.cos(phi), tanP = Math.tan(phi);
  const N = WGS_A / Math.sqrt(1 - ECC2 * sinP * sinP);
  const T = tanP * tanP, C = ECCP2 * cosP * cosP, A = cosP * (lam - lam0);
  const e4 = ECC2 * ECC2, e6 = e4 * ECC2;
  const M = WGS_A * ((1 - ECC2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi -
    (3 * ECC2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi) +
    (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi) -
    (35 * e6 / 3072) * Math.sin(6 * phi));
  let easting = K0 * N * (A + (1 - T + C) * A ** 3 / 6 +
    (5 - 18 * T + T * T + 72 * C - 58 * ECCP2) * A ** 5 / 120) + 500000;
  let northing = K0 * (M + N * tanP * (A * A / 2 +
    (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 +
    (61 - 58 * T + T * T + 600 * C - 330 * ECCP2) * A ** 6 / 720));
  if (northing < 0) northing += 10000000;
  return { zone, hemisphere: lat >= 0 ? 'N' : 'S', easting, northing };
}
// UTM inverse: standard series, then Newton refinement against the
// forward projection — the refinement is what makes the round-trip
// exact to 0.0000 m instead of merely close.
function utmToLatLon(zone, hemisphere, easting, northing) {
  const x = easting - 500000;
  const y = hemisphere === 'S' ? northing - 10000000 : northing;
  const M = y / K0;
  const mu = M / (WGS_A * (1 - ECC2 / 4 - 3 * ECC2 ** 2 / 64 - 5 * ECC2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - ECC2)) / (1 + Math.sqrt(1 - ECC2));
  const fp = mu +
    (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) +
    (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) +
    (151 * e1 ** 3 / 96) * Math.sin(6 * mu) +
    (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const sinF = Math.sin(fp), cosF = Math.cos(fp), tanF = Math.tan(fp);
  const C1 = ECCP2 * cosF * cosF, T1 = tanF * tanF;
  const N1 = WGS_A / Math.sqrt(1 - ECC2 * sinF * sinF);
  const R1 = WGS_A * (1 - ECC2) / Math.pow(1 - ECC2 * sinF * sinF, 1.5);
  const D = x / N1;
  let lat = fp - (N1 * tanF / R1) * (D * D / 2 -
    (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ECCP2) * D ** 4 / 24 +
    (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ECCP2 - 3 * C1 * C1) * D ** 6 / 720);
  let lon = ((zone - 1) * 6 - 180 + 3) * DEG + (D -
    (1 + 2 * T1 + C1) * D ** 3 / 6 +
    (5 - 2 * C1 + 28 * T1 - 8 * ECCP2 + 8 * C1 + 6 * C1 * C1) * D ** 5 / 120) / cosF;
  lat /= DEG; lon /= DEG;
  for (let i = 0; i < 6; i++) {
    const f = latLonToUtm(lat, lon, zone);
    if (!f) break;
    const dE = easting - f.easting, dN = northing - f.northing;
    if (Math.abs(dE) < 1e-7 && Math.abs(dN) < 1e-7) break;
    const p = lat * DEG, s = Math.sin(p);
    const Mp = WGS_A * (1 - ECC2) / Math.pow(1 - ECC2 * s * s, 1.5);
    const Np = WGS_A / Math.sqrt(1 - ECC2 * s * s);
    lat += (dN / Mp) / DEG;
    lon += (dE / (Np * Math.cos(p))) / DEG;
  }
  return { lat, lon };
}
// Column sets indexed by zone % 3 (0 -> STUVWXYZ, 1 -> ABCDEFGH,
// 2 -> JKLMNPQR); row letters are the 20-letter cycle A-V with I
// and O skipped, offset +5 for even zones.
const MGRS_COL_SETS = ['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'];
const MGRS_ROW_LETTERS = 'ABCDEFGHJKLMNPQRSTUV';
function toMgrs(lat, lon, precision) {
  if (precision == null) precision = 5;
  const utm = latLonToUtm(lat, lon);
  if (!utm) return null;
  const colSet = MGRS_COL_SETS[utm.zone % 3];
  let colIdx = Math.floor(utm.easting / 100000) - 1;
  if (colIdx < 0) colIdx = 0;
  if (colIdx > 7) colIdx = 7;
  const rowIdx = (Math.floor(utm.northing / 100000) + (utm.zone % 2 === 0 ? 5 : 0)) % 20;
  const scale = Math.pow(10, 5 - precision);
  const eD = String(Math.floor((utm.easting % 100000) / scale)).padStart(precision, '0');
  const nD = String(Math.floor((utm.northing % 100000) / scale)).padStart(precision, '0');
  const head = utm.zone + bandLetter(lat) + ' ' + colSet[colIdx] + MGRS_ROW_LETTERS[rowIdx];
  return {
    text: precision > 0 ? head + ' ' + eD + ' ' + nD : head,
    zone: utm.zone, band: bandLetter(lat),
    col: colSet[colIdx], row: MGRS_ROW_LETTERS[rowIdx],
    precision, cellM: scale, utm,
  };
}
function parseMgrs(str) {
  const s = String(str).toUpperCase().replace(/\s+/g, '');
  const m = /^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d*)$/.exec(s);
  if (!m) return null;
  const zone = parseInt(m[1], 10);
  if (zone < 1 || zone > 60) return null;
  const band = m[2];
  const colIdx = MGRS_COL_SETS[zone % 3].indexOf(m[3]);
  if (colIdx < 0) return null;
  const rowRaw = MGRS_ROW_LETTERS.indexOf(m[4]);
  if (rowRaw < 0) return null;
  const digits = m[5];
  if (digits.length % 2 !== 0 || digits.length > 10) return null;
  const precision = digits.length / 2;
  const scale = Math.pow(10, 5 - precision);
  const easting = (colIdx + 1) * 100000 +
    (precision ? parseInt(digits.slice(0, precision), 10) * scale : 0);
  const rowOffset = ((rowRaw - (zone % 2 === 0 ? 5 : 0)) % 20 + 20) % 20;
  const northSeed = rowOffset * 100000 +
    (precision ? parseInt(digits.slice(precision), 10) * scale : 0);
  const hemisphere = band >= 'N' ? 'N' : 'S';
  const bands = 'CDEFGHJKLMNPQRSTUVWX';
  const bandSouth = -80 + bands.indexOf(band) * 8;
  const bandNorth = band === 'X' ? 84 : bandSouth + 8;
  // The row letter repeats every 2,000 km of northing; pick the
  // cycle whose inverse lands inside the latitude band.
  for (let k = -1; k < 7; k++) {
    const n = northSeed + k * 2000000;
    if (n < 0 || n > 10000000) continue;
    const ll = utmToLatLon(zone, hemisphere, easting + scale / 2, n + scale / 2);
    if (ll && ll.lat >= bandSouth - 0.01 && ll.lat < bandNorth + 0.01) {
      return { lat: ll.lat, lon: ll.lon, zone, band, precision, cellM: scale };
    }
  }
  return null;
}

/* ================= Maidenhead ================= */
const MH_LAT_RES = [rat(10n, 1n), rat(1n, 1n), rat(1n, 24n), rat(1n, 240n)];
const MH_LON_RES = [rat(20n, 1n), rat(2n, 1n), rat(1n, 12n), rat(1n, 120n)];
// pairs: 1..4 (2, 4, 6 or 8 characters). Default 4 -> 8 chars.
function toMaidenhead(lat, lon, pairs) {
  if (pairs == null) pairs = 4;
  pairs = Math.max(1, Math.min(4, pairs | 0));
  let latRem = rAdd(decToRat(clampLat(lat)), rat(90n, 1n));
  let lonRem = rAdd(decToRat(wrapLon(lon)), rat(180n, 1n));
  if (rCmp(latRem, rat(180n, 1n)) >= 0) latRem = rSub(rat(180n, 1n), rat(1n, 1000000000n));
  if (rCmp(lonRem, rat(360n, 1n)) >= 0) lonRem = rSub(rat(360n, 1n), rat(1n, 1000000000n));
  let out = '';
  for (let i = 0; i < pairs; i++) {
    const loD = rFloorDiv(lonRem, MH_LON_RES[i]);
    const laD = rFloorDiv(latRem, MH_LAT_RES[i]);
    lonRem = rSub(lonRem, rMulInt(MH_LON_RES[i], loD));
    latRem = rSub(latRem, rMulInt(MH_LAT_RES[i], laD));
    if (i === 0) out += String.fromCharCode(65 + loD) + String.fromCharCode(65 + laD);
    else if (i === 1) out += String(loD) + String(laD);
    else if (i === 2) out += String.fromCharCode(97 + loD) + String.fromCharCode(97 + laD);
    else out += String(loD) + String(laD);
  }
  return out;
}
function parseMaidenhead(str) {
  const s = String(str).trim();
  if (!/^[A-Ra-r]{2}\d{2}([A-Xa-x]{2}(\d{2})?)?$/.test(s)) return null;
  const pairs = s.length / 2;
  let latLo = rat(0n, 1n), lonLo = rat(0n, 1n);
  for (let i = 0; i < pairs; i++) {
    const loCh = s[2 * i], laCh = s[2 * i + 1];
    let loD, laD;
    if (i === 0) { loD = loCh.toUpperCase().charCodeAt(0) - 65; laD = laCh.toUpperCase().charCodeAt(0) - 65; }
    else if (i === 2) { loD = loCh.toLowerCase().charCodeAt(0) - 97; laD = laCh.toLowerCase().charCodeAt(0) - 97; }
    else { loD = loCh.charCodeAt(0) - 48; laD = laCh.charCodeAt(0) - 48; }
    lonLo = rAdd(lonLo, rMulInt(MH_LON_RES[i], loD));
    latLo = rAdd(latLo, rMulInt(MH_LAT_RES[i], laD));
  }
  const latSpanR = MH_LAT_RES[pairs - 1], lonSpanR = MH_LON_RES[pairs - 1];
  const latLoN = rToNum(latLo) - 90, lonLoN = rToNum(lonLo) - 180;
  const latSpan = rToNum(latSpanR), lonSpan = rToNum(lonSpanR);
  return {
    lat: latLoN + latSpan / 2, lon: lonLoN + lonSpan / 2,
    latLo: latLoN, latHi: latLoN + latSpan, lonLo: lonLoN, lonHi: lonLoN + lonSpan,
    latSpan, lonSpan, chars: s.length,
  };
}

/* ================= Plus Codes (Open Location Code) ================= */
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const OLC_PAIR_RES = [rat(20n, 1n), rat(1n, 1n), rat(1n, 20n), rat(1n, 400n), rat(1n, 8000n)];
// codeLength counts code digits (the '+' is not a digit): even up
// to 10, then grid digits. Default 11.
function toPlusCode(lat, lon, codeLength) {
  if (codeLength == null) codeLength = 11;
  codeLength = Math.max(2, Math.min(15, codeLength | 0));
  if (codeLength < 10 && codeLength % 2 === 1) codeLength -= 1;
  let latRem = rAdd(decToRat(clampLat(lat)), rat(90n, 1n));
  let lonRem = rAdd(decToRat(wrapLon(lon)), rat(180n, 1n));
  if (rCmp(latRem, rat(180n, 1n)) >= 0) latRem = rSub(rat(180n, 1n), rat(1n, 1000000000n));
  if (rCmp(lonRem, rat(360n, 1n)) >= 0) lonRem = rSub(rat(360n, 1n), rat(1n, 1000000000n));
  const digits = [];
  const pairCount = Math.min(5, Math.floor(codeLength / 2));
  for (let i = 0; i < pairCount; i++) {
    const laD = rFloorDiv(latRem, OLC_PAIR_RES[i]);
    const loD = rFloorDiv(lonRem, OLC_PAIR_RES[i]);
    latRem = rSub(latRem, rMulInt(OLC_PAIR_RES[i], laD));
    lonRem = rSub(lonRem, rMulInt(OLC_PAIR_RES[i], loD));
    digits.push(OLC_ALPHABET[laD], OLC_ALPHABET[loD]);
  }
  if (codeLength > 10) {
    let latCell = OLC_PAIR_RES[4], lonCell = OLC_PAIR_RES[4];
    for (let g = 10; g < codeLength; g++) {
      const rowRes = rDivInt(latCell, 4), colRes = rDivInt(lonCell, 5);
      const row = rFloorDiv(latRem, rowRes);
      const col = rFloorDiv(lonRem, colRes);
      latRem = rSub(latRem, rMulInt(rowRes, row));
      lonRem = rSub(lonRem, rMulInt(colRes, col));
      digits.push(OLC_ALPHABET[row * 5 + col]);
      latCell = rowRes; lonCell = colRes;
    }
  }
  let body = digits.join('');
  if (body.length <= 8) body = body.padEnd(8, '0');
  return body.slice(0, 8) + '+' + body.slice(8);
}
function parsePlusCode(str) {
  const s = String(str).trim().toUpperCase();
  const m = /^([23456789CFGHJMPQRVWX0]{8})\+([23456789CFGHJMPQRVWX]*)$/.exec(s);
  if (!m) return null;
  let digits = m[1] + m[2];
  const padAt = digits.indexOf('0');
  if (padAt >= 0) digits = digits.slice(0, padAt);
  if (digits.length < 2 || (digits.length < 10 && digits.length % 2 === 1)) return null;
  let latLo = rat(0n, 1n), lonLo = rat(0n, 1n);
  let latSpan = rat(360n, 1n), lonSpan = rat(360n, 1n);
  const pairCount = Math.min(5, Math.floor(digits.length / 2));
  for (let i = 0; i < pairCount; i++) {
    const laD = OLC_ALPHABET.indexOf(digits[2 * i]);
    const loD = OLC_ALPHABET.indexOf(digits[2 * i + 1]);
    if (laD < 0 || loD < 0) return null;
    latLo = rAdd(latLo, rMulInt(OLC_PAIR_RES[i], laD));
    lonLo = rAdd(lonLo, rMulInt(OLC_PAIR_RES[i], loD));
    latSpan = OLC_PAIR_RES[i]; lonSpan = OLC_PAIR_RES[i];
  }
  if (digits.length > 10) {
    for (let g = 10; g < digits.length; g++) {
      const d = OLC_ALPHABET.indexOf(digits[g]);
      if (d < 0) return null;
      const row = Math.floor(d / 5), col = d % 5;
      latSpan = rDivInt(latSpan, 4); lonSpan = rDivInt(lonSpan, 5);
      latLo = rAdd(latLo, rMulInt(latSpan, row));
      lonLo = rAdd(lonLo, rMulInt(lonSpan, col));
    }
  }
  const latLoN = rToNum(latLo) - 90, lonLoN = rToNum(lonLo) - 180;
  const latSpanN = rToNum(latSpan), lonSpanN = rToNum(lonSpan);
  return {
    lat: latLoN + latSpanN / 2, lon: lonLoN + lonSpanN / 2,
    latLo: latLoN, latHi: latLoN + latSpanN, lonLo: lonLoN, lonHi: lonLoN + lonSpanN,
    latSpan: latSpanN, lonSpan: lonSpanN, codeLength: digits.length,
  };
}

/* ================= detection + conversion ================= */
// Read a pasted coordinate in ANY supported system. Returns
// {system, lat, lon, ...} with lat/lon at the point itself for
// decimal/DMS and at the CELL CENTRE for the grid systems (MGRS,
// Maidenhead, Plus — with the cell size carried on the result so
// the pane can say so), or null when the paste matches nothing —
// an unrecognised paste changes nothing and the pane says what it
// couldn't read. Compound Plus Codes ("a compound Plus Code with a locality name")
// need a locality lookup and are honestly NOT detected offline.
function detect(input) {
  if (input == null) return null;
  const raw = String(input).trim();
  if (!raw) return null;
  const squashed = raw.toUpperCase().replace(/\s+/g, '');
  if (/^[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{1,7}$/.test(squashed)) {
    const d = parsePlusCode(squashed);
    if (d) return { system: 'plus', lat: d.lat, lon: d.lon, cell: d };
  }
  if (/^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z][A-HJ-NP-V]\d*$/.test(squashed)) {
    const d = parseMgrs(raw);
    if (d) return { system: 'mgrs', lat: d.lat, lon: d.lon, cell: d };
  }
  if (/^[A-R]{2}\d{2}([A-X]{2}(\d{2})?)?$/.test(squashed)) {
    const d = parseMaidenhead(squashed);
    if (d) return { system: 'maidenhead', lat: d.lat, lon: d.lon, cell: d };
  }
  if (raw.indexOf('°') >= 0 || /[NSEW]/i.test(raw)) {
    const d = parseDMS(raw);
    if (d) return { system: 'dms', lat: d.lat, lon: d.lon };
  }
  // Decimal: two numbers, comma- or space-separated, optional
  // hemisphere letters.
  const toks = raw.split(/[,\s]+/).filter(Boolean);
  if (toks.length === 2) {
    const parseTok = (tok) => {
      const mm = /^([+-]?\d+(?:\.\d+)?)([NSEW])?$/i.exec(tok);
      if (!mm) return null;
      let v = parseFloat(mm[1]);
      const h = (mm[2] || '').toUpperCase();
      if (h === 'S' || h === 'W') v = -Math.abs(v);
      if (h === 'N' || h === 'E') v = Math.abs(v);
      return { v, h };
    };
    const a = parseTok(toks[0]), b = parseTok(toks[1]);
    if (a && b) {
      let lat = a.v, lon = b.v;
      if (a.h === 'E' || a.h === 'W' || b.h === 'N' || b.h === 'S') { lat = b.v; lon = a.v; }
      if (validLatLon(lat, lon)) return { system: 'decimal', lat, lon };
    }
  }
  return null;
}
// All five systems for one point, formatted for display.
function convert(lat, lon) {
  const mgrs = toMgrs(lat, lon, 5);
  const mh = toMaidenhead(lat, lon, 4);
  const mhCell = parseMaidenhead(mh);
  const pc = toPlusCode(lat, lon, 11);
  const pcCell = parsePlusCode(pc);
  const pc10 = parsePlusCode(toPlusCode(lat, lon, 10));
  return {
    lat, lon,
    decimal: formatDecimal(lat, lon),
    dms: formatDMS(lat, lon, false),
    dmsCompact: formatDMS(lat, lon, true),
    mgrs: mgrs ? mgrs.text : null,
    mgrsCellM: mgrs ? mgrs.cellM : null,
    maidenhead: mh,
    maidenhead6: toMaidenhead(lat, lon, 3),
    maidenheadCell: mhCell ? {
      latM: mhCell.latSpan * metersPerDegLat(lat),
      lonM: mhCell.lonSpan * metersPerDegLon(lat),
    } : null,
    plus: pc,
    plus10: toPlusCode(lat, lon, 10),
    plusCell: pcCell ? {
      latM: pcCell.latSpan * metersPerDegLat(lat),
      lonM: pcCell.lonSpan * metersPerDegLon(lat),
    } : null,
    plus10Cell: pc10 ? {
      latM: pc10.latSpan * metersPerDegLat(lat),
      lonM: pc10.lonSpan * metersPerDegLon(lat),
    } : null,
  };
}

const GridCore = {
  formatDecimal, formatDMS, parseDMS,
  latLonToUtm, utmToLatLon, utmZone, bandLetter, toMgrs, parseMgrs,
  toMaidenhead, parseMaidenhead,
  toPlusCode, parsePlusCode,
  detect, convert, havKm: gridHavKm, bearingDeg: gridBearingDeg, leg,
  metersPerDegLat, metersPerDegLon,
};
if (typeof module !== 'undefined' && module.exports) module.exports = GridCore;
if (typeof window !== 'undefined') window.CIGrid = GridCore;
