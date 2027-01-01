/* Wikipedia-style cross-links (the operator item 16, Dec 28) + entity store client.
   Text rendered on the parent surface — Intel feed titles, story detail,
   the BRIEF card, the location debrief, rail/TODAY panels — is scanned for
   names the system has marked on the map (places, bases, sites, airports,
   ports, landmarks, universities, wanted persons). Matches come from the
   server-side entity store (POST /api/entities/match — the index is far
   too large and precision-sensitive to ship whole). A match renders as an
   accent link; clicking flies the globe to the entity and opens its card,
   which carries the entity's reference history from the story store
   (bidirectional: text → map, map → text). Ambiguous names open a small
   chooser — never a silent wrong jump. A RETURN chip restores the view
   you came from.

   Precision discipline lives server-side (longest match, stoplist,
   geography preference); this client only decorates VISIBLE rendered
   text, in batches, and re-decorates after re-renders via observers. */
(function () {
  'use strict';

  var CONTAINER_SELECTORS = ['#feed-rows', '#rail-brief', '#debrief-body', '#today-panel', '#detail-panel'];
  var ALT_BY_TYPE = {
    place: null, /* uses radiusKm when present */
    base: 130000, site: 120000, airport: 160000, port: 160000,
    landmark: 90000, university: 90000, wanted: 1400000,
    camera: 120000, radio: 300000, tv: 900000, story: 900000,
  };
  var bootAt = Date.now();
  var matchByUid = new Map();
  var entityCache = new Map();
  var uidSeq = 0;
  var returnState = null;
  var inflight = false;
  var pendingSweep = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function viewer() {
    try { return (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null; } catch (e) { return null; }
  }

  /* ---------------- matching + decoration ---------------- */
  function geoFor(node) {
    try {
      var host = node.parentElement && node.parentElement.closest('[data-evid]');
      if (host && host.dataset.evid && typeof findEvent === 'function') {
        var ev = findEvent(host.dataset.evid);
        if (ev && ev.lat != null) return { lat: ev.lat, lon: ev.lon };
      }
    } catch (e) {}
    return null;
  }
  function collectNodes() {
    var out = [];
    CONTAINER_SELECTORS.forEach(function (sel) {
      var root = $(sel);
      if (!root) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          if (!n.nodeValue || n.nodeValue.trim().length < 6) return NodeFilter.FILTER_REJECT;
          var p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (p.closest('button, a, input, select, textarea, script, style, .xlink')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      var n;
      while ((n = walker.nextNode())) out.push(n);
    });
    return out;
  }
  function applySpans(node, spans) {
    /* apply from the end backwards so offsets stay valid */
    spans.slice().sort(function (a, b) { return b.start - a.start; }).forEach(function (sp) {
      try {
        var text = node.nodeValue;
        if (sp.start < 0 || sp.end > text.length || sp.end <= sp.start) return;
        var mid = node.splitText(sp.start);
        mid.splitText(sp.end - sp.start);
        var uid = 'xl' + (++uidSeq);
        matchByUid.set(uid, sp);
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'xlink';
        b.dataset.xid = uid;
        b.textContent = mid.nodeValue;
        b.title = 'On the map: ' + (sp.name || '') + (sp.type ? ' · ' + sp.type : '');
        mid.parentNode.replaceChild(b, mid);
      } catch (e) {}
    });
  }
  function sweep() {
    if (inflight) { pendingSweep = true; return; }
    var nodes = collectNodes();
    if (!nodes.length) return;
    var texts = nodes.map(function (n, i) {
      var g = geoFor(n);
      return { key: String(i), text: n.nodeValue, lat: g ? g.lat : undefined, lon: g ? g.lon : undefined };
    });
    inflight = true;
    fetch('/api/entities/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: texts }),
    }).then(function (r) { return r.json(); }).then(function (j) {
      var results = (j && j.results) || {};
      var total = 0;
      Object.keys(results).forEach(function (k) {
        var node = nodes[Number(k)];
        if (node && node.parentNode && results[k].length) { total += results[k].length; applySpans(node, results[k]); }
      });
      /* the server entity index builds lazily (~15 s cold): if the first
         sweeps found nothing at all, retry while the page is young so
         links land once the index is warm. */
      if (!total && Date.now() - bootAt < 90000) setTimeout(queueSweep, 6000);
    }).catch(function () {}).then(function () {
      inflight = false;
      if (pendingSweep) { pendingSweep = false; setTimeout(sweep, 350); }
    });
  }
  var sweepTimer = null;
  function queueSweep() {
    clearTimeout(sweepTimer);
    sweepTimer = setTimeout(sweep, 450);
  }
  function observe() {
    CONTAINER_SELECTORS.forEach(function (sel) {
      var root = $(sel);
      if (root && !root.dataset.xlObserved) {
        root.dataset.xlObserved = '1';
        new MutationObserver(queueSweep).observe(root, { childList: true, subtree: true });
      }
    });
  }

  /* ---------------- entity fetch + card ---------------- */
  function getEntity(id) {
    if (entityCache.has(id)) return Promise.resolve(entityCache.get(id));
    return fetch('/api/entities/' + encodeURIComponent(id)).then(function (r) { return r.json(); })
      .then(function (j) { var ent = (j && j.entity) || j; entityCache.set(id, ent); return ent; });
  }
  function readViewCenter() {
    /* the corner readout carries the current view center + zoom level —
       the only camera state readable from a sibling script (app.js keeps
       cesiumViewer in its closure; __crucixGlobeCam is the write path). */
    try {
      var t = ($('#view-coords') || {}).textContent || '';
      var m = /([\d.]+)°\s*([NS])\s+([\d.]+)°\s*([EW])\s*·\s*Z(\d+)/.exec(t);
      if (!m) return null;
      var altByZ = { 1: 9200000, 2: 4200000, 3: 1600000, 4: 700000, 5: 300000 };
      return {
        lat: Number(m[1]) * (m[2] === 'S' ? -1 : 1),
        lon: Number(m[3]) * (m[4] === 'W' ? -1 : 1),
        alt: altByZ[m[5]] || 900000,
      };
    } catch (e) { return null; }
  }
  function flyToEntity(ent) {
    if (!ent || ent.lat == null) return;
    var label = $('#top-region');
    if (!returnState) {
      var c = readViewCenter();
      if (c) returnState = { lat: c.lat, lon: c.lon, alt: c.alt, label: label ? label.textContent : '' };
    }
    if (label && ent.name) label.textContent = String(ent.name).toUpperCase().slice(0, 42);
    try {
      var alt = ALT_BY_TYPE[ent.type] || 420000;
      if (window.__crucixGlobeCam) window.__crucixGlobeCam(ent.lon, ent.lat, alt);
      else if (typeof flyToLL === 'function') flyToLL(ent.lat, ent.lon, 6);
    } catch (e) {}
  }
  function cardEl() {
    var c = $('#xlink-card');
    if (c) return c;
    c = document.createElement('aside');
    c.id = 'xlink-card';
    c.hidden = true;
    document.body.appendChild(c);
    return c;
  }
  function fmtWhen(t) {
    try {
      var d = new Date(t);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' +
        d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }
  function openCard(ent) {
    var c = cardEl();
    c.innerHTML =
      '<div class="xl-head"><span class="xl-type">' + esc(ent.type || 'entity') + '</span>' +
      '<button type="button" class="xl-close" aria-label="Close">×</button></div>' +
      '<div class="xl-name">' + esc(ent.name || '') + '</div>' +
      (ent.sub ? '<div class="xl-sub">' + esc(ent.sub) + '</div>' : '') +
      '<div class="xl-src">SOURCE ' + esc(ent.source || 'catalog') + '</div>' +
      '<div class="xl-refs"><div class="xl-refs-head">REFERENCES</div><div class="xl-refs-body">Loading…</div></div>' +
      (returnState ? '<button type="button" class="xl-return">← RETURN TO PREVIOUS VIEW</button>' : '');
    c.hidden = false;
    c.querySelector('.xl-close').addEventListener('click', function () { c.hidden = true; });
    var ret = c.querySelector('.xl-return');
    if (ret) ret.addEventListener('click', restoreView);
    fetch('/api/entities/' + encodeURIComponent(ent.id) + '/references')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var body = c.querySelector('.xl-refs-body');
        if (!body) return;
        if (!j || !j.count) {
          body.innerHTML = '<div class="xl-noref">Not referenced in the current story store.</div>';
          return;
        }
        body.innerHTML =
          '<div class="xl-refcount">Referenced in ' + j.count + ' stor' + (j.count === 1 ? 'y' : 'ies') +
          (j.latest ? ' · latest ' + esc(fmtWhen(j.latest)) : '') + '</div>' +
          (j.refs || []).map(function (r2) {
            return '<button type="button" class="xl-ref" data-story="' + esc(r2.storyId || '') +
              '" data-lat="' + (r2.lat == null ? '' : r2.lat) + '" data-lon="' + (r2.lon == null ? '' : r2.lon) +
              '"><span class="xl-ref-t">' + esc(r2.title || '') + '</span><span class="xl-ref-w">' +
              esc(fmtWhen(r2.time)) + '</span></button>';
          }).join('');
        body.querySelectorAll('.xl-ref').forEach(function (b) {
          b.addEventListener('click', function () { openStory(b.dataset, c); });
        });
      })
      .catch(function () {
        var body = c.querySelector('.xl-refs-body');
        if (body) body.innerHTML = '<div class="xl-noref">Reference lookup unavailable.</div>';
      });
  }
  function openStory(ds, card) {
    var done = false;
    try {
      /* the story's own feed row carries app.js's detail opener — click it */
      if (ds.story) {
        var rowEl = document.querySelector('.feed-row[data-evid="' + ds.story + '"]');
        if (rowEl) { rowEl.click(); done = true; }
      }
    } catch (e) {}
    if (!done && ds.lat) {
      flyToEntity({ name: 'Story location', lat: Number(ds.lat), lon: Number(ds.lon), type: 'story' });
      var note = document.createElement('div');
      note.className = 'xl-noref';
      note.textContent = 'Archive story — flown to its location (not in the live snapshot).';
      var refs = card.querySelector('.xl-refs');
      if (refs) refs.appendChild(note);
    }
  }
  function restoreView() {
    if (!returnState) return;
    try {
      if (window.__crucixGlobeCam) window.__crucixGlobeCam(returnState.lon, returnState.lat, returnState.alt);
      var label = $('#top-region');
      if (label) label.textContent = returnState.label || 'GLOBAL';
    } catch (e) {}
    returnState = null;
    var c = $('#xlink-card');
    if (c) c.hidden = true;
  }

  /* ---------------- chooser (ambiguous names) ---------------- */
  function closeChooser() {
    var p = $('#xlink-chooser');
    if (p) p.remove();
  }
  function openChooser(sp, anchorEl) {
    closeChooser();
    var ids = (sp.candidates || []).slice(0, 4);
    if (!ids.length) return;
    var pop = document.createElement('div');
    pop.id = 'xlink-chooser';
    pop.innerHTML = '<div class="xl-cho-head">WHICH ' + esc((sp.name || '').toUpperCase()) + '?</div><div class="xl-cho-body">Loading…</div>';
    document.body.appendChild(pop);
    var r = anchorEl.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 300, Math.max(8, r.left)) + 'px';
    pop.style.top = Math.min(window.innerHeight - 240, r.bottom + 6) + 'px';
    Promise.all(ids.map(getEntity)).then(function (ents) {
      pop.querySelector('.xl-cho-body').innerHTML = ents.filter(Boolean).map(function (e) {
        return '<button type="button" class="xl-cho-row" data-eid="' + esc(e.id) + '"><span class="xl-cho-name">' +
          esc(e.name) + '</span><span class="xl-cho-sub">' + esc(e.type || '') + (e.sub ? ' · ' + esc(e.sub) : '') + '</span></button>';
      }).join('') || '<div class="xl-noref">No candidates.</div>';
      pop.querySelectorAll('.xl-cho-row').forEach(function (b) {
        b.addEventListener('click', function () {
          getEntity(b.dataset.eid).then(function (e) {
            closeChooser();
            if (e) { flyToEntity(e); openCard(e); }
          });
        });
      });
    });
  }

  /* ---------------- click routing ---------------- */
  document.addEventListener('click', function (e) {
    var xl = e.target.closest && e.target.closest('.xlink');
    if (!xl) { if (!e.target.closest || !e.target.closest('#xlink-chooser')) closeChooser(); return; }
    e.preventDefault();
    e.stopPropagation();
    var sp = matchByUid.get(xl.dataset.xid);
    if (!sp) return;
    if (sp.ambiguous) { openChooser(sp, xl); return; }
    getEntity(sp.entityId).then(function (ent) {
      if (ent && ent.lat != null) { flyToEntity(ent); openCard(ent); }
    });
  }, true);

  /* ---------------- boot ---------------- */
  function boot() {
    observe();
    queueSweep();
    /* late-appearing containers (debrief aside is created on demand) */
    setInterval(observe, 3000);
    /* board → globe jump support: ?focus=lat,lon flies after boot */
    try {
      var m = /[?&]focus=(-?[\d.]+),(-?[\d.]+)/.exec(location.search);
      if (m) {
        setTimeout(function () {
          flyToEntity({ name: 'Focus', lat: Number(m[1]), lon: Number(m[2]), type: 'place' });
        }, 7000);
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
