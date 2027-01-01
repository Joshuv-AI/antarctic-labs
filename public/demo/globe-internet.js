/* GLOBE INTERNET-HEALTH LAYER — additive module for the Cesium parent
   globe. Per-country internet state derived server-side from IODA
   (feeds/internet.js, served at /api/internet): countries with outage
   signals get a calm color wash — DEGRADED soft amber, MAJOR orange,
   DARK red — drawn as GroundPrimitives from /assets/countries.geojson
   (the same geometry the posture layer uses). Lives entirely outside
   app.js's entity system (scene.primitives), so the snapshot renderer's
   entities.removeAll() never touches it; app.js calls
   GlobeInternet.attach(cesiumViewer) once per renderGlobeEntities().
   HONESTY RULES (the layer's whole point):
   - A state is never drawn without its evidence: the click card and the
     panel carry the underlying IODA values + window + as-of.
   - States EXPIRE: past the catalog's staleAfter (75 min = 2.5x the
     30-min cadence) the wash is removed and the panel reads UNKNOWN —
     stale data never poses as current.
   - NORMAL countries are simply un-tinted (no outage events detected
     in IODA's 24h window) — the legend says exactly that.
   - Methodology line ships on the panel: IODA measures BGP / active
     probing / telescope signals; a state means those signals dropped,
     not a census of users.
   OFF by default (the operator's layer discipline: calm globe, opt-in depth). */
(function () {
  'use strict';
  var STATES = {
    degraded: { label: 'DEGRADED', color: 'rgba(232,179,60,0.30)', css: '#E8B33C', def: 'IODA detected outage events in the last 24h, below the major bars' },
    major:    { label: 'MAJOR OUTAGE', color: 'rgba(255,122,60,0.40)', css: '#FF7A3C', def: 'Overall score at/above the window 95th percentile, >=3x the median, >=2 events' },
    dark:     { label: 'DARK', color: 'rgba(255,64,64,0.48)', css: '#FF4040', def: 'Overall >=10x the window median, >=3 events, >=2 independent signal families' },
  };
  var store = { viewer: null, built: false, catalog: null, geo: null, prims: [], byCode: {},
    selected: null, lastFetch: 0, stale: false, geoLoading: false };
  var on = { health: false };
  try { var saved = JSON.parse(localStorage.getItem('giLayers.v1') || '{}'); if (typeof saved.health === 'boolean') on.health = saved.health; } catch (e) {}
  function saveOn() { try { localStorage.setItem('giLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function normName(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function fmtTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso); if (isNaN(d)) return '—';
    var hh = d.getHours(), mm = d.getMinutes(), ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
    return hh + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap;
  }
  function isStale() {
    var cat = store.catalog;
    if (!cat || !cat.staleAfter) return true;
    return Date.now() > Date.parse(cat.staleAfter);
  }

  /* ---------- data ---------- */
  function fetchCatalog() {
    store.lastFetch = Date.now();
    fetch('/api/internet').then(function (r) { return r.json(); }).then(function (cat) {
      store.catalog = cat;
      store.byCode = {};
      (cat.countries || []).forEach(function (c) { store.byCode[c.code] = c; });
      ensureGeo(function () { buildWashes(); });
      window.GlobeInternet.ready = true;
      refreshPanel();
    }).catch(function () { /* last-good stays; next cycle retries */ });
  }
  function ensureGeo(cb) {
    if (store.geo) { cb(); return; }
    if (store.geoLoading) { var t = setInterval(function () { if (store.geo) { clearInterval(t); cb(); } }, 400); return; }
    store.geoLoading = true;
    fetch('/assets/countries.geojson').then(function (r) { return r.json(); }).then(function (g) {
      store.geo = g; store.geoLoading = false; cb();
    }).catch(function () { store.geoLoading = false; });
  }

  /* ---------- washes ---------- */
  function clearPrims() {
    var v = store.viewer; if (!v) return;
    store.prims.forEach(function (p) { try { v.scene.primitives.remove(p); } catch (e) {} });
    store.prims = [];
  }
  function featureFor(rec) {
    var feats = (store.geo && store.geo.features) || [];
    if (rec.ccn3) {
      for (var i = 0; i < feats.length; i++) if (String(feats[i].properties.ccn3) === String(rec.ccn3)) return feats[i];
    }
    var want = normName(rec.name);
    for (var j = 0; j < feats.length; j++) if (normName(feats[j].properties.name) === want) return feats[j];
    return null;
  }
  function buildWashes() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat || !store.geo) return;
    clearPrims();
    store.stale = isStale();
    if (store.stale || !on.health) { refreshPanel(); return; }
    (cat.countries || []).forEach(function (rec) {
      var meta = STATES[rec.state]; if (!meta) return; // normal/unknown never tint
      var f = featureFor(rec); if (!f || !f.geometry) return;
      var polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates]
        : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
      var instances = [];
      polys.forEach(function (rings) {
        if (!rings || !rings.length) return;
        var outer = rings[0].map(function (c) { return C.Cartesian3.fromDegrees(c[0], c[1]); });
        if (outer.length < 3) return;
        var holes = rings.slice(1).map(function (ring) {
          return new C.PolygonHierarchy(ring.map(function (c) { return C.Cartesian3.fromDegrees(c[0], c[1]); }));
        });
        var geom = new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(outer, holes), perPositionHeight: false });
        instances.push(new C.GeometryInstance({ geometry: geom, id: { giKind: 'internet', code: rec.code } }));
      });
      if (!instances.length) return;
      var prim = new C.GroundPrimitive({
        geometryInstances: instances, asynchronous: false,
        appearance: new C.MaterialAppearance({
          material: C.Material.fromType('Color', { color: C.Color.fromCssColorString(meta.color) }),
          translucent: true,
        }),
      });
      prim.show = on.health;
      v.scene.primitives.add(prim);
      store.prims.push(prim);
    });
    refreshPanel();
  }
  function applyVisibility() {
    if (store.stale) { clearPrims(); refreshPanel(); return; }
    if (!store.prims.length && on.health) { buildWashes(); return; }
    store.prims.forEach(function (p) { p.show = on.health; });
    refreshPanel();
  }
  // Expiry watchdog: the moment the catalog crosses staleAfter, the wash
  // comes down and the panel flips to UNKNOWN — checked on a timer, not
  // just on renders, so an idle globe never sits there posing as current.
  setInterval(function () {
    if (!store.catalog) return;
    var nowStale = isStale();
    if (nowStale !== store.stale) { store.stale = nowStale; if (nowStale) { clearPrims(); deselect(); } refreshPanel(); }
    if (Date.now() - store.lastFetch > 20 * 60e3) fetchCatalog();
  }, 30000);

  /* ---------- panel ---------- */
  function panelHtml() {
    var cat = store.catalog;
    var h = '<div class="lp-sec">INTERNET HEALTH</div>';
    if (!cat) { h += '<div class="lp-note">IODA state loading…</div>'; return h; }
    var counts = cat.counts || {};
    if (store.stale) {
      h += cat.updatedAt
        ? '<div class="lp-note gi-stale">UNKNOWN — last IODA state as of ' + fmtTime(cat.updatedAt) +
          ' is past its freshness window; the wash is hidden rather than posed as current.</div>'
        : '<div class="lp-note gi-stale">UNKNOWN — no IODA state has landed yet; nothing is drawn rather than posing an empty picture as current.</div>';
    } else {
      h += '<div class="lp-note">' + (counts.listed || 0) + ' countries with outage signals · as of ' + fmtTime(cat.updatedAt) +
        ' · unlisted = NORMAL (no outage events detected, 24h)</div>';
    }
    h += '<label class="lp-row' + (on.health ? '' : ' off') + '"><input type="checkbox" data-gi-key="health"' + (on.health ? ' checked' : '') +
      '><span>Country internet state</span><span class="cnt">' +
      ((counts.dark || 0) + (counts.major || 0) + (counts.degraded || 0)) + ' flagged</span></label>';
    Object.keys(STATES).forEach(function (k) {
      var m = STATES[k];
      h += '<div class="lp-note gi-legend"><span class="gi-chip" style="background:' + m.css + '"></span><b>' + m.label + '</b> — ' + esc(m.def) + '</div>';
    });
    h += '<div class="lp-note gi-legend"><span class="gi-chip" style="background:transparent;border:1px solid rgba(232,240,242,.35)"></span><b>NORMAL</b> — no outage events detected in IODA\u2019s 24h window</div>';
    var tops = (cat.topAlerts || []).slice(0, 5);
    if (tops.length && !store.stale) {
      h += '<div class="lp-note dim">Top IODA signals now: ' + tops.map(function (t) {
        return esc(t.name) + ' (' + esc(STATES[t.state] ? STATES[t.state].label : t.state) + ')';
      }).join(' · ') + '</div>';
    }
    h += '<div class="lp-note dim">IODA signals: BGP / active probing / telescope — a state means those signals dropped, not a census of users. IODA / Georgia Tech.</div>';
    return h;
  }
  function refreshPanel() {
    var sec = document.getElementById('gi-lp-sec');
    if (sec) sec.innerHTML = panelHtml();
  }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gi-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gi-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }

  /* ---------- click card ---------- */
  function ensureCard() {
    var card = document.getElementById('gi-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'gi-card'; card.hidden = true;
    card.innerHTML = '<button id="gi-card-x" aria-label="Close">×</button><div id="gi-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#gi-card-x').addEventListener('click', deselect);
    return card;
  }
  function select(code) {
    var rec = store.byCode[code]; if (!rec) return;
    store.selected = code;
    var meta = STATES[rec.state] || { label: String(rec.state || '').toUpperCase(), css: '#7FCEF0' };
    var body = document.getElementById('gi-card-body'); if (!body) return;
    var sig = rec.signals || {};
    var sigLine = ['bgp', 'ping', 'merit-nt'].map(function (k) {
      return k + ' ' + (sig[k] != null ? Math.round(sig[k]).toLocaleString('en-US') : '—');
    }).join(' · ');
    var al = rec.alerts;
    body.innerHTML = '<div class="gi-card-k">INTERNET HEALTH · IODA</div>' +
      '<div class="gi-card-t">' + esc(rec.name) + '</div>' +
      '<div class="gi-card-r mono"><span class="gi-state" style="color:' + meta.css + '">' + esc(meta.label) + '</span>' +
      ' · overall ' + (rec.overall != null ? rec.overall.toLocaleString('en-US') : 'n/a') + ' · ' + (rec.eventCnt || 0) + ' events / 24h</div>' +
      '<div class="gi-card-r mono">' + esc(sigLine) + '</div>' +
      (al ? '<div class="gi-card-r">' + al.count + ' country alerts' + (al.datasources && al.datasources.length ? ' · ' + esc(al.datasources.join(', ')) : '') + (al.lastAt ? ' · latest ' + fmtTime(al.lastAt) : '') + '</div>' : '') +
      '<div class="gi-card-r dim">' + esc(rec.evidence || '') + '</div>' +
      '<div class="gi-card-r dim">As of ' + fmtTime(store.catalog && store.catalog.updatedAt) + ' · IODA signals (BGP / probing / telescope) — not a census of users.</div>';
    ensureCard().hidden = false;
  }
  function deselect() {
    store.selected = null;
    var card = document.getElementById('gi-card');
    if (card) card.hidden = true;
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false; store.prims = [];
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        if (!on.health || store.stale) return;
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.giKind === 'internet') select(picked.id.code);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchCatalog();
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || cb.dataset.giKey !== 'health') return;
          on.health = cb.checked; saveOn(); applyVisibility();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeInternet = {
    attach: attach,
    ready: false,
    selectByCode: function (code) { select(code); },
    deselect: deselect,
    setOn: function (v) { on.health = !!v; saveOn(); applyVisibility(); },
    stats: function () {
      return { total: store.catalog ? (store.catalog.countries || []).length : 0,
        counts: store.catalog ? store.catalog.counts : null,
        stale: store.stale, on: on.health, prims: store.prims.length,
        updatedAt: store.catalog ? store.catalog.updatedAt : null, selected: store.selected };
    },
    _store: store,
  };
})();
