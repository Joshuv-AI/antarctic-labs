/* TEAM PANEL — RESTORED to the picks (fidelity program Phase 2, lane R-A,
 * 2027-01-01). The ledger is law (FIDELITY-LEDGER §D + FA §§1–3):
 *
 *   Shell = Team Option B: ONE wide panel docked RIGHT over the board,
 *   ONE scroll column stacking the sections in the locked order —
 *   Session · Members · Missions · Talk · Reports · Voice · Geofences.
 *   (The 7-tab swap documented here in the fix pass — "Finding 26:
 *   sections are TABS" — is reverted by the operator's 2027-01-01 order:
 *   restore the picked UIs. Option B's column IS the pick.)
 *
 *   Interiors are the picked TacSync forms, moved not redesigned:
 *   T8-C (CHECK NOW banner + vitals rows, PTT block, join code + QR),
 *   T3-C (Voice transcript + PAUSE VOICE / REPEAT LAST), T5-B (report
 *   flow leads with placing the point on the board; the structured
 *   template rides the placed point) + T5-C (agent assembly as the
 *   enhanced tier row), T4-C fences (list-first, create via the board),
 *   N12-A (Missions as a section inside Team: mission card, H-hour,
 *   phase chips, readiness checklist, START MISSION, SHARE AS TAK
 *   PACKAGE).
 *
 *   Honesty, pattern A: no explanatory paragraphs anywhere — a missing
 *   feed/transport/model is ONE line at the spot. Nothing is simulated:
 *   vitals render only from real member data, the CHECK NOW banner
 *   fires only from that data (hr >= 145 rule), mesh state is read from
 *   /api/mesh/*, the QR is a genuine QR encoding the session code.
 *
 * The pure store core below is shared with src/team.test.js via the
 * module.exports guard.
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
  var MEDEVAC_LINES = [
    'Location', 'Freq + callsign', 'Patients by precedence', 'Special equipment',
    'Patients by type', 'Security at pickup', 'Marking', 'Terrain', 'Other',
  ];
  var ROLES = ['LEAD', 'MEMBER', 'MEDIC', 'OBSERVER'];
  var SESSION_STATES = ['standby', 'ongoing', 'stopped'];
  var MISSION_PHASES = ['READY', 'INFIL', 'APPROACH', 'OBJ', 'EXFIL', 'AAR'];
  var MISSION_CHECKS = ['map', 'plan', 'team', 'battery'];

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
  function numOrNull(v) { var n = Number(v); return isFinite(n) && v !== null && v !== '' ? n : null; }

  function defaultState() {
    return {
      v: 1,
      identity: { id: genId('m'), callsign: 'LOCAL-' + String(100 + rnd(900)), role: 'LEAD' },
      session: { code: genCode(), state: 'standby', createdAt: Date.now() },
      members: [],        // {id, callsign, role, notify, hr, posAgeS, place, checkNow}
      talk: [],           // {id, at, from, text, kind: 'text'|'voice', durS, audience}
      reports: [],        // {id, at, type, status, lat, lon, note, pinned}
      voice: [],          // {id, at, kind: 'note'|'spoken', text, durS}
      fences: [],         // {regionId, name} — geometry lives in the regions engine
      mission: null,      // {id, name, hAt, phase, checks:{map,plan,team,battery}, startedAt}
    };
  }

  function sanitizeMember(m) {
    return {
      id: cleanText(m.id, 60) || genId('m'), callsign: cleanText(m.callsign, 40),
      role: ROLES.indexOf(m.role) >= 0 ? m.role : 'MEMBER', notify: !!m.notify,
      hr: numOrNull(m.hr), posAgeS: numOrNull(m.posAgeS),
      place: cleanText(m.place, 60), checkNow: !!m.checkNow,
    };
  }
  function sanitizeMission(raw) {
    if (!raw || typeof raw !== 'object' || !cleanText(raw.name, 80)) return null;
    var checks = {};
    MISSION_CHECKS.forEach(function (k) { checks[k] = !!(raw.checks && raw.checks[k]); });
    return {
      id: cleanText(raw.id, 60) || genId('ms'),
      name: cleanText(raw.name, 80),
      hAt: Number(raw.hAt) || null,
      phase: MISSION_PHASES.indexOf(raw.phase) >= 0 ? raw.phase : 'READY',
      checks: checks,
      startedAt: Number(raw.startedAt) || null,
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
    out.members = (Array.isArray(raw.members) ? raw.members : []).filter(function (m) { return m && cleanText(m.callsign, 40); }).map(sanitizeMember).slice(0, 64);
    out.talk = (Array.isArray(raw.talk) ? raw.talk : []).filter(function (m) { return m && (cleanText(m.text, 500) || m.kind === 'voice'); }).map(function (m) {
      return { id: cleanText(m.id, 60) || genId('t'), at: Number(m.at) || Date.now(), from: cleanText(m.from, 40) || '—', text: cleanText(m.text, 500), kind: m.kind === 'voice' ? 'voice' : 'text', durS: Number(m.durS) || 0, audience: m.audience === 'lead' ? 'lead' : 'all' };
    }).slice(-300);
    out.reports = (Array.isArray(raw.reports) ? raw.reports : []).filter(function (r) { return r && REPORT_TYPES.indexOf(r.type) >= 0; }).map(function (r) {
      var flow = REPORT_FLOW[r.type];
      return { id: cleanText(r.id, 60) || genId('r'), at: Number(r.at) || Date.now(), type: r.type, status: flow.indexOf(r.status) >= 0 ? r.status : flow[0], lat: validLatLon(r.lat, r.lon) ? Number(r.lat) : null, lon: validLatLon(r.lat, r.lon) ? Number(r.lon) : null, note: cleanText(r.note, 900), pinned: !!r.pinned };
    }).slice(-100);
    out.voice = (Array.isArray(raw.voice) ? raw.voice : []).filter(function (v) { return v && cleanText(v.text, 300); }).map(function (v) {
      return { id: cleanText(v.id, 60) || genId('v'), at: Number(v.at) || Date.now(), kind: v.kind === 'spoken' ? 'spoken' : 'note', text: cleanText(v.text, 300), durS: Number(v.durS) || 0 };
    }).slice(-100);
    out.fences = (Array.isArray(raw.fences) ? raw.fences : []).filter(function (f) { return f && cleanText(f.regionId, 80); }).map(function (f) {
      return { regionId: cleanText(f.regionId, 80), name: cleanText(f.name, 80) };
    }).slice(0, 64);
    out.mission = sanitizeMission(raw.mission);
    return out;
  }

  /* CHECK NOW rule (T8-C): a member is flagged when their real data says
     so — an explicit checkNow flag, or a heart rate at/above 145. */
  function checkNowMembers(state) {
    return (state.members || []).filter(function (m) { return m.checkNow || (m.hr != null && m.hr >= 145); });
  }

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
        var m = sanitizeMember({ id: genId('m'), callsign: callsign, role: role, notify: false });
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
        if (!m) return { error: 'no such member' };
        m.notify = !!on; save(); return { ok: true };
      },
      addTalk: function (from, text, kind, durS, audience) {
        if (S.session.state === 'stopped') return { error: 'session stopped — read-only' };
        text = cleanText(text, 500);
        if (!text && kind !== 'voice') return { error: 'message required' };
        var m = { id: genId('t'), at: Date.now(), from: cleanText(from, 40) || S.identity.callsign, text: text, kind: kind === 'voice' ? 'voice' : 'text', durS: Number(durS) || 0, audience: audience === 'lead' ? 'lead' : 'all' };
        S.talk.push(m); if (S.talk.length > 300) S.talk = S.talk.slice(-300);
        save(); return { ok: true, message: m };
      },
      addReport: function (type, note, lat, lon) {
        if (S.session.state === 'stopped') return { error: 'session stopped — read-only' };
        if (REPORT_TYPES.indexOf(type) < 0) return { error: 'bad report type' };
        var hasLoc = lat !== null && lat !== undefined && lat !== '' && validLatLon(lat, lon);
        var r = { id: genId('r'), at: Date.now(), type: type, status: REPORT_FLOW[type][0], lat: hasLoc ? Number(lat) : null, lon: hasLoc ? Number(lon) : null, note: cleanText(note, 900), pinned: false };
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
      setMission: function (name, hAt) {
        name = cleanText(name, 80);
        if (!name) return { error: 'mission name required' };
        S.mission = { id: genId('ms'), name: name, hAt: Number(hAt) || null, phase: 'READY', checks: { map: false, plan: false, team: false, battery: false }, startedAt: null };
        save(); return { ok: true, mission: S.mission };
      },
      clearMission: function () { S.mission = null; save(); return { ok: true }; },
      setMissionPhase: function (phase) {
        if (!S.mission || MISSION_PHASES.indexOf(phase) < 0) return { error: 'no mission / bad phase' };
        S.mission.phase = phase; save(); return { ok: true };
      },
      toggleMissionCheck: function (key) {
        if (!S.mission || MISSION_CHECKS.indexOf(key) < 0) return { error: 'no mission / bad check' };
        S.mission.checks[key] = !S.mission.checks[key]; save(); return { ok: true, on: S.mission.checks[key] };
      },
      startMission: function () {
        if (!S.mission) return { error: 'no mission' };
        S.mission.startedAt = Date.now();
        if (S.mission.phase === 'READY') S.mission.phase = 'INFIL';
        save(); return { ok: true, mission: S.mission };
      },
      roster: function () { return S.members.filter(function (m) { return m.notify; }); },
    };
  }

  /* ================= QR encoder (genuine QR, byte mode, ECC M) ======
   * Minimal standard QR generator (ISO 18004): versions 1–6, error
   * level M, mask chosen by the four penalty rules. qrEncode(text)
   * returns {version, size, mask, modules} with modules a size×size
   * array of 0/1 (no quiet zone — the renderer adds it). Exported so
   * the test suite can round-trip it: unmask, read the codewords back
   * out of the matrix, check Reed–Solomon syndromes, decode the text. */
  var QR_EC = [ // [blocks, ecPerBlock, dataPerBlock] for level M, v1..v6
    [1, 10, 16], [1, 16, 28], [1, 26, 44], [2, 18, 32], [2, 24, 43], [4, 16, 27],
  ];
  var QR_ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];
  var GF_EXP = [], GF_LOG = [];
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();
  function gfMul(a, b) { return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; }
  function rsGenerator(deg) {
    // ∏(x + α^i), i = 0..deg-1 — coefficients highest-degree first.
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }
  function rsEncode(data, gen) {
    var res = new Array(gen.length - 1).fill(0);
    data.forEach(function (b) {
      var factor = b ^ res.shift(); res.push(0);
      for (var i = 0; i < res.length; i++) res[i] ^= gfMul(gen[i + 1], factor);
    });
    return res;
  }
  function qrDataCodewords(bytes, version) {
    var spec = QR_EC[version - 1];
    var totalData = spec[0] * spec[2];
    var bits = [];
    function push(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); }
    push(0x4, 4); push(bytes.length, 8);
    bytes.forEach(function (b) { push(b, 8); });
    var cap = totalData * 8;
    if (bits.length > cap) return null;
    push(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    var out = [];
    for (var i = 0; i < bits.length; i += 8) {
      var v = 0; for (var j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      out.push(v);
    }
    for (var p = 0xec; out.length < totalData; p ^= 0xec ^ 0x11) out.push(p);
    return out;
  }
  function qrInterleave(dataCw, version) {
    var spec = QR_EC[version - 1], blocks = spec[0], ecLen = spec[1], dpb = spec[2];
    var gen = rsGenerator(ecLen);
    var dataBlocks = [], ecBlocks = [];
    for (var b = 0; b < blocks; b++) {
      var d = dataCw.slice(b * dpb, (b + 1) * dpb);
      dataBlocks.push(d); ecBlocks.push(rsEncode(d, gen));
    }
    var out = [], i;
    for (i = 0; i < dpb; i++) dataBlocks.forEach(function (d) { out.push(d[i]); });
    for (i = 0; i < ecLen; i++) ecBlocks.forEach(function (d) { out.push(d[i]); });
    return out;
  }
  function qrFormatBits(mask) {
    var d = mask; // level M indicator bits are 00
    var rem = d;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    return (((d << 10) | rem) ^ 0x5412) >>> 0;
  }
  function qrBuildMatrix(codewords, version, mask) {
    var size = 17 + 4 * version;
    var m = [], reserved = [];
    for (var y = 0; y < size; y++) { m.push(new Array(size).fill(0)); reserved.push(new Array(size).fill(false)); }
    function set(x, y, v, res) { if (x >= 0 && x < size && y >= 0 && y < size) { m[y][x] = v; if (res) reserved[y][x] = true; } }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var x = cx + dx, y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, (dist === 3 || dist <= 1) ? 1 : 0, true);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    for (var i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0 ? 1 : 0, true); set(6, i, i % 2 === 0 ? 1 : 0, true); }
    QR_ALIGN[version - 1].forEach(function (ax) {
      QR_ALIGN[version - 1].forEach(function (ay) {
        if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          set(ax + dx, ay + dy, (dist === 2 || dist === 0) ? 1 : 0, true);
        }
      });
    });
    set(8, size - 8, 1, true); // dark module
    // reserve format areas
    for (var f = 0; f < 9; f++) { reserved[8][f] = true; reserved[f][8] = true; }
    for (var f2 = 0; f2 < 8; f2++) { reserved[8][size - 1 - f2] = true; reserved[size - 1 - f2][8] = true; }
    // place data, zigzag from bottom-right, skipping column 6
    var bits = [];
    codewords.forEach(function (cw) { for (var b = 7; b >= 0; b--) bits.push((cw >> b) & 1); });
    var idx = 0, upward = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (var k = 0; k < size; k++) {
        var row = upward ? size - 1 - k : k;
        for (var c = 0; c < 2; c++) {
          var x = col - c;
          if (reserved[row][x]) continue;
          var bit = idx < bits.length ? bits[idx++] : 0;
          var masked = bit;
          switch (mask) {
            case 0: if ((row + x) % 2 === 0) masked ^= 1; break;
            case 1: if (row % 2 === 0) masked ^= 1; break;
            case 2: if (x % 3 === 0) masked ^= 1; break;
            case 3: if ((row + x) % 3 === 0) masked ^= 1; break;
            case 4: if ((Math.floor(row / 2) + Math.floor(x / 3)) % 2 === 0) masked ^= 1; break;
            case 5: if (((row * x) % 2) + ((row * x) % 3) === 0) masked ^= 1; break;
            case 6: if ((((row * x) % 2) + ((row * x) % 3)) % 2 === 0) masked ^= 1; break;
            case 7: if ((((row + x) % 2) + ((row * x) % 3)) % 2 === 0) masked ^= 1; break;
          }
          m[row][x] = masked;
        }
      }
      upward = !upward;
    }
    // format information
    var fmt = qrFormatBits(mask);
    function fbit(i) { return (fmt >> i) & 1; }
    for (var a = 0; a <= 5; a++) set(8, a, fbit(a), true);
    set(8, 7, fbit(6), true); set(8, 8, fbit(7), true); set(7, 8, fbit(8), true);
    for (var b2 = 9; b2 < 15; b2++) set(14 - b2, 8, fbit(b2), true);
    for (var c2 = 0; c2 < 8; c2++) set(size - 1 - c2, 8, fbit(c2), true);
    for (var d2 = 8; d2 < 15; d2++) set(8, size - 15 + d2, fbit(d2), true);
    set(8, size - 8, 1, true);
    return m;
  }
  function qrPenalty(m) {
    var size = m.length, pen = 0, x, y, i, j;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) { // rule 2: 2x2 blocks
      if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) pen += 3;
    }
    function runs(get) {
      var p = 0, run = 1;
      for (i = 1; i <= size; i++) {
        if (i < size && get(i) === get(i - 1)) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      return p;
    }
    for (i = 0; i < size; i++) { // rule 1: runs in rows + columns
      pen += runs(function (k) { return m[i][k]; });
      pen += runs(function (k) { return m[k][i]; });
    }
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) { // rule 3: finder-like patterns
      var pat = [1, 0, 1, 1, 1, 0, 1];
      function matchAt(get) { for (var q = 0; q < 7; q++) if (get(q) !== pat[q]) return false; return true; }
      if (x + 6 < size && matchAt(function (q) { return m[y][x + q]; })) {
        var before = x >= 4 && [0, 0, 0, 0].every(function (_, q) { return m[y][x - 4 + q] === 0; });
        var after = x + 10 < size && [0, 0, 0, 0].every(function (_, q) { return m[y][x + 7 + q] === 0; });
        if (before || after) pen += 40;
      }
      if (y + 6 < size && matchAt(function (q) { return m[y + q][x]; })) {
        var b4 = y >= 4 && [0, 0, 0, 0].every(function (_, q) { return m[y - 4 + q][x] === 0; });
        var af = y + 10 < size && [0, 0, 0, 0].every(function (_, q) { return m[y + 7 + q][x] === 0; });
        if (b4 || af) pen += 40;
      }
    }
    var dark = 0; // rule 4: dark ratio
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) dark += m[y][x];
    var ratio = dark * 100 / (size * size);
    pen += Math.floor(Math.abs(ratio - 50) / 5) * 10;
    return pen;
  }
  function qrEncode(text) {
    var bytes = [];
    var str = String(text == null ? '' : text);
    for (var i = 0; i < str.length; i++) { // UTF-8
      var c = str.codePointAt(i);
      if (c > 0xffff) i++;
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) { bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else if (c < 0x10000) { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
      else { bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }
    for (var version = 1; version <= 6; version++) {
      var dataCw = qrDataCodewords(bytes, version);
      if (!dataCw) continue;
      var all = qrInterleave(dataCw, version);
      var best = null, bestPen = Infinity;
      for (var mask = 0; mask < 8; mask++) {
        var mat = qrBuildMatrix(all, version, mask);
        var p = qrPenalty(mat);
        if (p < bestPen) { bestPen = p; best = { version: version, size: 17 + 4 * version, mask: mask, modules: mat }; }
      }
      return best;
    }
    return null;
  }

  var Core = { KEY: KEY, REPORT_TYPES: REPORT_TYPES, REPORT_FLOW: REPORT_FLOW, MEDEVAC_LINES: MEDEVAC_LINES, ROLES: ROLES, SESSION_STATES: SESSION_STATES, MISSION_PHASES: MISSION_PHASES, MISSION_CHECKS: MISSION_CHECKS, genCode: genCode, cleanText: cleanText, validLatLon: validLatLon, defaultState: defaultState, sanitize: sanitize, createStore: createStore, checkNowMembers: checkNowMembers, qrEncode: qrEncode };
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
  var drones = { loaded: false, fleet: null, error: null };
  var fenceRows = {};   // regionId -> region record from /api/regions
  /* Verdict round (2027-01-01, lane TEAM-MESH): section navigation —
     one section open at a time, Mesh first; TAK section hosts the TAK
     Tech Bridge module (moved out of Tools) at #ci-tak-mount. */
  var activeSection = 'mesh';
  var meshDetail = { loaded: false, node: null, neighbors: [], messages: [], reports: [], tags: null, family: null, swept: null, sensors: [], inferences: [], tab: 'public', dmPeer: null, drawKind: null, drawPts: null, status: '' };
  var takMounted = false;
  var audioUrls = {};    // voice entry id -> object URL (this session only)
  var speakOn = false, voicePaused = false;
  var talkAudience = 'all';
  var reportPoint = null;   // {lat, lon} placed on the board (Reports lead step)
  var reportType = 'MEDEVAC';
  var fencePoint = null;    // {lat, lon} placed on the board (Geofences create)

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
  /* Draw-in: the next click on the board places the point. One-shot. */
  function placeOnBoard(cb, msgEl) {
    var m = window.__boardMap;
    if (!m || typeof m.once !== 'function') {
      if (msgEl) msgEl.textContent = 'Board map is not live on this surface — use map centre instead.';
      var c = mapCenter(); if (c) cb(c);
      return;
    }
    if (msgEl) msgEl.textContent = 'Tap the board to place the point.';
    try { m.getCanvas().style.cursor = 'crosshair'; } catch (e) {}
    m.once('click', function (ev) {
      try { m.getCanvas().style.cursor = ''; } catch (e) {}
      if (ev && ev.lngLat) cb({ lat: +ev.lngLat.lat.toFixed(5), lon: +ev.lngLat.lng.toFixed(5) });
    });
  }
  function dropPin(lat, lon, name) {
    if (window.BoardPins && typeof window.BoardPins.addAt === 'function') {
      return window.BoardPins.addAt([lon, lat], { name: name, src: 'team-report' }).catch(function () {});
    }
    return Promise.resolve();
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
    if (!('speechSynthesis' in window) || voicePaused) return false;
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
      csMsg.textContent = r.error || 'Callsign set.';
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

    /* Join block (T8-C): session code + a REAL QR encoding the code. */
    var join = document.createElement('div'); join.className = 'tm-join';
    var qrEl = document.createElement('div'); qrEl.className = 'tm-qr'; qrEl.setAttribute('role', 'img');
    qrEl.setAttribute('aria-label', 'QR code for session code ' + S.session.code);
    var enc = Core.qrEncode(S.session.code);
    if (enc) {
      var q = 4, size = enc.size + q * 2;
      qrEl.style.gridTemplateColumns = 'repeat(' + size + ', 4px)';
      for (var gy = 0; gy < size; gy++) for (var gx = 0; gx < size; gx++) {
        var cell = document.createElement('i');
        var mx = gx - q, my = gy - q;
        if (mx >= 0 && my >= 0 && mx < enc.size && my < enc.size && enc.modules[my][mx]) cell.className = 'on';
        qrEl.appendChild(cell);
      }
    }
    var jt = document.createElement('div'); jt.className = 'tm-join-txt';
    jt.innerHTML = '<div class="tm-k">JOIN WITH CODE</div><div class="tm-join-code">' + esc(S.session.code) + '</div>' +
      '<div class="tm-dim">Session link transport is not connected in this build.</div>';
    join.appendChild(qrEl); join.appendChild(jt); body.appendChild(join);

    /* mesh presence + bridge sweep — the mesh module's real state */
    var meshBox = document.createElement('div'); meshBox.className = 'tm-box';
    if (!mesh.loaded) meshBox.appendChild(line('MESH NODE — checking…', 'tm-dim'));
    else if (!mesh.present) {
      meshBox.appendChild(line('MESH NODE — none detected.', 'tm-dim'));
      meshBox.appendChild(line('BRIDGE SWEEP — unavailable: no node.', 'tm-dim'));
    } else {
      var st = mesh.status || {};
      meshBox.appendChild(line('MESH NODE — present · transport ' + (st.transport || '—') + (st.simulated ? ' · SIMULATED' : '') + ' · position sharing ' + (st.positionSharing || '—') + ' · ' + (st.neighbors || 0) + ' neighbours · ' + (st.reportsActive || 0) + ' active mesh reports', ''));
      if (window.MeshPanel) meshBox.appendChild(btn('OPEN MESH PANEL', function () { window.MeshPanel.toggle(true); var p = document.getElementById('mesh-panel'); if (p) p.hidden = false; }));
    }
    body.appendChild(meshBox);

    var takRow = document.createElement('div'); takRow.className = 'tm-form';
    takRow.appendChild(line('TAK BRIDGE — lives in the TAK section of this panel.', 'tm-dim'));
    takRow.appendChild(btn('GO TO TAK', function () { showSection('tak'); }));
    body.appendChild(takRow);

    /* notify roster + delivery rows (sweep fold-in, kept in Session) */
    body.appendChild(line('NOTIFY ROSTER', 'tm-k'));
    var roster = store.roster();
    if (!roster.length) body.appendChild(line('Roster empty — mark NOTIFY on a member below.', 'tm-dim'));
    roster.forEach(function (m) { body.appendChild(line(m.callsign + ' · ' + m.role, '')); });
    var dBox = document.createElement('div'); dBox.className = 'tm-box';
    if (!delivery.loaded) dBox.appendChild(line('DELIVERY — loading…', 'tm-dim'));
    else if (delivery.error) dBox.appendChild(line('DELIVERY — alert engine unreachable (' + delivery.error + ').', 'tm-dim'));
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
        }).catch(function () { dBox.appendChild(line('Delivery settings unreachable — nothing changed.', 'tm-err')); });
      }));
    }
    body.appendChild(dBox);
  }

  /* ---------- MEMBERS (T8-C) ---------- */
  function renderMembers(body) {
    body.innerHTML = '';
    /* CHECK NOW banner slot at the section head — fires only from real
       member data (checkNow flag or hr >= 145). */
    var flagged = Core.checkNowMembers(S);
    if (flagged.length) {
      var ban = document.createElement('div'); ban.className = 'tm-checknow';
      ban.textContent = '⚠ CHECK NOW — ' + flagged.map(function (m) { return m.callsign + (m.hr != null ? ' · HR ' + m.hr : '') + (m.posAgeS != null ? ' · position ' + m.posAgeS + ' s old' : ''); }).join(' · ');
      body.appendChild(ban);
    }
    var anyVitals = S.members.some(function (m) { return m.hr != null; });
    var vhead = document.createElement('div'); vhead.className = 'tm-row';
    vhead.innerHTML = '<span class="tm-k">VITALS</span>' + (anyVitals ? '<span class="tm-dim">VITALS RIDE WITH POSITION</span>' : '<span class="tm-vit-chip">NO DEVICE FEED CONNECTED</span>');
    body.appendChild(vhead);

    function memberRow(m, opts) {
      var isFlag = opts.self ? false : (m.checkNow || (m.hr != null && m.hr >= 145));
      var r = document.createElement('div'); r.className = 'tm-member';
      var main = document.createElement('div'); main.className = 'tm-member-main';
      var dotCls = isFlag ? 'tm-dot tm-dot-red' : (m.posAgeS != null && m.posAgeS > 30 ? 'tm-dot tm-dot-stale' : 'tm-dot tm-dot-live');
      var sub = esc(m.role) + (m.posAgeS != null ? ' · pos ' + m.posAgeS + ' s ago' : ' · pos —') + (m.place ? ' · ' + esc(m.place) : '') + (opts.self ? ' · THIS DEVICE' : '');
      main.innerHTML = '<div class="tm-member-name"><span class="' + dotCls + '"></span><b>' + esc(m.callsign) + '</b></div>' +
        '<div class="tm-dim">' + sub + '</div>' +
        (isFlag ? '<span class="tm-rowchip">CHECK NOW · HR > 145 FOR 3 MIN</span>' : '');
      r.appendChild(main);
      var right = document.createElement('div'); right.className = 'tm-member-hr';
      right.innerHTML = '<div class="tm-hr-num' + (isFlag ? ' tm-hr-hot' : '') + '">' + (m.hr != null ? m.hr : '—') + '</div>' +
        '<div class="tm-dim tm-hr-sub">' + (m.hr != null ? 'BPM · LIVE' : 'BPM · —') + '</div>';
      r.appendChild(right);
      if (!opts.self) {
        var acts = document.createElement('div'); acts.className = 'tm-form tm-member-acts';
        var lab = document.createElement('label'); lab.className = 'tm-check';
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!m.notify;
        cb.addEventListener('change', function () { store.setNotify(m.id, cb.checked); renderAll(); });
        lab.appendChild(cb); lab.appendChild(document.createTextNode(' NOTIFY'));
        acts.appendChild(lab);
        acts.appendChild(btn('REMOVE', function () { store.removeMember(m.id); renderAll(); }, 'tm-danger'));
        r.appendChild(acts);
      }
      return r;
    }
    body.appendChild(memberRow({ callsign: S.identity.callsign, role: S.identity.role, hr: null, posAgeS: null, place: '' }, { self: true }));
    S.members.forEach(function (m) { body.appendChild(memberRow(m, {})); });
    if (!S.members.length) body.appendChild(line('No team members yet — add a callsign below.', 'tm-dim'));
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

  /* ---------- MISSIONS (N12-A) ---------- */
  function fmtCountdown(hAt) {
    if (!hAt) return 'H-HOUR NOT SET';
    var d = new Date(hAt);
    var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var diff = hAt - Date.now();
    if (diff <= 0) return 'H-HOUR ' + hh + ' · PASSED';
    var mins = Math.round(diff / 60000);
    var txt = mins >= 60 ? 'IN ' + Math.floor(mins / 60) + ' H ' + ('0' + (mins % 60)).slice(-2) : 'IN ' + mins + ' MIN';
    return 'H-HOUR ' + hh + ' · ' + txt;
  }
  function renderMissions(body) {
    body.innerHTML = '';
    var head = document.createElement('div'); head.className = 'tm-row';
    head.innerHTML = '<span class="tm-k">MISSIONS</span><span class="tm-dim">' + (S.mission ? '1 ACTIVE' + (S.mission.hAt ? ' · H-HOUR SET' : '') : 'NONE ACTIVE') + '</span>';
    body.appendChild(head);
    /* aircraft state — real, from the drone bridge */
    if (!drones.loaded) body.appendChild(line('AIRCRAFT — checking…', 'tm-dim'));
    else if (drones.error) body.appendChild(line('AIRCRAFT — state unavailable (' + drones.error + ').', 'tm-dim'));
    else {
      var fleet = drones.fleet || [];
      var conn = fleet.filter(function (a) { return a.connected; });
      body.appendChild(line(fleet.length ? 'AIRCRAFT — ' + conn.length + ' of ' + fleet.length + ' connected.' : 'AIRCRAFT — none connected.', 'tm-dim'));
    }
    if (!S.mission) {
      body.appendChild(line('No mission on this session.', 'tm-dim'));
      var form = document.createElement('div'); form.className = 'tm-form tm-wrap';
      var nm = document.createElement('input'); nm.className = 'tm-in tm-grow'; nm.placeholder = 'Mission name'; nm.maxLength = 80; nm.setAttribute('aria-label', 'Mission name');
      var ht = document.createElement('input'); ht.type = 'time'; ht.className = 'tm-in'; ht.setAttribute('aria-label', 'H-hour');
      var mmsg = line('', 'tm-msg');
      form.appendChild(nm); form.appendChild(ht);
      form.appendChild(btn('CREATE MISSION', function () {
        var hAt = null;
        if (ht.value) { var p = ht.value.split(':'); var d = new Date(); d.setHours(Number(p[0]), Number(p[1]), 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); hAt = d.getTime(); }
        var r = store.setMission(nm.value, hAt);
        mmsg.textContent = r.error || '';
        if (!r.error) renderAll();
      }));
      body.appendChild(form); body.appendChild(mmsg);
      return;
    }
    var ms = S.mission;
    var card = document.createElement('div'); card.className = 'tm-mission';
    var chead = document.createElement('div'); chead.className = 'tm-mission-head';
    chead.innerHTML = '<b>' + esc(ms.name) + '</b><span class="tm-hhour">' + esc(fmtCountdown(ms.hAt)) + '</span>';
    card.appendChild(chead);
    var chips = document.createElement('div'); chips.className = 'tm-phases';
    Core.MISSION_PHASES.forEach(function (ph) {
      var c = btn(ph, function () { store.setMissionPhase(ph); renderAll(); }, 'tm-phase' + (ms.phase === ph ? ' tm-phase-on' : ''));
      chips.appendChild(c);
    });
    card.appendChild(chips);
    var checkLabels = {
      map: 'Offline map · area pack on device',
      plan: 'Plan · route + report drafted',
      team: 'Team · ' + (S.members.length + 1) + ' on the roster checked in',
      battery: 'Battery · swap anything under 20% before start',
    };
    Core.MISSION_CHECKS.forEach(function (k) {
      var lab = document.createElement('label'); lab.className = 'tm-check tm-mcheck';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!ms.checks[k];
      cb.addEventListener('change', function () { store.toggleMissionCheck(k); renderAll(); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + checkLabels[k]));
      card.appendChild(lab);
    });
    var acts = document.createElement('div'); acts.className = 'tm-form';
    var smsg = line('', 'tm-msg');
    acts.appendChild(btn(ms.startedAt ? 'MISSION STARTED · ' + fmtTime(ms.startedAt) : 'START MISSION', function () {
      store.startMission(); renderAll();
    }, 'tm-on'));
    acts.appendChild(btn('SHARE AS TAK PACKAGE', function () {
      var txt = missionText(ms);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { smsg.textContent = 'TAK package copied as text — no TAK bridge connected.'; }).catch(function () { smsg.textContent = txt; });
      else smsg.textContent = txt;
    }));
    acts.appendChild(btn('END', function () { store.clearMission(); renderAll(); }, 'tm-danger'));
    card.appendChild(acts); card.appendChild(smsg);
    body.appendChild(card);
  }
  function missionText(ms) {
    var done = Core.MISSION_CHECKS.filter(function (k) { return ms.checks[k]; }).length;
    return ['MISSION · ' + ms.name, fmtCountdown(ms.hAt), 'Phase: ' + ms.phase,
      'Readiness: ' + done + ' of ' + Core.MISSION_CHECKS.length + ' checks',
      'Session: ' + S.session.code + ' · Lead: ' + S.identity.callsign].join('\n');
  }

  /* ---------- TALK (T8-C PTT block + mesh chat) ---------- */
  var recorder = null, recChunks = [], recStart = 0, recStream = null;
  function stopRecorder() {
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch (e) {} }
    if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
  }
  function renderTalk(body) {
    body.innerHTML = '';
    /* PTT block (T8-C form): HOLD TO TALK · ALL / LEAD ONLY, mesh line. */
    var ptt = document.createElement('div'); ptt.className = 'tm-box';
    var prow = document.createElement('div'); prow.className = 'tm-form';
    var hold = btn('♪ HOLD TO TALK · ALL', function () {});
    hold.className += ' tm-ptt';
    var leadBtn = btn('LEAD ONLY', function () {
      talkAudience = talkAudience === 'lead' ? 'all' : 'lead'; renderAll();
    }, talkAudience === 'lead' ? 'tm-on' : '');
    prow.appendChild(hold); prow.appendChild(leadBtn);
    ptt.appendChild(prow);
    ptt.appendChild(line('Voice rides the mesh · short bursts, store-and-forward', 'tm-dim'));
    if (!mesh.present) ptt.appendChild(line('No mesh transport — hold records a voice note on this device.', 'tm-dim'));
    var pttMsg = line('', 'tm-msg');
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      hold.disabled = true;
      pttMsg.textContent = 'Voice recording unavailable in this browser — text talk below still works.';
    } else if (S.session.state === 'stopped') {
      hold.disabled = true;
      pttMsg.textContent = 'Session stopped — read-only.';
    } else {
      hold.textContent = talkAudience === 'lead' ? '♪ HOLD TO TALK · LEAD' : '♪ HOLD TO TALK · ALL';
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
            store.addTalk(S.identity.callsign, '', 'voice', dur, talkAudience);
            if (v.ok) audioUrls[v.entry.id] = URL.createObjectURL(blob);
            recorder = null; stopRecorder(); renderAll();
          };
          recorder.start();
          hold.textContent = '● RECORDING — RELEASE TO SEND';
        }).catch(function () { pttMsg.textContent = 'Microphone unavailable or denied — no recording made.'; });
      };
      var endRec = function () { if (recorder) stopRecorder(); };
      hold.addEventListener('pointerdown', startRec);
      hold.addEventListener('pointerup', endRec);
      hold.addEventListener('pointerleave', endRec);
    }
    ptt.appendChild(pttMsg);
    body.appendChild(ptt);

    /* mesh chat under the PTT block */
    var chatHead = document.createElement('div'); chatHead.className = 'tm-form';
    chatHead.appendChild(line(mesh.present ? 'MESH CHAT' : 'LOCAL CHAT', 'tm-k'));
    if (mesh.present && window.MeshPanel) chatHead.appendChild(btn('OPEN MESH PANEL', function () { window.MeshPanel.toggle(true); var p = document.getElementById('mesh-panel'); if (p) p.hidden = false; }));
    body.appendChild(chatHead);
    var log = document.createElement('div'); log.className = 'tm-log';
    if (!S.talk.length) log.appendChild(line('No messages yet.', 'tm-dim'));
    S.talk.slice(-60).forEach(function (m) {
      var d = document.createElement('div'); d.className = 'tm-msg-row';
      d.innerHTML = '<b>' + esc(m.from) + '</b> <span class="tm-dim">' + fmtTime(m.at) + (m.audience === 'lead' ? ' · LEAD ONLY' : '') + '</span><div>' + (m.kind === 'voice' ? '🎙 voice note · ' + (m.durS || 0) + 's — playback is in VOICE below' : esc(m.text)) + '</div>';
      log.appendChild(d);
    });
    body.appendChild(log);

    var form = document.createElement('div'); form.className = 'tm-form';
    var inp = document.createElement('input'); inp.className = 'tm-in tm-grow'; inp.placeholder = 'Message the channel…'; inp.maxLength = 500; inp.setAttribute('aria-label', 'Talk message');
    var msg = line('', 'tm-msg');
    function send() {
      var r = store.addTalk(S.identity.callsign, inp.value, 'text', 0, talkAudience);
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

  /* ---------- REPORTS (T5-B draw-in lead + T5-C agent tier row) ---------- */
  function reportText(r) {
    return [r.type + ' REPORT', 'Time: ' + fmtDay(r.at) + ' ' + fmtTime(r.at), 'From: ' + S.identity.callsign,
      'Location: ' + (r.lat != null ? r.lat.toFixed(5) + ', ' + r.lon.toFixed(5) : 'not placed'),
      'Status: ' + r.status, 'Note: ' + (r.note || '—')].join('\n');
  }
  function renderReports(body) {
    body.innerHTML = '';
    var msg = line('', 'tm-msg');
    /* Lead step (T5-B): place the point on the board — the template
       rides the placed point. */
    var placeRow = document.createElement('div'); placeRow.className = 'tm-form tm-wrap';
    placeRow.appendChild(btn('◎ PLACE POINT ON BOARD', function () {
      placeOnBoard(function (pt) { reportPoint = pt; renderAll(); }, msg);
    }, 'tm-on'));
    placeRow.appendChild(btn('USE MAP CENTRE', function () {
      var cc = mapCenter();
      msg.textContent = cc ? '' : 'Map centre is not exposed on this surface.';
      if (cc) { reportPoint = cc; renderAll(); }
    }));
    body.appendChild(placeRow);
    body.appendChild(line(reportPoint ? 'POINT PLACED · ' + reportPoint.lat.toFixed(5) + ', ' + reportPoint.lon.toFixed(5) : 'POINT — not placed yet', reportPoint ? '' : 'tm-dim'));

    var tRow = document.createElement('div'); tRow.className = 'tm-form';
    var type = document.createElement('select'); type.className = 'tm-in'; type.setAttribute('aria-label', 'Report type');
    Core.REPORT_TYPES.forEach(function (t) { var o = document.createElement('option'); o.value = t; o.textContent = t; if (t === reportType) o.selected = true; type.appendChild(o); });
    type.addEventListener('change', function () { reportType = type.value; renderAll(); });
    tRow.appendChild(line('TYPE', 'tm-k')); tRow.appendChild(type);
    if (reportType === 'MEDEVAC') tRow.appendChild(line('9-LINE · template folds into this report', 'tm-dim'));
    body.appendChild(tRow);

    var lineInputs = [];
    var note = null;
    if (reportType === 'MEDEVAC') {
      Core.MEDEVAC_LINES.forEach(function (label, i) {
        var row = document.createElement('div'); row.className = 'tm-form';
        var inp = document.createElement('input'); inp.className = 'tm-in tm-grow'; inp.maxLength = 120;
        inp.setAttribute('aria-label', 'Line ' + (i + 1) + ' — ' + label);
        if (i === 0 && reportPoint) inp.value = reportPoint.lat.toFixed(5) + ', ' + reportPoint.lon.toFixed(5);
        if (i === 1) inp.placeholder = '146.520 · ' + S.identity.callsign;
        row.appendChild(line('LINE ' + (i + 1), 'tm-k'));
        var lab = document.createElement('span'); lab.className = 'tm-line-label'; lab.textContent = label; row.appendChild(lab);
        row.appendChild(inp);
        lineInputs.push(inp);
        body.appendChild(row);
      });
    } else {
      note = document.createElement('textarea'); note.className = 'tm-in tm-area'; note.placeholder = 'Note'; note.maxLength = 900; note.setAttribute('aria-label', 'Report note');
      body.appendChild(note);
    }

    /* T5-C: agent assembly is the enhanced tier — one honest row. */
    var agent = document.createElement('div'); agent.className = 'tm-box tm-agent-row';
    var agentReady = !!(window.CIAgent || window.CIByokChat || window.__ciAgentReady);
    agent.appendChild(line('AGENT ASSEMBLY · ENHANCED TIER — ' + (agentReady ? 'model connected on this device.' : 'no model connected on this device — the lines above are filled directly.'), 'tm-dim'));
    body.appendChild(agent);

    var actRow = document.createElement('div'); actRow.className = 'tm-form';
    var fileB = btn('QUEUE + SEND', function () {
      var noteText;
      if (reportType === 'MEDEVAC') {
        noteText = Core.MEDEVAC_LINES.map(function (label, i) {
          var v = lineInputs[i].value.trim();
          return v ? 'L' + (i + 1) + ' ' + label + ': ' + v : null;
        }).filter(Boolean).join(' · ');
      } else noteText = note.value;
      var r = store.addReport(reportType, noteText, reportPoint ? reportPoint.lat : null, reportPoint ? reportPoint.lon : null);
      msg.textContent = r.error || '';
      if (r.error) return;
      var rep = r.report;
      if (rep.lat != null) dropPin(rep.lat, rep.lon, rep.type + ' — ' + fmtTime(rep.at)).then(function () { store.markReportPinned(rep.id); renderAll(); });
      else renderAll();
    }, 'tm-on');
    if (S.session.state === 'stopped') { fileB.disabled = true; msg.textContent = 'Session stopped — read-only.'; }
    actRow.appendChild(fileB);
    body.appendChild(actRow);
    body.appendChild(msg);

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
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(reportText(r)).then(done).catch(function () { msg.textContent = reportText(r).replace(/\n/g, ' · '); });
        else msg.textContent = reportText(r).replace(/\n/g, ' · ');
      }));
      card.appendChild(acts);
      body.appendChild(card);
    });
  }

  /* ---------- VOICE (T3-C: transcript + PAUSE VOICE / REPEAT LAST) ---------- */
  function renderVoice(body) {
    body.innerHTML = '';
    body.appendChild(line('LIVE TRANSCRIPT', 'tm-k'));
    if (!S.voice.length) body.appendChild(line('Nothing spoken yet.', 'tm-dim'));
    S.voice.slice(-40).forEach(function (v) {
      var row = document.createElement('div'); row.className = 'tm-msg-row';
      row.innerHTML = '<span class="tm-dim tm-mono">' + fmtTime(v.at) + '</span> <b>' + (v.kind === 'spoken' ? 'SPOKEN' : 'VOICE NOTE') + '</b><div>' + esc(v.text) + '</div>';
      var acts = document.createElement('div'); acts.className = 'tm-form';
      if (audioUrls[v.id]) acts.appendChild(btn('PLAY', function () { new Audio(audioUrls[v.id]).play(); }));
      else if (v.kind === 'note') acts.appendChild(line('audio kept for this browser session only', 'tm-dim'));
      row.appendChild(acts);
      body.appendChild(row);
    });
    var ctl = document.createElement('div'); ctl.className = 'tm-form';
    var ttsOk = 'speechSynthesis' in window;
    ctl.appendChild(btn(voicePaused ? '▶ RESUME VOICE' : '❚❚ PAUSE VOICE', function () {
      voicePaused = !voicePaused;
      if (voicePaused && ttsOk) { try { window.speechSynthesis.cancel(); } catch (e) {} }
      renderAll();
    }, voicePaused ? '' : 'tm-on'));
    var lastLine = S.voice.length ? S.voice[S.voice.length - 1] : null;
    var rep = btn('REPEAT LAST', function () {
      if (!lastLine) return;
      var wasPaused = voicePaused; voicePaused = false;
      if (speak(lastLine.text)) renderAll();
      voicePaused = wasPaused;
    });
    if (!lastLine || !ttsOk) rep.disabled = true;
    ctl.appendChild(rep);
    body.appendChild(ctl);
    var ctl2 = document.createElement('div'); ctl2.className = 'tm-form';
    var sp = btn(speakOn ? 'SPOKEN ALERTS · ON' : 'SPOKEN ALERTS · OFF', function () { speakOn = !speakOn; renderAll(); }, speakOn ? 'tm-on' : '');
    if (!ttsOk) sp.disabled = true;
    ctl2.appendChild(sp);
    ctl2.appendChild(btn('TEST LINE', function () {
      if (speak(S.identity.callsign + '. New report filed. Check the Reports section.')) renderAll();
    }));
    body.appendChild(ctl2);
    if (!ttsOk) body.appendChild(line('On-device speech is unavailable in this browser.', 'tm-err'));
  }

  /* ---------- GEOFENCES (T4-C: list-first, create via the board) ---------- */
  function renderGeofences(body) {
    body.innerHTML = '';
    body.appendChild(line('TEAM / SQUAD AUDIENCE · PERSONAL FENCES STAY IN THE REGION PANEL.', 'tm-dim'));
    /* list first */
    if (!S.fences.length) body.appendChild(line('No team fences yet.', 'tm-dim'));
    var msg = line('', 'tm-msg');
    S.fences.forEach(function (f) {
      var reg = fenceRows[f.regionId];
      var row = document.createElement('div'); row.className = 'tm-card';
      var shape = reg && reg.shape ? (reg.shape.lat != null ? reg.shape.lat.toFixed(3) + ', ' + reg.shape.lon.toFixed(3) + ' · r ' + (reg.shape.radiusKm || '?') + ' km' : (reg.radiusKm ? 'r ' + reg.radiusKm + ' km' : '')) : '';
      row.innerHTML = '<div class="tm-card-head"><b>' + esc(f.name) + '</b> <span class="tm-status">TEAM / SQUAD</span> <span class="tm-dim">' + esc(shape) + (reg ? '' : ' · loading…') + '</span></div>';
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
    /* create via draw on the board */
    body.appendChild(line('NEW FENCE', 'tm-k'));
    var form = document.createElement('div'); form.className = 'tm-form tm-wrap';
    var name = document.createElement('input'); name.className = 'tm-in'; name.placeholder = 'Fence name'; name.maxLength = 80; name.setAttribute('aria-label', 'Geofence name');
    var rad = document.createElement('input'); rad.className = 'tm-in tm-coord'; rad.placeholder = 'Radius km'; rad.value = '5'; rad.setAttribute('aria-label', 'Geofence radius in kilometres');
    form.appendChild(name); form.appendChild(rad);
    form.appendChild(btn('◎ PLACE CENTRE ON BOARD', function () {
      placeOnBoard(function (pt) { fencePoint = pt; renderAll(); }, msg);
    }, 'tm-on'));
    body.appendChild(form);
    var coordRow = document.createElement('div'); coordRow.className = 'tm-form tm-wrap';
    var lat = document.createElement('input'); lat.className = 'tm-in tm-coord'; lat.placeholder = 'Lat'; lat.setAttribute('aria-label', 'Geofence latitude');
    var lon = document.createElement('input'); lon.className = 'tm-in tm-coord'; lon.placeholder = 'Lon'; lon.setAttribute('aria-label', 'Geofence longitude');
    if (fencePoint) { lat.value = fencePoint.lat; lon.value = fencePoint.lon; }
    coordRow.appendChild(lat); coordRow.appendChild(lon);
    coordRow.appendChild(line(fencePoint ? 'CENTRE PLACED · ' + fencePoint.lat.toFixed(5) + ', ' + fencePoint.lon.toFixed(5) : 'Centre — place it on the board, or type it', 'tm-dim'));
    body.appendChild(coordRow);
    body.appendChild(btn('CREATE FENCE', function () {
      if (!Core.validLatLon(lat.value, lon.value)) { msg.textContent = 'Place or type a valid centre (lat −90…90, lon −180…180).'; return; }
      var rKm = Math.max(1, Math.min(500, Math.round(Number(rad.value) || 0)));
      if (!rKm) { msg.textContent = 'Enter a radius in kilometres.'; return; }
      msg.textContent = 'Creating in the regions engine…';
      api('/api/regions/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value || 'Team fence', shape: { type: 'circle', lat: Number(lat.value), lon: Number(lon.value), radiusKm: rKm } }) }).then(function (r) {
        if (!r.ok || !r.j.region) { msg.textContent = 'Regions engine refused the fence: ' + ((r.j && r.j.error) || ('HTTP ' + r.status)); return; }
        store.addFenceRef(r.j.region.id, r.j.region.name);
        fenceRows[r.j.region.id] = r.j.region;
        fencePoint = null;
        renderAll();
      }).catch(function () { msg.textContent = 'Regions engine unreachable — the fence was NOT created.'; });
    }));
    body.appendChild(msg);
  }

  /* ---------- MESH (verdict round): the dedicated Meshtastic panel,
     restored INSIDE Team at the top, in its own picked form — the old
     standalone panel (mesh-panel.js/css): dark glass, mesh violet
     #B388FF with the pink #FF2E8F accent, node tile, markup-first
     reporting, chat tabs, reports with confirm/deny, position sharing,
     Bridge Sweep. Same APIs (/api/mesh/*), same locked feature set.
     Presence rule kept: with no node the section shows the panel shell
     and one honest line — no invented nodes, messages or reports. --- */
  function meshPost(path, bodyObj) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyObj || {}) });
  }
  function meshAgo(ts) { var m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? 'now' : m < 60 ? m + 'm' : Math.round(m / 60) + 'h'; }
  function renderMesh(body) {
    body.innerHTML = '';
    var wrap = document.createElement('div'); wrap.className = 'tm-mesh';
    var st = (mesh.status || {});
    var tile = meshDetail.node || {};
    var head = document.createElement('div'); head.className = 'tm-mesh-head';
    head.innerHTML = '<b>MESH</b><span class="tm-mesh-sub">MESHTASTIC · LoRa · ' + esc(tile.name || st.self && st.self.name || '—') + '</span>' +
      (st.simulated ? '<span class="tm-mesh-sim">SIMULATED</span>' : '');
    wrap.appendChild(head);
    if (!mesh.loaded) {
      wrap.appendChild(line('Checking for a mesh node…', 'tm-dim'));
      body.appendChild(wrap); return;
    }
    if (!mesh.present) {
      var tileRow0 = document.createElement('div'); tileRow0.className = 'tm-mesh-tile';
      tileRow0.innerHTML = '<span>signal —</span><span>battery —</span><span>heard 0 nodes</span><span>not relaying</span>';
      wrap.appendChild(tileRow0);
      wrap.appendChild(line('No mesh node detected. Plug in a LoRa node and this panel lights up — node, messages, reports and Bridge Sweep, all here at the top of Team.', ''));
      var rf = document.createElement('div'); rf.className = 'tm-form';
      rf.appendChild(btn('RE-CHECK FOR A NODE', function () { mesh.loaded = false; renderAll(); loadMesh(); }));
      wrap.appendChild(rf);
      body.appendChild(wrap); return;
    }
    var tileRow = document.createElement('div'); tileRow.className = 'tm-mesh-tile';
    tileRow.innerHTML = '<span>signal ' + (tile.bestSnr != null ? tile.bestSnr + ' dB' : '—') + '</span>' +
      '<span>battery ' + (tile.batteryPct != null ? tile.batteryPct + '%' : '—') + '</span>' +
      '<span>heard ' + (tile.heard != null ? tile.heard : meshDetail.neighbors.length) + ' nodes</span>' +
      '<span>' + (tile.relaying ? 'relaying' : 'not relaying') + '</span>';
    wrap.appendChild(tileRow);
    var statusLine = line('', 'tm-msg tm-mesh-status');
    function note(t) { statusLine.textContent = t; }

    /* MARKUP — draw it, tag it (primary input path) */
    var mk = document.createElement('div'); mk.className = 'tm-mesh-sec';
    mk.appendChild(line('MARKUP — draw it, tag it (no typing)', 'tm-mesh-h'));
    var mkRow = document.createElement('div'); mkRow.className = 'tm-form tm-wrap';
    mkRow.appendChild(btn('✎ DRAW STRETCH', function () { armMeshDraw('segment'); }));
    mkRow.appendChild(btn('✎ CIRCLE AREA', function () { armMeshDraw('area'); }));
    mkRow.appendChild(btn('FINISH', function () {
      if (!window.BoardMesh) { note('Drawing lives on the flat board.'); return; }
      var pts = window.BoardMesh.finishDraw();
      meshDetail.drawPts = pts;
      note(pts.length + ' points captured — pick a tag and SEND MARKUP');
    }));
    mkRow.appendChild(btn('CLEAR', function () { meshDetail.drawPts = null; if (window.BoardMesh) window.BoardMesh.setDrawMode(null); note(''); }));
    mk.appendChild(mkRow);
    var tagRow = document.createElement('div'); tagRow.className = 'tm-form';
    var tagSel = document.createElement('select'); tagSel.className = 'tm-in'; tagSel.setAttribute('aria-label', 'Markup tag');
    if (meshDetail.tags && meshDetail.tags.tags) Object.keys(meshDetail.tags.tags).forEach(function (code) {
      var o = document.createElement('option'); o.value = code; o.textContent = meshDetail.tags.tags[code].label; tagSel.appendChild(o);
    });
    tagRow.appendChild(line('TAG', 'tm-k')); tagRow.appendChild(tagSel);
    mk.appendChild(tagRow);
    var qualsBox = document.createElement('div');
    function renderQuals() {
      qualsBox.innerHTML = '';
      if (!meshDetail.tags || !tagSel.value) return;
      var def = meshDetail.tags.tags[tagSel.value];
      (def.qualifiers || []).forEach(function (g) {
        var grp = meshDetail.tags.qualifiers[g];
        var row = document.createElement('div'); row.className = 'tm-form';
        var sel = document.createElement('select'); sel.className = 'tm-in'; sel.dataset.qual = g; sel.setAttribute('aria-label', grp.label);
        var none = document.createElement('option'); none.value = ''; none.textContent = '—'; sel.appendChild(none);
        grp.values.forEach(function (v) { var o = document.createElement('option'); o.value = v.code; o.textContent = v.label; sel.appendChild(o); });
        row.appendChild(line(grp.label.toUpperCase(), 'tm-k')); row.appendChild(sel);
        qualsBox.appendChild(row);
      });
    }
    tagSel.addEventListener('change', renderQuals);
    mk.appendChild(qualsBox); renderQuals();
    var noteIn = document.createElement('input'); noteIn.className = 'tm-in'; noteIn.placeholder = 'optional note (not required)'; noteIn.maxLength = 200;
    mk.appendChild(noteIn);
    var sendRow = document.createElement('div'); sendRow.className = 'tm-form';
    sendRow.appendChild(btn('SEND MARKUP', function () {
      var pts = meshDetail.drawPts || [];
      var quals = {};
      qualsBox.querySelectorAll('[data-qual]').forEach(function (s2) { if (s2.value) quals[s2.dataset.qual] = s2.value; });
      var payload = { tag: tagSel.value, qualifiers: quals, label: noteIn.value || '' };
      if (meshDetail.drawKind === 'area') payload.polygon = pts; else payload.line = pts;
      meshPost('/api/mesh/markup', payload).then(function (r) {
        note(r.j && r.j.ok ? 'Sent: ' + ((r.j.report && r.j.report.placeLabel) || 'markup') : 'Error: ' + ((r.j && r.j.error) || ('HTTP ' + r.status)));
        meshDetail.drawPts = null; loadMeshDetail();
      }).catch(function () { note('Mesh unreachable — markup not sent.'); });
    }, 'tm-on'));
    mk.appendChild(sendRow);
    wrap.appendChild(mk);
    function armMeshDraw(kind) {
      if (!window.BoardMesh) { note('Drawing lives on the flat board.'); return; }
      meshDetail.drawKind = kind;
      window.BoardMesh.setDrawMode(kind, null);
      note('Click points on the map, then tap FINISH here.');
    }

    /* CHAT — public / family / dm tabs */
    var chat = document.createElement('div'); chat.className = 'tm-mesh-sec';
    var tabs = document.createElement('div'); tabs.className = 'tm-form';
    ['public', 'family', 'dm'].forEach(function (t) {
      tabs.appendChild(btn(t.toUpperCase(), function () { meshDetail.tab = t; loadMeshDetail(); }, meshDetail.tab === t ? 'tm-on' : ''));
    });
    chat.appendChild(tabs);
    if (meshDetail.tab === 'dm') {
      var peerSel = document.createElement('select'); peerSel.className = 'tm-in'; peerSel.setAttribute('aria-label', 'DM peer');
      meshDetail.neighbors.forEach(function (n) { var o = document.createElement('option'); o.value = n.id; o.textContent = n.name; if (meshDetail.dmPeer === n.id) o.selected = true; peerSel.appendChild(o); });
      peerSel.addEventListener('change', function () { meshDetail.dmPeer = peerSel.value; loadMeshDetail(); });
      chat.appendChild(peerSel);
    }
    var msgs = document.createElement('div'); msgs.className = 'tm-log';
    if (!meshDetail.messages.length) msgs.appendChild(line('No messages yet.', 'tm-dim'));
    meshDetail.messages.forEach(function (m) {
      var d = document.createElement('div'); d.className = 'tm-mesh-msg' + (m.mine ? ' mine' : '') + (m.officialAlert ? ' official' : '');
      d.innerHTML = '<div class="tm-mesh-msg-head"><b>' + esc(m.fromName || m.from) + '</b><span>' + (m.hops ? m.hops + ' hop' + (m.hops > 1 ? 's' : '') + ' · ' : '') + meshAgo(m.at) + '</span></div>' +
        '<div>' + esc(m.text) + (m.reportId ? ' <span class="tm-mesh-tag">report</span>' : '') + (m.checkin ? ' <span class="tm-mesh-tag ok">check-in</span>' : '') + '</div>';
      msgs.appendChild(d);
    });
    chat.appendChild(msgs);
    var compose = document.createElement('div'); compose.className = 'tm-form';
    var inp = document.createElement('input'); inp.className = 'tm-in tm-grow'; inp.placeholder = 'message…'; inp.maxLength = 500; inp.setAttribute('aria-label', 'Mesh message');
    compose.appendChild(inp);
    compose.appendChild(btn('SEND', function () {
      var to = meshDetail.tab === 'dm' ? (meshDetail.dmPeer || undefined) : undefined;
      meshPost('/api/mesh/send', { channel: meshDetail.tab, text: inp.value, to: to }).then(function () { loadMeshDetail(); });
    }, 'tm-on'));
    chat.appendChild(compose);
    var quick = document.createElement('div'); quick.className = 'tm-form tm-wrap';
    quick.appendChild(line('QUICK:', 'tm-k'));
    [['road_blocked', 'road blocked'], ['water', 'water'], ['power', 'power down'], ['fire', 'fire'], ['help', 'help needed']].forEach(function (q) {
      quick.appendChild(btn(q[1], function () { meshPost('/api/mesh/quick-report', { kind: q[0] }).then(function () { note('Quick report sent: ' + q[1]); loadMeshDetail(); }); }));
    });
    chat.appendChild(quick);
    wrap.appendChild(chat);

    /* REPORTS — confirm / deny lifecycle */
    var reps = document.createElement('div'); reps.className = 'tm-mesh-sec';
    reps.appendChild(line('REPORTS', 'tm-mesh-h'));
    if (!meshDetail.reports.length) reps.appendChild(line('No reports.', 'tm-dim'));
    meshDetail.reports.forEach(function (r) {
      var card = document.createElement('div'); card.className = 'tm-mesh-report st-' + r.state + (r.faded ? ' faded' : '');
      var main = document.createElement('div');
      main.innerHTML = '<b>' + esc(r.placeLabel || r.kind || 'report') + '</b> <span class="tm-mesh-state">' + esc(r.state) + '</span>' +
        (r.needsPrompt ? ' <span class="tm-mesh-prompt">still there?</span>' : '') + (r.viaBridge ? ' <span class="tm-mesh-via">via bridge</span>' : '') +
        '<div class="tm-dim">' + (r.text ? esc(r.text) + ' · ' : '') + (r.confirmations || 0) + ' confirm · ' + (r.denials || 0) + ' deny · ' + meshAgo(r.createdAt) + ' · ' + esc(r.fromName || '') + '</div>';
      card.appendChild(main);
      var acts = document.createElement('div'); acts.className = 'tm-form';
      if (r.anchor || r.geometry) {
        acts.appendChild(btn('✓ CONFIRM', function () { meshPost('/api/mesh/reports/' + encodeURIComponent(r.id) + '/corroborate', { verdict: 'confirm' }).then(loadMeshDetail); }));
        acts.appendChild(btn('✗ DENY', function () { meshPost('/api/mesh/reports/' + encodeURIComponent(r.id) + '/corroborate', { verdict: 'deny' }).then(loadMeshDetail); }));
      } else {
        acts.appendChild(btn('PLACE ON MAP', function () {
          if (!window.BoardMesh) { note('Placing lives on the flat board.'); return; }
          note('Tap the board to place this report.');
          window.BoardMesh.setDrawMode('point', function (pt) {
            meshPost('/api/mesh/reports/' + encodeURIComponent(r.id) + '/place', { lat: pt[0], lon: pt[1] }).then(loadMeshDetail);
          });
        }));
      }
      card.appendChild(acts);
      reps.appendChild(card);
    });
    wrap.appendChild(reps);

    /* POSITION SHARING + I'M OK + family channel */
    var pos = document.createElement('div'); pos.className = 'tm-mesh-sec';
    pos.appendChild(line('POSITION SHARING', 'tm-mesh-h'));
    var posRow = document.createElement('div'); posRow.className = 'tm-form';
    [['off', 'OFF'], ['fuzz', 'FUZZED AREA'], ['exact', 'EXACT']].forEach(function (p) {
      posRow.appendChild(btn(p[1], function () { meshPost('/api/mesh/settings', { positionSharing: p[0] }).then(function () { loadMesh(); }); }, st.positionSharing === p[0] ? 'tm-on' : ''));
    });
    pos.appendChild(posRow);
    pos.appendChild(line('Off = no position in any packet · fuzzed = offset within ' + (st.fuzzRadiusM || 800) + ' m before anything leaves the node', 'tm-dim'));
    var okRow = document.createElement('div'); okRow.className = 'tm-form';
    okRow.appendChild(btn("✓ I'M OK (FAMILY ONLY)", function () { meshPost('/api/mesh/ok', {}).then(function () { note('Check-in sent to the family channel.'); loadMeshDetail(); }); }, 'tm-on'));
    pos.appendChild(okRow);
    if (meshDetail.family) pos.appendChild(line('Family: ' + (meshDetail.family.name || '') + ' · invite ' + (meshDetail.family.invite || ''), 'tm-dim'));
    else {
      var fcRow = document.createElement('div'); fcRow.className = 'tm-form';
      fcRow.appendChild(btn('CREATE FAMILY CHANNEL', function () { meshPost('/api/mesh/family', { name: 'Family' }).then(loadMeshDetail); }));
      pos.appendChild(fcRow);
    }
    wrap.appendChild(pos);

    /* SENSORS + inferences (only when heard) */
    if (meshDetail.sensors.length || meshDetail.inferences.length) {
      var sen = document.createElement('div'); sen.className = 'tm-mesh-sec';
      sen.appendChild(line('SENSORS — hyperlocal weather, node provenance', 'tm-mesh-h'));
      meshDetail.sensors.forEach(function (o) {
        sen.appendChild(line((o.name || o.nodeId) + ' — ' + (o.tempC != null ? o.tempC + '°C · ' : '') + (o.humidity != null ? o.humidity + '% RH · ' : '') + (o.pressureHpa != null ? o.pressureHpa + ' hPa · ' : '') + 'via mesh node ' + (o.nodeId || '') + ' · ' + meshAgo(o.at), 'tm-dim'));
      });
      meshDetail.inferences.forEach(function (inf) {
        sen.appendChild(line('INFERRED power outage — ' + (inf.nodes || []).map(function (n) { return n.name; }).join(', ') + ' quiet together', 'tm-mesh-prompt'));
      });
      wrap.appendChild(sen);
    }

    /* BRIDGE SWEEP */
    var sweep = document.createElement('div'); sweep.className = 'tm-mesh-sec';
    sweep.appendChild(line('BRIDGE SWEEP — signed digest, button only', 'tm-mesh-h'));
    var swRow = document.createElement('div'); swRow.className = 'tm-form';
    swRow.appendChild(btn('PRESS TO BROADCAST SWEEP', function () {
      meshPost('/api/mesh/sweep/press', {}).then(function () { note('Sweep broadcast pressed.'); setTimeout(loadMeshDetail, 600); });
    }, 'tm-on'));
    sweep.appendChild(swRow);
    var sw = meshDetail.swept;
    if (sw && sw.active) {
      [1, 2, 3].forEach(function (pk) {
        var pack = sw.packs && sw.packs[pk];
        if (pack) sweep.appendChild(line('PACK ' + pk + ' · ' + ({ 1: 'LOCAL', 2: 'REGIONAL', 3: 'GLOBAL' })[pk] + ' — ' + pack.count + ' received', 'tm-dim'));
      });
      if (sw.lastPress) sweep.appendChild(line('Last press: ' + sw.lastPress.mode, 'tm-dim'));
    } else sweep.appendChild(line('No sweep receiver configured.', 'tm-dim'));
    wrap.appendChild(sweep);

    var full = document.createElement('div'); full.className = 'tm-form';
    if (window.MeshPanel) full.appendChild(btn('OPEN FULL MESH PANEL', function () { window.MeshPanel.toggle(true); var p = document.getElementById('mesh-panel'); if (p) p.hidden = false; }));
    wrap.appendChild(full);
    wrap.appendChild(statusLine);
    body.appendChild(wrap);
  }
  function loadMeshDetail() {
    if (!mesh.present) { meshDetail.loaded = true; if (root) renderAll(); return; }
    Promise.all([
      api('/api/mesh/node'), api('/api/mesh/neighbors'), api('/api/mesh/reports'), api('/api/mesh/family'), api('/api/mesh/swept'),
      api('/api/mesh/messages?channel=' + meshDetail.tab + (meshDetail.tab === 'dm' && meshDetail.dmPeer ? '&peer=' + encodeURIComponent(meshDetail.dmPeer) : '')),
      meshDetail.tags ? Promise.resolve(null) : api('/api/mesh/tags'),
      api('/api/mesh/sensors'), api('/api/mesh/inferences'),
    ]).then(function (rs) {
      meshDetail.loaded = true;
      meshDetail.node = (rs[0].j && rs[0].j.tile) || null;
      meshDetail.neighbors = (rs[1].j && rs[1].j.neighbors) || [];
      meshDetail.reports = (rs[2].j && rs[2].j.reports) || [];
      meshDetail.family = rs[3].j && rs[3].j.family;
      meshDetail.swept = rs[4].j && rs[4].j.swept;
      meshDetail.messages = (rs[5].j && rs[5].j.messages) || [];
      if (rs[6] && rs[6].j) meshDetail.tags = rs[6].j;
      meshDetail.sensors = (rs[7].j && rs[7].j.observations) || [];
      meshDetail.inferences = (rs[8].j && rs[8].j.inferences) || [];
      if (root) renderAll();
    }).catch(function () { meshDetail.loaded = true; if (root) renderAll(); });
  }

  /* ---------- TAK (verdict round): the TAK Tech Bridge, moved out of
     Tools into Team — it is a team-position/device bridge. Plain-
     language explainer first; the self-contained module built by the
     TOOLS-CONSOLIDATION lane mounts at #ci-tak-mount (window.CITakBridge
     .mount(el) when present, MOUNT-NOTE.md in that lane). Until it
     lands, this section is the slot: explainer + mount point. ------- */
  function renderTak(body) {
    body.innerHTML = '';
    var box = document.createElement('div'); box.className = 'tm-tak';
    box.appendChild(line('TAK BRIDGE — TEAM POSITIONS, SHARED WITH TAK APPS', 'tm-mesh-h'));
    var mountEl = document.createElement('div');
    mountEl.id = 'ci-tak-mount';
    mountEl.className = 'tm-tak-mount';
    box.appendChild(mountEl);
    body.appendChild(box);
    /* MOUNT POINT (TOOLS-CONSOLIDATION lane's MOUNT-NOTE.md): the
       self-contained TAK module renders itself — explainer copy first —
       into #ci-tak-mount via window.CITakModule.mount(el). Mounting is
       idempotent; settings persist under localStorage 'ci-tak-v1'. */
    if (window.CITakModule && typeof window.CITakModule.mount === 'function') {
      try { window.CITakModule.mount(mountEl); takMounted = true; }
      catch (e) { takMounted = false; mountEl.appendChild(line('TAK module failed to start (' + e.message + ').', 'tm-err')); }
    } else {
      takMounted = false;
      mountEl.appendChild(line('TAK module not loaded on this page — the ship adds tak-module.js/css tags (see the TAK lane MOUNT-NOTE).', 'tm-dim'));
    }
  }

  /* ---------- assembly: Option B shell, section navigation ----------
     Verdict round: the picked sections survive intact and in order
     (Mesh added first, TAK after Members); the endless single scroll
     is replaced by a chip bar — one section open at a time, scrolling
     inside the open section only. ------------------------------- */
  var SECTIONS = [
    ['mesh', 'MESH', 'MESHTASTIC · LoRa', renderMesh],
    ['session', 'SESSION', '', renderSession], ['members', 'MEMBERS', '', renderMembers],
    ['tak', 'TAK', 'TECH BRIDGE', renderTak],
    ['missions', 'MISSIONS', '', renderMissions],
    ['talk', 'TALK', '', renderTalk], ['reports', 'REPORTS', '', renderReports], ['voice', 'VOICE', 'VOICE ALERTS', renderVoice],
    ['geofences', 'GEOFENCES', 'TEAM / SQUAD', renderGeofences],
  ];
  var sectionBodies = [];
  var sectionEls = [];
  var navEl = null;
  function showSection(key) {
    if (!SECTIONS.some(function (s) { return s[0] === key; })) key = 'mesh';
    activeSection = key;
    sectionEls.forEach(function (el, i) {
      var on = SECTIONS[i][0] === key;
      el.hidden = !on;
      el.classList.toggle('tm-active', on);
      if (on) el.scrollTop = 0;
    });
    if (navEl) navEl.querySelectorAll('.tm-tab').forEach(function (t) {
      t.classList.toggle('on', t.dataset.tmSec === key);
      t.setAttribute('aria-selected', t.dataset.tmSec === key ? 'true' : 'false');
    });
  }
  function renderAll() {
    if (!root) return;
    SECTIONS.forEach(function (s, i) { s[3](sectionBodies[i]); });
    showSection(activeSection);
    if (window.CIRail) window.CIRail.setBadge('team', S.members.length + 1 > 1 ? S.members.length + 1 : null);
  }
  /* Option B placement: the panel docks RIGHT over the board. The rail
     shell (#ci-panel) is shared, so Team toggles a dock class on it for
     exactly the time Team is the open category. */
  function setRightDock(on) {
    var p = document.getElementById('ci-panel');
    if (p) p.classList.toggle('tm-right', !!on);
  }
  document.addEventListener('ci:category', function (e) {
    var d = e && e.detail;
    var isTeam = !!(d && d.open && d.category === 'team');
    setRightDock(isTeam);
    setScrollLock(isTeam);
  });
  /* Section navigation owns the scroll: the outer panel scroller locks
     while Team is open; the open section scrolls inside itself. */
  function setScrollLock(on) {
    var bodies = document.querySelector('.ci-panel-bodies');
    if (bodies) bodies.classList.toggle('tm-lock', !!on);
  }
  function loadMesh() {
    api('/api/mesh/status').then(function (r) {
      mesh.loaded = true; mesh.present = !!(r.j && r.j.present); mesh.status = r.j || null;
      if (root) renderAll();
      if (mesh.present) loadMeshDetail();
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
  function loadDrones() {
    api('/api/drones/fleet').then(function (r) {
      drones.loaded = true;
      if (!r.ok) { drones.error = 'HTTP ' + r.status; drones.fleet = null; }
      else { drones.error = null; drones.fleet = (r.j && (r.j.fleet || r.j.aircraft || r.j)) || []; if (!Array.isArray(drones.fleet)) drones.fleet = []; }
      if (root) renderAll();
    }).catch(function () { drones.loaded = true; drones.error = 'network'; if (root) renderAll(); });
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
    setRightDock(true);
    setScrollLock(true);
    if (built && root && root.parentNode === slotEl) { renderAll(); loadMesh(); loadDelivery(); loadDrones(); loadFences(); return; }
    root = document.createElement('div'); root.className = 'tm-root'; root.id = 'ci-team-panel';
    setScrollLock(true);
    var head = document.createElement('div'); head.className = 'tm-panel-head';
    head.innerHTML = '<span class="tm-panel-title">TEAM</span><span class="tm-panel-sub">EVERYTHING TEAM · ONE COLUMN · FLIP THROUGH</span>';
    root.appendChild(head);
    var glance = document.createElement('div'); glance.className = 'tm-glance';
    glance.textContent = 'Your team in one place — mesh radio, session, roster, TAK bridge, missions, talk, reports, voice, fences. One tap per section, below.';
    root.appendChild(glance);
    navEl = document.createElement('div'); navEl.className = 'tm-nav'; navEl.setAttribute('role', 'tablist'); navEl.setAttribute('aria-label', 'Team sections');
    SECTIONS.forEach(function (s) {
      var t = document.createElement('button');
      t.type = 'button'; t.className = 'tm-tab' + (s[0] === 'mesh' ? ' tm-tab-mesh' : ''); t.dataset.tmSec = s[0];
      t.setAttribute('role', 'tab'); t.textContent = s[1];
      t.addEventListener('click', function () { showSection(s[0]); });
      navEl.appendChild(t);
    });
    root.appendChild(navEl);
    sectionEls = [];
    sectionBodies = SECTIONS.map(function (s) {
      var sec = section(s[1], s[2]);
      sec.dataset.tmSec = s[0];
      root.appendChild(sec);
      sectionEls.push(sec);
      return sec._body;
    });
    slotEl.appendChild(root);
    built = true;
    renderAll(); loadMesh(); loadDelivery(); loadDrones(); loadFences();
  }

  window.CITeam = {
    mount: mount,
    render: renderAll,
    showSection: showSection,
    core: Core,
    store: store,
    state: function () {
      return { members: S.members.length + 1, talk: S.talk.length, reports: S.reports.length, voice: S.voice.length, fences: S.fences.length, mission: S.mission ? S.mission.name : null, session: S.session.state, code: S.session.code, meshPresent: mesh.present, section: activeSection, sections: SECTIONS.map(function (s) { return s[0]; }), takMounted: takMounted, meshReports: meshDetail.reports.length, meshMessages: meshDetail.messages.length };
    },
  };
})();
