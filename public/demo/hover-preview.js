/* HOVER PREVIEWS — M2 (UI-3 MAP lane, 2026-12-31). Behaviour spec is
 * §5.3 of osiris-board-reorg-plan-2026-12-31.md, binding:
 *
 *   · Trigger: the pointer RESTS on an entity marker >= 250 ms while the
 *     map is settled — never during pan/zoom, never within 150 ms after
 *     a move ends. Previews never chase a moving map.
 *   · Content comes from data ALREADY on the client (P3: first paint
 *     <= 150 ms from the dwell completing; no network fetch may gate a
 *     preview). A class whose visual needs the network (camera frame)
 *     paints its cached frame area immediately with an honest loading
 *     state; the frame swaps in when it arrives.
 *   · Form: SPLIT card (pick 3) — image left, data right — one pattern
 *     across classes. One preview at a time, anchored to the marker,
 *     flipped at screen edges.
 *   · Escalation: click pins the preview into the existing card/popup
 *     (the marker's own click path) — hover is the trailer, the card
 *     stays the film.
 *   · Dismissal: pointer leave (300 ms grace across the gap), Esc, any
 *     map move, or another preview replacing it.
 *   · Touch: no hover exists — attach() ignores touch pointers, tap
 *     behaviour is the existing cards, unchanged.
 *
 * Classes: camera, aircraft, place (place/landmark/facility/stop),
 * event (feed event), ship. board.js registers previews through
 * CIHoverPreview.attach(el, spec); spec = { cls, title, badge, severity,
 * image, imageBadge, rows:[[k,v]..], richRows:[[k,v]..], rich:bool,
 * onPin:fn }. richRows render only in the ladder's preview-rich band
 * (M4) — below it the card carries the basic rows only.
 *
 * QA readback: window.__hoverPreview = { shown, lastFirstPaintMs,
 * lastCls, suppressed } — first paint is measured from the moment the
 * 250 ms dwell completes to the rAF after the card is in the DOM. */
(function () {
  'use strict';
  var DWELL_MS = 250, SETTLE_MS = 150, GRACE_MS = 300;
  var card = null, imgEl = null, bodyEl = null, titleEl = null, badgeEl = null;
  var pending = null;        // { el, spec, timer, enterAt }
  var current = null;        // { el, spec }
  var hideTimer = null;
  var mapRef = null, moving = false, lastMoveEnd = 0;
  var stats = { shown: 0, lastFirstPaintMs: null, lastCls: null, suppressed: 0 };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ensureCard() {
    if (card) return card;
    var link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = 'hover-preview.css';
    document.head.appendChild(link);
    card = document.createElement('div');
    card.id = 'ci-hover-preview';
    card.hidden = true;
    card.innerHTML =
      '<div class="hp-media"><img class="hp-img" alt="" hidden>' +
      '<div class="hp-media-state">NO CACHED FRAME</div>' +
      '<span class="hp-badge" hidden></span></div>' +
      '<div class="hp-data"><div class="hp-title"></div><div class="hp-rows"></div>' +
      '<div class="hp-pin">CLICK TO OPEN</div></div>';
    document.body.appendChild(card);
    imgEl = card.querySelector('.hp-img');
    bodyEl = card.querySelector('.hp-rows');
    titleEl = card.querySelector('.hp-title');
    badgeEl = card.querySelector('.hp-badge');
    card.addEventListener('pointerenter', function () { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } });
    card.addEventListener('pointerleave', scheduleHide);
    card.addEventListener('click', function () { if (current && current.spec.onPin) { var p = current.spec.onPin; hide(true); p(); } });
    return card;
  }
  function bindMap() {
    var m = window.__boardMap;
    if (!m || m === mapRef) return;
    mapRef = m;
    try {
      m.on('movestart', function () { moving = true; cancelPending(); hide(true); });
      m.on('moveend', function () { moving = false; lastMoveEnd = performance.now(); });
    } catch (e) { /* map without events: previews still dwell-gated */ }
  }
  function settled() {
    bindMap();
    return !moving && (performance.now() - lastMoveEnd >= SETTLE_MS);
  }
  function cancelPending() {
    if (pending) { clearTimeout(pending.timer); pending = null; }
  }
  function scheduleHide() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { hide(false); }, GRACE_MS);
  }
  function hide(immediate) {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    current = null;
    if (card) card.hidden = true;
  }
  function position(el) {
    var r = el.getBoundingClientRect();
    var W = window.innerWidth, H = window.innerHeight;
    var cw = card.offsetWidth || 302, ch = card.offsetHeight || 118;
    var x = r.left + r.width / 2 - cw / 2;
    var y = r.top - ch - 12;
    if (y < 8) y = r.bottom + 12;                       // flip below near the top
    if (x + cw > W - 8) x = W - cw - 8;                 // edge flips
    if (x < 8) x = 8;
    if (y + ch > H - 8) y = Math.max(8, H - ch - 8);
    card.style.left = x + 'px';
    card.style.top = y + 'px';
  }
  function rowsHtml(spec) {
    var rows = (spec.rows || []).slice();
    if (spec.rich && spec.richRows) rows = rows.concat(spec.richRows);
    var h = '';
    for (var i = 0; i < rows.length; i++) {
      h += '<div class="hp-row"><span class="hp-k">' + esc(rows[i][0]) + '</span>' +
        '<span class="hp-v">' + esc(rows[i][1]) + '</span></div>';
    }
    if (!spec.rich && spec.richRows && spec.richRows.length) {
      h += '<div class="hp-row hp-more"><span class="hp-v">ZOOM IN FOR FULL DETAIL</span></div>';
    }
    return h;
  }
  function show(el, spec, dwellDoneAt) {
    ensureCard();
    current = { el: el, spec: spec };
    titleEl.innerHTML = (spec.severity
      ? '<span class="hp-sev" style="background:' + esc(spec.severity) + '"></span>' : '') + esc(spec.title || '');
    bodyEl.innerHTML = rowsHtml(spec);
    var state = card.querySelector('.hp-media-state');
    if (spec.badge) { badgeEl.textContent = spec.badge; badgeEl.hidden = false; } else badgeEl.hidden = true;
    if (spec.image) {
      imgEl.hidden = false;
      state.textContent = 'LOADING LIVE FRAME…';
      state.hidden = false;
      imgEl.onload = function () { state.hidden = true; };
      imgEl.onerror = function () { imgEl.hidden = true; state.textContent = 'FRAME UNAVAILABLE — CACHED DATA SHOWN'; state.hidden = false; };
      if (imgEl.getAttribute('src') !== spec.image) imgEl.src = spec.image;
      else if (imgEl.complete && imgEl.naturalWidth) state.hidden = true;
    } else {
      imgEl.hidden = true; imgEl.removeAttribute('src');
      state.textContent = spec.mediaText || 'NO IMAGE';
      state.hidden = false;
    }
    card.hidden = false;
    position(el);
    requestAnimationFrame(function () {
      stats.shown++;
      stats.lastCls = spec.cls;
      stats.lastFirstPaintMs = Math.round((performance.now() - dwellDoneAt) * 10) / 10;
    });
  }
  function attach(el, spec) {
    if (!el || !spec) return;
    el.addEventListener('pointerenter', function (ev) {
      if (ev.pointerType && ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return; // touch: tap path unchanged
      cancelPending();
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      var enterAt = performance.now();
      var entry = { el: el, spec: spec, enterAt: enterAt, timer: null };
      entry.timer = setTimeout(function () {
        if (pending !== entry) return;
        if (!settled()) {           // map moved during the dwell: never chase it
          stats.suppressed++;
          pending = null;
          // re-check once the map has been settled for SETTLE_MS
          entry.timer = setTimeout(function () {
            if (pending !== entry) return;
            pending = null;
            if (settled()) show(el, spec, performance.now());
            else stats.suppressed++;
          }, SETTLE_MS + 60);
          pending = entry;
          return;
        }
        pending = null;
        show(el, spec, performance.now());
      }, DWELL_MS);
      pending = entry;
    });
    el.addEventListener('pointerleave', function () {
      if (pending && pending.el === el) cancelPending();
      if (current && current.el === el) scheduleHide();
    });
    el.addEventListener('pointerdown', function () { cancelPending(); });
  }
  /* showAt(clientX, clientY, spec) — for GeoJSON-layer entities that
     have no DOM marker to anchor to (the board's parent-layer feed
     events). Same card, same content law; the caller owns the dwell
     timing (it has the map's mousemove stream). */
  function showAt(x, y, spec) {
    ensureCard();
    current = { el: null, spec: spec };
    titleEl.innerHTML = (spec.severity
      ? '<span class="hp-sev" style="background:' + esc(spec.severity) + '"></span>' : '') + esc(spec.title || '');
    bodyEl.innerHTML = rowsHtml(spec);
    var state = card.querySelector('.hp-media-state');
    if (spec.badge) { badgeEl.textContent = spec.badge; badgeEl.hidden = false; } else badgeEl.hidden = true;
    imgEl.hidden = true; imgEl.removeAttribute('src');
    state.textContent = spec.mediaText || 'NO IMAGE';
    state.hidden = false;
    card.hidden = false;
    var W = window.innerWidth, H = window.innerHeight;
    var cw = card.offsetWidth || 302, ch = card.offsetHeight || 118;
    var px = Math.max(8, Math.min(x - cw / 2, W - cw - 8));
    var py = y - ch - 14;
    if (py < 8) py = y + 16;
    if (py + ch > H - 8) py = Math.max(8, H - ch - 8);
    card.style.left = px + 'px';
    card.style.top = py + 'px';
    stats.shown++;
    stats.lastCls = spec.cls;
    stats.lastFirstPaintMs = 0; // caller-timed path: dwell lives in the caller
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cancelPending(); hide(true); } });
  window.CIHoverPreview = { attach: attach, hide: hide, showAt: showAt, _stats: stats };
  window.__hoverPreview = stats;
})();
