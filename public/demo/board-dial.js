/* RADIAL DIAL — press-and-hold map-work menu (M1, 2026-12-31).
   NOCTVRN pick N8-A (locked 2026-12-30 ~11:58 PM): FULL RADIAL — hold a
   point on empty map, six sectors (+ MARKER · TEAM · ROUTE FROM HERE ·
   9-LINE HERE · VIEWSHED · MEASURE), drag to a sector, release to fire.
   The centre names the held thing (POINT, with its coordinates).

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
                     'ci:dial-action' event below for the Team lane to
                     prefill its MEDEVAC 9-line form; team.js exposes no
                     prefill API tonight, so the dial does not fabricate
                     a report on its own.
     VIEWSHED        event only — no client viewshed surface exists in
                     this build (the sightline engine is server-side,
                     route-exposure only). The sector is present per the
                     locked pick; the event is the contract.
   Every fired action ALSO dispatches window 'ci:dial-action'
   {action, lat, lon} so any surface can observe/react.

   Edge behaviour (pick N8-B's rule, simplified): the ring's centre is
   clamped so the full ring stays on screen — it never opens off-edge.
   (The pick's fan reshape near edges is not built; clamping only.)

   Removable: delete this file + board-dial.css + the two loader lines
   in board.js (the long-press then falls back to the debrief). */
(function () {
  'use strict';

  var SECTORS = [
    { id: 'marker',   label: '+ MARKER' },
    { id: 'team',     label: 'TEAM' },
    { id: 'route',    label: 'ROUTE FROM HERE' },
    { id: 'nineline', label: '9-LINE HERE' },
    { id: 'viewshed', label: 'VIEWSHED' },
    { id: 'measure',  label: 'MEASURE' },
  ];
  var R = 118;          // ring outer radius (px)
  var LABEL_R = 88;     // sector label distance from centre
  var DEAD = 30;        // centre dead zone — release here cancels

  var el = null, wedgeEl = null, centerEl = null, chipEls = [];
  var open = false, held = null, activeIdx = -1, cx = 0, cy = 0;

  function build() {
    el = document.createElement('div');
    el.className = 'ci-dial';
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'Map work at this point');
    var ring = document.createElement('div');
    ring.className = 'ci-dial-ring';
    wedgeEl = document.createElement('div');
    wedgeEl.className = 'ci-dial-wedge';
    ring.appendChild(wedgeEl);
    el.appendChild(ring);
    chipEls = SECTORS.map(function (s, i) {
      var a = (-90 + i * 60) * Math.PI / 180;
      var chip = document.createElement('div');
      chip.className = 'ci-dial-chip';
      chip.textContent = s.label;
      chip.style.left = (R + Math.cos(a) * LABEL_R) + 'px';
      chip.style.top = (R + Math.sin(a) * LABEL_R) + 'px';
      el.appendChild(chip);
      return chip;
    });
    centerEl = document.createElement('div');
    centerEl.className = 'ci-dial-center';
    el.appendChild(centerEl);
    el.hidden = true;
    document.body.appendChild(el);
  }

  function setActive(idx) {
    if (idx === activeIdx) return;
    activeIdx = idx;
    chipEls.forEach(function (c, i) { c.classList.toggle('on', i === idx); });
    if (wedgeEl) {
      wedgeEl.style.opacity = idx >= 0 ? '1' : '0';
      if (idx >= 0) wedgeEl.style.transform = 'rotate(' + (idx * 60) + 'deg)';
    }
  }

  function sectorAt(x, y) {
    var dx = x - cx, dy = y - cy;
    var d = Math.hypot(dx, dy);
    if (d < DEAD || d > R + 26) return -1;
    var deg = Math.atan2(dy, dx) * 180 / Math.PI;   // 0 = east, CCW-negative down-screen
    var rel = ((deg + 90) % 360 + 360) % 360;        // 0 = sector 0 centre (north)
    return Math.floor(((rel + 30) % 360) / 60) % 6;
  }

  function onMove(e) {
    if (!open) return;
    setActive(sectorAt(e.clientX, e.clientY));
  }
  function onUp(e) {
    if (!open) return;
    var idx = sectorAt(e.clientX, e.clientY);
    var h = held;
    close();
    if (idx >= 0 && h) fire(SECTORS[idx].id, h);
  }
  function onKey(e) { if (open && e.key === 'Escape') close(); }
  /* No pointerdown dismissal: the dial opens DURING a hold (650 ms in),
     so the press that owns the gesture is already down when the ring
     appears — a pointerdown listener would see only second-finger
     presses, and the isolated test proved the naive version closed the
     ring before any drag could happen. Closers are: release (fire or
     centre-cancel), pointercancel, Esc. */

  function openAt(lngLat, px) {
    if (!lngLat || !px) return;
    if (!el) build();
    held = { lat: lngLat.lat, lon: lngLat.lng };
    cx = Math.max(R + 6, Math.min(window.innerWidth - R - 6, px.x));
    cy = Math.max(R + 6, Math.min(window.innerHeight - R - 6, px.y));
    el.style.left = (cx - R) + 'px';
    el.style.top = (cy - R) + 'px';
    el.style.width = el.style.height = (R * 2) + 'px';
    centerEl.innerHTML = '<b>POINT</b><span>' +
      Math.abs(held.lat).toFixed(4) + '° ' + (held.lat >= 0 ? 'N' : 'S') + ' · ' +
      Math.abs(held.lon).toFixed(4) + '° ' + (held.lon >= 0 ? 'E' : 'W') + '</span>';
    el.hidden = false;
    open = true;
    setActive(-1);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', close, true);
    document.addEventListener('keydown', onKey, true);
    if (window.CIRail && CIRail.esc) CIRail.esc.push('ci-dial', close);
  }

  function close() {
    if (!open) return;
    open = false;
    if (el) el.hidden = true;
    held = null;
    setActive(-1);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', close, true);
    document.removeEventListener('keydown', onKey, true);
    if (window.CIRail && CIRail.esc) CIRail.esc.clear('ci-dial');
  }

  function fire(action, h) {
    try { window.dispatchEvent(new CustomEvent('ci:dial-action', { detail: { action: action, lat: h.lat, lon: h.lon } })); } catch (e) {}
    if (window.CIWatch) { try { CIWatch.log('dial', { title: 'Dial — ' + action, lat: h.lat, lon: h.lon }); } catch (e) {} }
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
        break; // contract only — see header
      case 'measure':
        if (window.BoardMeasure) { BoardMeasure.setActive(true); BoardMeasure.add(h.lon, h.lat); }
        break;
    }
  }

  window.CIMapDial = {
    openAt: openAt,
    close: close,
    state: function () { return { open: open, held: held, active: activeIdx >= 0 ? SECTORS[activeIdx].id : null }; },
  };
})();
