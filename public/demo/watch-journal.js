/* SESSION WATCH JOURNAL — client (Debrief C, 2026-12-30).
   Auto-collects the watch: timestamped events from the surfaces the
   operator actually touches (board/region opened, feed viewed, camera
   checked, route planned, pin dropped, markup saved, mesh reports).
   Surfaces emit through CIWatch.log(...) — one guarded line each — and
   this module owns everything else: the per-session watch id, a local
   mirror (localStorage, so the timeline survives a dead server), and
   batched persistence to the server store (POST /api/watch/events),
   which is the durable per-watch log the Debrief C panel reads back.
   Include/exclude + compose + location state also persist server-side
   (POST /api/watch/<id>/state) via CIWatch.setState.
   The journal collects only what surfaces report — it invents nothing:
   a quiet watch produces a short timeline, and that is the truth of it. */
(function () {
  'use strict';
  var LS_KEY = 'ci-watch-journal-v1';
  var SS_KEY = 'ci-watch-id-v1';

  function nowId() {
    return 'w-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  var watchId = null;
  try { watchId = sessionStorage.getItem(SS_KEY); } catch (e) { /* private mode */ }
  if (!watchId) {
    watchId = nowId();
    try { sessionStorage.setItem(SS_KEY, watchId); } catch (e) { /* journal still works in-memory */ }
  }

  var watch = { id: watchId, boardId: '', label: '', startedAt: Date.now(), events: [], compose: '', location: '' };
  var pending = [];        // events not yet acknowledged by the server
  var listeners = [];
  var coalesce = {};       // kind -> {at, event} for noisy kinds (markup saves)
  var flushTimer = null;

  function persistLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ watch: watch, pending: pending })); } catch (e) { /* quota — server copy is the durable one */ }
  }
  function restoreLocal() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var j = JSON.parse(raw);
      if (j && j.watch && j.watch.id === watchId) {
        watch = j.watch;
        pending = Array.isArray(j.pending) ? j.pending : [];
      }
    } catch (e) { /* corrupt mirror — start clean */ }
  }
  restoreLocal();

  function emit() {
    persistLocal();
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](watch); } catch (e) { /* a broken panel must not break the journal */ } }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(function () { flushTimer = null; flush(); }, 2500);
  }

  function flush() {
    if (!pending.length) return Promise.resolve(false);
    var batch = pending.slice();
    var meta = { id: watch.id, boardId: watch.boardId, label: watch.label, startedAt: watch.startedAt };
    return fetch('/api/watch/events', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watch: meta, events: batch }),
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      pending = pending.filter(function (e) { return batch.indexOf(e) === -1; });
      persistLocal();
      return true;
    }).catch(function () { return false; /* server down — events stay queued + mirrored locally */ });
  }

  /* log(kind, {title, source, note, lat, lon, coalesceMs}) — the one call
     every surface makes. Returns the event (or the coalesced one). */
  function log(kind, data) {
    data = data || {};
    if (!data.title) return null;
    var t = Date.now();
    if (data.coalesceMs) {
      var c = coalesce[kind];
      /* Only coalesce into an event the server has not taken yet — once
         flushed, the server record is fixed (it dedupes by id), so a
         later burst becomes its own entry rather than a silent rewrite. */
      if (c && t - c.at < data.coalesceMs && pending.indexOf(c.event) !== -1) {
        c.event.title = data.title;
        c.event.ts = t;
        if (data.note) c.event.note = data.note;
        emit(); scheduleFlush();
        return c.event;
      }
    }
    var ev = {
      id: 'e-' + t.toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      ts: t,
      kind: kind || 'note',
      title: String(data.title).slice(0, 300),
      source: String(data.source || '').slice(0, 120),
      note: String(data.note || '').slice(0, 120),
      lat: (typeof data.lat === 'number' && isFinite(data.lat)) ? data.lat : null,
      lon: (typeof data.lon === 'number' && isFinite(data.lon)) ? data.lon : null,
      geometry: (data.geometry && data.geometry.type === 'LineString') ? data.geometry : null,
      included: true,
    };
    if (data.coalesceMs) coalesce[kind] = { at: t, event: ev };
    watch.events.push(ev);
    pending.push(ev);
    emit(); scheduleFlush();
    return ev;
  }

  function setBoard(boardId, label) {
    if (boardId) watch.boardId = String(boardId);
    if (label) watch.label = String(label);
    emit();
  }

  /* Include/exclude + compose + location. Applied locally at once (the
     panel never waits on the network) and persisted to the server store. */
  function setState(patch) {
    if (!patch) return;
    if (typeof patch.compose === 'string') watch.compose = patch.compose;
    if (typeof patch.location === 'string') watch.location = patch.location;
    if (patch.included) {
      for (var i = 0; i < watch.events.length; i++) {
        var ev = watch.events[i];
        if (Object.prototype.hasOwnProperty.call(patch.included, ev.id)) ev.included = !!patch.included[ev.id];
      }
    }
    emit();
    fetch('/api/watch/' + encodeURIComponent(watch.id) + '/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(function () { /* offline — local state stands; next open re-syncs what it can */ });
  }

  /* Pull the server's copy (it holds include/compose state from before a
     reload). Server wins for compose/location/included on ids it knows;
     local-only events (never flushed) are kept and re-posted. */
  function syncFromServer() {
    return fetch('/api/watch/' + encodeURIComponent(watch.id)).then(function (r) {
      if (!r.ok) return false;
      return r.json();
    }).then(function (j) {
      if (!j || !j.watch) return false;
      var sw = j.watch;
      var localById = {};
      watch.events.forEach(function (e) { localById[e.id] = e; });
      var merged = [];
      (sw.events || []).forEach(function (se) {
        merged.push(se);
        delete localById[se.id];
      });
      Object.keys(localById).forEach(function (id) { merged.push(localById[id]); pending.push(localById[id]); });
      merged.sort(function (a, b) { return a.ts - b.ts; });
      watch.events = merged;
      if (sw.compose) watch.compose = sw.compose;
      if (sw.location) watch.location = sw.location;
      if (sw.boardId && !watch.boardId) watch.boardId = sw.boardId;
      if (sw.label && !watch.label) watch.label = sw.label;
      emit(); scheduleFlush();
      return true;
    }).catch(function () { return false; });
  }

  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', function () { flush(); });

  window.CIWatch = {
    id: watchId,
    log: log,
    setBoard: setBoard,
    setState: setState,
    flush: flush,
    syncFromServer: syncFromServer,
    get: function () { return watch; },
    subscribe: function (cb) { listeners.push(cb); return function () { listeners = listeners.filter(function (f) { return f !== cb; }); }; },
  };
})();
