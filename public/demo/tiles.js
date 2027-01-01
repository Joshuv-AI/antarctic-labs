/* TILES + THEMED SELECTS (Lane T, 2026-12-29 — demo feedback Notes 5, 6,
 * 13, 16, 17). One file, every app page.
 *
 * TILE SYSTEM: the floating CI panels (board: layers / local feed /
 * density; home: intel feed / data column) become real tiles —
 * drag by the chrome bar, SNAP to the nearest corner stack on release
 * (Apple-style; never parked mid-map), resize from the center-facing
 * edges, minimize to the chrome bar and restore. A tile dropped on a
 * full corner bumps the farthest resident to the next corner —
 * predictably, never overlapping. The board's layers panel is first
 * RELOCATED out of the MapLibre control container into this body-level
 * tile layer (Note 6: inside the map it shared a stacking world with
 * the markers; out here, z-806 above a z-0 map, no map content can
 * ever paint over a tile again).
 *
 * Persistence: working arrangement autosaves to localStorage (the same
 * client pattern Lane J's layouts use) and is exposed as
 * window.CITiles.capture()/apply()/reset() — the seam a future Lane J
 * named-layout version can bind to, mirroring CILayoutState. Named
 * layouts themselves stay Lane J's, untouched.
 *
 * THEMED SELECTS: every native <select> is mirrored by a themed
 * button+popup (options always legible on the dark theme). The native
 * element stays in the DOM, hidden — value, options and change events
 * keep working for every existing caller.
 */
(function () {
  'use strict';

  /* ============================ TILES ============================ */
  var path = location.pathname;
  var PAGE = /board\.html$/.test(path) || /\/board$/.test(path) ? 'board'
    : (path === '/' || /index\.html$/.test(path)) ? 'home' : 'other';
  var LS_KEY = 'crucix.tiles.v1.' + PAGE;
  var GAP = 10, CHROME_H = 24;
  var INSETS = PAGE === 'board' ? { top: 76, left: 12, right: 12, bottom: 12 }
    : { top: 0, left: 10, right: 10, bottom: 12 }; // home top computed per-layout (19vh rule)
  var CORNERS = ['TL', 'TR', 'BR', 'BL'];
  var NEXT = { TL: 'TR', TR: 'BR', BR: 'BL', BL: 'TL' };

  var tiles = {};   // id -> T
  var stacks = { TL: [], TR: [], BL: [], BR: [] };  // visual top->bottom
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { saved = null; }

  function save() {
    try {
      var s = { v: 1, stacks: {}, tiles: {} };
      CORNERS.forEach(function (c) { s.stacks[c] = stacks[c].slice(); });
      Object.keys(tiles).forEach(function (id) {
        var t = tiles[id];
        s.tiles[id] = { a: t.anchor, w: t.w, h: t.h, m: t.min ? 1 : 0 };
      });
      localStorage.setItem(LS_KEY, JSON.stringify(s));
    } catch (e) {}
  }
  function insets() {
    if (PAGE === 'home') {
      return { top: Math.max(112, Math.round(window.innerHeight * 0.19), headerClearTop()), left: 10, right: 10, bottom: bottomInset() };
    }
    if (PAGE === 'board') {
      return { top: Math.max(76, headerClearTop()), left: 12, right: 12, bottom: bottomInset() };
    }
    return INSETS;
  }
  /* Header clearance (the operator, 2026-12-29): the header owns its strip
   * outright — top-anchored tiles start below the header's FULL
   * rendered height plus a clean gap. The old fixed 76px board inset
   * was a guess: any header growth (taller controls, a wrapped row, a
   * bundled build carrying a taller bar) slid the layers tile's top
   * under the bar. Measure the real header at layout time; 76px
   * remains only as a floor/fallback. */
  var HEADER_GAP = 12;
  function headerClearTop() {
    var hb = document.getElementById('topbar');
    if (!hb) return 0;
    var r = hb.getBoundingClientRect();
    if (!r || r.height <= 0) return 0;
    return Math.ceil(r.bottom) + HEADER_GAP;
  }
  /* Bottom obstacle clearance (queue item 22, 2026-12-29): the board's
   * passive legend strip (#map-legend, board page only) owns a strip at
   * the bottom center the way the header owns the top — bottom-anchored
   * tiles end above the strip's FULL rendered height plus the same
   * clean gap, measured live at layout time exactly like
   * headerClearTop. Pages without the element (home/globe) measure 0
   * and keep the original 12px inset. */
  var LEGEND_GAP = 12;
  function legendClearBottom() {
    var lg = document.getElementById('map-legend');
    if (!lg) return 0;
    var r = lg.getBoundingClientRect();
    if (!r || r.height <= 0) return 0;
    return Math.ceil(window.innerHeight - r.top) + LEGEND_GAP;
  }
  /* Top-right obstacle clearance (Lane T flag, 2026-12-30): the board's
   * NAVIGATE button (#nav-open, public/nav.css — fixed at right:12px,
   * top:86px, just under the header) owns its rect the way the header
   * owns the top and the legend owns the bottom. The top-right tile
   * stack used to start at the header inset alone, sliding the top
   * tile's content under the button. Measure the button live (it is
   * only rendered on the board page, and only while the nav panel is
   * closed — [hidden] measures 0) and start the RIGHT side's top stack
   * below its full rendered height plus the same clean gap. The left
   * side is untouched; pages without the button measure 0. */
  function navOpenClearTop() {
    var b = document.getElementById('nav-open');
    if (!b || b.hidden) return 0;
    var r = b.getBoundingClientRect();
    if (!r || r.height <= 0 || r.width <= 0) return 0;
    return Math.ceil(r.bottom) + HEADER_GAP;
  }
  function bottomInset() { return Math.max(12, legendClearBottom()); }
  function cornerOf(id) {
    for (var i = 0; i < CORNERS.length; i++) if (stacks[CORNERS[i]].indexOf(id) >= 0) return CORNERS[i];
    return null;
  }
  function removeFromStacks(id) {
    CORNERS.forEach(function (c) {
      var i = stacks[c].indexOf(id);
      if (i >= 0) stacks[c].splice(i, 1);
    });
  }

  var ghost = null; // drop placeholder element
  function ensureGhost() {
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.className = 'tile-ghost';
      ghost.hidden = true;
      document.body.appendChild(ghost);
    }
    return ghost;
  }

  function tileHeight(t) { return t.shell.offsetHeight; }
  function tileWidth(t) { return t.shell.offsetWidth; }

  var drag = null; // {t, corner, index} while dragging
  function sideIds(side, withGhost) {
    var ids = [];
    CORNERS.forEach(function (c) {
      if (c[1] !== side) return;
      stacks[c].forEach(function (id) { ids.push(id); });
      if (withGhost && drag && drag.corner === c) ids.push('__ghost__');
    });
    return ids;
  }
  function heightOf(id) {
    return id === '__ghost__' ? drag.t.shell.offsetHeight : tileHeight(tiles[id]);
  }
  var FLOOR_H = 204; // a tile never renders shorter than this to make room
  function layout(anim) {
    var ins = insets(), vw = window.innerWidth, vh = window.innerHeight;
    var avail = vh - ins.top - ins.bottom;
    /* The right side's top starts below the NAVIGATE button when it is
     * rendered (navOpenClearTop) — per-side avail follows from it. */
    var topR = Math.max(ins.top, navOpenClearTop());
    var availR = vh - topR - ins.bottom;
    function availFor(side) { return side === 'R' ? availR : avail; }
    /* Height caps, per SIDE: an elastic panel may never push its side
     * (both corners together) off-screen — it scrolls internally.
     * Two passes so two elastic tiles on one side converge. */
    for (var pass = 0; pass < 2; pass++) {
      ['L', 'R'].forEach(function (side) {
        var ids = sideIds(side, !!drag);
        var total = 0;
        ids.forEach(function (id) { total += heightOf(id); });
        total += GAP * Math.max(0, ids.length - 1);
        ids.forEach(function (id) {
          if (id === '__ghost__' || (drag && drag.t.id === id)) return;
          var t = tiles[id];
          if (t.w == null && t.h == null && !t.min) {
            var cap = Math.min(t.natMaxH, Math.max(180, availFor(side) - (total - tileHeight(t)) - CHROME_H));
            t.body.style.maxHeight = cap + 'px';
          } else { t.body.style.maxHeight = ''; }
        });
      });
    }
    /* Fit guarantee: whatever the user did (oversized resize, tiny
     * window, displacement onto a full side), a side's rendered total
     * NEVER exceeds the available height — the largest tile yields
     * height (visually clamped; its stored size is untouched and comes
     * back when space frees up). No overlap, nothing off-screen, ever. */
    var effH = {};
    if (!drag) {
      Object.keys(tiles).forEach(function (id) {
        var t = tiles[id];
        if (t._clamped) { t.shell.style.height = t.h != null ? t.h + 'px' : ''; t._clamped = false; }
        effH[id] = tileHeight(t);
      });
      ['L', 'R'].forEach(function (side) {
        var ids = sideIds(side, false);
        var total = 0;
        ids.forEach(function (id) { total += effH[id]; });
        total += GAP * Math.max(0, ids.length - 1);
        var sideAvail = availFor(side);
        var guard = 0;
        while (total > sideAvail && guard++ < 12) {
          var big = null;
          ids.forEach(function (id) {
            if (effH[id] > FLOOR_H && (big === null || effH[id] > effH[big])) big = id;
          });
          if (big === null) break;
          var red = Math.min(total - sideAvail, effH[big] - FLOOR_H);
          effH[big] -= red; total -= red;
        }
        ids.forEach(function (id) {
          var t = tiles[id];
          if (effH[id] < tileHeight(t)) {
            t.shell.style.height = effH[id] + 'px';
            t._clamped = true;
          }
        });
      });
    }
    function hOf(id) {
      if (id === '__ghost__') return drag.t.shell.offsetHeight;
      return (!drag && effH[id] != null) ? effH[id] : tileHeight(tiles[id]);
    }
    // positioning
    CORNERS.forEach(function (c) {
      var ids = stacks[c].slice();
      if (drag && drag.corner === c) ids.splice(drag.index, 0, '__ghost__');
      var heights = ids.map(hOf);
      var total = heights.reduce(function (a, b) { return a + b; }, 0) + GAP * Math.max(0, ids.length - 1);
      var y = (c[0] === 'T') ? (c === 'TR' ? topR : ins.top) : (vh - ins.bottom - total);
      ids.forEach(function (id, i) {
        var w = id === '__ghost__' ? drag.t.shell.offsetWidth : tileWidth(tiles[id]);
        var x = (c[1] === 'L') ? ins.left : (vw - ins.right - w);
        if (id === '__ghost__') {
          var g = ensureGhost();
          g.hidden = false;
          g.style.left = x + 'px'; g.style.top = y + 'px';
          g.style.width = w + 'px'; g.style.height = heights[i] + 'px';
        } else if (!drag || drag.t.id !== id) {
          var t = tiles[id];
          t.shell.classList.remove('tile-a-tl', 'tile-a-tr', 'tile-a-bl', 'tile-a-br');
          t.shell.classList.add('tile-a-' + c.toLowerCase());
          t.shell.classList.toggle('tile-anim', !!anim);
          t.shell.classList.remove('tile-free');
          /* Center-obstacle push-aside (Tools workspace, Form A,
           * 2026-12-30): a surface that owns the board's center (the
           * Tools big tile) registers a rect provider on
           * window.__ciTileObstacle; tiles that would land under it
           * slide to its near edge on their anchor side, and a tile
           * that cannot fit in the rim is marked .tile-obscured
           * (hidden by tools.css) instead of half-sticking-out.
           * No provider (every other surface) -> layout is exactly
           * as before. */
          var obscured = false;
          try {
            var ob = (typeof window.__ciTileObstacle === 'function') ? window.__ciTileObstacle() : null;
            if (ob && x < ob.right && x + w > ob.left && y < ob.bottom && y + heights[i] > ob.top) {
              x = (c[1] === 'L') ? Math.round(ob.left - 10 - w) : Math.round(ob.right + 10);
              if (x < 4 || x + w > vw - 4) obscured = true;
            }
          } catch (e) { /* obstacle is best-effort */ }
          t.shell.classList.toggle('tile-obscured', obscured);
          t.shell.style.left = x + 'px';
          t.shell.style.top = y + 'px';
          t.shell.setAttribute('data-anchor', c);
        }
        y += heights[i] + GAP;
      });
    });
    if (!drag && ghost) ghost.hidden = true;
  }

  function adopt(el, id, title, defCorner) {
    if (!el || tiles[id]) return;
    var shell = document.createElement('div');
    shell.className = 'tile-shell';
    shell.id = 'tile-' + id;
    var chrome = document.createElement('div');
    chrome.className = 'tile-chrome';
    chrome.innerHTML = '<span class="tile-dots" aria-hidden="true">⠿⠿</span>' +
      '<button type="button" class="tile-minbtn" title="Minimize / restore" aria-label="Minimize or restore panel">–</button>' +
      '<span class="tile-title">' + title + '</span>';
    el.parentNode.insertBefore(shell, el);
    shell.appendChild(chrome);
    shell.appendChild(el);
    el.classList.add('tile-body');
    ['gx', 'gy', 'gc'].forEach(function (g) {
      var d = document.createElement('div');
      d.className = 'tile-grip ' + g;
      d.setAttribute('data-grip', g);
      shell.appendChild(d);
    });
    var cs = getComputedStyle(el);
    var natMaxH = parseFloat(cs.maxHeight);
    var t = {
      id: id, shell: shell, body: el, chrome: chrome,
      anchor: defCorner, w: null, h: null, min: false,
      natMaxH: isNaN(natMaxH) ? Infinity : natMaxH,
    };
    tiles[id] = t;
    // saved arrangement wins over the default placement
    var sv = saved && saved.tiles && saved.tiles[id];
    if (sv) {
      t.w = sv.w; t.h = sv.h; t.min = !!sv.m;
      if (t.w != null || t.h != null) {
        shell.classList.add('t-sized');
        if (t.w != null) shell.style.width = t.w + 'px';
        if (t.h != null) shell.style.height = t.h + 'px';
      }
      if (t.min) shell.classList.add('tile-min');
      var placed = false;
      if (saved.stacks) {
        CORNERS.forEach(function (c) {
          var idx = (saved.stacks[c] || []).indexOf(id);
          if (idx >= 0) {
            stacks[c].splice(Math.min(idx, stacks[c].length), 0, id);
            t.anchor = c; placed = true;
          }
        });
      }
      if (!placed) { stacks[defCorner].push(id); }
    } else {
      stacks[defCorner].push(id);
    }
    chrome.querySelector('.tile-minbtn').addEventListener('click', function (e) {
      e.stopPropagation();
      t.min = !t.min;
      shell.classList.toggle('tile-min', t.min);
      this.textContent = t.min ? '▢' : '–';
      layout(true); save();
    });
    chrome.addEventListener('dblclick', function (e) {
      if (e.target.closest('.tile-minbtn')) return;
      t.min = !t.min;
      shell.classList.toggle('tile-min', t.min);
      chrome.querySelector('.tile-minbtn').textContent = t.min ? '▢' : '–';
      layout(true); save();
    });
    chrome.addEventListener('pointerdown', function (e) { startDrag(e, t); });
    shell.querySelectorAll('.tile-grip').forEach(function (g) {
      g.addEventListener('pointerdown', function (e) { startResize(e, t, g.getAttribute('data-grip')); });
    });
    // Panel content renders async (rows arrive after adoption) — when a
    // body changes height, reflow the stacks so nothing drifts apart.
    if (window.ResizeObserver) {
      var lastH = shell.offsetHeight, roT = null;
      new ResizeObserver(function () {
        clearTimeout(roT);
        roT = setTimeout(function () {
          var h = shell.offsetHeight;
          if (Math.abs(h - lastH) > 2 && !drag) { lastH = h; layout(false); }
        }, 180);
      }).observe(el);
    }
    layout(false);
  }

  function startDrag(e, t) {
    if (e.target.closest('.tile-minbtn') || e.button > 0) return;
    e.preventDefault();
    var shell = t.shell, rect = shell.getBoundingClientRect();
    var sx = e.clientX, sy = e.clientY, ox = rect.left, oy = rect.top, moved = false;
    var fromCorner = cornerOf(t.id), fromIndex = stacks[fromCorner].indexOf(t.id);
    drag = { t: t, corner: fromCorner, index: fromIndex };
    function onMove(ev) {
      var dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      if (!moved) {
        moved = true;
        shell.classList.add('tile-drag', 'tile-free');
        shell.classList.remove('tile-anim');
        shell.style.width = rect.width + 'px';
        document.body.classList.add('tile-busy');
        removeFromStacks(t.id);
      }
      var nx = Math.max(-rect.width + 60, Math.min(window.innerWidth - 60, ox + dx));
      var ny = Math.max(0, Math.min(window.innerHeight - 30, oy + dy));
      shell.style.left = nx + 'px'; shell.style.top = ny + 'px';
      // target corner = pointer quadrant; index = visual slot by pointer Y
      var c = (ev.clientY < window.innerHeight / 2 ? 'T' : 'B') + (ev.clientX < window.innerWidth / 2 ? 'L' : 'R');
      var members = stacks[c].map(function (id) { return tiles[id]; });
      var idx = members.length;
      for (var i = 0; i < members.length; i++) {
        var r = members[i].shell.getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) { idx = i; break; }
      }
      if (drag.corner !== c || drag.index !== idx) { drag.corner = c; drag.index = idx; layout(false); }
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('tile-busy');
      if (moved) {
        var target = drag.corner;
        stacks[target].splice(drag.index, 0, t.id);
        t.anchor = target;
        /* Displacement (Note 17's bump): if the target side cannot hold
         * its tiles at natural size, the target corner's farthest
         * resident is bumped to the corner the dragged tile just
         * vacated — a clean exchange of space. Never an overlap,
         * never a crush. */
        var insD = insets(), availNow = window.innerHeight - insD.top - insD.bottom;
        var side = target[1], nat = 0, nSide = 0;
        CORNERS.forEach(function (c) {
          if (c[1] !== side) return;
          stacks[c].forEach(function (id) {
            var x = tiles[id]; nSide++;
            nat += x.min ? CHROME_H : (x.h != null ? x.h : Math.min(x.body.scrollHeight || 0, x.natMaxH) + CHROME_H);
          });
        });
        nat += GAP * Math.max(0, nSide - 1);
        if (nat > availNow && fromCorner !== target) {
          var residents = stacks[target].filter(function (id) { return id !== t.id; });
          if (residents.length) {
            var victimId = (target[0] === 'T') ? residents[residents.length - 1] : residents[0];
            removeFromStacks(victimId);
            if (fromCorner[0] === 'T') stacks[fromCorner].push(victimId); else stacks[fromCorner].unshift(victimId);
            tiles[victimId].anchor = fromCorner;
          }
        }
        shell.classList.remove('tile-drag', 'tile-free');
        if (t.w == null) shell.style.width = '';
        drag = null;
        layout(true); save();
      } else { drag = null; }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResize(e, t, grip) {
    if (e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    var shell = t.shell, rect = shell.getBoundingClientRect();
    var sx = e.clientX, sy = e.clientY, sw = rect.width, sh = rect.height;
    var L = t.anchor[1] === 'L', T = t.anchor[0] === 'T';
    shell.classList.add('tile-free'); shell.classList.remove('tile-anim');
    function onMove(ev) {
      var dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (grip === 'gx' || grip === 'gc') {
        t.w = Math.max(200, Math.min(window.innerWidth - 24, sw + (L ? dx : -dx)));
        shell.style.width = t.w + 'px';
      }
      if (grip === 'gy' || grip === 'gc') {
        t.h = Math.max(96, Math.min(window.innerHeight - 24, sh + (T ? dy : -dy)));
        shell.style.height = t.h + 'px';
      }
      shell.classList.add('t-sized');
      layout(false);
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      shell.classList.remove('tile-free');
      layout(true); save();
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { layout(false); }, 120);
  });
  /* A header that changes height on its own (late webfont swap, wrapped
   * controls) re-runs layout so tiles can never creep under it. */
  if (window.ResizeObserver) {
    var hbWatch = document.getElementById('topbar');
    if (hbWatch) {
      var hbH = hbWatch.offsetHeight, hbTimer = null;
      new ResizeObserver(function () {
        clearTimeout(hbTimer);
        hbTimer = setTimeout(function () {
          var nh = hbWatch.offsetHeight;
          if (Math.abs(nh - hbH) > 1) { hbH = nh; layout(false); }
        }, 120);
      }).observe(hbWatch);
    }
    /* Same self-defense at the bottom: if the legend strip grows (a
     * wrap on a narrow viewport, a late font swap), layout re-runs so
     * bottom tiles can never creep under it. */
    var lgWatch = document.getElementById('map-legend');
    if (lgWatch) {
      var lgH = lgWatch.offsetHeight, lgTimer = null;
      new ResizeObserver(function () {
        clearTimeout(lgTimer);
        lgTimer = setTimeout(function () {
          var nh = lgWatch.offsetHeight;
          if (Math.abs(nh - lgH) > 1) { lgH = nh; layout(false); }
        }, 120);
      }).observe(lgWatch);
    }
  }

  window.CITiles = {
    version: 1,
    /* Re-run layout (used by center-obstacle surfaces like the Tools
     * workspace when they open/close). */
    relayout: function () { layout(true); },
    capture: function () {
      try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { return null; }
    },
    apply: function (state) {
      if (!state) return;
      try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
      saved = state;
      Object.keys(tiles).forEach(function (id) {
        var t = tiles[id], sv = state.tiles && state.tiles[id];
        removeFromStacks(id);
        if (sv) {
          t.w = sv.w; t.h = sv.h; t.min = !!sv.m;
          t.shell.classList.toggle('t-sized', t.w != null || t.h != null);
          t.shell.style.width = t.w != null ? t.w + 'px' : '';
          t.shell.style.height = t.h != null ? t.h + 'px' : '';
          t.shell.classList.toggle('tile-min', t.min);
        }
      });
      CORNERS.forEach(function (c) {
        (state.stacks && state.stacks[c] || []).forEach(function (id) {
          if (tiles[id] && cornerOf(id) == null) { stacks[c].push(id); tiles[id].anchor = c; }
        });
      });
      Object.keys(tiles).forEach(function (id) {
        if (cornerOf(id) == null) stacks[tiles[id].anchor].push(id);
      });
      layout(true);
    },
    reset: function () {
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
      saved = null;
      Object.keys(tiles).forEach(function (id) {
        var t = tiles[id];
        t.w = null; t.h = null; t.min = false;
        t.shell.classList.remove('t-sized', 'tile-min');
        t.shell.style.width = ''; t.shell.style.height = '';
        t.body.style.maxHeight = '';
      });
      layout(true);
    },
  };

  /* ---- adoption ---- */
  /* UI-2 REHOME (2026-12-31, WIRING-MAP §7 / ruling C2): the tile system
   * is RETIRED from the home/board/country default surfaces IN CODE —
   * no surface on those pages is adopted, so no .tile-shell is ever
   * built there and the resident columns stay plain DOM for the rail
   * slots (rehome.js) to carry. The engine itself stays alive for the
   * Tools workspace (tools.js calls CITiles.relayout(), guarded) and
   * for any future workspace-internal adoption. Saved tile layouts for
   * the retired pages map to nothing on the new surfaces: the stored
   * keys are dropped on sight so stale state can never be applied or
   * crash a later read — capture() then honestly returns null. */
  var RETIRED_PAGE = (PAGE === 'board' || PAGE === 'home');
  if (RETIRED_PAGE) { try { localStorage.removeItem(LS_KEY); saved = null; } catch (e) {} }
  function adoptStatic() {
    if (RETIRED_PAGE) return;
    if (PAGE === 'board') {
      adopt(document.getElementById('feed-col'), 'board-feed', 'LOCAL FEED', 'BL');
      /* Right side = TWO floating tiles, not the retired BOARD DATA
       * monolith (fidelity audit A6/A7/A8, 2026-12-29): MEDIA IN VIEW
       * over REGION AT RISK in the TR stack. The 'board-density' tile
       * is gone with #density-col; saved arrangements referencing it
       * are ignored by adopt()/apply() as unknown ids. */
      adopt(document.getElementById('media-col'), 'board-media', 'MEDIA IN VIEW', 'TR');
      adopt(document.getElementById('risk-col'), 'board-risk', 'REGION AT RISK', 'TR');
    adopt(document.getElementById('ground-col'), 'board-ground', 'GROUND CHANGE', 'TR');
    adopt(document.getElementById('ground-watch-col'), 'board-ground-watch', 'WATCHLIST', 'TR');
    adopt(document.getElementById('ground-sim-col'), 'board-ground-sim', 'GROUND LIKE THIS', 'TR');
    } else if (PAGE === 'home') {
      adopt(document.getElementById('feed-col'), 'home-feed', 'INTEL FEED', 'TL');
      adopt(document.getElementById('data-col'), 'home-data', 'DATA', 'TR');
    }
  }
  function adoptLayers() {
    if (RETIRED_PAGE) return; /* UI-2: board layers panel stays a plain panel for the LAYERS rail slot */
    var el = document.querySelector('.map-layers');
    if (!el || tiles['board-layers']) return;
    // RELOCATE out of the MapLibre control container (Note 6 fix): the
    // panel leaves the map's stacking world for the body-level tile
    // layer. board.js holds only an element reference — innerHTML
    // renders and listeners are unaffected by the move.
    if (el.parentNode !== document.body) document.body.appendChild(el);
    adopt(el, 'board-layers', 'LAYERS', 'TL');
  }
  adoptStatic();
  if (PAGE === 'board') {
    adoptLayers();
    var mo = new MutationObserver(function () { adoptLayers(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 60000);
  }
  window.addEventListener('load', function () { layout(false); });

  /* ====================== THEMED SELECTS ========================= */
  var pop = null, popSel = null, popItems = [], popActive = -1;

  function closePop() {
    if (pop) { pop.hidden = true; }
    popSel = null; popItems = []; popActive = -1;
  }
  function ensurePop() {
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'tsel-pop';
      pop.hidden = true;
      document.body.appendChild(pop);
      pop.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    }
    return pop;
  }
  function syncBtn(sel) {
    var btn = sel._tselBtn;
    if (!btn) return;
    btn.hidden = !!sel.hidden; /* a select hidden after enhancement takes its mirror down with it */
    var opt = sel.options[sel.selectedIndex];
    btn.querySelector('.tsel-label').textContent = opt ? opt.textContent : '';
    btn.disabled = !!sel.disabled;
    btn.title = opt ? opt.textContent : '';
  }
  function buildItems(sel) {
    var items = [];
    function walk(node, group) {
      for (var i = 0; i < node.children.length; i++) {
        var ch = node.children[i];
        if (ch.tagName === 'OPTGROUP') {
          items.push({ group: ch.label || '' });
          walk(ch, ch);
        } else if (ch.tagName === 'OPTION') {
          items.push({ opt: ch });
        }
      }
    }
    walk(sel, null);
    return items;
  }
  function openPop(sel) {
    var btn = sel._tselBtn;
    if (!btn || sel.disabled) return;
    if (popSel === sel && pop && !pop.hidden) { closePop(); return; }
    closePop();
    var p = ensurePop();
    popSel = sel;
    popItems = buildItems(sel);
    p.innerHTML = '';
    popActive = -1;
    popItems.forEach(function (it, i) {
      if (it.group != null) {
        var g = document.createElement('div');
        g.className = 'tsel-group';
        g.textContent = it.group;
        p.appendChild(g);
        return;
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tsel-opt' + (it.opt.selected ? ' tsel-sel' : '');
      b.textContent = it.opt.textContent;
      if (it.opt.disabled) b.disabled = true;
      if (it.opt.selected) popActive = i;
      b.addEventListener('click', function () { choose(it.opt); });
      b.addEventListener('pointerenter', function () { setActive(i); });
      p.appendChild(b);
      it.el = b;
    });
    p.hidden = false;
    var r = btn.getBoundingClientRect();
    p.style.minWidth = Math.max(140, r.width) + 'px';
    var ph = p.offsetHeight, pw = p.offsetWidth;
    var x = Math.max(8, Math.min(r.left, window.innerWidth - pw - 8));
    var y = r.bottom + 4;
    if (y + ph > window.innerHeight - 8 && r.top - ph - 4 > 0) y = r.top - ph - 4;
    p.style.left = x + 'px'; p.style.top = y + 'px';
    var selItem = popItems[popActive];
    if (selItem && selItem.el) selItem.el.scrollIntoView({ block: 'nearest' });
    if (selItem && selItem.el) selItem.el.classList.add('tsel-active');
  }
  function setActive(i) {
    if (popActive >= 0 && popItems[popActive] && popItems[popActive].el) {
      popItems[popActive].el.classList.remove('tsel-active');
    }
    popActive = i;
    var it = popItems[i];
    if (it && it.el) { it.el.classList.add('tsel-active'); it.el.scrollIntoView({ block: 'nearest' }); }
  }
  function stepActive(dir) {
    var n = popItems.length, i = popActive;
    for (var k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (popItems[i].opt && !popItems[i].opt.disabled) { setActive(i); return; }
    }
  }
  function choose(opt) {
    var sel = popSel;
    closePop();
    if (!sel || !opt) return;
    sel.value = opt.value;
    syncBtn(sel);
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    if (sel._tselBtn) sel._tselBtn.focus();
  }
  function enhanceSelect(sel) {
    if (sel._tselBtn || sel.hasAttribute('multiple') || (sel.size && sel.size > 1)) return;
    if (sel.hasAttribute('data-no-theme')) return;
    /* A hidden select is an internal driver, not a control — never mirror
       it. (This is what leaked the board page's hidden #board-switch into
       the top bar as a visible "the home board" dropdown next to REGIONS:
       the native select was hidden, its themed mirror was not.) */
    if (sel.hidden) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tsel-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.innerHTML = '<span class="tsel-label"></span><span class="tsel-caret" aria-hidden="true">▾</span>';
    // mirror the native control's typography so dense forms keep their rhythm
    try {
      var cs = getComputedStyle(sel);
      btn.style.fontFamily = cs.fontFamily;
      btn.style.fontSize = cs.fontSize;
      btn.style.letterSpacing = cs.letterSpacing;
      if (sel.offsetWidth > 30) btn.style.minWidth = Math.min(sel.offsetWidth, 320) + 'px';
    } catch (e) {}
    sel.parentNode.insertBefore(btn, sel.nextSibling);
    sel.classList.add('tsel-native');
    sel.setAttribute('data-tsel', '1');
    sel._tselBtn = btn;
    syncBtn(sel);
    btn.addEventListener('click', function () { openPop(sel); });
    btn.addEventListener('pointerenter', function () { syncBtn(sel); });
    btn.addEventListener('focus', function () { syncBtn(sel); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); openPop(sel);
        if (e.key === 'ArrowDown') stepActive(1);
        if (e.key === 'ArrowUp') stepActive(-1);
      }
    });
    new MutationObserver(function () { syncBtn(sel); })
      .observe(sel, { childList: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
  }
  function scanSelects() {
    document.querySelectorAll('select:not([data-tsel])').forEach(enhanceSelect);
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.tagName === 'SELECT') syncBtn(e.target);
  }, true);
  document.addEventListener('pointerdown', function (e) {
    if (popSel && pop && !pop.hidden && !pop.contains(e.target) && e.target !== popSel._tselBtn && !popSel._tselBtn.contains(e.target)) closePop();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!popSel || !pop || pop.hidden) return;
    if (e.key === 'Escape') { closePop(); if (popSel && popSel._tselBtn) popSel._tselBtn.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); stepActive(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); stepActive(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      var it = popItems[popActive];
      if (it && it.opt) choose(it.opt);
    } else if (e.key === 'Tab') { closePop(); }
  });
  window.addEventListener('resize', closePop);
  document.addEventListener('scroll', function (e) {
    if (popSel && pop && !pop.hidden && e.target !== pop) closePop();
  }, true);
  window.CISelects = { refreshAll: scanSelects, close: closePop };
  scanSelects();
  var selTimer = null;
  new MutationObserver(function () {
    clearTimeout(selTimer);
    selTimer = setTimeout(scanSelects, 150);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
