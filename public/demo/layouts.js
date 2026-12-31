/* SHAREABLE LAYOUTS — client (2026-12-29, finalize package #2 item 5).
 * One file, both systems (detected from <html data-system>). The server
 * side (src/layouts.js + src/routes-layouts.js) owns the format, the
 * known-key registries, strict import validation, and the named-layout
 * store. This file owns: the LAYOUTS menu in each system's chrome, the
 * arrange controls, applying arrangements to the live DOM/state, and the
 * working-arrangement autosave (localStorage — the same client-persistence
 * pattern the Terminal watchlist already uses; named layouts are server
 * snapshots on top of it, never a replacement for the live state).
 *
 * TERMINAL: arrangement = {view, desk/right panel order + hidden} over the
 * existing fixed panel set (desk panels by id, right rail by data-lkey).
 * CI HOME: a layout is a preset of EXISTING state — layer toggles + the
 * advanced panel's hidden domains/sources/severities (via app.js's
 * window.CILayoutState hook) + the TODAY stack order (via panels-loader's
 * window.CIPanelOrder). Daughter boards have no arrangeable panel state
 * and are not covered — no fake parity. */
(function () {
  'use strict';

  var system = document.documentElement.getAttribute('data-system') ||
    (document.getElementById('term-views') ? 'terminal' : 'ci');
  var WORK_KEY = 'crucix.layouts.working.' + system;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function api(method, path, bodyObj) {
    return fetch(path, {
      method: method,
      headers: bodyObj ? { 'Content-Type': 'application/json' } : undefined,
      body: bodyObj ? JSON.stringify(bodyObj) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return j;
      });
    });
  }
  function lsGet() { try { var v = localStorage.getItem(WORK_KEY); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function lsSet(v) { try { if (v) localStorage.setItem(WORK_KEY, JSON.stringify(v)); else localStorage.removeItem(WORK_KEY); } catch (e) {} }

  /* ---------------- system adapters ---------------- */
  var adapter = system === 'terminal' ? makeTerminalAdapter() : makeCiAdapter();

  function makeTerminalAdapter() {
    var GROUPS = [
      { id: 'desk', label: 'DESK ROW', container: '#term-desk', panels: [
        { key: 'panel-scorecard', label: 'SCORECARD', sel: '#panel-scorecard' },
        { key: 'panel-backtest', label: 'BACKTEST', sel: '#panel-backtest' },
        { key: 'panel-yield', label: 'YIELD CURVE', sel: '#panel-yield' },
        { key: 'panel-indices', label: 'WORLD INDICES', sel: '#panel-indices' },
        { key: 'panel-cidesk', label: 'CI DESK', sel: '#panel-cidesk' },
      ] },
      { id: 'right', label: 'RIGHT RAIL', container: '#term-right', panels: [
        { key: 'options', label: 'OPTIONS', sel: '#term-right [data-lkey="options"]' },
        { key: 'news', label: 'MARKET NEWS', sel: '#term-right [data-lkey="news"]' },
        { key: 'paper', label: 'PAPER', sel: '#term-right [data-lkey="paper"]' },
      ] },
    ];
    function el(p) { return document.querySelector(p.sel); }
    function currentView() {
      var t = document.querySelector('#term-views .tv-tab.active');
      return t ? t.getAttribute('data-view') : 'markets';
    }
    function capture() {
      var state = { view: currentView(), groups: {} };
      GROUPS.forEach(function (g) {
        var container = document.querySelector(g.container);
        var order = [], hidden = [];
        if (container) {
          g.panels.slice().sort(function (a, b) {
            var ea = el(a), eb = el(b);
            if (!ea || !eb) return 0;
            return (ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_PRECEDING) ? 1 : -1;
          }).forEach(function (p) { order.push(p.key); });
          g.panels.forEach(function (p) { var e = el(p); if (e && e.hidden) hidden.push(p.key); });
        }
        state.groups[g.id] = { order: order, hidden: hidden };
      });
      return state;
    }
    function apply(state) {
      if (!state) return;
      var groups = state.groups || {};
      GROUPS.forEach(function (g) {
        var container = document.querySelector(g.container);
        var gs = groups[g.id];
        if (!container || !gs) return;
        (gs.order || []).forEach(function (key) {
          var p = g.panels.find(function (x) { return x.key === key; });
          var e = p && el(p);
          if (e) container.appendChild(e);
        });
        g.panels.forEach(function (p) {
          var e = el(p);
          if (e) e.hidden = (gs.hidden || []).indexOf(p.key) >= 0;
        });
      });
      if (state.view && state.view !== currentView() && window.TERM_SWITCH_VIEW) {
        try { window.TERM_SWITCH_VIEW(state.view); } catch (e) {}
      }
    }
    function defaults() {
      var state = { view: 'markets', groups: {} };
      GROUPS.forEach(function (g) { state.groups[g.id] = { order: g.panels.map(function (p) { return p.key; }), hidden: [] }; });
      return state;
    }
    /* arrange rows: label + up/down + visibility, applied live */
    function arrangeSectionsHtml() {
      return GROUPS.map(function (g) {
        var rows = currentOrder(g).map(function (p, i, arr) {
          var e = el(p);
          var hidden = e ? !!e.hidden : false;
          return '<div class="lx-arow" data-group="' + g.id + '" data-key="' + esc(p.key) + '">' +
            '<span class="lx-alabel">' + esc(p.label) + '</span>' +
            '<button type="button" class="lx-abtn" data-move="-1" ' + (i === 0 ? 'disabled' : '') + ' title="Move up">↑</button>' +
            '<button type="button" class="lx-abtn" data-move="1" ' + (i === arr.length - 1 ? 'disabled' : '') + ' title="Move down">↓</button>' +
            '<label class="lx-eye"><input type="checkbox" data-vis ' + (hidden ? '' : 'checked') + '> shown</label></div>';
        }).join('');
        return '<div class="lx-sec">ARRANGE — ' + esc(g.label) + '</div>' + rows;
      }).join('');
    }
    function currentOrder(g) {
      var st = capture();
      var ord = (st.groups[g.id] || {}).order || g.panels.map(function (p) { return p.key; });
      return ord.map(function (k) { return g.panels.find(function (p) { return p.key === k; }); }).filter(Boolean);
    }
    function bindArrange(root, rerender) {
      root.querySelectorAll('.lx-arow').forEach(function (row) {
        var g = GROUPS.find(function (x) { return x.id === row.getAttribute('data-group'); });
        var p = g.panels.find(function (x) { return x.key === row.getAttribute('data-key'); });
        var e = el(p);
        row.querySelectorAll('[data-move]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (!e || !e.parentNode) return;
            var dir = Number(btn.getAttribute('data-move'));
            var sib = dir < 0 ? e.previousElementSibling : e.nextElementSibling;
            if (!sib) return;
            if (dir < 0) e.parentNode.insertBefore(e, sib); else e.parentNode.insertBefore(sib, e);
            changed(); rerender();
          });
        });
        var vis = row.querySelector('[data-vis]');
        if (vis) vis.addEventListener('change', function () { if (e) { e.hidden = !vis.checked; changed(); } });
      });
    }
    return { capture: capture, apply: apply, defaults: defaults, arrangeSectionsHtml: arrangeSectionsHtml, bindArrange: bindArrange,
             arrangeNote: 'Panel order and visibility apply immediately and autosave as your working layout. Save a named layout to share or export it.' };
  }

  function makeCiAdapter() {
    var DEFAULT_LAYERS = { events: true, clusters: true, routes: true, aircraft: true, civilAircraft: false, posture: true, graticule: true };
    var FALLBACK_ORDER = ['risk-overview', 'instability', 'groups', 'regions', 'social', 'chokepoints', 'predictions', 'livenews', 'energy', 'wanted'];
    var titles = {};
    var titlesFetched = false;
    function defaultOrder() { return (window.CIPanelDefaultOrder || FALLBACK_ORDER).slice(); }
    function currentOrder() {
      var ord = (window.CIPanelOrder && window.CIPanelOrder.length) ? window.CIPanelOrder.slice() : defaultOrder();
      defaultOrder().forEach(function (id) { if (ord.indexOf(id) < 0) ord.push(id); });
      return ord;
    }
    function capture() {
      var base = { layersOn: {}, hiddenDomains: [], hiddenSources: [], hiddenSevs: [] };
      try { if (window.CILayoutState) base = window.CILayoutState.get(); } catch (e) {}
      return {
        layersOn: base.layersOn || {},
        hiddenDomains: base.hiddenDomains || [],
        hiddenSources: base.hiddenSources || [],
        hiddenSevs: base.hiddenSevs || [],
        todayOrder: currentOrder(),
      };
    }
    function apply(state) {
      if (!state) return;
      try {
        if (window.CILayoutState) window.CILayoutState.set({
          layersOn: state.layersOn || {},
          hiddenDomains: state.hiddenDomains || [],
          hiddenSources: state.hiddenSources || [],
          hiddenSevs: state.hiddenSevs || [],
        });
      } catch (e) { /* state assignments land before renders in the hook; a render throw must not lose the preset */ }
      if (Array.isArray(state.todayOrder) && state.todayOrder.length) window.CIPanelOrder = state.todayOrder.slice();
    }
    function defaults() {
      return { layersOn: Object.assign({}, DEFAULT_LAYERS), hiddenDomains: [], hiddenSources: [], hiddenSevs: [], todayOrder: defaultOrder() };
    }
    function arrangeSectionsHtml() {
      var rows = currentOrder().map(function (id, i, arr) {
        return '<div class="lx-arow" data-key="' + esc(id) + '">' +
          '<span class="lx-alabel">' + esc(titles[id] || id) + '</span>' +
          '<button type="button" class="lx-abtn" data-move="-1" ' + (i === 0 ? 'disabled' : '') + ' title="Move up">↑</button>' +
          '<button type="button" class="lx-abtn" data-move="1" ' + (i === arr.length - 1 ? 'disabled' : '') + ' title="Move down">↓</button></div>';
      }).join('');
      return '<div class="lx-sec">ARRANGE — TODAY PANEL ORDER</div>' + rows +
        '<div class="lx-hint">Applies the next time TODAY opens. Layer toggles live in LAYERS — a layout captures them as they are, plus the advanced panel\u2019s hidden domains / sources / severities.</div>';
    }
    function bindArrange(root, rerender) {
      root.querySelectorAll('.lx-arow').forEach(function (row) {
        row.querySelectorAll('[data-move]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var ord = currentOrder();
            var i = ord.indexOf(row.getAttribute('data-key'));
            var j = i + Number(btn.getAttribute('data-move'));
            if (i < 0 || j < 0 || j >= ord.length) return;
            var t = ord[i]; ord[i] = ord[j]; ord[j] = t;
            window.CIPanelOrder = ord;
            changed(); rerender();
          });
        });
      });
      // Panel titles for the arrange list — fetched ONCE per page (a
      // refetch per render would loop: render -> bind -> fetch -> render),
      // best effort; ids are the fallback label.
      if (!titlesFetched) {
        titlesFetched = true;
        fetch('/api/panels').then(function (r) { return r.json(); }).then(function (j) {
          (j.panels || []).forEach(function (p) { if (p && p.id) titles[p.id] = p.title || p.id; });
          if (menuOpen) rerender();
        }).catch(function () {});
      }
    }
    return { capture: capture, apply: apply, defaults: defaults, arrangeSectionsHtml: arrangeSectionsHtml, bindArrange: bindArrange,
             arrangeNote: 'A CI layout is a preset of layer state + TODAY order. It captures the LAYERS panel state as it is right now.' };
  }

  /* ---------------- menu ---------------- */
  /* Gate-prod fix (2026-12-31): the module used to bail entirely when
   * #layouts-btn was absent — true on board.html, where the sysmenu
   * Layouts action then had no target at all. Now: the button is used
   * when present (home / terminal, unchanged); when absent, rehome.js
   * creates one in the board's writer vault and this module still
   * builds the menu and exposes window.CILayouts {open, close, toggle}
   * as the direct door rail.js calls. */
  var btn = document.getElementById('layouts-btn');
  var menu = document.createElement('div');
  menu.id = 'lx-menu';
  menu.hidden = true;
  document.body.appendChild(menu);
  var menuOpen = false;
  var saved = [];
  var note = '', noteIsError = false;

  function changed() { lsSet(adapter.capture()); }
  function setNote(text, isError) { note = text || ''; noteIsError = !!isError; }

  function render() {
    var listHtml = saved.length ? saved.map(function (l) {
      return '<div class="lx-item" data-id="' + esc(l.id) + '">' +
        '<span class="lx-name" title="' + esc(l.name) + '">' + esc(l.name) + '</span>' +
        '<button type="button" class="lx-sbtn" data-act="load">LOAD</button>' +
        '<button type="button" class="lx-sbtn" data-act="export">EXPORT</button>' +
        '<button type="button" class="lx-sbtn" data-act="overwrite" title="Overwrite this layout with the current arrangement">UPDATE</button>' +
        '<button type="button" class="lx-sbtn lx-del" data-act="delete" title="Delete this layout">✕</button></div>';
    }).join('') : '<div class="lx-empty">No saved layouts yet. Arrange the panels, name it, save — then export it to share.</div>';

    menu.innerHTML =
      '<div class="lx-head"><span>LAYOUTS — ' + (system === 'terminal' ? 'TERMINAL' : 'CENTRAL INTELLIGENCE') + '</span>' +
      '<button type="button" class="lx-x" title="Close">✕</button></div>' +
      (note ? '<div class="lx-note' + (noteIsError ? ' lx-err' : '') + '">' + esc(note) + '</div>' : '') +
      '<div id="lx-arrange">' + adapter.arrangeSectionsHtml() + '</div>' +
      '<div class="lx-hint">' + esc(adapter.arrangeNote) + '</div>' +
      '<div class="lx-sec">SAVED LAYOUTS</div><div class="lx-list">' + listHtml + '</div>' +
      '<div class="lx-save"><input type="text" id="lx-name" placeholder="Layout name" maxlength="60">' +
      '<button type="button" class="lx-sbtn" id="lx-save-btn">SAVE CURRENT</button></div>' +
      '<div class="lx-foot">' +
      '<label class="lx-sbtn lx-import">IMPORT<input type="file" id="lx-file" accept=".json,application/json" hidden></label>' +
      '<button type="button" class="lx-sbtn" id="lx-reset">RESET TO DEFAULT</button></div>';

    menu.querySelector('.lx-x').addEventListener('click', close);
    adapter.bindArrange(menu, render);
    menu.querySelectorAll('.lx-item').forEach(function (item) {
      var id = item.getAttribute('data-id');
      var rec = saved.find(function (l) { return l.id === id; });
      item.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          var act = b.getAttribute('data-act');
          if (act === 'load' && rec) {
            adapter.apply(rec.state); changed();
            setNote('Loaded "' + rec.name + '".'); render();
          } else if (act === 'export') {
            exportLayout(id);
          } else if (act === 'delete') {
            api('DELETE', '/api/layouts/' + encodeURIComponent(id)).then(function () {
              setNote('Deleted "' + (rec ? rec.name : id) + '".'); refresh();
            }).catch(function (e) { setNote(e.message, true); render(); });
          } else if (act === 'overwrite' && rec) {
            if (!window.confirm('Overwrite "' + rec.name + '" with the current arrangement?')) return;
            api('PUT', '/api/layouts/' + encodeURIComponent(id), { state: adapter.capture() }).then(function (r) {
              setNote('Updated "' + r.layout.name + '"' + (r.dropped && r.dropped.length ? ' — dropped: ' + r.dropped.join(', ') : '') + '.'); refresh();
            }).catch(function (e) { setNote(e.message, true); render(); });
          }
        });
      });
    });
    menu.querySelector('#lx-save-btn').addEventListener('click', function () {
      var name = menu.querySelector('#lx-name').value.trim();
      if (!name) { setNote('Name the layout first.', true); render(); return; }
      api('POST', '/api/layouts', { name: name, system: system, state: adapter.capture() }).then(function (r) {
        setNote('Saved as "' + r.layout.name + '".'); refresh();
      }).catch(function (e) { setNote(e.message, true); render(); });
    });
    var file = menu.querySelector('#lx-file');
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      f.text().then(function (text) {
        var doc;
        try { doc = JSON.parse(text); } catch (e) { setNote('That file is not valid JSON — nothing was imported.', true); render(); return; }
        api('POST', '/api/layouts/import', { doc: doc }).then(function (r) {
          setNote(r.notice || ('Imported as "' + r.layout.name + '".')); refresh();
        }).catch(function (e) { setNote(e.message, true); render(); });
      }).catch(function () { setNote('Could not read that file — nothing was imported.', true); render(); });
    });
    menu.querySelector('#lx-reset').addEventListener('click', function () {
      adapter.apply(adapter.defaults()); lsSet(null);
      setNote('Back to the shipped default layout. Saved layouts are untouched.'); render();
    });
  }

  function exportLayout(id) {
    fetch('/api/layouts/' + encodeURIComponent(id) + '/export').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (blob) {
      var rec = saved.find(function (l) { return l.id === id; });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ((rec ? rec.name : 'layout').replace(/[^A-Za-z0-9._-]+/g, '_')) + '.crucix-layout.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }).catch(function (e) { setNote('Export failed: ' + e.message, true); render(); });
  }

  function refresh() {
    api('GET', '/api/layouts?system=' + system).then(function (j) {
      saved = j.layouts || []; render();
    }).catch(function (e) { setNote('Layouts store unreachable: ' + e.message, true); render(); });
  }

  var justOpened = false;   // see the document click closer below
  function open() {
    menuOpen = true; menu.hidden = false;
    /* Gate-prod fix (2026-12-31): when the open comes from the rail
     * sysmenu item (the board's only door), that same click keeps
     * bubbling to the document closer below and would instantly close
     * the menu it just opened — the target is neither the menu nor the
     * button. Swallow document clicks until this dispatch unwinds. */
    justOpened = true;
    setTimeout(function () { justOpened = false; }, 0);
    var r = btn ? btn.getBoundingClientRect() : null;
    if (r && (r.width || r.height)) {
      menu.style.top = (r.bottom + 6) + 'px';
      if (system === 'terminal') menu.style.left = Math.max(8, r.left - 120) + 'px';
      else menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    } else {
      /* No visible button to anchor to (the board's vault node is
         display:none): anchor under the rail's system corner instead. */
      menu.style.top = '64px'; menu.style.left = ''; menu.style.right = '12px';
    }
    if (btn) { btn.setAttribute('aria-pressed', 'true'); btn.classList.add('active'); }
    refresh();
  }
  function close() {
    menuOpen = false; menu.hidden = true;
    if (btn) { btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('active'); }
  }
  if (btn) btn.addEventListener('click', function () { menuOpen ? close() : open(); });
  window.CILayouts = { open: open, close: close, toggle: function () { menuOpen ? close() : open(); } };
  document.addEventListener('click', function (e) {
    if (!menuOpen || justOpened) return;
    /* A target no longer in the document was detached by the menu's own
     * re-render during this very click (LOAD/SAVE/DELETE rebuild the menu
     * DOM synchronously) — that click was inside the menu; never close. */
    if (!document.contains(e.target)) return;
    if (!menu.contains(e.target) && (!btn || (e.target !== btn && !btn.contains(e.target)))) close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menuOpen) close(); });

  /* Boot: restore the autosaved working arrangement (named layouts are
   * snapshots; the working state is what you left). */
  var working = lsGet();
  if (working) {
    var bootApply = function () { try { adapter.apply(working); } catch (e) {} };
    if (document.readyState === 'complete') bootApply();
    else window.addEventListener('load', bootApply);
    if (system === 'ci') setTimeout(bootApply, 1200); // globe/map init settles; apply is idempotent
  }
})();
