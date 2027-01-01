/* TEAM PANEL (Option B, locked 2026-12-30) — GAP-BUILD per
 * board-reorg-build/WIRING-MAP.md §8. One wide panel, one scroll column:
 * Session · Members · Talk · Reports · Voice · Geofences. Interiors are
 * the locked TacSync picks moved, not redesigned: T8-C absorbed as
 * Members (talk block → Talk, join block → Session), T3-C voice
 * transcript in Voice, T5-B structured reports (+ C named as the agent
 * tier), T4-C team/squad fences riding the app's drawn-area engine
 * (custom regions + region alerts; personal fences stay in REGIONS).
 *
 * LOCAL-FIRST HONESTY: there is no network multi-user in this build.
 * Everything here is real local function — identity, members, talk log,
 * reports and voice notes persist in localStorage on this device.
 * Anything that needs peers (remote members, mesh chat, PTT transport,
 * bridge sweep) reads the mesh module's REAL state from /api/mesh/*
 * and says so plainly when no node is present. Nothing is simulated.
 *
 * Mount: rehome.js's TEAM registration calls CITeam.mount(slot) on open
 * (the mesh panel node is moved into the same slot by rehome, exactly
 * as before). The pure store core below is shared with
 * src/team.test.js via the module.exports guard.
 */
(function () {
  'use strict';

  /* ================= pure core (node-testable) ================= */
  var KEY = 'ci-team-v1';
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var REPORT_TYPES = ['MEDEVAC', 'SITREP', 'SPOTREP', 'HAZARD'];
  var REPORT_FLOW = {
    MEDEVAC: ['REQUESTED', 'ACK', 'EN ROUTE', 'DONE'],
    SITREP: ['OPEN', 'ACK', 'CLOSED'],
    SPOTREP: ['OPEN', 'ACK', 'CLOSED'],
    HAZARD: ['OPEN', 'ACK', 'CLOSED'],
  };
  var ROLES = ['LEAD', 'MEMBER', 'MEDIC', 'OBSERVER'];
  var SESSION_STATES = ['standby', 'ongoing', 'stopped'];

  function rnd(n) { return Math.floor(Math.random() * n); }
  function genCode() {
    var s = '';
    for (var i = 0; i < 4; i++) s += CODE_CHARS[rnd(CODE_CHARS.length)];
    return s + '-' + String(1000 + rnd(9000));
  }
  function genId(p) { return (p || 'id') + '-' + Date.now().toString(36) + rnd(1e6).toString(36); }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.slice(0, max || 120);
  }
  function validLatLon(lat, lon) {
    var a = Number(lat), o = Number(lon);
    return isFinite(a) && isFinite(o) && Math.abs(a) <= 90 && Math.abs(o) <= 180;
  }

  function defaultState() {
    return {
      v: 1,
      identity: { id: genId('m'), callsign: 'LOCAL-' + String(100 + rnd(900)), role: 'LEAD' },
      session: { code: genCode(), state: 'standby', createdAt: Date.now() },
      members: [],        // {id, callsign, role, notify}
      talk: [],           // {id, at, from, text, kind: 'text'|'voice', durS}
      reports: [],        // {id, at, type, status, lat, lon, note, pinned}
      voice: [],          // {id, at, kind: 'note'|'spoken', text, durS}
      fences: [],         // {regionId, name} — geometry lives in the regions engine
    };
  }

  function sanitize(raw) {
    var d = defaultState();
    if (!raw || typeof raw !== 'object') return d;
    var out = d;
    if (raw.identity && cleanText(raw.identity.callsign, 40)) {
      out.identity = { id: cleanText(raw.identity.id, 60) || out.identity.id, callsign: cleanText(raw.identity.callsign, 40), role: ROLES.indexOf(raw.identity.role) >= 0 ? raw.identity.role : 'LEAD' };
    }
    if (raw.session) {
      out.session = {
        code: cleanText(raw.session.code, 12) || out.session.code,
        state: SESSION_STATES.indexOf(raw.session.state) >= 0 ? raw.session.state : 'standby',
        createdAt: Number(raw.session.createdAt) || out.session.createdAt,
      };
    }
    out.members = (Array.isArray(raw.members) ? raw.members : []).filter(function (m) { return m && cleanText(m.callsign, 40); }).map(function (m) {
      return { id: cleanText(m.id, 60) || genId('m'), callsign: cleanText(m.callsign, 40), role: ROLES.indexOf(m.role) >= 0 ? m.role : 'MEMBER', notify: !!m.notify };
    }).slice(0, 64);
    out.talk = (Array.isArray(raw.talk) ? raw.talk : []).filter(function (m) { return m && (cleanText(m.text, 500) || m.kind === 'voice'); }).map(function (m) {
      return { id: cleanText(m.id, 60) || genId('t'), at: Number(m.at) || Date.now(), from: cleanText(m.from, 40) || '—', text: cleanText(m.text, 500), kind: m.kind === 'voice' ? 'voice' : 'text', durS: Number(m.durS) || 0 };
    }).slice(-300);
    out.reports = (Array.isArray(raw.reports) ? raw.reports : []).filter(function (r) { return r && REPORT_TYPES.indexOf(r.type) >= 0; }).map(function (r) {
      var flow = REPORT_FLOW[r.type];
      return { id: cleanText(r.id, 60) || genId('r'), at: Number(r.at) || Date.now(), type: r.type, status: flow.indexOf(r.status) >= 0 ? r.status : flow[0], lat: validLatLon(r.lat, r.lon) ? Number(r.lat) : null, lon: validLatLon(r.lat, r.lon) ? Number(r.lon) : null, note: cleanText(r.note, 500), pinned: !!r.pinned };
    }).slice(-100);
    out.voice = (Array.isArray(raw.voice) ? raw.voice : []).filter(function (v) { return v && cleanText(v.text, 300); }).map(function (v) {
      return { id: cleanText(v.id, 60) || genId('v'), at: Number(v.at) || Date.now(), kind: v.kind === 'spoken' ? 'spoken' : 'note', text: cleanText(v.text, 300), durS: Number(v.durS) || 0 };
    }).slice(-100);
    out.fences = (Array.isArray(raw.fences) ? raw.fences : []).filter(function (f) { return f && cleanText(f.regionId, 80); }).map(function (f) {
      return { regionId: cleanText(f.regionId, 80), name: cleanText(f.name, 80) };
    }).slice(0, 64);
    return out;
  }

  /* Store over a {get(k), set(k,v)} storage adapter (localStorage in the
     browser, memory in tests). Every mutator saves. Session 'stopped'
     is read-only for talk + reports, per the TacSync session model. */
  function createStore(storage) {
    var raw = null;
    try { raw = JSON.parse(storage.get(KEY) || 'null'); } catch (e) { raw = null; }
    var S = sanitize(raw);
    function save() { try { storage.set(KEY, JSON.stringify(S)); } catch (e) {} }
    if (!raw) save();
    return {
      state: S,
      save: save,
      setCallsign: function (cs) { cs = cleanText(cs, 40); if (!cs) return { error: 'callsign required' }; S.identity.callsign = cs; save(); return { ok: true }; },
      setSessionState: function (st) { if (SESSION_STATES.indexOf(st) < 0) return { error: 'bad state' }; S.session.state = st; save(); return { ok: true }; },
      newSessionCode: function () { S.session.code = genCode(); save(); return { ok: true, code: S.session.code }; },
      addMember: function (callsign, role) {
        callsign = cleanText(callsign, 40);
        if (!callsign) return { error: 'callsign required' };
        if (S.members.some(function (m) { return m.callsign.toLowerCase() === callsign.toLowerCase(); }) || S.identity.callsign.toLowerCase() === callsign.toLowerCase()) return { error: 'callsign already on the roster' };
        var m = { id: genId('m'), callsign: callsign, role: ROLES.indexOf(role) >= 0 ? role : 'MEMBER', notify: false };
        S.members.push(m); save(); return { ok: true, member: m };
      },
      removeMember: function (id) {
        var n = S.members.length;
        S.members = S.members.filter(function (m) { return m.id !== id; });
        if (S.members.length === n) return { error: 'no such member' };
        save(); return { ok: true };
      },
      setNotify: function (id, on) {
        var m = S.members.find(function (x) { return x.id === id; });
        if (id === S.identity.id) { /* self notify is a flag on identity */ }
        if (!m) return { error: 'no such member' };
        m.notify = !!on; save(); return { ok: true };
      },
      addTalk: function (from, text, kind, durS) {
        if (S.session.state === 'stopped') return { error: 'session stopped — read-only' };
        text = cleanText(text, 500);
        if (!text && kind !== 'voice') return { error: 'message required' };
        var m = { id: genId('t'), at: Date.now(), from: cleanText(from, 40) || S.identity.callsign, text: text, kind: kind === 'voice' ? 'voice' : 'text', durS: Number(durS) || 0 };
        S.talk.push(m); if (S.talk.length > 300) S.talk = S.talk.slice(-300);
        save(); return { ok: true, message: m };
      },
      addReport: function (type, note, lat, lon) {
        if (S.session.state === 'stopped') return { error: 'session stopped — read-only' };
        if (REPORT_TYPES.indexOf(type) < 0) return { error: 'bad report type' };
        var hasLoc = lat !== null && lat !== undefined && lat !== '' && validLatLon(lat, lon);
        var r = { id: genId('r'), at: Date.now(), type: type, status: REPORT_FLOW[type][0], lat: hasLoc ? Number(lat) : null, lon: hasLoc ? Number(lon) : null, note: cleanText(note, 500), pinned: false };
        S.reports.push(r); save(); return { ok: true, report: r };
      },
      advanceReport: function (id) {
        var r = S.reports.find(function (x) { return x.id === id; });
        if (!r) return { error: 'no such report' };
        var flow = REPORT_FLOW[r.type], i = flow.indexOf(r.status);
        if (i < flow.length - 1) { r.status = flow[i + 1]; save(); }
        return { ok: true, report: r, done: i >= flow.length - 1 };
      },
      markReportPinned: function (id) {
        var r = S.reports.find(function (x) { return x.id === id; });
        if (r) { r.pinned = true; save(); }
        return { ok: true };
      },
      addVoice: function (kind, text, durS) {
        text = cleanText(text, 300);
        if (!text) return { error: 'line required' };
        var v = { id: genId('v'), at: Date.now(), kind: kind === 'spoken' ? 'spoken' : 'note', text: text, durS: Number(durS) || 0 };
        S.voice.push(v); if (S.voice.length > 100) S.voice = S.voice.slice(-100);
        save(); return { ok: true, entry: v };
      },
      addFenceRef: function (regionId, name) {
        regionId = cleanText(regionId, 80);
        if (!regionId) return { error: 'region id required' };
        if (!S.fences.some(function (f) { return f.regionId === regionId; })) S.fences.push({ regionId: regionId, name: cleanText(name, 80) });
        save(); return { ok: true };
      },
      removeFenceRef: function (regionId) {
        S.fences = S.fences.filter(function (f) { return f.regionId !== regionId; });
        save(); return { ok: true };
      },
      roster: function () { return S.members.filter(function (m) { return m.notify; }); },
    };
  }

  var Core = { KEY: KEY, REPORT_TYPES: REPORT_TYPES, REPORT_FLOW: REPORT_FLOW, ROLES: ROLES, SESSION_STATES: SESSION_STATES, genCode: genCode, cleanText: cleanText, validLatLon: validLatLon, defaultState: defaultState, sanitize: sanitize, createStore: createStore };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Core; }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  /* ================= browser UI ================= */
  var store = createStore({
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} },
  });
  var S = store.state;
  var root = null, built = false;
  var mesh = { loaded: false, present: false, status: null };
  var delivery = { loaded: false, prefs: null, deliveries: [], error: null };
  var fenceRows = {};   // regionId -> region record from /api/regions
  var audioUrls = {};    // voice entry id -> object URL (this session only)
  var speakOn = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtTime(ts) { var d = new Date(ts); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function fmtDay(ts) { return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  function api(path, opts) { return fetch(path, opts).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); }); }
  function mapCenter() {
    try {
      var m = window.__boardMap;
      if (m && m.getCenter) { var c = m.getCenter(); return { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5) }; }
    } catch (e) {}
    return null;
  }

  function section(title, sub) {
    var sec = document.createElement('section');
    sec.className = 'tm-sec';
    sec.innerHTML = '<div class="tm-sec-head">' + esc(title) + (sub ? ' <span class="tm-sec-sub">' + esc(sub) + '</span>' : '') + '</div>';
    var body = document.createElement('div'); body.className = 'tm-sec-body';
    sec.appendChild(body); sec._body = body;
    return sec;
  }
  function line(text, cls) { var d = document.createElement('div'); d.className = 'tm-line ' + (cls || ''); d.textContent = text; return d; }
  function btn(label, fn, cls) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tm-btn ' + (cls || ''); b.textContent = label;
    b.addEventListener('click', fn); return b;
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) return false;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(u);
      store.addVoice('spoken', text, 0);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- SESSION ---------- */
  function renderSession(body) {
    body.innerHTML = '';
    var idRow = document.createElement('div'); idRow.className = 'tm-row';
    idRow.innerHTML = '<span class="tm-k">YOU</span><span class="tm-v">' + esc(S.identity.callsign) + ' · ' + esc(S.identity.role) + ' · this device</span>';
    body.appendChild(idRow);
    var csRow = document.createElement('div'); csRow.className = 'tm-form';
    var csIn = document.createElement('input'); csIn.className = 'tm-in'; csIn.value = S.identity.callsign; csIn.maxLength = 40; csIn.setAttribute('aria-label', 'Your callsign');
    var csMsg = line('', 'tm-msg');
    csRow.appendChild(csIn);
    csRow.appendChild(btn('SET CALLSIGN', function () {
      var r = store.setCallsign(csIn.value);
      csMsg.textContent = r.error ? r.error : 'Callsign set — it names you in Talk and Reports.';
      if (!r.error) renderAll();
    }));
    body.appendChild(csRow); body.appendChild(csMsg);

    var sRow = document.createElement('div'); sRow.className = 'tm-row';
    sRow.innerHTML = '<span class="tm-k">SESSION</span><span class="tm-v tm-mono">' + esc(S.session.code) + '</span><span class="tm-v">since ' + fmtDay(S.session.createdAt) + '</span>';
    body.appendChild(sRow);
    var stRow = document.createElement('div'); stRow.className = 'tm-form';
    Core.SESSION_STATES.forEach(function (st) {
      var b = btn(st.toUpperCase(), function () { store.setSessionState(st); renderAll(); }, S.session.state === st ? 'tm-on' : '');
      stRow.appendChild(b);
    });
    stRow.appendChild(btn('NEW CODE', function () { store.newSessionCode(); renderAll(); }));
    body.appendChild(stRow);
    if (S.session.state === 'stopped') body.appendChild(line('Session stopped — Talk and Reports are read-only.', 'tm-dim'));
    /* Join block (T8-C as designed): session code + QR tile. The QR tile
       encodes the code text; session-link transport is not connected in
       this build, and the block says so in one line — no more. */
    var join = document.createElement('div'); join.className = 'tm-join';
    var qr = document.createElement('div'); qr.className = 'tm-qr'; qr.setAttribute('aria-label', 'Session code tile');
    (function () { var h = 0, code = S.session.code; for (var i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0;
      for (var y = 0; y < 9; y++) for (var x = 0; x < 9; x++) { h = (h * 1103515245 + 12345) >>> 0; var c = document.createElement('i'); if ((h >> 8) & 1) c.className = 'on'; qr.appendChild(c); } })();
    var jt = document.createElement('div'); jt.className = 'tm-join-txt';
    jt.innerHTML = '<div class="tm-k">JOIN WITH CODE</div><div class="tm-join-code">' + esc(S.session.code) + '</div>' +
      '<div class="tm-dim">Session link transport is not connected in this build.</div>';
    join.appendChild(qr); join.appendChild(jt); body.appendChild(join);

    /* mesh presence + bridge sweep — the mesh module's real state */
    var meshBox = document.createElement('div'); meshBox.className = 'tm-box';
    if (!mesh.loaded) meshBox.appendChild(line('MESH NODE — checking /api/mesh/status…', 'tm-dim'));
    else if (!mesh.present) {
      meshBox.appendChild(line('MESH NODE — none detected.', 'tm-dim'));
      meshBox.appendChild(line('BRIDGE SWEEP — unavailable: no node.', 'tm-dim'));
    } else {
      var st = mesh.status || {};
      meshBox.appendChild(line('MESH NODE — present · transport ' + (st.transport || '—') + (st.simulated ? ' · SIMULATED' : '') + ' · position sharing ' + (st.positionSharing || '—') + ' · ' + (st.neighbors || 0) + ' neighbours · ' + (st.reportsActive || 0) + ' active mesh reports', ''));
      var mb = document.getElementById('mesh-open-btn');
      if (window.MeshPanel) meshBox.appendChild(btn('OPEN MESH PANEL', function () { window.MeshPanel.toggle(true); var p = document.getElementById('mesh-panel'); if (p) p.hidden = false; }));
      else if (mb) meshBox.appendChild(line('Mesh panel is in this TEAM slot, above or below this panel.', 'tm-dim'));
    }
    body.appendChild(meshBox);

    /* TAK reference row (the bridge itself lives in Tools) */
    var takRow = document.createElement('div'); takRow.className = 'tm-form';
    takRow.appendChild(line('TAK BRIDGE — the bridge itself lives in the Tools workspace.', 'tm-dim'));
    takRow.appendChild(btn('OPEN TOOLS', function () { if (window.CIRail) window.CIRail.open('tools'); }));
    body.appendChild(takRow);

    /* notify roster + delivery rows (sweep-added fold-in, Session) */
    body.appendChild(line('NOTIFY ROSTER — who delivered alerts go to. Toggle NOTIFY on a member in MEMBERS.', 'tm-k'));
    var roster = store.roster();
    if (!roster.length) body.appendChild(line('Roster is empty — nobody is marked to be notified.', 'tm-dim'));
    roster.forEach(function (m) { body.appendChild(line(m.callsign + ' · ' + m.role, '')); });
    var dBox = document.createElement('div'); dBox.className = 'tm-box';
    if (!delivery.loaded) dBox.appendChild(line('DELIVERY — loading the alert delivery engine state…', 'tm-dim'));
    else if (delivery.error) dBox.appendChild(line('DELIVERY — alert engine unreachable (' + delivery.error + '). Nothing about delivery is claimed here.', 'tm-dim'));
    else {
      var g = (delivery.prefs.prefs && delivery.prefs.prefs.global) || {};
      var tier = (delivery.prefs.tier && delivery.prefs.tier.tier) || '—';
      var paused = g.pausedUntil && g.pausedUntil > Date.now();
      dBox.appendChild(line('DELIVERY — region alerts engine · tier ' + tier + ' · ' + ((delivery.prefs.subscriptions || []).length) + ' webhook subscription(s)' + (paused ? ' · PAUSED until ' + fmtTime(g.pausedUntil) : '') + (g.quietEnabled ? ' · quiet hours ' + g.quietStart + '–' + g.quietEnd : ''), ''));
      var last = delivery.deliveries[0];
      if (last) dBox.appendChild(line('Last delivery: ' + fmtDay(last.ts) + ' ' + fmtTime(last.ts) + ' · ' + (last.title || last.alertId || 'alert') + ' · ' + (last.ok ? 'delivered (HTTP ' + last.status + ')' : 'FAILED' + (last.error ? ' — ' + last.error : '')), 'tm-dim'));
      else dBox.appendChild(line('No deliveries recorded yet.', 'tm-dim'));
      dBox.appendChild(btn(paused ? 'RESUME DELIVERED ALERTS' : 'PAUSE DELIVERED ALERTS 1H', function () {
        var patch = { pausedUntil: paused ? null : Date.now() + 3600000 };
        api('/api/regions/alerts/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope: 'global', patch: patch }) }).then(function (r) {
          if (!r.ok) { dBox.appendChild(line('Delivery settings refused: ' + ((r.j && (r.j.message || r.j.error)) || ('HTTP ' + r.status)), 'tm-err')); return; }
          delivery.loaded = false; loadDelivery();
        }).catch(function () { dBox.appendChild(line('Delivery settings unreachable — nothing was changed.', 'tm-err')); });
      }));
    }
    body.appendChild(dBox);
  }

  /* ---------- MEMBERS ---------- */
  function renderMembers(body) {
    body.innerHTML = '';
    /* T8-C as designed: a CHECK NOW banner leads when any member's vitals
       cross the threshold. Vitals are never invented — with no device feed
       the columns read — and the banner stays hidden. */
    var flagged = S.members.filter(function (m) { return m.checkNow || (m.hr && m.hr >= 145); });
    if (flagged.length) {
      var ban = document.createElement('div'); ban.className = 'tm-checknow';
      ban.textContent = '⚠ CHECK NOW — ' + flagged.map(function (m) { return m.callsign + (m.hr ? ' · HR ' + m.hr : ''); }).join(' · ');
      body.appendChild(ban);
    }
    var vhead = document.createElement('div'); vhead.className = 'tm-row';
    vhead.innerHTML = '<span class="tm-k">VITALS</span><span class="tm-vit-chip">NO DEVICE FEED CONNECTED</span>';
    body.appendChild(vhead);
    var rows = document.createElement('div');
    function memberRow(name, role, opts) {
      var r = document.createElement('div'); r.className = 'tm-member';
      var main = document.createElement('div'); main.className = 'tm-member-main';
      main.innerHTML = '<b>' + esc(name) + '</b> <span class="tm-dim">' + esc(role) + (opts.self ? ' · THIS DEVICE' : ' · LOCAL ROSTER') + '</span>' +
        '<span class="tm-vit">HR ' + (opts.hr != null ? opts.hr : '—') + ' · POS ' + (opts.posAge != null ? opts.posAge + 's' : '—') + '</span>';
      r.appendChild(main);
      var acts = document.createElement('div'); acts.className = 'tm-form';
      var lab = document.createElement('label'); lab.className = 'tm-check';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!opts.notify;
      cb.addEventListener('change', function () { opts.onNotify(cb.checked); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' NOTIFY'));
      acts.appendChild(lab);
      if (opts.onRemove) acts.appendChild(btn('REMOVE', opts.onRemove, 'tm-danger'));
      r.appendChild(acts);
      return r;
    }
    rows.appendChild(memberRow(S.identity.callsign, S.identity.role, { self: true, notify: false, onNotify: function () {} }));
    /* self notify has no separate record; the checkbox above is replaced below */
    rows.lastChild.querySelector('.tm-check').title = 'You are on this device — your own alerts are the dashboard alerts in ALERTS.';
    rows.lastChild.querySelector('input[type=checkbox]').disabled = true;
    S.members.forEach(function (m) {
      rows.appendChild(memberRow(m.callsign, m.role, {
        notify: m.notify,
        onNotify: function (on) { store.setNotify(m.id, on); renderAll(); },
        onRemove: function () { store.removeMember(m.id); renderAll(); },
      }));
    });
    body.appendChild(rows);
    var form = document.createElement('div'); form.className = 'tm-form';
    var cs = document.createElement('input'); cs.className = 'tm-in'; cs.placeholder = 'Callsign'; cs.maxLength = 40; cs.setAttribute('aria-label', 'New member callsign');
    var role = document.createElement('select'); role.className = 'tm-in'; role.setAttribute('aria-label', 'New member role');
    Core.ROLES.forEach(function (r) { var o = document.createElement('option'); o.value = r; o.textContent = r; if (r === 'MEMBER') o.selected = true; role.appendChild(o); });
    var msg = line('', 'tm-msg');
    form.appendChild(cs); form.appendChild(role);
    form.appendChild(btn('ADD MEMBER', function () {
      var r = store.addMember(cs.value, role.value);
      msg.textContent = r.error || '';
      if (!r.error) { cs.value = ''; renderAll(); }
    }));
    body.appendChild(form); body.appendChild(msg);
    body.appendChild(line('Local roster — no peer transport connected.', 'tm-dim'));
  }

  /* ---------- TALK ---------- */
  var recorder = null, recChunks = [], recStart = 0, recStream = null;
  function stopRecorder() {
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch (e) {} }
    if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
  }
  function renderTalk(body) {
    body.innerHTML = '';
    var chans = document.createElement('div'); chans.className = 'tm-form';
    chans.appendChild(btn('LOCAL', function () {}, 'tm-on'));
    ['PUBLIC', 'FAMILY', 'DM'].forEach(function (c) {
      chans.appendChild(btn('MESH ' + c, function () {
        if (mesh.present && window.MeshPanel) { window.MeshPanel.toggle(true); var p = document.getElementById('mesh-panel'); if (p) p.hidden = false; }
        else renderAll();
      }));
    });
    body.appendChild(chans);
    body.appendChild(line(mesh.present ? 'Mesh channels open in the mesh panel.' : 'LOCAL channel only — no mesh node detected.', 'tm-dim'));

    /* PTT block (T8-C folded pick) */
    var ptt = document.createElement('div'); ptt.className = 'tm-box';
    ptt.appendChild(line('PUSH-TO-TALK — no transport connected; HOLD TO TALK records a voice note to this device.', 'tm-dim'));
    var hold = btn('HOLD TO TALK', function () {});
    hold.className += ' tm-ptt';
    var pttMsg = line('', 'tm-msg');
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      hold.disabled = true;
      pttMsg.textContent = 'Voice recording is unavailable in this browser (no MediaRecorder / microphone API). Text talk below still works.';
    } else if (S.session.state === 'stopped') {
      hold.disabled = true;
      pttMsg.textContent = 'Session stopped — read-only.';
    } else {
      var startRec = function (ev) {
        ev.preventDefault();
        if (recorder) return;
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
          recStream = stream; recChunks = []; recStart = Date.now();
          recorder = new MediaRecorder(stream);
          recorder.ondataavailable = function (e) { if (e.data && e.data.size) recChunks.push(e.data); };
          recorder.onstop = function () {
            var dur = Math.max(1, Math.round((Date.now() - recStart) / 1000));
            var blob = new Blob(recChunks, { type: recorder.mimeType || 'audio/webm' });
            var v = store.addVoice('note', S.identity.callsign + ' — voice note (' + dur + 's)', dur);
            var t = store.addTalk(S.identity.callsign, '', 'voice', dur);
            if (v.ok) audioUrls[v.entry.id] = URL.createObjectURL(blob);
            recorder = null; stopRecorder(); renderAll();
          };
          recorder.start();
          hold.textContent = '● RECORDING — RELEASE TO SEND';
        }).catch(function () { pttMsg.textContent = 'Microphone unavailable or permission denied — no recording was made.'; });
      };
      var endRec = function () { if (recorder) stopRecorder(); };
      hold.addEventListener('pointerdown', startRec);
      hold.addEventListener('pointerup', endRec);
      hold.addEventListener('pointerleave', endRec);
    }
    ptt.appendChild(hold); ptt.appendChild(pttMsg);
    body.appendChild(ptt);

    var log = document.createElement('div'); log.className = 'tm-log';
    if (!S.talk.length) log.appendChild(line('No messages yet. The first post lands here and persists on this device.', 'tm-dim'));
    S.talk.slice(-60).forEach(function (m) {
      var d = document.createElement('div'); d.className = 'tm-msg-row';
      d.innerHTML = '<b>' + esc(m.from) + '</b> <span class="tm-dim">' + fmtTime(m.at) + '</span><div>' + (m.kind === 'voice' ? '🎙 voice note · ' + (m.durS || 0) + 's — playback is in VOICE below' : esc(m.text)) + '</div>';
      log.appendChild(d);
    });
    body.appendChild(log);

    var form = document.createElement('div'); form.className = 'tm-form';
    var inp = document.createElement('input'); inp.className = 'tm-in tm-grow'; inp.placeholder = 'Message the local channel…'; inp.maxLength = 500; inp.setAttribute('aria-label', 'Talk message');
    var msg = line('', 'tm-msg');
    function send() {
      var r = store.addTalk(S.identity.callsign, inp.value, 'text', 0);
      msg.textContent = r.error || '';
      if (!r.error) {
        if (speakOn) speak(S.identity.callsign + '. ' + inp.value);
        inp.value = ''; renderAll();
      }
    }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
    form.appendChild(inp);
    var sendB = btn('SEND', send);
    if (S.session.state === 'stopped') { inp.disabled = true; sendB.disabled = true; msg.textContent = 'Session stopped — read-only.'; }
    form.appendChild(sendB);
    body.appendChild(form); body.appendChild(msg);
  }

  /* ---------- REPORTS ---------- */
  function reportText(r) {
    return [r.type + ' REPORT', 'Time: ' + fmtDay(r.at) + ' ' + fmtTime(r.at), 'From: ' + S.identity.callsign,
      'Location: ' + (r.lat != null ? r.lat.toFixed(5) + ', ' + r.lon.toFixed(5) : 'not placed'),
      'Status: ' + r.status, 'Note: ' + (r.note || '—')].join('\n');
  }
  function renderReports(body) {
    body.innerHTML = '';
    body.appendChild(line('Reports are filed from the map: place one and it drops a pin on the board. Reports you file are assembled on this device.', 'tm-dim'));
    var form = document.createElement('div'); form.className = 'tm-form tm-wrap';
    var type = document.createElement('select'); type.className = 'tm-in'; type.setAttribute('aria-label', 'Report type');
    Core.REPORT_TYPES.forEach(function (t) { var o = document.createElement('option'); o.value = t; o.textContent = t; type.appendChild(o); });
    var lat = document.createElement('input'); lat.className = 'tm-in tm-coord'; lat.placeholder = 'Lat'; lat.setAttribute('aria-label', 'Report latitude');
    var lon = document.createElement('input'); lon.className = 'tm-in tm-coord'; lon.placeholder = 'Lon'; lon.setAttribute('aria-label', 'Report longitude');
    var c = mapCenter();
    if (c) { lat.value = c.lat; lon.value = c.lon; }
    form.appendChild(type); form.appendChild(lat); form.appendChild(lon);
    form.appendChild(btn('USE MAP CENTRE', function () {
      var cc = mapCenter();
      msg.textContent = cc ? '' : 'Map centre is not exposed to panels on this surface — type coordinates, or open the board where the map centre is readable.';
      if (cc) { lat.value = cc.lat; lon.value = cc.lon; }
    }));
    body.appendChild(form);
    var note = document.createElement('textarea'); note.className = 'tm-in tm-area'; note.placeholder = 'Note — for MEDEVAC use the 9 lines in order (location · freq/call · patients by precedence · special equipment · patients by type · security · marking · terrain · other).'; note.maxLength = 500; note.setAttribute('aria-label', 'Report note');
    body.appendChild(note);
    var msg = line('', 'tm-msg');
    var createB = btn('FILE REPORT', function () {
      var r = store.addReport(type.value, note.value, lat.value === '' ? null : lat.value, lon.value === '' ? null : lon.value);
      msg.textContent = r.error || '';
      if (r.error) return;
      var rep = r.report;
      if (rep.lat != null && window.BoardPins && typeof window.BoardPins.addAt === 'function') {
        window.BoardPins.addAt([rep.lon, rep.lat], { name: rep.type + ' — ' + fmtTime(rep.at), src: 'team-report' }).then(function () { store.markReportPinned(rep.id); renderAll(); }).catch(function () { renderAll(); });
      } else renderAll();
    });
    if (S.session.state === 'stopped') { createB.disabled = true; msg.textContent = 'Session stopped — read-only.'; }
    body.appendChild(createB); body.appendChild(msg);
    if (window.BoardPins) body.appendChild(line('A report with coordinates drops a pin on the board.', 'tm-dim'));

    if (!S.reports.length) body.appendChild(line('No reports filed yet.', 'tm-dim'));
    S.reports.slice().reverse().forEach(function (r) {
      var card = document.createElement('div'); card.className = 'tm-card';
      card.innerHTML = '<div class="tm-card-head"><b>' + esc(r.type) + '</b> <span class="tm-status">' + esc(r.status) + '</span> <span class="tm-dim">' + fmtDay(r.at) + ' ' + fmtTime(r.at) + '</span></div>' +
        '<div>' + (r.lat != null ? esc(r.lat.toFixed(5) + ', ' + r.lon.toFixed(5)) : 'not placed') + (r.pinned ? ' · pin on board' : '') + '</div>' +
        (r.note ? '<div class="tm-dim">' + esc(r.note) + '</div>' : '');
      var acts = document.createElement('div'); acts.className = 'tm-form';
      var flow = Core.REPORT_FLOW[r.type], i = flow.indexOf(r.status);
      if (i < flow.length - 1) acts.appendChild(btn('MARK ' + flow[i + 1], function () { store.advanceReport(r.id); renderAll(); }));
      acts.appendChild(btn('COPY AS TEXT', function () {
        var done = function () { msg.textContent = 'Copied — formatted for voice-radio readback.'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(reportText(r)).then(done).catch(function () { msg.textContent = 'Clipboard refused by the browser — the report text is: ' + reportText(r).replace(/\n/g, ' · '); });
        else msg.textContent = 'Clipboard API unavailable — the report text is: ' + reportText(r).replace(/\n/g, ' · ');
      }));
      card.appendChild(acts);
      body.appendChild(card);
    });
  }

  /* ---------- VOICE ---------- */
  function renderVoice(body) {
    body.innerHTML = '';
    body.appendChild(line('Every spoken line, newest last. Playback and speech stay on this device.', 'tm-dim'));
    var ctl = document.createElement('div'); ctl.className = 'tm-form';
    var ttsOk = 'speechSynthesis' in window;
    var sp = btn(speakOn ? 'SPOKEN ALERTS · ON' : 'SPOKEN ALERTS · OFF', function () { speakOn = !speakOn; renderAll(); }, speakOn ? 'tm-on' : '');
    if (!ttsOk) { sp.disabled = true; }
    ctl.appendChild(sp);
    ctl.appendChild(btn('TEST LINE', function () {
      if (speak(S.identity.callsign + '. New report filed. Check the Reports section.')) renderAll();
    }));
    body.appendChild(ctl);
    if (!ttsOk) body.appendChild(line('On-device speech (speechSynthesis) is unavailable in this browser — spoken lines cannot play here.', 'tm-err'));
    if (!S.voice.length) body.appendChild(line('Nothing spoken or recorded yet. HOLD TO TALK in Talk, or run the test line.', 'tm-dim'));
    S.voice.slice(-40).forEach(function (v) {
      var row = document.createElement('div'); row.className = 'tm-msg-row';
      row.innerHTML = '<b>' + (v.kind === 'spoken' ? 'SPOKEN' : 'VOICE NOTE') + '</b> <span class="tm-dim">' + fmtTime(v.at) + '</span><div>' + esc(v.text) + '</div>';
      var acts = document.createElement('div'); acts.className = 'tm-form';
      if (audioUrls[v.id]) {
        var play = btn('PLAY', function () { new Audio(audioUrls[v.id]).play(); });
        acts.appendChild(play);
      } else if (v.kind === 'note') acts.appendChild(line('audio kept for this browser session only — it is not in the saved log', 'tm-dim'));
      if (ttsOk && v.kind === 'note') acts.appendChild(btn('SPEAK LINE', function () { if (speak(v.text)) renderAll(); }));
      row.appendChild(acts);
      body.appendChild(row);
    });
  }

  /* ---------- GEOFENCES ---------- */
  function renderGeofences(body) {
    body.innerHTML = '';
    body.appendChild(line('TEAM / SQUAD AUDIENCE · PERSONAL FENCES STAY IN THE REGION PANEL.', 'tm-dim'));
    var form = document.createElement('div'); form.className = 'tm-form tm-wrap';
    var name = document.createElement('input'); name.className = 'tm-in'; name.placeholder = 'Fence name'; name.maxLength = 80; name.setAttribute('aria-label', 'Geofence name');
    var lat = document.createElement('input'); lat.className = 'tm-in tm-coord'; lat.placeholder = 'Lat'; lat.setAttribute('aria-label', 'Geofence latitude');
    var lon = document.createElement('input'); lon.className = 'tm-in tm-coord'; lon.placeholder = 'Lon'; lon.setAttribute('aria-label', 'Geofence longitude');
    var rad = document.createElement('input'); rad.className = 'tm-in tm-coord'; rad.placeholder = 'Radius km'; rad.value = '5'; rad.setAttribute('aria-label', 'Geofence radius in kilometres');
    var c = mapCenter();
    if (c) { lat.value = c.lat; lon.value = c.lon; }
    form.appendChild(name); form.appendChild(lat); form.appendChild(lon); form.appendChild(rad);
    form.appendChild(btn('USE MAP CENTRE', function () {
      var cc = mapCenter();
      msg.textContent = cc ? '' : 'Map centre is not exposed to panels on this surface — type coordinates, or open the board.';
      if (cc) { lat.value = cc.lat; lon.value = cc.lon; }
    }));
    body.appendChild(form);
    var msg = line('', 'tm-msg');
    body.appendChild(btn('CREATE FENCE', function () {
      if (!Core.validLatLon(lat.value, lon.value)) { msg.textContent = 'Enter a valid centre (lat −90…90, lon −180…180).'; return; }
      var rKm = Math.max(1, Math.min(500, Math.round(Number(rad.value) || 0)));
      if (!rKm) { msg.textContent = 'Enter a radius in kilometres.'; return; }
      msg.textContent = 'Creating in the regions engine…';
      api('/api/regions/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value || 'Team fence', shape: { type: 'circle', lat: Number(lat.value), lon: Number(lon.value), radiusKm: rKm } }) }).then(function (r) {
        if (!r.ok || !r.j.region) { msg.textContent = 'Regions engine refused the fence: ' + ((r.j && r.j.error) || ('HTTP ' + r.status)); return; }
        store.addFenceRef(r.j.region.id, r.j.region.name);
        fenceRows[r.j.region.id] = r.j.region;
        name.value = ''; renderAll();
      }).catch(function () { msg.textContent = 'Regions engine unreachable — the fence was NOT created and is not listed as if it were.'; });
    }));
    body.appendChild(msg);

    if (!S.fences.length) body.appendChild(line('No team fences yet. Fences created here appear in REGIONS as drawn areas and in the region alerts engine.', 'tm-dim'));
    S.fences.forEach(function (f) {
      var reg = fenceRows[f.regionId];
      var row = document.createElement('div'); row.className = 'tm-card';
      var shape = reg && reg.shape ? (reg.shape.lat != null ? reg.shape.lat.toFixed(3) + ', ' + reg.shape.lon.toFixed(3) + ' · r ' + (reg.shape.radiusKm || '?') + ' km' : (reg.radiusKm ? 'r ' + reg.radiusKm + ' km' : '')) : '';
      row.innerHTML = '<div class="tm-card-head"><b>' + esc(f.name) + '</b> <span class="tm-dim">' + esc(shape) + (reg ? '' : ' · loading from the regions engine…') + '</span></div>';
      var acts = document.createElement('div'); acts.className = 'tm-form';
      var out = line('', 'tm-dim');
      acts.appendChild(btn('VIEW ALERTS', function () {
        api('/api/regions/' + encodeURIComponent(f.regionId) + '/alerts').then(function (r) {
          if (!r.ok) { out.textContent = 'Alerts lookup failed: ' + ((r.j && r.j.error) || ('HTTP ' + r.status)); return; }
          var n = (r.j.alerts || []).length;
          out.textContent = n + ' alert(s) currently inside this fence · ' + (r.j.delivery || '');
        }).catch(function () { out.textContent = 'Alerts lookup unreachable.'; });
      }));
      acts.appendChild(btn('DELETE FENCE', function () {
        api('/api/regions/custom/' + encodeURIComponent(f.regionId), { method: 'DELETE' }).then(function (r) {
          if (!r.ok) { out.textContent = 'Delete refused: ' + ((r.j && r.j.error) || ('HTTP ' + r.status)); return; }
          store.removeFenceRef(f.regionId); delete fenceRows[f.regionId]; renderAll();
        }).catch(function () { out.textContent = 'Regions engine unreachable — fence not deleted.'; });
      }, 'tm-danger'));
      row.appendChild(acts); row.appendChild(out);
      body.appendChild(row);
    });
  }

  /* ---------- assembly ---------- */
  /* MISSIONS (N12-A): a section inside Team. The working planner lives in
     the Drone Console; here the section shows mission state honestly. */
  function renderMissions(body) {
    body.innerHTML = '';
    body.appendChild(line('Mission planning and flight state live in the Drone Console.', 'tm-dim'));
    var b = btn('OPEN DRONE CONSOLE', function () { if (window.DroneConsole) window.DroneConsole.open(); });
    body.appendChild(b);
    var st = document.createElement('div'); st.className = 'tm-box';
    st.appendChild(line('MISSIONS ON THIS SESSION — none recorded.', 'tm-dim'));
    st.appendChild(line('No aircraft is connected to this session; missions appear here when one is.', 'tm-dim'));
    body.appendChild(st);
  }
  var SECTIONS = [
    ['SESSION', '', renderSession], ['MEMBERS', '', renderMembers], ['TALK', '', renderTalk],
    ['REPORTS', '', renderReports], ['VOICE ALERTS', '', renderVoice], ['MISSIONS', '', renderMissions], ['GEOFENCES', 'TEAM / SQUAD', renderGeofences],
  ];
  var sectionBodies = [];
  function renderAll() {
    if (!root) return;
    SECTIONS.forEach(function (s, i) { s[2](sectionBodies[i]); });
    if (window.CIRail) window.CIRail.setBadge('team', S.members.length + 1 > 1 ? S.members.length + 1 : null);
  }
  function loadMesh() {
    api('/api/mesh/status').then(function (r) {
      mesh.loaded = true; mesh.present = !!(r.j && r.j.present); mesh.status = r.j || null;
      if (root) renderAll();
    }).catch(function () { mesh.loaded = true; mesh.present = false; mesh.status = null; if (root) renderAll(); });
  }
  function loadDelivery() {
    Promise.all([
      api('/api/regions/alerts/prefs'),
      api('/api/regions/alerts/deliveries'),
    ]).then(function (rs) {
      if (!rs[0].ok) { delivery.loaded = true; delivery.error = 'HTTP ' + rs[0].status; }
      else {
        delivery.loaded = true; delivery.error = null;
        delivery.prefs = rs[0].j;
        delivery.deliveries = (rs[1].j && rs[1].j.deliveries) || [];
      }
      if (root) renderAll();
    }).catch(function () { delivery.loaded = true; delivery.error = 'network'; if (root) renderAll(); });
  }
  function loadFences() {
    if (!S.fences.length) return;
    api('/api/regions').then(function (r) {
      var list = (r.j && (r.j.regions || r.j)) || [];
      if (Array.isArray(list)) list.forEach(function (reg) { if (reg && reg.id) fenceRows[reg.id] = reg; });
      if (root) renderAll();
    }).catch(function () {});
  }
  function mount(slotEl) {
    if (!slotEl) return;
    if (built && root && root.parentNode === slotEl) { renderAll(); loadMesh(); loadDelivery(); loadFences(); return; }
    root = document.createElement('div'); root.className = 'tm-root'; root.id = 'ci-team-panel';
    /* Finding 26: sections are TABS, not one endless scroll — one section
       open at a time, chosen from the tab bar. */
    var tabs = document.createElement('div'); tabs.className = 'tm-tabs'; tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    var secs = [];
    sectionBodies = SECTIONS.map(function (s, i) {
      var sec = section(s[0], s[1]);
      sec.style.display = i === 0 ? '' : 'none';
      secs.push(sec);
      var tb = document.createElement('button'); tb.type = 'button'; tb.className = 'tm-tab' + (i === 0 ? ' on' : '');
      tb.textContent = s[0]; tb.setAttribute('role', 'tab');
      tb.addEventListener('click', function () {
        secs.forEach(function (x, j) { x.style.display = j === i ? '' : 'none'; });
        tabs.querySelectorAll('.tm-tab').forEach(function (x, j) { x.classList.toggle('on', j === i); });
      });
      tabs.appendChild(tb);
      root.appendChild(sec);
      return sec._body;
    });
    slotEl.appendChild(root);
    built = true;
    renderAll(); loadMesh(); loadDelivery(); loadFences();
  }

  window.CITeam = {
    mount: mount,
    render: renderAll,
    core: Core,
    store: store,
    state: function () {
      return { members: S.members.length + 1, talk: S.talk.length, reports: S.reports.length, voice: S.voice.length, fences: S.fences.length, session: S.session.state, code: S.session.code, meshPresent: mesh.present };
    },
  };
})();
