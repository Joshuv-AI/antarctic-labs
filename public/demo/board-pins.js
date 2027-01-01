/* BOARD PINS — the operator's saved places on a daughter board (the operator,
   2026-12-28: "PIN ANYTHING" — the one suggestion of six he took).
   SAVE FAST, ORGANIZE LATER (Google Maps): a pin exists server-side the
   moment it's dropped — default name = coordinates, zero required fields.
   STYLE LIGHTLY (My Maps / Gaia waypoints): per-pin color + icon from a
   small in-family set. FIND INSTANTLY: list jump-to + panel search.

   Pins are USER DATA (src/pins.js, data/pins.json) — never events, never
   scored. They render as DOM markers in the board's icon language, are a
   first-class layer (YOUR PINS section in the layer panel, per-list
   show/hide), work as FIELD PLANNER stops, and stand down while MARKUP
   mode owns the pointer (state preserved, exactly like the planner).

   Drop paths (all save immediately):
     1. DROP A PIN button (layer panel) → next map click drops.  (2 taps)
     2. Right-click the map → pin drops there.                   (1 action)
     3. Long-press the map (touch/mouse) → pin drops there.      (1 action)
     4. PIN THIS PLACE button injected into any marked item's popup —
        inherits the item's name + exact position.               (2 taps)
   Rendering threshold: >150 pins in the viewport → grid-cell cluster
   badges in the modal pin color of the cell (click = zoom in). */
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
  var ICON_ORDER = ['pin', 'star', 'flag', 'home', 'warn', 'camera', 'cross', 'anchor', 'tent', 'dot'];
  var S = { pins: [], lists: [], loaded: false, markers: [], pinMode: false,
    hidden: new Set(), edit: null, panelOpen: false, wired: false, lpWired: false };
  try { (JSON.parse(localStorage.getItem('pinsHidden.v1') || '[]')).forEach(function (id) { S.hidden.add(id); }); } catch (e) {}
  function saveHidden() { try { localStorage.setItem('pinsHidden.v1', JSON.stringify([...S.hidden])); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function glyphColor(hex) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 150 ? '#0B1526' : '#FFFFFF';
  }
  function glyphSvg(icon, color) {
    var g = GLYPHS[icon] || GLYPHS.pin;
    return '<svg viewBox="0 0 24 24">' + g.split('GLYPH').join(glyphColor(color)).split('CHIP').join(color) + '</svg>';
  }
  function markupActive() { try { return !!(window.BoardMarkup && BoardMarkup.isActive()); } catch (e) { return false; } }
  function measureActive() { try { return typeof measure !== 'undefined' && !!measure.active; } catch (e) { return false; } }
  function masterOn() { try { return typeof vis === 'undefined' || vis.pins !== false; } catch (e) { return true; } }
  function pinVisible(p) {
    if (!masterOn()) return false;
    if (!p.lists.length) return !S.hidden.has('__unlisted');
    return p.lists.some(function (id) { return !S.hidden.has(id); });
  }
  function listCount(id) { return S.pins.filter(function (p) { return p.lists.includes(id); }).length; }

  /* ---------- server state (every op returns the full state) ---------- */
  function applyState(j) { if (j && Array.isArray(j.pins)) { S.pins = j.pins; S.lists = j.lists || []; S.loaded = true; } }
  function load() {
    return fetch('/api/pins').then(function (r) { return r.json(); }).then(function (j) { applyState(j); render(); refreshLayer(); }).catch(function () {});
  }
  function post(op) {
    return fetch('/api/pins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }

  /* ---------- rendering ---------- */
  function clearMarkers() { for (var i = 0; i < S.markers.length; i++) S.markers[i].remove(); S.markers = []; }
  function markerEl(p) {
    var el = document.createElement('div');
    el.className = 'pin-marker';
    /* N9-C (R-C, 2027-01-01): user pins render in the ring + letter
       language — FRIEND ring (the operator's own), kind letter from
       the pin's icon, "KIND · FRIEND" caption; the pin's name rides
       under the caption as before. board-markers.js owns the language;
       the teardrop chip below is the fallback if it failed to load. */
    if (window.CIMarkers) {
      var spec = CIMarkers.kindForPin(p.icon);
      el.innerHTML = CIMarkers.ringHtml(spec, 26, true) + '<div class="pin-label">' + esc(p.name) + '</div>';
    } else {
      el.innerHTML = '<div class="pin-chip" style="background:' + p.color + '">' + glyphSvg(p.icon, p.color) + '</div>' +
        '<div class="pin-label">' + esc(p.name) + '</div>';
    }
    el.title = p.name;
    el.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (markupActive() || S.pinMode) return;
      if (el._dialFired) { el._dialFired = false; return; }
      openCard(p.id);
    });
    /* N8-C (R-C, 2027-01-01): HOLD a pin → the wedge ring with the
       marker's own actions (EDIT · DELETE · GO · SHARE · VIEWSHED ·
       MEASURE), centre naming the marker kind. The marker-hold path is
       separable from the point-hold path: DOM markers never reach the
       canvas listener the dial's point gesture rides, so the hold is
       timed here on the element itself. */
    var holdTimer = null;
    el.addEventListener('pointerdown', function (ev) {
      if (markupActive() || S.pinMode) return;
      var x = ev.clientX, y = ev.clientY;
      el._hx = x; el._hy = y;
      holdTimer = setTimeout(function () {
        holdTimer = null;
        el._dialFired = true;
        if (window.CIMapDial && CIMapDial.openMarker) {
          var spec2 = window.CIMarkers ? CIMarkers.kindForPin(p.icon) : { kind: 'MARKER' };
          CIMapDial.openMarker({ lat: p.lat, lng: p.lon }, { x: x, y: y },
            { kind: spec2.kind, caption: spec2.kind + ' · FRIEND' },
            function (action) { markerDialAction(action, p); });
        }
      }, 550);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      el.addEventListener(t, function () { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } });
    });
    el.addEventListener('pointermove', function (ev) {
      if (holdTimer && Math.hypot(ev.clientX - (el._hx || 0), ev.clientY - (el._hy || 0)) > 10) { clearTimeout(holdTimer); holdTimer = null; }
    });
    return el;
  }
  /* N8-C actions for a held user pin — real APIs only. */
  function markerDialAction(action, p) {
    switch (action) {
      case 'edit': openCard(p.id); break;
      case 'delete': removePin(p.id); break;
      case 'go':
        if (map) map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 14), duration: 700 });
        break;
      case 'share': {
        var text = p.name + ' — ' + Math.abs(p.lat).toFixed(5) + '° ' + (p.lat >= 0 ? 'N' : 'S') + ', ' +
          Math.abs(p.lon).toFixed(5) + '° ' + (p.lon >= 0 ? 'E' : 'W');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(function () {});
          if (window.CIWatch) CIWatch.log('pin', { title: 'Pin shared (copied) — ' + p.name, lat: p.lat, lon: p.lon });
        } else openCard(p.id);
        break;
      }
      case 'viewshed': if (window.CIViewshed) CIViewshed.openAt(p.lat, p.lon); break;
      case 'measure':
        if (window.BoardMeasure) { BoardMeasure.setActive(true); BoardMeasure.add(p.lon, p.lat); }
        break;
    }
  }
  /* Programmatic delete (the pin card's DELETE rides the same path). */
  function removePin(id) {
    var p = S.pins.find(function (x) { return x.id === id; });
    if (!p) return Promise.resolve(false);
    if (p._unsaved) { S.pins = S.pins.filter(function (x) { return x.id !== id; }); render(); refreshLayer(); if (S.edit && S.edit.id === id) closeCard(); return Promise.resolve(true); }
    return post({ removePin: { id: id }, reason: 'pin deleted' }).then(function (j) {
      applyState(j); render(); refreshLayer(); if (S.edit && S.edit.id === id) closeCard(); return true;
    }).catch(function () { return false; });
  }
  function render() {
    if (!map) return;
    clearMarkers();
    var visible = S.pins.filter(pinVisible);
    var showLabels = map.getZoom() >= 10.5 || visible.length <= 40;
    document.body.classList.toggle('pins-nolabels', !showLabels);
    var b = map.getBounds();
    var inView = visible.filter(function (p) { return p.lon >= b.getWest() - 0.2 && p.lon <= b.getEast() + 0.2 && p.lat >= b.getSouth() - 0.2 && p.lat <= b.getNorth() + 0.2; });
    if (inView.length > 150) {
      // Grid-cell clusters (modal pin color per cell) — same store, same pins.
      var cells = {};
      inView.forEach(function (p) {
        var px = map.project([p.lon, p.lat]);
        var key = Math.floor(px.x / 90) + ':' + Math.floor(px.y / 90);
        (cells[key] = cells[key] || []).push(p);
      });
      Object.values(cells).forEach(function (cell) {
        if (cell.length === 1) { addMarker(cell[0]); return; }
        var counts = {}; cell.forEach(function (p) { counts[p.color] = (counts[p.color] || 0) + 1; });
        var dom = Object.keys(counts).sort(function (a, c) { return counts[c] - counts[a]; })[0];
        var lat = cell.reduce(function (a, p) { return a + p.lat; }, 0) / cell.length;
        var lon = cell.reduce(function (a, p) { return a + p.lon; }, 0) / cell.length;
        var el = document.createElement('div');
        el.className = 'pin-cluster'; el.style.background = dom; el.style.color = glyphColor(dom);
        el.textContent = cell.length;
        el.addEventListener('click', function (ev) { ev.stopPropagation(); map.flyTo({ center: [lon, lat], zoom: Math.min(16, map.getZoom() + 2), duration: 600 }); });
        S.markers.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lon, lat]).addTo(map));
      });
    } else {
      visible.forEach(addMarker);
    }
    window.__pinsRendered = S.markers.length;
  }
  function addMarker(p) {
    S.markers.push(new maplibregl.Marker({ element: markerEl(p), anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map));
  }
  function refreshLayer() { try { renderLayerControl(); } catch (e) {} }

  /* ---------- drop a pin (saves immediately) ---------- */
  function defaultName(lat, lon) { return 'Pin — ' + Math.abs(lat).toFixed(4) + '°, ' + Math.abs(lon).toFixed(4) + '°'; }
  function addAt(lonlat, opts) {
    opts = opts || {};
    var pin = { name: opts.name || defaultName(lonlat[1], lonlat[0]), note: '', lat: lonlat[1], lon: lonlat[0],
      color: '#FF7A29', icon: 'pin', lists: S.lists.length ? [S.lists[0].id] : [], src: opts.src || null };
    return post({ savePin: pin, reason: 'pin dropped on board' }).then(function (j) {
      applyState(j); render(); refreshLayer();
      if (j.pin) openCard(j.pin.id);
      /* WATCH JOURNAL (Debrief C): a dropped pin is a watch event. */
      if (window.CIWatch) CIWatch.log('pin', {
        title: 'Pin dropped — ' + pin.name, source: 'YOU', note: 'PIN SAVED',
        lat: pin.lat, lon: pin.lon,
      });
      return j.pin;
    }).catch(function (e) {
      // Server unreachable: keep the pin on screen, flagged unsaved in the
      // card — never pretend it persisted.
      pin.id = 'local-' + Date.now().toString(36); pin._unsaved = true;
      S.pins.push(pin); render(); openCard(pin.id);
      return pin;
    });
  }
  function setPinMode(v) {
    S.pinMode = !!v;
    if (map) map.getCanvas().style.cursor = S.pinMode ? 'copy' : '';
    if (map) map.getContainer().classList.toggle('pin-arming', S.pinMode);
    refreshLayer();
  }

  /* ---------- pin card (staged edits; SAVE commits, DELETE removes) ---------- */
  function ensureCard() {
    var card = $('pin-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'pin-card'; card.hidden = true;
    document.body.appendChild(card);
    return card;
  }
  function openCard(id) {
    var p = S.pins.find(function (x) { return x.id === id; });
    if (!p) return;
    S.edit = { id: p.id, name: p.name, note: p.note, color: p.color, icon: p.icon, lists: new Set(p.lists), lat: p.lat, lon: p.lon, src: p.src, unsaved: !!p._unsaved };
    paintCard();
  }
  function closeCard() { S.edit = null; var c = $('pin-card'); if (c) c.hidden = true; }
  function paintCard() {
    var e = S.edit; if (!e) return;
    var card = ensureCard(); card.hidden = false;
    var colors = ['#FF7A29', '#34E0C8', '#E8B33C', '#FF2E2E', '#4FA8D8', '#B48CE8', '#7BC96F', '#E8EDF2'];
    var h = '<div class="cam-head"><span class="micro-label">YOUR PIN' + (e.unsaved ? ' · <span class="pin-unsaved">NOT SAVED — SERVER UNREACHABLE</span>' : '') + '</span>' +
      '<button id="pin-x" class="cam-x" aria-label="Close pin card">✕</button></div>';
    h += '<input id="pin-name" class="pin-name" type="text" maxlength="90" value="' + esc(e.name) + '" placeholder="Name this place">';
    h += '<div class="pin-coords mono">' + Math.abs(e.lat).toFixed(5) + '° ' + (e.lat >= 0 ? 'N' : 'S') + ' · ' + Math.abs(e.lon).toFixed(5) + '° ' + (e.lon >= 0 ? 'E' : 'W') +
      (e.src ? ' · pinned from ' + esc(e.src.label || e.src.kind) : '') + '</div>';
    h += '<textarea id="pin-note" class="pin-note" maxlength="500" rows="2" placeholder="Note — why this place matters">' + esc(e.note) + '</textarea>';
    h += '<div class="pin-swatches">' + colors.map(function (c) {
      return '<button type="button" class="pin-swatch' + (e.color === c ? ' on' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="color ' + c + '"></button>';
    }).join('') + '</div>';
    h += '<div class="pin-icons">' + ICON_ORDER.map(function (ic) {
      return '<button type="button" class="pin-iconbtn' + (e.icon === ic ? ' on' : '') + '" data-icon="' + ic + '" style="background:' + e.color + '" aria-label="icon ' + ic + '">' + glyphSvg(ic, e.color) + '</button>';
    }).join('') + '</div>';
    h += '<div class="pin-lists-head">LISTS</div><div class="pin-lists">' + S.lists.map(function (l) {
      return '<label class="pin-listrow"><input type="checkbox" data-list="' + esc(l.id) + '"' + (e.lists.has(l.id) ? ' checked' : '') + '><span>' + esc(l.name) + '</span></label>';
    }).join('') + (S.lists.length ? '' : '<div class="pin-nolists">No lists yet — the pin saves as Unlisted.</div>') + '</div>';
    h += '<div class="pin-newlist"><input id="pin-newlist-name" type="text" maxlength="60" placeholder="New list name"><button type="button" id="pin-newlist-add" class="pin-btn">ADD LIST</button></div>';
    h += '<div class="pin-actions"><button type="button" id="pin-save" class="pin-btn pin-save">SAVE</button>' +
      '<button type="button" id="pin-plan" class="pin-btn">ADD TO PLAN</button>' +
      '<button type="button" id="pin-delete" class="pin-btn pin-del">DELETE</button></div>';
    h += '<div id="pin-card-note" class="pin-card-note"></div>';
    card.innerHTML = h;
    // Position near the pin, clamped — a card, not a screen takeover.
    if (map) {
      var px = map.project([e.lon, e.lat]);
      var cw = 320, chh = 430;
      card.style.left = Math.max(8, Math.min(window.innerWidth - cw - 8, px.x + 18)) + 'px';
      card.style.top = Math.max(70, Math.min(window.innerHeight - chh - 8, px.y - 40)) + 'px';
    }
    $('pin-x').onclick = closeCard;
    $('pin-name').addEventListener('input', function (ev) { e.name = ev.target.value; });
    $('pin-note').addEventListener('input', function (ev) { e.note = ev.target.value; });
    card.querySelectorAll('[data-color]').forEach(function (b) { b.onclick = function () { e.color = b.dataset.color; paintCard(); }; });
    card.querySelectorAll('[data-icon]').forEach(function (b) { b.onclick = function () { e.icon = b.dataset.icon; paintCard(); }; });
    card.querySelectorAll('[data-list]').forEach(function (cb) { cb.onchange = function () { cb.checked ? e.lists.add(cb.dataset.list) : e.lists.delete(cb.dataset.list); }; });
    $('pin-newlist-add').onclick = function () {
      var name = $('pin-newlist-name').value.trim(); if (!name) return;
      post({ saveList: { name: name }, reason: 'list created from pin card' }).then(function (j) {
        applyState(j); if (j.list) e.lists.add(j.list.id); render(); refreshLayer(); paintCard();
      }).catch(function () {});
    };
    $('pin-save').onclick = function () {
      var rec = { id: e.id, name: e.name.trim() || defaultName(e.lat, e.lon), note: e.note, lat: e.lat, lon: e.lon, color: e.color, icon: e.icon, lists: [...e.lists], src: e.src };
      post({ savePin: rec, reason: 'pin edited from card' }).then(function (j) {
        applyState(j); render(); refreshLayer(); closeCard();
      }).catch(function (err) { var n = $('pin-card-note'); if (n) n.textContent = 'SAVE FAILED — ' + err.message; });
    };
    $('pin-delete').onclick = function () {
      if (e.unsaved) { S.pins = S.pins.filter(function (x) { return x.id !== e.id; }); render(); closeCard(); return; }
      post({ removePin: { id: e.id }, reason: 'pin deleted from card' }).then(function (j) {
        applyState(j); render(); refreshLayer(); closeCard();
      }).catch(function (err) { var n = $('pin-card-note'); if (n) n.textContent = 'DELETE FAILED — ' + err.message; });
    };
    $('pin-plan').onclick = function () {
      var n = $('pin-card-note');
      if (window.FieldPlan && FieldPlan.addStop) {
        var ok = FieldPlan.addStop({ name: e.name || 'Pin', type: 'Pin', lat: e.lat, lon: e.lon });
        if (n) n.textContent = ok ? 'Added as a stop in the FIELD PLAN panel.' : 'Planner is paused (markup active) — try again in a moment.';
      } else if (n) n.textContent = 'Field planner is not loaded on this board.';
    };
  }

  /* ---------- lists panel (search + list management + jump-to) ---------- */
  function ensurePanel() {
    var p = $('pin-panel');
    if (p) return p;
    p = document.createElement('div');
    p.id = 'pin-panel'; p.hidden = true;
    document.body.appendChild(p);
    return p;
  }
  function jumpToPin(p) {
    if (!map) return;
    map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 13), duration: 700 });
    setTimeout(function () { openCard(p.id); }, 750);
  }
  function jumpToList(l) {
    var pins = S.pins.filter(function (p) { return p.lists.includes(l.id); });
    if (!pins.length || !map) return;
    if (pins.length === 1) { jumpToPin(pins[0]); return; }
    var b = [[Infinity, Infinity], [-Infinity, -Infinity]];
    pins.forEach(function (p) { b[0][0] = Math.min(b[0][0], p.lon); b[0][1] = Math.min(b[0][1], p.lat); b[1][0] = Math.max(b[1][0], p.lon); b[1][1] = Math.max(b[1][1], p.lat); });
    map.fitBounds(b, { padding: 80, maxZoom: 14, duration: 700 });
  }
  function paintPanel() {
    var p = ensurePanel(); p.hidden = !S.panelOpen;
    if (!S.panelOpen) return;
    var q = (($('pin-search') || {}).value || '').toLowerCase();
    var h = '<div class="cam-head"><span class="micro-label">YOUR PINS · ' + S.pins.length + '</span><button id="pin-panel-x" class="cam-x" aria-label="Close pins panel">✕</button></div>';
    h += '<input id="pin-search" class="pin-search" type="text" placeholder="Search your pins…" value="' + esc(q) + '">';
    h += '<div class="pin-sec">LISTS</div>';
    h += S.lists.map(function (l) {
      return '<div class="pin-listmgr" data-listrow="' + esc(l.id) + '">' +
        '<button type="button" class="pin-eye" data-eye="' + esc(l.id) + '" title="Show/hide this list">' + (S.hidden.has(l.id) ? '○' : '●') + '</button>' +
        '<span class="pin-listname">' + esc(l.name) + '</span><span class="pin-count mono">' + listCount(l.id) + '</span>' +
        '<button type="button" class="pin-mini" data-jump="' + esc(l.id) + '">JUMP</button>' +
        '<button type="button" class="pin-mini" data-rename="' + esc(l.id) + '">RENAME</button>' +
        '<button type="button" class="pin-mini pin-del" data-dellist="' + esc(l.id) + '">DELETE</button></div>';
    }).join('');
    var unl = S.pins.filter(function (x) { return !x.lists.length; }).length;
    if (unl) h += '<div class="pin-listmgr"><button type="button" class="pin-eye" data-eye="__unlisted">' + (S.hidden.has('__unlisted') ? '○' : '●') + '</button><span class="pin-listname">Unlisted</span><span class="pin-count mono">' + unl + '</span></div>';
    h += '<div class="pin-newlist"><input id="pin-list-name" type="text" maxlength="60" placeholder="New list name"><button type="button" id="pin-list-add" class="pin-btn">CREATE LIST</button></div>';
    h += '<div class="pin-sec">ALL PINS</div><div class="pin-allrows">';
    var rows = S.pins.filter(function (x) { return !q || x.name.toLowerCase().includes(q) || (x.note || '').toLowerCase().includes(q); });
    h += rows.map(function (x) {
      return '<div class="pin-row" data-pinrow="' + esc(x.id) + '"><span class="pin-dot" style="background:' + x.color + '">' + glyphSvg(x.icon, x.color) + '</span>' +
        '<span class="pin-rowname">' + esc(x.name) + '</span><span class="pin-rowlists">' + esc(x.lists.map(function (id) { var l = S.lists.find(function (y) { return y.id === id; }); return l ? l.name : ''; }).filter(Boolean).join(' · ')) + '</span></div>';
    }).join('') || '<div class="pin-nolists">No pins match.</div>';
    h += '</div><div class="pin-foot">Deleting a list never deletes its pins — they become Unlisted.</div>';
    p.innerHTML = h;
    $('pin-panel-x').onclick = function () { S.panelOpen = false; paintPanel(); refreshLayer(); };
    var search = $('pin-search');
    search.addEventListener('input', function () { var v = search.value, pos = search.selectionStart; paintPanel(); var s2 = $('pin-search'); s2.focus(); s2.setSelectionRange(pos, pos); });
    $('pin-list-add').onclick = function () {
      var name = $('pin-list-name').value.trim(); if (!name) return;
      post({ saveList: { name: name }, reason: 'list created from pins panel' }).then(function (j) { applyState(j); render(); refreshLayer(); paintPanel(); }).catch(function () {});
    };
    p.querySelectorAll('[data-eye]').forEach(function (b) { b.onclick = function () {
      var id = b.dataset.eye; S.hidden.has(id) ? S.hidden.delete(id) : S.hidden.add(id); saveHidden(); render(); refreshLayer(); paintPanel();
    }; });
    p.querySelectorAll('[data-jump]').forEach(function (b) { b.onclick = function () { var l = S.lists.find(function (x) { return x.id === b.dataset.jump; }); if (l) jumpToList(l); }; });
    p.querySelectorAll('[data-rename]').forEach(function (b) { b.onclick = function () {
      var row = b.closest('[data-listrow]'); var l = S.lists.find(function (x) { return x.id === b.dataset.rename; }); if (!row || !l) return;
      row.innerHTML = '<input class="pin-rename-in" type="text" maxlength="60" value="' + esc(l.name) + '"><button type="button" class="pin-mini" id="pin-rename-save">SAVE</button><button type="button" class="pin-mini" id="pin-rename-cancel">CANCEL</button>';
      var inp = row.querySelector('.pin-rename-in'); inp.focus(); inp.select();
      row.querySelector('#pin-rename-cancel').onclick = paintPanel;
      row.querySelector('#pin-rename-save').onclick = function () {
        var name = inp.value.trim(); if (!name) return;
        post({ saveList: { id: l.id, name: name }, reason: 'list renamed from pins panel' }).then(function (j) { applyState(j); refreshLayer(); paintPanel(); }).catch(function () {});
      };
    }; });
    p.querySelectorAll('[data-dellist]').forEach(function (b) { b.onclick = function () {
      post({ removeList: { id: b.dataset.dellist }, reason: 'list deleted from pins panel' }).then(function (j) { applyState(j); render(); refreshLayer(); paintPanel(); }).catch(function () {});
    }; });
    p.querySelectorAll('[data-pinrow]').forEach(function (r) { r.onclick = function () { var x = S.pins.find(function (y) { return y.id === r.dataset.pinrow; }); if (x) jumpToPin(x); }; });
  }
  function setPanel(v) { S.panelOpen = !!v; paintPanel(); }

  /* ---------- layer-panel section (called from board.js) ---------- */
  function layerHtml() {
    var h = '<div class="ml-group">YOUR PINS</div>';
    h += '<label class="ml-row' + (masterOn() ? '' : ' off') + '"><input type="checkbox" data-pinmaster' + (masterOn() ? ' checked' : '') + '><span class="ml-ic" style="background:#FF7A29"></span><span class="ml-name">All your pins</span><span class="ml-count">' + S.pins.length + '</span></label>';
    for (var i = 0; i < S.lists.length; i++) {
      var l = S.lists[i];
      h += '<label class="ml-row' + (S.hidden.has(l.id) ? ' off' : '') + '"><input type="checkbox" data-pinlist="' + esc(l.id) + '"' + (S.hidden.has(l.id) ? '' : ' checked') + '><span class="ml-ic" style="background:#31435C"></span><span class="ml-name">' + esc(l.name) + '</span><span class="ml-count">' + listCount(l.id) + '</span></label>';
    }
    var unl = S.pins.filter(function (x) { return !x.lists.length; }).length;
    if (unl) h += '<label class="ml-row' + (S.hidden.has('__unlisted') ? ' off' : '') + '"><input type="checkbox" data-pinlist="__unlisted"' + (S.hidden.has('__unlisted') ? '' : ' checked') + '><span class="ml-ic" style="background:#31435C"></span><span class="ml-name">Unlisted</span><span class="ml-count">' + unl + '</span></label>';
    /* DROP A PIN / YOUR LISTS doors live in the TOOLS rail slot (rehome.js,
       via BoardPins.setPinMode / BoardPins.setPanel) — not duplicated here. */
    return h;
  }
  function wireLayer(root) {
    if (!root) return;
    var master = root.querySelector('input[data-pinmaster]');
    if (master) master.onchange = function () { try { vis.pins = master.checked; } catch (e) {} render(); refreshLayer(); };
    root.querySelectorAll('input[data-pinlist]').forEach(function (cb) { cb.onchange = function () {
      cb.checked ? S.hidden.delete(cb.dataset.pinlist) : S.hidden.add(cb.dataset.pinlist); saveHidden(); render(); refreshLayer(); if (S.panelOpen) paintPanel();
    }; });
  }

  /* ---------- drop gestures + popup injection ---------- */
  function wire() {
    if (S.wired || !map) return;
    S.wired = true;
    var container = map.getContainer();
    var downAt = null, lpTimer = null, lpFired = false;
    container.addEventListener('pointerdown', function (e) {
      if (e.target !== map.getCanvas()) return;
      downAt = { x: e.clientX, y: e.clientY };
      lpFired = false;
      if (markupActive() || measureActive() || S.pinMode) return;
      lpTimer = setTimeout(function () {
        lpFired = true;
        var r = map.getCanvas().getBoundingClientRect();
        var ll = map.unproject([downAt.x - r.left, downAt.y - r.top]);
        addAt([ll.lng, ll.lat], {});
      }, 550);
    }, true);
    container.addEventListener('pointermove', function (e) {
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8 && lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    }, true);
    container.addEventListener('pointerup', function () {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
      downAt = null;
    }, true);
    // PIN MODE drop rides the map's own click event: MapLibre only raises
    // it for genuine canvas clicks (DOM markers are siblings of the canvas,
    // so a marker click never reaches it) — exactly the semantic the mode
    // needs, and immune to the overlay/marker target problem a raw
    // pointerup target-check has on a dense board.
    map.on('click', function (e) {
      if (!S.pinMode || markupActive()) return;
      setPinMode(false);
      addAt([e.lngLat.lng, e.lngLat.lat], {});
    });
    container.addEventListener('contextmenu', function (e) {
      if (e.target !== map.getCanvas() || markupActive() || measureActive()) return;
      e.preventDefault();
      var r = map.getCanvas().getBoundingClientRect();
      var ll = map.unproject([e.clientX - r.left, e.clientY - r.top]);
      addAt([ll.lng, ll.lat], {});
    });
    // PIN THIS PLACE — injected into any marked item's open popup.
    document.addEventListener('click', function () {
      setTimeout(function () {
        try {
          if (typeof groups === 'undefined') return;
          for (var g in groups) {
            var markers = (groups[g] && groups[g].markers) || [];
            for (var i = 0; i < markers.length; i++) {
              var mk = markers[i], pop = mk.getPopup && mk.getPopup();
              if (!pop || !pop.isOpen()) continue;
              var el = pop.getElement && pop.getElement();
              var content = el && el.querySelector('.maplibregl-popup-content');
              if (!content || content.querySelector('.pin-this-btn')) return;
              var titleEl = content.querySelector('.pop-title');
              var btn = document.createElement('button');
              btn.type = 'button'; btn.className = 'pin-this-btn'; btn.textContent = 'PIN THIS PLACE';
              (function (marker, title) {
                btn.onclick = function (ev) {
                  ev.stopPropagation();
                  var ll = marker.getLngLat();
                  try { pop.remove(); } catch (e) {}
                  addAt([ll.lng, ll.lat], { name: title || undefined, src: { kind: 'item', label: title || 'marked item' } });
                };
              })(mk, titleEl ? titleEl.textContent.trim() : '');
              content.appendChild(btn);
              return;
            }
          }
        } catch (e) {}
      }, 80);
    });
    map.on('moveend', render);
    map.on('zoomend', render);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (S.pinMode) setPinMode(false); else if (S.edit) closeCard(); } });
  }
  function boot() {
    if (!window.__boardMap) { setTimeout(boot, 300); return; }
    if (map.loaded()) { wire(); load(); }
    else map.on('load', function () { wire(); load(); });
    setTimeout(function () { wire(); load(); }, 2500); // idempotent fallback
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.BoardPins = {
    addAt: addAt,
    removePin: removePin,
    openCard: openCard,
    closeCard: closeCard,
    setPinMode: setPinMode,
    setPanel: setPanel,
    layerHtml: layerHtml,
    wireLayer: wireLayer,
    jumpToPin: jumpToPin,
    jumpToList: jumpToList,
    reload: load,
    state: function () { return { pins: S.pins, lists: S.lists, loaded: S.loaded, rendered: S.markers.length, pinMode: S.pinMode, editing: S.edit ? S.edit.id : null }; },
    _store: S,
  };
  window.__openPinCard = function (idOrName) {
    var p = S.pins.find(function (x) { return x.id === idOrName || x.name === idOrName; });
    if (!p) return false;
    jumpToPin(p);
    return true;
  };
})();
