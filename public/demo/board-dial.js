/* RADIAL DIAL — press-and-hold map-work menu (M1, 2026-12-31; FORM
   RESTORED to the pick, R-C lane, 2027-01-01).
   NOCTVRN pick N8-A (locked 2026-12-30 ~11:58 PM): FULL WEDGE RING —
   hold a point on empty map, six wedge sectors with icons, labels
   OUTSIDE the ring, the highlight wedge follows the drag (and steps
   out toward the pointer, as in the frame), drag to a sector, release
   to fire. The centre names the held thing (POINT, with coordinates).
   The M1 build shipped this as a flat disc with label chips; the
   fidelity ledger (F44) called that DIVERGED and this file now builds
   the picked geometry: annular SVG wedges, sector icons, outside
   labels, drag-highlight wedge.

   N8-B (edge fan): when the held point sits close enough to a screen
   edge that the full ring would leave the viewport, the ring reshapes
   into a FAN — the six wedges compressed into a ~210° arc facing the
   screen centre, labels riding the arc. It never opens off-screen.
   (Inland holds keep the clamped full ring, as before.)

   N8-C (marker ring): holding a USER PIN opens the same wedge ring
   with the marker's own actions — EDIT · DELETE · GO · SHARE ·
   VIEWSHED · MEASURE — and the centre names the marker kind. Wired by
   board-pins.js (it owns the pin store); the dial only carries the
   gesture and dispatches the chosen action back through the callback.

   the operator's finding 25 (2026-12-31): the dial REPLACES the Location
   Debrief on the hold gesture (board.js's long-press calls
   CIMapDial.openAt; the debrief remains on double-right-click). The
   gesture only reaches here on an EMPTY spot — board.js hit-tests the
   drawn indicator lines first, and DOM markers never reach the canvas
   listener at all.

   Actions ride the modules' real APIs, never parallel mechanisms:
     + MARKER        BoardPins.addAt
     TEAM            CIRail.open('team')
     ROUTE FROM HERE CINav.setStops([held point]) + openPanel('directions')
     MEASURE         BoardMeasure.setActive(true) + first point dropped
     9-LINE HERE     opens TEAM (Reports) — the coordinates ride the
                     'ci:dial-action' event for the Team lane to prefill
                     its MEDEVAC 9-line form; team.js exposes no prefill
                     API, so the dial does not fabricate a report.
     VIEWSHED        CIViewshed.openAt(held point) — the REAL computed
                     viewshed (board-viewshed.js, /api/terrain/viewshed
                     over the Mapterhorn DEM). Before the R-C lane this
                     sector was event-only; now it opens the plate.
   Every fired action ALSO dispatches window 'ci:dial-action'
   {action, lat, lon} so any surface can observe/react.

   Removable: delete this file + board-dial.css + the two loader lines
   in board.js (the long-press then falls back to the debrief). */
(function () {
  'use strict';

  var ICONS = {
    marker:   '<path d="M12 21s-6.5-5.6-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.4" r="2.3"/>',
    team:     '<path d="M12 3l1.7 4.6L18 9.2l-4.3 1.6L12 15.4l-1.7-4.6L6 9.2l4.3-1.6z"/><circle cx="12" cy="18.6" r="1.6"/>',
    route:    '<path d="M20 12H6M10 6l-6 6 6 6" fill="none" stroke-width="2.2"/>',
    nineline: '<path d="M5 7h14M5 12h14M5 17h14" fill="none" stroke-width="2.2"/>',
    viewshed: '<circle cx="12" cy="12" r="7.5" fill="none" stroke-width="1.9"/><circle cx="12" cy="12" r="3.4"/>',
    measure:  '<circle cx="12" cy="12" r="7.5" fill="none" stroke-width="1.9"/><circle cx="12" cy="12" r="1.8"/>',
    edit:     '<path d="M4 20l1.2-4.2L16.6 4.4a2.1 2.1 0 0 1 3 3L8.2 18.8z"/>',
    del:      '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke-width="2.4"/>',
    go:       '<path d="M4 12h14M13 6l6 6-6 6" fill="none" stroke-width="2.2"/>',
    share:    '<path d="M12 15V4M8 7l4-4 4 4" fill="none" stroke-width="2.1"/><path d="M5 13v7h14v-7" fill="none" stroke-width="2.1"/>',
  };
  var POINT_SECTORS = [
    { id: 'marker',   label: '+ MARKER',        icon: 'marker' },
    { id: 'team',     label: 'TEAM',            icon: 'team' },
    { id: 'route',    label: 'ROUTE FROM HERE', icon: 'route' },
    { id: 'nineline', label: '9-LINE HERE',     icon: 'nineline' },
    { id: 'viewshed', label: 'VIEWSHED',        icon: 'viewshed' },
    { id: 'measure',  label: 'MEASURE',         icon: 'measure' },
  ];
  var MARKER_SECTORS = [
    { id: 'edit',     label: 'EDIT',     icon: 'edit' },
    { id: 'delete',   label: 'DELETE',   icon: 'del' },
    { id: 'go',       label: 'GO',       icon: 'go' },
    { id: 'share',    label: 'SHARE',    icon: 'share' },
    { id: 'viewshed', label: 'VIEWSHED', icon: 'viewshed' },
    { id: 'measure',  label: 'MEASURE',  icon: 'measure' },
  ];
  var R_OUT = 118;      // wedge outer radius (px)
  var R_IN = 54;        // wedge inner radius (px) — centre disc r=50
  var SIZE = 356;       // container box (ring + outside labels)
  var HALF = SIZE / 2;
  var DEAD = 34;        // centre dead zone — release here cancels
  var GAP = 2.6;        // degrees of gap between wedges

  var el = null, svgEl = null, centerEl = null, wedgeEls = [], labelEls = [], iconEls = [];
  var open = false, held = null, activeIdx = -1, cx = 0, cy = 0;
  var sectors = POINT_SECTORS, centres = [], fan = false, onFire = null, mode = 'point';

  function polar(r, deg) {
    var a = deg * Math.PI / 180;
    return [HALF + r * Math.cos(a), HALF + r * Math.sin(a)];
  }
  function wedgePath(a0, a1) {
    var p1 = polar(R_OUT, a0), p2 = polar(R_OUT, a1), p3 = polar(R_IN, a1), p4 = polar(R_IN, a0);
    var large = (a1 - a0) > 180 ? 1 : 0;
    return 'M' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) +
      ' A' + R_OUT + ' ' + R_OUT + ' 0 ' + large + ' 1 ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1) +
      ' L' + p3[0].toFixed(1) + ' ' + p3[1].toFixed(1) +
      ' A' + R_IN + ' ' + R_IN + ' 0 ' + large + ' 0 ' + p4[0].toFixed(1) + ' ' + p4[1].toFixed(1) + ' Z';
  }

  function build() {
    el = document.createElement('div');
    el.className = 'ci-dial';
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'Map work at this point');
    svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('viewBox', '0 0 ' + SIZE + ' ' + SIZE);
    svgEl.setAttribute('class', 'ci-dial-svg');
    el.appendChild(svgEl);
    centerEl = document.createElement('div');
    centerEl.className = 'ci-dial-center';
    el.appendChild(centerEl);
    el.hidden = true;
    document.body.appendChild(el);
  }

  function paint() {
    // (Re)build wedge geometry for the current sector set + fan state.
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);
    wedgeEls = []; iconEls = [];
    labelEls.forEach(function (n) { n.remove(); }); labelEls = [];
    sectors.forEach(function (s, i) {
      var c = centres[i];
      var span = fan ? 35 : 60;
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', wedgePath(c - span / 2 + GAP, c + span / 2 - GAP));
      path.setAttribute('class', 'ci-dial-wedge' + (i === activeIdx ? ' on' : ''));
      path.dataset.idx = i;
      svgEl.appendChild(path);
      wedgeEls.push(path);
      var ip = polar((R_IN + R_OUT) / 2, c);
      var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', 'translate(' + (ip[0] - 11) + ' ' + (ip[1] - 11) + ') scale(0.9167)');
      g.setAttribute('class', 'ci-dial-icg' + (i === activeIdx ? ' on' : ''));
      var inner = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      inner.setAttribute('class', 'ci-dial-icstep');
      inner.setAttribute('fill', 'currentColor');
      inner.setAttribute('stroke', 'currentColor');
      inner.setAttribute('stroke-linecap', 'round');
      inner.setAttribute('stroke-linejoin', 'round');
      inner.innerHTML = ICONS[s.icon] || ICONS.measure;
      g.appendChild(inner);
      svgEl.appendChild(g);
      iconEls.push(inner);
      var lp = polar(R_OUT + 22, c);
      if (fan) {
        // N8-B: labels ride the fan but never leave the screen — clamp
        // the label anchor into the viewport (the container itself is
        // centred on the clamped ring centre, so convert back).
        var vx = cx - HALF + lp[0], vy = cy - HALF + lp[1];
        vx = Math.max(46, Math.min(window.innerWidth - 46, vx));
        vy = Math.max(12, Math.min(window.innerHeight - 12, vy));
        lp = [vx - (cx - HALF), vy - (cy - HALF)];
      }
      var lab = document.createElement('div');
      lab.className = 'ci-dial-label' + (i === activeIdx ? ' on' : '');
      lab.textContent = s.label;
      lab.style.left = lp[0] + 'px';
      lab.style.top = lp[1] + 'px';
      var cos = Math.cos(c * Math.PI / 180);
      lab.style.transform = 'translate(' + (cos > 0.35 ? '0' : cos < -0.35 ? '-100%' : '-50%') + ', -50%)';
      el.appendChild(lab);
      labelEls.push(lab);
    });
    // Highlight wedge steps OUT toward the pointer, as in the pick.
    if (activeIdx >= 0 && wedgeEls[activeIdx]) {
      var a = centres[activeIdx] * Math.PI / 180;
      var t = 'translate(' + (Math.cos(a) * 7) + 'px,' + (Math.sin(a) * 7) + 'px)';
      wedgeEls[activeIdx].style.transform = t;
      if (iconEls[activeIdx]) iconEls[activeIdx].style.transform = t;
    }
  }

  function setActive(idx) {
    if (idx === activeIdx) return;
    activeIdx = idx;
    paint();
  }

  function sectorAt(x, y) {
    var dx = x - cx, dy = y - cy;
    var d = Math.hypot(dx, dy);
    if (d < DEAD || d > R_OUT + 30) return -1;
    var deg = Math.atan2(dy, dx) * 180 / Math.PI;
    for (var i = 0; i < centres.length; i++) {
      var rel = ((deg - centres[i]) % 360 + 540) % 360 - 180;
      var halfSpan = (fan ? 35 : 60) / 2;
      if (Math.abs(rel) <= halfSpan) return i;
    }
    return -1;
  }

  function onMove(e) {
    if (!open) return;
    setActive(sectorAt(e.clientX, e.clientY));
  }
  function onUp(e) {
    if (!open) return;
    var idx = sectorAt(e.clientX, e.clientY);
    var h = held, cb = onFire, m = mode;
    close();
    if (idx >= 0 && h) fire(sectors[idx].id, h, m, cb);
  }
  function onKey(e) { if (open && e.key === 'Escape') close(); }
  /* No pointerdown dismissal: the dial opens DURING a hold (650 ms in),
     so the press that owns the gesture is already down when the ring
     appears — a pointerdown listener would see only second-finger
     presses, and the isolated test proved the naive version closed the
     ring before any drag could happen. Closers are: release (fire or
     centre-cancel), pointercancel, Esc. */

  function show(lngLat, px, opts) {
    opts = opts || {};
    if (!el) build();
    mode = opts.mode || 'point';
    sectors = mode === 'marker' ? MARKER_SECTORS : POINT_SECTORS;
    onFire = opts.onFire || null;
    held = { lat: lngLat.lat, lon: lngLat.lng, meta: opts.meta || null };
    // N8-B fan test: the full ring (incl. outside labels) needs HALF px
    // around the held point; if the point is too close to an edge, fan.
    fan = px.x < HALF || px.y < HALF || px.x > window.innerWidth - HALF || px.y > window.innerHeight - HALF;
    if (fan) {
      // Arc faces the viewport centre: wedges span 175° around the
      // direction from the held point toward screen centre.
      var dir = Math.atan2(window.innerHeight / 2 - px.y, window.innerWidth / 2 - px.x) * 180 / Math.PI;
      centres = sectors.map(function (_, i) { return dir - 87.5 + i * 35; });
      cx = Math.max(HALF - 60, Math.min(window.innerWidth - HALF + 60, px.x));
      cy = Math.max(HALF - 60, Math.min(window.innerHeight - HALF + 60, px.y));
    } else {
      centres = sectors.map(function (_, i) { return -90 + i * 60; });
      cx = px.x; cy = px.y;
    }
    el.style.left = (cx - HALF) + 'px';
    el.style.top = (cy - HALF) + 'px';
    el.style.width = el.style.height = SIZE + 'px';
    if (mode === 'marker' && opts.meta) {
      centerEl.innerHTML = '<b>' + String(opts.meta.kind || 'MARKER').replace(/[<>&]/g, '') + '</b><span>' +
        String(opts.meta.caption || '').replace(/[<>&]/g, '') + '</span>';
    } else {
      centerEl.innerHTML = '<b>POINT</b><span>' +
        Math.abs(held.lat).toFixed(4) + '° ' + (held.lat >= 0 ? 'N' : 'S') + ' · ' +
        Math.abs(held.lon).toFixed(4) + '° ' + (held.lon >= 0 ? 'E' : 'W') + '</span>';
    }
    el.hidden = false;
    open = true;
    activeIdx = -1;
    paint();
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', close, true);
    document.addEventListener('keydown', onKey, true);
    if (window.CIRail && CIRail.esc) CIRail.esc.push('ci-dial', close);
  }

  function openAt(lngLat, px) { show(lngLat, px, { mode: 'point' }); }
  function openMarker(lngLat, px, meta, cb) { show(lngLat, px, { mode: 'marker', meta: meta, onFire: cb }); }

  function close() {
    if (!open) return;
    open = false;
    if (el) el.hidden = true;
    held = null; onFire = null;
    activeIdx = -1;
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', close, true);
    document.removeEventListener('keydown', onKey, true);
    if (window.CIRail && CIRail.esc) CIRail.esc.clear('ci-dial');
  }

  function fire(action, h, m, cb) {
    try { window.dispatchEvent(new CustomEvent('ci:dial-action', { detail: { action: action, lat: h.lat, lon: h.lon, mode: m } })); } catch (e) {}
    if (window.CIWatch) { try { CIWatch.log('dial', { title: 'Dial — ' + action, lat: h.lat, lon: h.lon }); } catch (e) {} }
    if (m === 'marker') { if (cb) cb(action, h); return; }
    switch (action) {
      case 'marker':
        if (window.BoardPins && BoardPins.addAt) BoardPins.addAt([h.lon, h.lat], {});
        break;
      case 'team':
        if (window.CIRail) CIRail.open('team');
        break;
      case 'route':
        if (window.CINav) {
          CINav.setStops([{ name: 'Dropped point', lat: h.lat, lon: h.lon, source: 'dial' }]);
          CINav.openPanel('directions');
        }
        break;
      case 'nineline':
        if (window.CIRail) CIRail.open('team'); // Reports lives in TEAM; coords ride the event
        break;
      case 'viewshed':
        if (window.CIViewshed) CIViewshed.openAt(h.lat, h.lon);
        break;
      case 'measure':
        if (window.BoardMeasure) { BoardMeasure.setActive(true); BoardMeasure.add(h.lon, h.lat); }
        break;
    }
  }

  window.CIMapDial = {
    openAt: openAt,
    openMarker: openMarker,
    close: close,
    state: function () { return { open: open, held: held, mode: mode, fan: fan, active: activeIdx >= 0 ? sectors[activeIdx].id : null }; },
  };
})();
