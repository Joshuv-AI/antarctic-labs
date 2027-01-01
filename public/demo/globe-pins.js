/* GLOBE PINS — the operator's saved places on the Cesium parent globe
   (the operator, 2026-12-28: "PIN ANYTHING"). Same store as the boards
   (src/pins.js, /api/pins) — a pin dropped on a board shows here and
   vice versa. Additive module in the globe-wanted pattern: own primitive
   collections, so app.js's entities.removeAll() never touches them;
   app.js calls GlobePins.attach(cesiumViewer) beside GlobeMarkup.attach.

   Pins are sparse USER data, not a firehose: they show at ANY zoom.
   Past ~300 pins the name labels drop (points stay) — stated in the
   layers-panel section. Per-list visibility lives in the PINS section
   of the layers panel (persisted in localStorage, shared key with the
   boards' hidden-lists so a list hidden anywhere is hidden everywhere).

   Drop a pin here too: the section's DROP PIN button arms one click —
   the next click on the globe's surface saves a pin there (default
   name = coordinates) and opens its card. Editing (name/note/color/
   icon/lists) is full on the boards; this card shows everything and
   can DELETE for real (same /api/pins ops). */
(function () {
  'use strict';
  var GLYPHS = {
    pin:    '<path fill="GLYPH" d="M12 1.8a7.2 7.2 0 0 0-7.2 7.2C4.8 14.4 12 22.2 12 22.2s7.2-7.8 7.2-13.2A7.2 7.2 0 0 0 12 1.8z"/><circle cx="12" cy="9" r="2.7" fill="CHIP"/>',
    star:   '<path fill="GLYPH" d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/>',
    flag:   '<path fill="GLYPH" d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z"/>',
    home:   '<path fill="GLYPH" d="M12 3l9 8h-3v9.2h-4.2v-6H10.2v6H6V11H3z"/>',
    warn:   '<path fill="GLYPH" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>',
    camera: '<path fill="GLYPH" d="M9 6.5 10.8 3.5h2.4L15 6.5h5.5A1 1 0 0 1 21.5 7.5v11a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-11A1 1 0 0 1 3.5 6.5z"/><circle cx="12" cy="12.7" r="3.3" fill="CHIP"/>',
    cross:  '<path fill="GLYPH" d="M9.2 3.5h5.6v5.6h5.6v5.6h-5.6v5.6H9.2v-5.6H3.6V9.1h5.6z"/>',
    anchor: '<g fill="none" stroke="GLYPH" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="4.6" r="2"/><path d="M12 6.6V21M8.2 10.8h7.6M4 14.2a8 8 0 0 0 16 0M4 14.2 2.8 17M4 14.2l2.8 1M20 14.2l1.2 2.8M20 14.2l-2.8 1"/></g>',
    tent:   '<path fill="GLYPH" d="M12 3 1.5 21h21L12 3z"/><path fill="CHIP" d="M12 13.4 14.8 19H9.2z"/>',
    dot:    '<circle cx="12" cy="12" r="7" fill="GLYPH"/>',
  };
  var store = { viewer: null, built: false, points: null, labels: null, pins: [], lists: [], lastFetch: 0, panelObs: false, armed: false };
  var master = true, hidden = new Set();
  try {
    var v = JSON.parse(localStorage.getItem('pinsLayers.v1') || '{}');
    if (typeof v.master === 'boolean') master = v.master;
    (JSON.parse(localStorage.getItem('pinsHidden.v1') || '[]')).forEach(function (id) { hidden.add(id); });
  } catch (e) {}
  function savePrefs() {
    try { localStorage.setItem('pinsLayers.v1', JSON.stringify({ master: master })); } catch (e) {}
    try { localStorage.setItem('pinsHidden.v1', JSON.stringify([...hidden])); } catch (e) {}
  }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function glyphColor(hex) { var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 150 ? '#0B1526' : '#FFFFFF'; }
  function glyphSvg(icon, color) { var g = GLYPHS[icon] || GLYPHS.pin; return '<svg viewBox="0 0 24 24">' + g.split('GLYPH').join(glyphColor(color)).split('CHIP').join(color) + '</svg>'; }
  function markupActive() { try { return !!(window.GlobeMarkup && GlobeMarkup.stats && GlobeMarkup.stats().active); } catch (e) { return false; } }
  function pinVisible(p) {
    if (!master) return false;
    if (!p.lists.length) return !hidden.has('__unlisted');
    return p.lists.some(function (id) { return !hidden.has(id); });
  }
  function listCount(id) { return store.pins.filter(function (p) { return p.lists.includes(id); }).length; }

  function fetchPins() {
    store.lastFetch = Date.now();
    return fetch('/api/pins').then(function (r) { return r.json(); }).then(function (j) {
      if (Array.isArray(j.pins)) { store.pins = j.pins; store.lists = j.lists || []; }
      build(); injectPanelSection(true);
      window.GlobePins.ready = true;
    }).catch(function () { /* last-good stays */ });
  }
  function post(op) {
    return fetch('/api/pins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    var visible = store.pins.filter(pinVisible);
    /* Icon audit (Lane 6): a pin renders as its OWN chosen glyph on its
       own color chip (the same glyphSvg the card shows, via
       GlobeGlyphs.customChip) — not a bare colored dot that throws the
       pin's icon away. Point fallback if the glyph module is missing. */
    var G = window.GlobeGlyphs;
    var pts = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    var withLabels = visible.length <= 300;
    visible.forEach(function (p) {
      var pt = G ? pts.add({
        position: C.Cartesian3.fromDegrees(p.lon, p.lat),
        image: G.customChip(p.color, (GLYPHS[p.icon] || GLYPHS.pin).split('GLYPH').join(glyphColor(p.color)).split('CHIP').join(p.color)),
        width: 19, height: 19,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.1, 2.6e7, 0.8),
      }) : pts.add({
        position: C.Cartesian3.fromDegrees(p.lon, p.lat),
        color: C.Color.fromCssColorString(p.color),
        pixelSize: 14,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 2,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.1, 2.6e7, 0.8),
      });
      pt.id = { pinId: p.id };
      if (withLabels) {
        var lb = lbs.add({
          position: C.Cartesian3.fromDegrees(p.lon, p.lat),
          text: p.name.toUpperCase(),
          font: '10px "Space Grotesk", sans-serif',
          fillColor: C.Color.fromCssColorString('#EAF6FF'),
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -15),
        });
        lb.id = { pinId: p.id };
      }
    });
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    v.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('pins-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'pins-card'; card.hidden = true;
    card.innerHTML = '<button id="pins-card-x" aria-label="Close">×</button><div id="pins-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#pins-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(pinId) {
    var p = store.pins.find(function (x) { return x.id === pinId; });
    if (!p) return;
    var card = ensureCard(); card.hidden = false;
    var names = p.lists.map(function (id) { var l = store.lists.find(function (y) { return y.id === id; }); return l ? l.name : ''; }).filter(Boolean);
    document.getElementById('pins-card-body').innerHTML =
      '<div class="wd-card-k">YOUR PIN</div>' +
      '<div class="wd-card-t"><span class="pins-dot" style="background:' + p.color + '">' + glyphSvg(p.icon, p.color) + '</span>' + esc(p.name) + '</div>' +
      (p.note ? '<div class="wd-card-r">' + esc(p.note) + '</div>' : '') +
      '<div class="wd-card-r dim">' + Math.abs(p.lat).toFixed(5) + '° ' + (p.lat >= 0 ? 'N' : 'S') + ' · ' + Math.abs(p.lon).toFixed(5) + '° ' + (p.lon >= 0 ? 'E' : 'W') + '</div>' +
      '<div class="wd-card-r dim">Lists: ' + (names.length ? names.map(esc).join(' · ') : 'Unlisted') + (p.src ? ' · pinned from ' + esc(p.src.label || p.src.kind) : '') + '</div>' +
      '<div class="wd-card-r dim">Full editing — name, note, color, icon, lists — lives on any daughter board.</div>' +
      '<button type="button" id="pins-card-del" class="pins-del">DELETE THIS PIN</button>' +
      '<div id="pins-card-note" class="pins-note"></div>';
    document.getElementById('pins-card-del').addEventListener('click', function () {
      post({ removePin: { id: p.id }, reason: 'pin deleted from globe card' }).then(function (j) {
        if (Array.isArray(j.pins)) { store.pins = j.pins; store.lists = j.lists || []; }
        card.hidden = true; build(); injectPanelSection(true);
      }).catch(function (e) { var n = document.getElementById('pins-card-note'); if (n) n.textContent = 'DELETE FAILED — ' + e.message; });
    });
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var h = '<div class="lp-sec">YOUR PINS</div>' +
      '<div class="lp-note">Your saved places — the same pins as on the boards, shown at any zoom. Past 300 pins the name labels drop; the points stay. Drop here: arm the button, then click the globe.</div>' +
      '<label class="lp-row' + (master ? '' : ' off') + '"><input type="checkbox" data-pins-key="master"' + (master ? ' checked' : '') + '><span><span class="pins-dot-sm" style="background:#FF7A29"></span>All your pins</span><span class="cnt">' + store.pins.length + '</span></label>';
    store.lists.forEach(function (l) {
      var off = hidden.has(l.id);
      h += '<label class="lp-row' + (off ? ' off' : '') + '"><input type="checkbox" data-pins-list="' + esc(l.id) + '"' + (off ? '' : ' checked') + '><span>' + esc(l.name) + '</span><span class="cnt">' + listCount(l.id) + '</span></label>';
    });
    var unl = store.pins.filter(function (x) { return !x.lists.length; }).length;
    if (unl) h += '<label class="lp-row' + (hidden.has('__unlisted') ? ' off' : '') + '"><input type="checkbox" data-pins-list="__unlisted"' + (hidden.has('__unlisted') ? '' : ' checked') + '><span>Unlisted</span><span class="cnt">' + unl + '</span></label>';
    h += '<button type="button" id="pins-drop-btn" class="pins-drop' + (store.armed ? ' on' : '') + '">' + (store.armed ? 'ARMED — CLICK THE GLOBE TO DROP THE PIN' : 'DROP A PIN ON THE GLOBE') + '</button>';
    return h;
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('pins-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'pins-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
    var btn = sec.querySelector('#pins-drop-btn');
    if (btn) btn.addEventListener('click', function () { store.armed = !store.armed; injectPanelSection(true); });
  }

  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.points = null; store.labels = null; }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        if (markupActive()) return;
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.pinId) { select(picked.id.pinId); return; }
        if (!store.armed) return;
        store.armed = false; injectPanelSection(true);
        var cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
        if (!cart) return;
        var cg = window.Cesium.Cartographic.fromCartesian(cart);
        var lat = window.Cesium.Math.toDegrees(cg.latitude), lon = window.Cesium.Math.toDegrees(cg.longitude);
        var pin = { name: 'Pin — ' + Math.abs(lat).toFixed(4) + '°, ' + Math.abs(lon).toFixed(4) + '°', note: '', lat: lat, lon: lon,
          color: '#FF7A29', icon: 'pin', lists: store.lists.length ? [store.lists[0].id] : [], src: null };
        post({ savePin: pin, reason: 'pin dropped on globe' }).then(function (j) {
          if (Array.isArray(j.pins)) { store.pins = j.pins; store.lists = j.lists || []; }
          build(); injectPanelSection(true);
          if (j.pin) select(j.pin.id);
        }).catch(function () {});
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchPins();
      setInterval(function () { if (Date.now() - store.lastFetch > 120e3) fetchPins(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset) return;
          if (cb.dataset.pinsKey === 'master') { master = cb.checked; savePrefs(); build(); injectPanelSection(true); }
          else if (cb.dataset.pinsList) { cb.checked ? hidden.delete(cb.dataset.pinsList) : hidden.add(cb.dataset.pinsList); savePrefs(); build(); injectPanelSection(true); }
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobePins = {
    attach: attach,
    ready: false,
    reload: fetchPins,
    stats: function () { return { pins: store.pins.length, lists: store.lists.length, armed: store.armed }; },
    _store: store,
  };
})();
