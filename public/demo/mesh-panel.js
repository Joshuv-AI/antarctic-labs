/* MESH PANEL — the Meshtastic/LoRa surface for Central Intelligence.
 * Page-agnostic (board.html + index.html): builds its own button +
 * drawer. EXISTS ONLY WHEN A NODE IS PRESENT: it polls
 * /api/mesh/status and mounts nothing at all while absent — no button,
 * no drawer, no trace. On plug-in it appears, openable, with the mesh
 * layers already active on the map (board-mesh.js / globe-mesh.js).
 *
 * PRIMARY INPUT PATH (the operator lock-in): MARKUP — draw a stretch or
 * circle an area on the map, pick a preset tag + qualifiers from
 * dropdowns (no typing), send. The packet is geometry + tag codes;
 * receivers render band/wash + chip from codes alone, in any language.
 * Chat + free text remain as the secondary path.
 *
 * SIMULATED badge: whenever the transport is the dev simulator, the
 * header carries a visible SIMULATED badge. Sim never poses as real.
 * Removable with the rest of the mesh layer. */
(function () {
  'use strict';
  var POLL_MS = 10000;
  var S = { present: false, simulated: false, open: false, tab: 'public', dmPeer: null, status: null, node: null, neighbors: [], messages: [], reports: [], family: null, tags: null, swept: null, drawKind: null, routeMsg: '', mounted: false };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
  function ago(ts) { var m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? 'now' : m < 60 ? m + 'm' : Math.round(m / 60) + 'h'; }
  function api(path, opts) { return fetch(path, opts).then(function (r) { return r.json(); }); }
  function post(path, bodyObj) { return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyObj || {}) }); }

  function mount() {
    if (S.mounted) return;
    S.mounted = true;
    var btn = el('<button id="mesh-open-btn" type="button">MESH</button>');
    btn.addEventListener('click', function () { toggle(true); });
    document.body.appendChild(btn);
    var dr = el('<aside id="mesh-panel" hidden></aside>');
    document.body.appendChild(dr);
    render();
  }
  function unmount() {
    S.mounted = false; S.open = false;
    var b = document.getElementById('mesh-open-btn'); if (b) b.remove();
    var p = document.getElementById('mesh-panel'); if (p) p.remove();
  }
  function toggle(open) {
    if (open && window.CILeftSlot) window.CILeftSlot.claim('mesh'); // left slot: one panel at a time
    S.open = open;
    var p = document.getElementById('mesh-panel');
    if (p) { p.hidden = !open; if (open) refreshAll(); }
  }

  function refreshAll() {
    api('/api/mesh/status').then(function (st) {
      var was = S.present;
      S.present = !!st.present; S.simulated = !!st.simulated; S.status = st;
      if (!S.present) { unmount(); return; }
      mount();
      return Promise.all([
        api('/api/mesh/node'), api('/api/mesh/neighbors'), api('/api/mesh/reports'), api('/api/mesh/family'), api('/api/mesh/swept'),
        api('/api/mesh/messages?channel=' + S.tab + (S.tab === 'dm' && S.dmPeer ? '&peer=' + encodeURIComponent(S.dmPeer) : '')),
        S.tags ? Promise.resolve(null) : api('/api/mesh/tags'),
        api('/api/mesh/sensors'), api('/api/mesh/inferences'),
      ]).then(function (rs) {
        S.node = rs[0] && rs[0].tile; S.neighbors = (rs[1] && rs[1].neighbors) || [];
        /* WATCH JOURNAL (Debrief C): newly arrived mesh reports are watch
           events. The first poll only seeds the seen set — the journal
           records what arrived DURING the watch, not the backlog. */
        var newReports = (rs[2] && rs[2].reports) || [];
        if (window.CIWatch) {
          if (!S._seenReports) { S._seenReports = {}; newReports.forEach(function (r) { S._seenReports[r.id] = 1; }); }
          else newReports.forEach(function (r) {
            if (S._seenReports[r.id]) return;
            S._seenReports[r.id] = 1;
            CIWatch.log('mesh', {
              title: 'Mesh report received — ' + (r.placeLabel || r.kind || 'report'),
              source: 'MESH', note: 'REPORT RECEIVED',
              lat: r.lat != null ? r.lat : null, lon: r.lon != null ? r.lon : null,
            });
          });
        }
        S.reports = newReports; S.family = rs[3] && rs[3].family;
        S.swept = rs[4] && rs[4].swept; S.messages = (rs[5] && rs[5].messages) || [];
        if (rs[6]) S.tags = rs[6];
        S.sensors = (rs[7] && rs[7].observations) || []; S.inferences = (rs[8] && rs[8].inferences) || [];
        if (S.open) render();
        if (window.BoardMesh) window.BoardMesh.refresh();
      });
    }).catch(function () { /* mesh API hiccup — next poll retries */ });
  }

  function msgHtml(m) {
    return '<div class="mesh-msg' + (m.mine ? ' mine' : '') + (m.officialAlert ? ' official' : '') + '">' +
      '<div class="mesh-msg-head"><b>' + esc(m.fromName || m.from) + '</b><span>' + (m.hops ? m.hops + ' hop' + (m.hops > 1 ? 's' : '') + ' · ' : '') + ago(m.at) + '</span></div>' +
      '<div class="mesh-msg-text">' + esc(m.text) + (m.reportId ? ' <span class="mesh-rep-tag">report</span>' : '') + (m.checkin ? ' <span class="mesh-rep-tag ok">check-in</span>' : '') + '</div></div>';
  }
  function reportHtml(r) {
    var chip = r.placeLabel || r.kind;
    var acts = '';
    if (r.anchor || r.geometry) acts += '<button data-act="confirm" data-id="' + r.id + '">✓ confirm</button><button data-act="deny" data-id="' + r.id + '">✗ deny</button>';
    else acts += '<button data-act="place" data-id="' + r.id + '">place on map</button>';
    return '<div class="mesh-report st-' + r.state + (r.faded ? ' faded' : '') + '">' +
      '<div class="mesh-report-main"><b>' + esc(chip) + '</b> <span class="mesh-state">' + r.state + '</span>' +
      (r.needsPrompt ? ' <span class="mesh-prompt">still there?</span>' : '') + (r.viaBridge ? ' <span class="mesh-via">via bridge</span>' : '') +
      '<div class="mesh-report-sub">' + (r.text ? esc(r.text) + ' · ' : '') + (r.confirmations || 0) + ' confirm · ' + (r.denials || 0) + ' deny · ' + ago(r.createdAt) + ' · ' + esc(r.fromName || '') + (r.geometry ? ' · ' + r.geometry.shape : (r.anchor ? ' · area ' + (r.anchor.radiusM || 0) + 'm' : ' · UNPLACED')) + '</div></div>' +
      '<div class="mesh-report-acts">' + acts + '</div></div>';
  }

  function render() {
    var p = document.getElementById('mesh-panel');
    if (!p || !S.present) return;
    var st = S.status || {}, self = st.self || {}, tile = S.node || {};
    var tabs = ['public', 'family', 'dm'].map(function (t2) { return '<button data-tab="' + t2 + '" class="' + (S.tab === t2 ? 'on' : '') + '">' + t2.toUpperCase() + '</button>'; }).join('');
    var dmPeers = '';
    if (S.tab === 'dm') dmPeers = '<select id="mesh-dm-peer">' + S.neighbors.map(function (n) { return '<option value="' + esc(n.id) + '"' + (S.dmPeer === n.id ? ' selected' : '') + '>' + esc(n.name) + '</option>'; }).join('') + '</select>';
    var tagOpts = '';
    var qualHtml = '';
    if (S.tags) {
      tagOpts = Object.keys(S.tags.tags).map(function (code) { return '<option value="' + code + '">' + esc(S.tags.tags[code].label) + '</option>'; }).join('');
    }
    var swept = S.swept;
    var sweptHtml = '<div class="mesh-dim">no sweep receiver configured</div>';
    if (swept && swept.active) {
      var packNames = { 1: 'PACK 1 · LOCAL', 2: 'PACK 2 · REGIONAL', 3: 'PACK 3 · GLOBAL' };
      sweptHtml = [1, 2, 3].map(function (pk) {
        var pack = swept.packs[pk];
        var items = pack.items.map(function (it) {
          var title = (it.d && (it.d.t || it.d.rows)) || it.id;
          return '<div class="mesh-swept-item"><b>' + esc(title) + '</b><span>gen ' + it.gen + ' · as of ' + new Date(it.at).toLocaleTimeString() + ' · via ' + esc(it.bridgeName || it.bridgeId) + '</span></div>';
        }).join('');
        return '<div class="mesh-pack"><div class="mesh-pack-h">' + packNames[pk] + ' · ' + pack.count + '</div>' + (items || '<div class="mesh-dim">nothing received</div>') + '</div>';
      }).join('');
      if (swept.held && swept.held.length) sweptHtml += swept.held.map(function (h) { return '<div class="mesh-held">HELD: pack ' + h.pack + ' of sweep ' + esc(h.sweepId) + ' — ' + h.received + '/' + h.of + ' chunks (not applied, nothing shown as if it were)</div>'; }).join('');
      if (swept.rejections && swept.rejections.length) sweptHtml += swept.rejections.map(function (r2) { return '<div class="mesh-reject">REJECTED sweep from ' + esc(r2.bridgeId || '?') + ': ' + esc(r2.reason) + '</div>'; }).join('');
      if (swept.lastPress) sweptHtml += '<div class="mesh-dim">last press: ' + esc(swept.lastPress.mode) + (swept.lastPress.atFloor && swept.lastPress.atFloor.length ? ' · at floor: ' + swept.lastPress.atFloor.join(', ') : '') + '</div>';
    }
    p.innerHTML =
      '<div class="mesh-head"><div><b>MESH</b> <span class="mesh-nodename">' + esc(tile.name || self.name || '') + '</span>' +
      (S.simulated ? ' <span class="mesh-sim">SIMULATED</span>' : '') + '</div>' +
      '<button id="mesh-close" type="button">✕</button></div>' +
      '<div class="mesh-tile">' +
      '<span>signal ' + (tile.bestSnr != null ? tile.bestSnr + ' dB' : '—') + '</span><span>battery ' + (tile.batteryPct != null ? tile.batteryPct + '%' : '—') + '</span>' +
      '<span>heard ' + (tile.heard != null ? tile.heard : 0) + ' nodes</span><span>' + (tile.relaying ? 'relaying' : 'not relaying') + '</span></div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">MARKUP — draw it, tag it (no typing)</div>' +
      '<div class="mesh-row"><button id="mesh-draw-seg">✎ draw stretch</button><button id="mesh-draw-area">✎ circle area</button><button id="mesh-draw-finish">finish</button><button id="mesh-draw-clear">clear</button></div>' +
      '<div class="mesh-row"><label>tag <select id="mesh-tag">' + tagOpts + '</select></label></div>' +
      '<div id="mesh-quals"></div>' +
      '<div class="mesh-row"><input id="mesh-markup-note" placeholder="optional note (not required)"></div>' +
      '<div class="mesh-row"><button id="mesh-markup-send" class="primary">SEND MARKUP</button><span id="mesh-draw-status" class="mesh-dim"></span></div></div>' +
      '<div class="mesh-sec"><div class="mesh-tabs">' + tabs + '</div>' + dmPeers +
      '<div id="mesh-msgs">' + (S.messages.map(msgHtml).join('') || '<div class="mesh-dim">no messages yet</div>') + '</div>' +
      '<div class="mesh-row"><input id="mesh-compose" placeholder="message…"><button id="mesh-send" class="primary">send</button></div>' +
      '<div class="mesh-quick"><span>quick:</span>' + ['road_blocked', 'water', 'power', 'fire', 'help'].map(function (k) { return '<button data-quick="' + k + '">' + { road_blocked: 'road blocked', water: 'water', power: 'power down', fire: 'fire', help: 'help needed' }[k] + '</button>'; }).join('') + '</div></div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">REPORTS</div><div id="mesh-reports">' +
      (S.reports.map(reportHtml).join('') || '<div class="mesh-dim">no reports</div>') + '</div></div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">POSITION SHARING</div>' +
      '<div class="mesh-row mesh-seg" id="mesh-pos"><button data-pos="off" class="' + (st.positionSharing === 'off' ? 'on' : '') + '">off</button><button data-pos="fuzz" class="' + (st.positionSharing === 'fuzz' ? 'on' : '') + '">fuzzed area</button><button data-pos="exact" class="' + (st.positionSharing === 'exact' ? 'on' : '') + '">exact</button></div>' +
      '<div class="mesh-dim">off = no position in any packet · fuzzed = offset within ' + (st.fuzzRadiusM || 800) + ' m before anything leaves the node</div>' +
      '<div class="mesh-row"><button id="mesh-ok" class="primary">✓ I\'M OK (family only)</button></div>' +
      (S.family ? '<div class="mesh-dim">family: ' + esc(S.family.name) + ' · invite ' + esc(S.family.invite || '') + '</div>' : '<div class="mesh-row"><button id="mesh-family-create">create family channel</button></div>') + '</div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">OFFLINE ROUTE — hazard-aware</div>' +
      '<div class="mesh-row"><button data-route="egress">Lakewood → Airport S</button><button data-route="west">Lakewood → French W</button></div>' +
      '<div id="mesh-route-out" class="mesh-route">' + esc(S.routeMsg || 'routes over the local road graph: confirmed geometry is a hard avoid, unconfirmed is a heavy penalty, a severed area answers honestly') + '</div></div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">SENSORS — hyperlocal weather, node provenance</div>' +
      (S.sensors && S.sensors.length ? S.sensors.map(function (o) { return '<div class="mesh-swept-item"><b>' + esc(o.name || o.nodeId) + '</b><span>' + (o.tempC != null ? o.tempC + '°C · ' : '') + (o.humidity != null ? o.humidity + '% RH · ' : '') + (o.pressureHpa != null ? o.pressureHpa + ' hPa · ' : '') + 'via mesh node ' + esc(o.nodeId || '') + ' · ' + ago(o.at) + '</span></div>'; }).join('') : '<div class="mesh-dim">no sensor nodes heard</div>') +
      (S.inferences && S.inferences.length ? S.inferences.map(function (inf) { return '<div class="mesh-held">INFERRED power outage — ' + esc(inf.nodes.map(function (n) { return n.name; }).join(', ')) + ' quiet together · cross-check: ' + esc(inf.crossCheck ? inf.crossCheck.state : '?') + '</div>'; }).join('') : '') + '</div>' +
      '<div class="mesh-sec"><div class="mesh-sec-h">BRIDGE SWEEP — signed digest, button only</div>' +
      '<div class="mesh-row"><button id="mesh-sweep-press" class="primary">PRESS TO BROADCAST SWEEP</button></div>' +
      sweptHtml + '</div>';
    wire(p);
  }

  function renderQuals() {
    var box = document.getElementById('mesh-quals');
    var sel = document.getElementById('mesh-tag');
    if (!box || !sel || !S.tags) return;
    var def = S.tags.tags[sel.value];
    box.innerHTML = (def.qualifiers || []).map(function (g) {
      var grp = S.tags.qualifiers[g];
      return '<div class="mesh-row"><label>' + esc(grp.label) + ' <select data-qual="' + g + '"><option value="">—</option>' +
        grp.values.map(function (v) { return '<option value="' + v.code + '">' + esc(v.label) + '</option>'; }).join('') + '</select></label></div>';
    }).join('');
  }

  function wire(p) {
    p.querySelector('#mesh-close').addEventListener('click', function () { toggle(false); });
    p.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { S.tab = b.dataset.tab; refreshAll(); }); });
    var peer = p.querySelector('#mesh-dm-peer');
    if (peer) peer.addEventListener('change', function () { S.dmPeer = peer.value; refreshAll(); });
    p.querySelector('#mesh-send').addEventListener('click', function () {
      var inp = p.querySelector('#mesh-compose');
      var to = S.tab === 'dm' ? (S.dmPeer || (peer && peer.value)) : undefined;
      post('/api/mesh/send', { channel: S.tab, text: inp.value, to: to }).then(function () { inp.value = ''; refreshAll(); });
    });
    p.querySelectorAll('[data-quick]').forEach(function (b) { b.addEventListener('click', function () {
      post('/api/mesh/quick-report', { kind: b.dataset.quick }).then(refreshAll);
      /* WATCH JOURNAL (Debrief C): a sent mesh report is a watch event. */
      if (window.CIWatch) CIWatch.log('mesh', { title: 'Mesh report sent — ' + b.dataset.quick, source: 'MESH', note: 'REPORT SENT' });
    }); });
    p.querySelectorAll('[data-pos]').forEach(function (b) { b.addEventListener('click', function () { post('/api/mesh/settings', { positionSharing: b.dataset.pos }).then(refreshAll); }); });
    var ok = p.querySelector('#mesh-ok');
    if (ok) ok.addEventListener('click', function () { post('/api/mesh/ok', {}).then(refreshAll); });
    var fc = p.querySelector('#mesh-family-create');
    if (fc) fc.addEventListener('click', function () { post('/api/mesh/family', { name: 'Family' }).then(refreshAll); });
    p.querySelectorAll('#mesh-reports [data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.dataset.id;
        if (b.dataset.act === 'confirm' || b.dataset.act === 'deny') post('/api/mesh/reports/' + encodeURIComponent(id) + '/corroborate', { verdict: b.dataset.act }).then(refreshAll);
        if (b.dataset.act === 'place') {
          if (window.BoardMesh) {
            toggle(false);
            window.BoardMesh.setDrawMode('point', function (pt) {
              post('/api/mesh/reports/' + encodeURIComponent(id) + '/place', { lat: pt[0], lon: pt[1] }).then(function () { toggle(true); refreshAll(); });
            });
          }
        }
      });
    });
    // markup (primary path)
    var tagSel = p.querySelector('#mesh-tag');
    if (tagSel) { tagSel.addEventListener('change', renderQuals); renderQuals(); }
    function armDraw(kind) {
      if (!window.BoardMesh) { var ds = p.querySelector('#mesh-draw-status'); if (ds) ds.textContent = 'drawing lives on the flat board'; return; }
      S.drawKind = kind;
      toggle(false);
      window.BoardMesh.setDrawMode(kind, null);
      var ds2 = document.getElementById('mesh-draw-status');
      if (ds2) ds2.textContent = 'click points on the map, then reopen MESH and tap finish';
    }
    var dSeg = p.querySelector('#mesh-draw-seg'); if (dSeg) dSeg.addEventListener('click', function () { armDraw('segment'); });
    var dArea = p.querySelector('#mesh-draw-area'); if (dArea) dArea.addEventListener('click', function () { armDraw('area'); });
    var dFin = p.querySelector('#mesh-draw-finish');
    if (dFin) dFin.addEventListener('click', function () {
      if (!window.BoardMesh) return;
      var pts = window.BoardMesh.finishDraw();
      var ds = p.querySelector('#mesh-draw-status');
      if (ds) ds.textContent = pts.length + ' points captured — pick a tag and SEND MARKUP';
      S.drawPts = pts;
    });
    var dClr = p.querySelector('#mesh-draw-clear');
    if (dClr) dClr.addEventListener('click', function () { S.drawPts = null; if (window.BoardMesh) window.BoardMesh.setDrawMode(null); });
    var send = p.querySelector('#mesh-markup-send');
    if (send) send.addEventListener('click', function () {
      var pts = S.drawPts || [];
      var quals = {};
      p.querySelectorAll('[data-qual]').forEach(function (s2) { if (s2.value) quals[s2.dataset.qual] = s2.value; });
      var payload = { tag: tagSel ? tagSel.value : undefined, qualifiers: quals, label: (p.querySelector('#mesh-markup-note') || {}).value || '' };
      if (S.drawKind === 'area') payload.polygon = pts; else payload.line = pts;
      post('/api/mesh/markup', payload).then(function (r) {
        var ds = p.querySelector('#mesh-draw-status');
        if (ds) ds.textContent = r.ok ? 'sent: ' + (r.report.placeLabel || 'markup') : ('error: ' + (r.error || '?'));
        S.drawPts = null; refreshAll();
      });
    });
    // offline route presets
    p.querySelectorAll('[data-route]').forEach(function (b) {
      b.addEventListener('click', function () {
        var dest = b.dataset.route === 'west' ? { lat: 40.6975, lon: -74.0160 } : { lat: 40.6875, lon: -73.9960 };
        post('/api/mesh/route', { from: { lat: 40.7128, lon: -74.0060 }, to: dest }).then(function (r) {
          var out = p.querySelector('#mesh-route-out');
          if (r.route && r.route.ok) { S.routeMsg = r.route.reasoning; if (window.BoardMesh) window.BoardMesh.showRoute(r.route.line); }
          else { S.routeMsg = (r.route && (r.route.reasoning || r.route.error)) || 'no route'; if (window.BoardMesh) window.BoardMesh.showRoute(null); }
          if (out) out.textContent = S.routeMsg;
        });
      });
    });
    var press = p.querySelector('#mesh-sweep-press');
    if (press) press.addEventListener('click', function () { post('/api/mesh/sweep/press', {}).then(function () { setTimeout(refreshAll, 600); }); });
  }

  setInterval(refreshAll, POLL_MS);
  refreshAll();
  window.MeshPanel = { refresh: refreshAll, toggle: toggle };
})();
