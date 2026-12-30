/* PROBE REPORTING — client hook (2026-12-29, Stage 6 probe network).
 *
 * OPT-IN ONLY, DEFAULT OFF, DORMANT UNTIL ENABLED.
 * - Nothing in this file runs at load: no timers, no network, no storage
 *   writes. It only defines window.CIProbe.
 * - Reporting starts only after CIProbe.enable() (the settings toggle),
 *   which persists the user's choice in localStorage 'ci.probe.optIn'.
 * - While enabled, the host app feeds position samples via
 *   CIProbe.sample(...) (the nav layer's position handler is the intended
 *   caller, while a route is active). Samples are buffered and posted in
 *   batches to POST /api/probe/report.
 * - The reporter token is a random value that ROTATES every 15 minutes
 *   (localStorage 'ci.probe.token'/'ci.probe.tokenAt'); the server stores
 *   only a salted hash of it, for counting distinct reporters. No account,
 *   no device id, no track is ever sent as an identity.
 * - Probe sources are the desktop app and this web app ONLY. (The phone
 *   app is a separate, held workstream and is not a probe source.)
 * Server side: src/probe.js — samples are aggregated to road segments and
 * discarded; segments surface as live congestion only past a minimum-
 * reporter threshold; everything else stays a free-flow estimate.
 */
(function () {
  'use strict';
  var OPTIN_KEY = 'ci.probe.optIn';
  var TOKEN_KEY = 'ci.probe.token';
  var TOKEN_AT_KEY = 'ci.probe.tokenAt';
  var ROTATE_MS = 15 * 60 * 1000;
  var FLUSH_MS = 30 * 1000;
  var BUFFER_MAX = 100;

  var buffer = [];
  var timer = null;
  var last = null; // last accepted sample, for speed derivation

  function enabled() {
    try { return localStorage.getItem(OPTIN_KEY) === '1'; } catch (e) { return false; }
  }
  function randomToken() {
    var a = new Uint8Array(16);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function token() {
    var t = null, at = 0;
    try { t = localStorage.getItem(TOKEN_KEY); at = Number(localStorage.getItem(TOKEN_AT_KEY) || 0); } catch (e) {}
    if (!t || Date.now() - at > ROTATE_MS) {
      t = randomToken();
      try { localStorage.setItem(TOKEN_KEY, t); localStorage.setItem(TOKEN_AT_KEY, String(Date.now())); } catch (e) {}
    }
    return t;
  }
  function haversineM(a, b) {
    var R = 6371000, dLa = (b.lat - a.lat) * Math.PI / 180, dLo = (b.lon - a.lon) * Math.PI / 180;
    var s = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  }

  // sample(pos): pos is either {lat, lon, speedKmh?, heading?, ts?} or a
  // GeolocationPosition ({coords:{latitude, longitude, speed, heading},
  // timestamp}). No-op unless the user has opted in.
  function sample(pos) {
    if (!enabled() || !pos) return;
    var lat, lon, speedKmh = null, heading = null, ts = Date.now();
    if (pos.coords) {
      lat = pos.coords.latitude; lon = pos.coords.longitude;
      if (pos.coords.speed != null && isFinite(pos.coords.speed)) speedKmh = pos.coords.speed * 3.6;
      heading = pos.coords.heading;
      if (pos.timestamp) ts = pos.timestamp;
    } else {
      lat = pos.lat; lon = pos.lon;
      if (pos.speedKmh != null && isFinite(pos.speedKmh)) speedKmh = pos.speedKmh;
      else if (pos.speed != null && isFinite(pos.speed)) speedKmh = pos.speed * 3.6;
      heading = pos.heading;
      if (pos.ts) ts = pos.ts;
    }
    if (!isFinite(lat) || !isFinite(lon)) return;
    var s = { lat: lat, lon: lon, heading: (heading != null && isFinite(heading)) ? heading : undefined, ts: ts };
    if (speedKmh == null && last && ts > last.ts && ts - last.ts <= 60000) {
      speedKmh = haversineM(last, s) / ((ts - last.ts) / 1000) * 3.6; // derive from movement
    }
    if (speedKmh == null || !isFinite(speedKmh)) return; // a sample without speed is not a probe sample
    s.speedKmh = Math.round(speedKmh * 10) / 10;
    last = s;
    buffer.push(s);
    if (buffer.length > BUFFER_MAX) buffer.splice(0, buffer.length - BUFFER_MAX);
    if (buffer.length >= 20) flush();
  }

  function flush() {
    if (!enabled() || !buffer.length) return;
    var samples = buffer.splice(0, buffer.length);
    try {
      fetch('/api/probe/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reporter: token(), samples: samples }),
        keepalive: true,
      }).catch(function () { /* dropped silently — reporting must never disturb the app */ });
    } catch (e) { /* same */ }
  }

  function startTimer() {
    if (timer) return;
    timer = setInterval(flush, FLUSH_MS);
  }
  function stopTimer() {
    if (timer) { clearInterval(timer); timer = null; }
    buffer = [];
    last = null;
  }

  window.CIProbe = {
    isEnabled: enabled,
    enable: function () {
      try { localStorage.setItem(OPTIN_KEY, '1'); } catch (e) {}
      token(); // mint/rotate the anonymous reporter token
      startTimer();
    },
    disable: function () {
      try { localStorage.setItem(OPTIN_KEY, '0'); } catch (e) {}
      stopTimer();
    },
    sample: sample,
    flush: flush,
  };

  // If the user previously opted in, resume the (still sample-less) timer;
  // samples only ever arrive when the host app calls CIProbe.sample().
  if (enabled()) startTimer();
})();
