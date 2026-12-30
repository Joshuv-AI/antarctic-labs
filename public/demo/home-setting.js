/* HOME SETTING (item 23, 2026-12-30) — HOME is a per-user setting, not a
   product constant. Stored with the user's other client settings in
   localStorage ('ci.home.v1'), alongside the layer-pref keys the globe
   modules keep. Semantics:
     - key ABSENT  -> the setting has never been touched: the effective
       home is the edition seed reported by GET /api/health
       (homeDefault). PERSONAL edition seeds the operator's home;
       PUBLIC seeds null — a fresh public install has NO home.
     - key = {"home": {...}} -> the user's own home (set via CIHome.set).
     - key = {"home": null}  -> the user explicitly cleared home; the
       seed never comes back on its own.
   With no home in effect, consumers show NO marker, label, rings or
   watch zone, and home actions state plainly that no home is set.
   Removal: delete this file + its <script> tags (index.html, board.html)
   + the CIHome call sites in app.js / revamp.js / globe-measure.js /
   nav-home.js / board-nav.js / debrief.js. */
(function () {
  'use strict';
  var KEY = 'ci.home.v1';
  function sanitize(h) {
    if (!h || typeof h !== 'object') return null;
    var lat = Number(h.lat), lon = Number(h.lon);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: lat, lon: lon, name: h.name ? String(h.name) : 'Home' };
  }
  function stored() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw == null) return { touched: false, home: null };
      var v = JSON.parse(raw);
      return { touched: true, home: sanitize(v && v.home) };
    } catch (e) { return { touched: false, home: null }; }
  }
  var seed = null;            /* edition default from /api/health (null until known, and null forever on public) */
  var listeners = [];
  function get() {
    var s = stored();
    return s.touched ? s.home : seed;
  }
  function emit() {
    var h = get();
    listeners.forEach(function (f) { try { f(h); } catch (e) {} });
  }
  function set(h) {
    h = sanitize(h);
    try { localStorage.setItem(KEY, JSON.stringify({ home: h })); } catch (e) {}
    emit();
    return h;
  }
  var readyResolve;
  var ready = new Promise(function (res) { readyResolve = res; });
  fetch('/api/health').then(function (r) { return r.json(); }).then(function (j) {
    seed = sanitize(j && j.homeDefault);
  }).catch(function () { /* health unreachable — no seed; a stored setting still applies */ })
    .then(function () { readyResolve(get()); emit(); });

  window.CIHome = {
    get: get,                                  /* -> {lat, lon, name} | null */
    set: set,                                  /* set({lat, lon, name}) — persists as the user's home */
    clear: function () { return set(null); },  /* explicit no-home; the edition seed stays off afterwards */
    ready: ready,                              /* Promise<home|null> — resolves once the edition seed is known */
    onChange: function (f) { listeners.push(f); },
    _key: KEY,
  };
})();
