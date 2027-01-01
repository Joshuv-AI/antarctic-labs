/* GRID CONVERTER PANE (2026-12-30) — Tools suite, Signals group,
 * Form C "The Bench" (the operator's pick; mocks
 * ux-exploration-2026-12-29/grid-c.png, spec + verified values in
 * grid-options-2026-12-30.md).
 *
 * Two point slots, each read on its own in ANY of the five systems
 * (decimal lat/lon, DMS, MGRS, Maidenhead, Plus Code — detection is
 * per-field and named on the field's chip), an A -> B card with
 * distance / initial bearing / back-bearing and a compass needle,
 * and a live table with both points in every system, COPY per cell.
 * Fully offline, BASE only: all arithmetic is window.CIGrid
 * (public/tools-grid-core.js, generated from src/tools/grid-core.js).
 *
 * This file is deliberately self-contained: the integration pass
 * mounts it from tools.js as
 *   grid: function (pane) { window.CIToolsGrid.pane(pane, { showOnMap: showOnMap, saveCase: saveCase }); }
 * When no host hooks are passed, SHOW ON MAP falls back to doing
 * the pin POST + board flight itself (it cannot close the tools
 * tile without the host's closer, so the fallback says so on the
 * button's status line rather than pretending). */
(function () {
  'use strict';
  var st = { aText: '', bText: '', a: null, b: null }; // last-good points persist across pane opens

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  var SYS_LABEL = { decimal: 'DECIMAL', dms: 'DMS', mgrs: 'MGRS', maidenhead: 'MAIDENHEAD', plus: 'PLUS CODE' };

  function fmtCellM(m) {
    if (m == null) return '';
    if (m >= 1000) return (m / 1000).toFixed(2).replace(/\.?0+$/, '') + ' KM';
    if (m >= 100) return Math.round(m) + ' M';
    if (m >= 10) return m.toFixed(1) + ' M';
    return m.toFixed(1) + ' M';
  }
  function cellNote(det) {
    // Grid systems resolve to a CELL, not the typed point: say which
    // cell, and that conversions run from its centre.
    if (!det || !det.cell) return '';
    if (det.system === 'mgrs') return 'Cell centre used — MGRS cell is ' + fmtCellM(det.cell.cellM) + ' across.';
    if (det.system === 'maidenhead') {
      return 'Cell centre used — Maidenhead cell here is about ' +
        fmtCellM(det.cell.lonSpan * window.CIGrid.metersPerDegLon(det.lat)) + ' × ' +
        fmtCellM(det.cell.latSpan * window.CIGrid.metersPerDegLat(det.lat)) + '.';
    }
    if (det.system === 'plus') {
      return 'Cell centre used — Plus Code cell here is about ' +
        fmtCellM(det.cell.lonSpan * window.CIGrid.metersPerDegLon(det.lat)) + ' × ' +
        fmtCellM(det.cell.latSpan * window.CIGrid.metersPerDegLat(det.lat)) + '.';
    }
    return '';
  }

  function pane(pane, host) {
    host = host || {};
    var core = window.CIGrid;
    if (!core) {
      pane.innerHTML = '<p class="tools-note">The converter core (tools-grid-core.js) did not load — conversions are unavailable rather than faked.</p>';
      return;
    }
    pane.innerHTML =
      '<p class="tools-note">Two points, every system, and the leg between them. Paste either point in <b>any</b> system — ' +
      'each field is read on its own. Built for the way radio work actually talks: a grid for the place, a bearing for the antenna. ' +
      'Conversions run <b>entirely on this device</b>.</p>' +
      '<div class="tzg-cols">' +
        '<div class="tzg-left">' +
          '<div class="tzg-cap">POINT A</div>' +
          '<div class="tzg-field"><input type="text" class="tzg-input" data-pt="a" placeholder="40.7128, -74.0060" spellcheck="false" autocomplete="off">' +
          '<span class="tzg-chip" data-chip="a" hidden></span></div>' +
          '<div class="tzg-status" data-status="a"></div>' +
          '<div class="tzg-cap tzg-cap-b">POINT B</div>' +
          '<div class="tzg-field"><input type="text" class="tzg-input" data-pt="b" placeholder="18T WL 83959 07350 · FN20xr91 · 87G7PX7V+4J7" spellcheck="false" autocomplete="off">' +
          '<span class="tzg-chip" data-chip="b" hidden></span></div>' +
          '<div class="tzg-status" data-status="b"></div>' +
          '<div class="tzg-abcard">' +
            '<div class="tzg-cap">A &rarr; B</div>' +
            '<div class="tzg-abstat"><span class="tzg-al">DISTANCE</span><span class="tzg-av" data-ab="dist">—</span><span class="tzg-au" data-ab="distu"></span></div>' +
            '<div class="tzg-abstat"><span class="tzg-al">BEARING</span><span class="tzg-av" data-ab="brg">—</span><span class="tzg-au">TRUE · INITIAL</span></div>' +
            '<div class="tzg-abstat"><span class="tzg-al">BACK-BRG</span><span class="tzg-av" data-ab="back">—</span><span class="tzg-au">TRUE · INITIAL</span></div>' +
            '<div class="tzg-abnote" data-ab="note">Add both points to get the leg between them.</div>' +
            '<svg class="tzg-compass" width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">' +
              '<circle cx="23" cy="23" r="20" fill="none" stroke="rgba(232,240,242,.25)" stroke-width="1.2"/>' +
              '<text x="23" y="12" text-anchor="middle" style="font:700 9.5px ui-monospace,Menlo,Consolas,monospace" fill="#5f7a94">N</text>' +
              '<g data-needle transform="rotate(0 23 23)"><polygon points="23,9 27.5,31 23,26.5 18.5,31" fill="#34e0c8"/></g>' +
              '<circle cx="23" cy="23" r="2.2" fill="#dbe7f3"/></svg>' +
          '</div>' +
          '<button type="button" class="tools-btn primary tzg-show" data-show="a">◎ SHOW A ON MAP</button>' +
          '<button type="button" class="tools-btn tzg-show" data-show="b">◎ SHOW B ON MAP</button>' +
          '<div class="tzg-status" data-status="map"></div>' +
        '</div>' +
        '<div class="tzg-right">' +
          '<div class="tzg-cap">BOTH POINTS · EVERY SYSTEM</div>' +
          '<div data-table></div>' +
          '<p class="tzg-foot" data-foot></p>' +
        '</div>' +
      '</div>';

    var inputs = { a: pane.querySelector('[data-pt="a"]'), b: pane.querySelector('[data-pt="b"]') };
    inputs.a.value = st.aText; inputs.b.value = st.bText;

    function readPoint(which) {
      var text = inputs[which].value;
      st[which + 'Text'] = text;
      var chip = pane.querySelector('[data-chip="' + which + '"]');
      var status = pane.querySelector('[data-status="' + which + '"]');
      if (!text.trim()) {
        st[which] = null;
        chip.hidden = true; status.textContent = ''; status.classList.remove('warn');
        return;
      }
      var det = core.detect(text);
      if (!det) {
        // Honest failure: name it, change nothing — the last good
        // point (if any) stays in the table.
        chip.hidden = true;
        status.textContent = 'Couldn’t read that as decimal, DMS, MGRS, Maidenhead or a Plus Code — nothing changed.';
        status.classList.add('warn');
        return;
      }
      st[which] = det;
      chip.hidden = false;
      chip.textContent = SYS_LABEL[det.system] || det.system.toUpperCase();
      status.textContent = cellNote(det);
      status.classList.remove('warn');
    }

    function copyBtn(value) {
      return '<button type="button" class="tools-btn tzg-mini" data-copy="' + esc(value || '') + '">COPY</button>';
    }
    function row(name, sub, va, vb) {
      return '<div class="tzg-grid tzg-row">' +
        '<div><div class="tzg-bs">' + name + '</div><div class="tzg-bn">' + sub + '</div></div>' +
        '<span class="tzg-bv">' + esc(va || '—') + '</span><span>' + (va ? copyBtn(va) : '') + '</span>' +
        '<span class="tzg-bv">' + esc(vb || '—') + '</span><span>' + (vb ? copyBtn(vb) : '') + '</span></div>';
    }
    function render() {
      var ca = st.a ? core.convert(st.a.lat, st.a.lon) : null;
      var cb = st.b ? core.convert(st.b.lat, st.b.lon) : null;
      var table = pane.querySelector('[data-table]');
      if (!ca && !cb) {
        table.innerHTML = '<div class="tzg-empty">Nothing converted yet — paste a point in any system and both columns fill live.</div>';
      } else {
        table.innerHTML =
          '<div class="tzg-grid tzg-head"><span>SYSTEM</span><span>A</span><span></span><span>B</span><span></span></div>' +
          row('DECIMAL', 'LAT, LON', ca && ca.decimal, cb && cb.decimal) +
          row('DMS', 'DEG MIN SEC', ca && ca.dmsCompact, cb && cb.dmsCompact) +
          row('MGRS', 'UTM GRID', ca && ca.mgrs, cb && cb.mgrs) +
          row('MAIDENHEAD', 'RADIO LOCATOR', ca && ca.maidenhead, cb && cb.maidenhead) +
          row('PLUS CODE', 'OPEN LOCATION', ca && ca.plus, cb && cb.plus);
      }
      // A -> B leg
      var dist = pane.querySelector('[data-ab="dist"]'), distu = pane.querySelector('[data-ab="distu"]'),
          brg = pane.querySelector('[data-ab="brg"]'), back = pane.querySelector('[data-ab="back"]'),
          note = pane.querySelector('[data-ab="note"]'), needle = pane.querySelector('[data-needle]');
      if (st.a && st.b) {
        var l = core.leg(st.a, st.b);
        dist.textContent = l.km.toFixed(1) + ' KM';
        distu.textContent = l.mi.toFixed(1) + ' MI · ' + l.nm.toFixed(1) + ' NM';
        brg.textContent = Math.round(l.bearing) + '°';
        back.textContent = Math.round(l.backBearing) + '°';
        needle.setAttribute('transform', 'rotate(' + l.bearing.toFixed(1) + ' 23 23)');
        note.textContent = l.km < 0.05 ? 'Same place, give or take the cell sizes.' : '';
      } else {
        dist.textContent = '—'; distu.textContent = '';
        brg.textContent = '—'; back.textContent = '—';
        needle.setAttribute('transform', 'rotate(0 23 23)');
        note.textContent = st.a || st.b ? 'Add the other point to get the leg between them.' : 'Add both points to get the leg between them.';
      }
      // Footnote: precision honesty, computed at the points shown.
      var foot = pane.querySelector('[data-foot]');
      var bits = ['Bearings are initial great-circle bearings, true north.'];
      var ref = ca || cb;
      if (ref) {
        bits.push('Maidenhead stays coarse at any zoom — its 8-char cell here is about ' +
          fmtCellM(ref.maidenheadCell.lonM) + ' × ' + fmtCellM(ref.maidenheadCell.latM) +
          '; the 11-char Plus Code cell is about ' + fmtCellM(ref.plusCell.lonM) + ' × ' + fmtCellM(ref.plusCell.latM) + '.');
        if ((ca && !ca.mgrs) || (cb && !cb.mgrs)) {
          bits.push('MGRS has no value for a point outside the UTM range (beyond 80° S / 84° N) — left blank, not approximated.');
        }
      }
      foot.textContent = bits.join(' ');
    }

    ['a', 'b'].forEach(function (which) {
      inputs[which].addEventListener('input', function () { readPoint(which); render(); });
      readPoint(which);
    });
    render();

    // Copy buttons are re-created on every render — clicks are
    // delegated from the table container, never bound per-button.
    pane.querySelector('[data-table]').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-copy]') : null;
      if (!btn) return;
      var v = btn.getAttribute('data-copy');
      if (navigator.clipboard) navigator.clipboard.writeText(v).catch(function () {});
      btn.textContent = 'COPIED ✓'; btn.classList.add('done');
      setTimeout(function () { btn.textContent = 'COPY'; btn.classList.remove('done'); }, 1400);
    });

    pane.querySelectorAll('[data-show]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var which = btn.getAttribute('data-show');
        var det = st[which];
        var status = pane.querySelector('[data-status="map"]');
        if (!det) { status.textContent = 'Point ' + which.toUpperCase() + ' is not set yet.'; status.classList.add('warn'); return; }
        var label = 'Grid ' + which.toUpperCase() + ' — ' + core.formatDecimal(det.lat, det.lon);
        if (typeof host.showOnMap === 'function') {
          host.showOnMap({ tool: 'grid', label: label, lat: det.lat, lon: det.lon, radiusM: 0 });
          return;
        }
        // Fallback hand-off (no host): same pin + flight the shipped
        // showOnMap performs, minus closing the tile — stated plainly.
        status.classList.remove('warn');
        status.textContent = 'Pin saved and board flown to it — close TOOLS to see it (the integrated mount closes the tile for you).';
        try {
          fetch('/api/pins', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ savePin: { name: label.slice(0, 90), lat: det.lat, lon: det.lon, icon: 'pin', color: '#34E0C8', note: 'Tools result' }, reason: 'tools show-on-map' }),
          }).catch(function () {}).then(function () {
            try { if (window.BoardPins && BoardPins.reload) BoardPins.reload(); } catch (e) {}
            var map = window.__boardMap;
            if (map && window.CrucixJump) {
              window.CrucixJump.gatedFlyTo(map, { center: [det.lon, det.lat], zoom: Math.max(map.getZoom(), 13) }).then(function () {}, function () {});
            }
          });
        } catch (e) {}
      });
    });
  }

  window.CIToolsGrid = { pane: pane };
})();
