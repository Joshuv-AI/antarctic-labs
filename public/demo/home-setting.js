/* HOME SETTING (item 23, 2026-12-30) — HOME is a per-user setting, not a
   product constant. Stored with the user's other client settings in
   localStorage ('ci.home.v1'), alongside the layer-pref keys the globe
   modules keep. Semantics:
     - key ABSENT  -> the setting has never been touched: the effective
       home is the edition seed reported by GET /api/health
       (homeDefault). OPERATOR edition seeds the operator's home;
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

  /* ---------------- settings panel (sysmenu "Home setting" door) -------
     Gate-prod fix (2026-12-31): this module shipped data-only — CIHome
     had NO open mechanism, while rail.js's sysmenu handler clicked a
     [data-home-setting-door] element that exists nowhere, so the menu
     item was dead on both surfaces. The panel below IS the open
     mechanism now: CIHome.open() (rail.js calls it directly). It shows
     the home currently in effect, sets one from name + coordinates,
     or clears it — all through the same set()/clear() above. */
  var panel = null;
  function ensurePanel() {
    if (panel) return panel;
    if (!document.getElementById('ci-home-setting-css')) {
      var st = document.createElement('style');
      st.id = 'ci-home-setting-css';
      st.textContent =
        '#ci-home-panel{position:fixed;top:64px;right:12px;z-index:1200;width:300px;max-width:calc(100vw - 24px);' +
        'background:rgba(10,18,28,.96);border:1px solid rgba(127,206,240,.35);border-radius:8px;padding:14px;' +
        'color:#dbe7f3;font:12px/1.5 system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.5)}' +
        '#ci-home-panel h3{margin:0 0 6px;font-size:12px;letter-spacing:.14em;color:#BFE9FF}' +
        '#ci-home-panel .chs-cur{color:#9fb6c9;margin-bottom:10px}' +
        '#ci-home-panel label{display:block;font-size:10px;letter-spacing:.12em;color:#8fa8bf;margin:8px 0 3px}' +
        '#ci-home-panel input{width:100%;box-sizing:border-box;background:rgba(127,206,240,.07);border:1px solid rgba(127,206,240,.3);' +
        'border-radius:5px;color:#eaf4fb;padding:6px 8px;font:12px system-ui,sans-serif}' +
        '#ci-home-panel .chs-row{display:flex;gap:8px;margin-top:12px}' +
        '#ci-home-panel button{background:rgba(127,206,240,.12);color:#BFE9FF;border:1px solid rgba(127,206,240,.4);' +
        'border-radius:5px;font-size:10.5px;letter-spacing:.1em;padding:7px 10px;cursor:pointer}' +
        '#ci-home-panel button.danger{color:#ffb3a0;border-color:rgba(255,150,110,.45);background:rgba(255,120,70,.08)}' +
        '#ci-home-panel .chs-msg{margin-top:8px;color:#9fe8c9;min-height:14px}';
      document.head.appendChild(st);
    }
    panel = document.createElement('section');
    panel.id = 'ci-home-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Home setting');
    document.body.appendChild(panel);
    return panel;
  }
  function renderPanel(msg) {
    var p = ensurePanel();
    var h = get();
    p.innerHTML =
      '<h3>HOME SETTING</h3>' +
      '<div class="chs-cur">' + (h
        ? 'Home is <b>' + String(h.name).replace(/[<>&"]/g, '') + '</b> · ' + h.lat.toFixed(4) + ', ' + h.lon.toFixed(4)
        : 'No home is set on this install.') + '</div>' +
      '<label for="chs-name">NAME</label><input type="text" id="chs-name" placeholder="Home">' +
      '<label for="chs-lat">LATITUDE</label><input type="text" id="chs-lat" inputmode="decimal" placeholder="e.g. 40.7128">' +
      '<label for="chs-lon">LONGITUDE</label><input type="text" id="chs-lon" inputmode="decimal" placeholder="e.g. -74.0060">' +
      '<div class="chs-row"><button type="button" id="chs-set">SET HOME</button>' +
      '<button type="button" id="chs-clear" class="danger">CLEAR HOME</button>' +
      '<button type="button" id="chs-close">CLOSE</button></div>' +
      '<div class="chs-msg">' + (msg || '') + '</div>';
    if (h) {
      p.querySelector('#chs-name').value = h.name || '';
      p.querySelector('#chs-lat').value = h.lat;
      p.querySelector('#chs-lon').value = h.lon;
    }
    p.querySelector('#chs-close').onclick = function () { setPanelOpen(false); };
    p.querySelector('#chs-clear').onclick = function () { set(null); renderPanel('Home cleared.'); };
    p.querySelector('#chs-set').onclick = function () {
      var lat = parseFloat(p.querySelector('#chs-lat').value);
      var lon = parseFloat(p.querySelector('#chs-lon').value);
      var name = p.querySelector('#chs-name').value.trim() || 'Home';
      var saved = set({ lat: lat, lon: lon, name: name });
      renderPanel(saved ? 'Home set to ' + saved.name + '.' : 'Those coordinates are not valid — nothing was saved.');
    };
  }
  function setPanelOpen(on) {
    var p = ensurePanel();
    p.hidden = !on;
    if (on) renderPanel('');
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel && !panel.hidden) setPanelOpen(false);
  });

  window.CIHome = {
    get: get,                                  /* -> {lat, lon, name} | null */
    set: set,                                  /* set({lat, lon, name}) — persists as the user's home */
    clear: function () { return set(null); },  /* explicit no-home; the edition seed stays off afterwards */
    ready: ready,                              /* Promise<home|null> — resolves once the edition seed is known */
    onChange: function (f) { listeners.push(f); },
    open: function () { setPanelOpen(true); }, /* the sysmenu door's target (rail.js) */
    close: function () { setPanelOpen(false); },
    toggle: function () { setPanelOpen(!panel || panel.hidden); },
    _key: KEY,
  };
})();
