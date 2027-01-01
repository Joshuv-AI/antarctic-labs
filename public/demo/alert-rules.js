/* ALERT RULES UI (2027-01-01, Lane A1) — the RULES and INBOX tabs of
 * the Alerts panel. The DELIVERY tab (region prefs, Alerts C) is
 * untouched; this module renders only into #ap-rules-root, which
 * alerts-panel.js provides when a rules tab is active.
 *
 * Everything shown is real: rules persist server-side
 * (/api/alerts/rules), the inbox is the delivered-alerts feed the
 * evaluation pass writes, and TEST FIRE runs the draft rule against
 * the last 24 h of the actual store before anything is saved.
 * Creating/changing rules is Pro-gated server-side; a refusal is
 * printed in the panel, plainly — the same contract as Alerts C.
 * Removable: delete this file + alert-rules.css + alert-create.js +
 * src/alert-rules.js + src/routes-alerts.js + the board.html mounts.
 */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = { loaded: false, tier: null, rules: [], templates: [], catalogs: null, inbox: { items: [], unread: 0, total: 0 },
    view: 'list', draft: null, editingId: null, testResult: null, notice: '', root: null, tab: 'rules' };

  async function getJson(url, opts) {
    const r = await fetch(url, opts);
    const out = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(out.message || out.error || (url + ' -> ' + r.status)); e.payload = out; throw e; }
    /* Demo read-only envelope (fix lane 1, P-6): the public demo's shim
       answers every non-GET with HTTP 200 + {error, demo:true} — without
       this check a CREATE RULE "succeeded", the builder closed, and the
       refusal was silently swallowed. Surface it as the error it is;
       production never sends this envelope (its refusals are non-200),
       so real creates are untouched. */
    if (out && out.demo === true && out.error) { const e = new Error(out.error); e.payload = out; throw e; }
    return out;
  }
  async function refresh() {
    const [rules, inbox] = await Promise.all([getJson('/api/alerts/rules'), getJson('/api/alerts/inbox')]);
    S.tier = rules.tier; S.rules = rules.rules || []; S.templates = rules.templates || []; S.catalogs = rules.catalogs || null;
    S.inbox = { items: inbox.items || [], unread: inbox.unread || 0, total: inbox.total || 0 };
    S.loaded = true;
    if (window.CIAlertsPanel) window.CIAlertsPanel.state.unreadCount = S.inbox.unread;
  }
  function fmtWhen(ts) {
    if (!ts) return 'NEVER';
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase() + ', ' +
      new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function ago(ts) {
    const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (m < 60) return m + ' MIN AGO';
    if (m < 1440) return Math.round(m / 60) + ' H AGO';
    return Math.round(m / 1440) + ' D AGO';
  }
  function summarize(rule) {
    const m = rule.match || {}, parts = [];
    if ((m.keywords || []).length) parts.push('keywords: ' + m.keywords.join(', '));
    if ((m.domains || []).length) parts.push('topics: ' + m.domains.join(', '));
    if ((m.countries || []).length) parts.push('countries: ' + m.countries.join(', '));
    if ((m.regions || []).length) parts.push('regions: ' + m.regions.length);
    if ((m.places || []).length) parts.push(m.places.map(p => p.name + ' +' + p.radiusKm + ' km').join('; '));
    if ((m.entities || []).length) parts.push('watching: ' + m.entities.map(e => e.name).join(', '));
    if (m.minScore != null) parts.push('score ≥ ' + m.minScore);
    if (m.minSources > 1) parts.push(m.minSources + '+ sources');
    const t = m.triggers || {};
    for (const x of (t.instability || [])) parts.push(x.country + ' instability ≥ ' + x.crosses);
    for (const x of (t.chokepoint || [])) parts.push(x.name + ' warnings ≥ ' + x.minWarnings);
    for (const x of (t.prediction || [])) parts.push('forecast move ≥ ' + Math.round(x.moveBy * 100) + ' pts');
    return parts.length ? parts.join(' · ') : 'NO CONDITIONS';
  }
  function deliveryLine(rule) {
    const d = rule.delivery || {};
    const mode = d.mode === 'instant' ? 'INSTANT' : d.mode === 'digest-daily' ? 'DAILY DIGEST' : 'HOURLY DIGEST';
    const muted = d.muteUntil === 'forever' ? ' · MUTED' : (d.muteUntil && d.muteUntil > Date.now() ? ' · MUTED UNTIL ' + fmtWhen(d.muteUntil) : '');
    return mode + (d.webhookUrl ? ' · INBOX + WEBHOOK' : ' · INBOX') + muted;
  }

  /* ---------------- rules list ---------------- */
  function listHtml() {
    let h = '<div class="ar-head"><span class="ar-title">ALERT RULES</span>' +
      '<span class="ar-pro">' + (S.tier && S.tier.tier === 'pro' ? 'PRO' : 'PRO FEATURE — VIEWING FREE') + '</span>' +
      '<button type="button" class="ap-mini go" data-ar="new">+ NEW RULE</button></div>';
    if (S.notice) h += '<div class="ap-notice">' + esc(S.notice) + '</div>';
    if (!S.loaded) h += '<div class="ap-empty">Loading rules…</div>';
    else if (!S.rules.length) h += '<div class="ap-empty">No rules yet. A rule watches the store for you — keywords, places, topics, countries heating up — and delivers what matches, with the reason attached.</div>';
    for (const r of S.rules) {
      h += '<div class="ar-item' + (r.enabled ? '' : ' off') + '">' +
        '<div class="ar-row"><span class="ar-name">' + esc(r.name) + '</span>' +
        '<button type="button" class="ap-switch sm' + (r.enabled ? ' on' : '') + '" data-ar="toggle" data-id="' + esc(r.id) + '" aria-pressed="' + !!r.enabled + '"><span class="ap-knob"></span></button></div>' +
        '<div class="ar-sum">' + esc(summarize(r)) + '</div>' +
        '<div class="ar-meta">' + esc(deliveryLine(r)) + ' · ' + (r.stats.hits || 0) + ' DELIVERED · LAST ' + (r.stats.lastFiredAt ? ago(r.stats.lastFiredAt) : 'NEVER') +
        (r.stats.heldWhileMuted ? ' · ' + r.stats.heldWhileMuted + ' HELD WHILE MUTED' : '') + '</div>' +
        '<div class="ar-actions">' +
        '<button type="button" class="ap-mini" data-ar="edit" data-id="' + esc(r.id) + '">EDIT</button>' +
        '<button type="button" class="ap-mini" data-ar="test" data-id="' + esc(r.id) + '">TEST 24 H</button>' +
        '<button type="button" class="ap-mini" data-ar="dup" data-id="' + esc(r.id) + '">DUPLICATE</button>' +
        ((r.delivery.muteUntil === 'forever' || (r.delivery.muteUntil && r.delivery.muteUntil > Date.now()))
          ? '<button type="button" class="ap-mini go" data-ar="unmute" data-id="' + esc(r.id) + '">UNMUTE</button>'
          : '<button type="button" class="ap-mini" data-ar="mute" data-id="' + esc(r.id) + '">MUTE 24 H</button>') +
        '<button type="button" class="ap-mini danger" data-ar="del" data-id="' + esc(r.id) + '">DELETE</button></div>' +
        (S.testFor === r.id && S.testResult ? testHtml() : '') +
        '</div>';
    }
    if (S.view === 'builder') h += builderHtml();
    return h;
  }
  function testHtml() {
    const t = S.testResult;
    if (!t) return '';
    let h = '<div class="ar-test"><div class="ar-test-head">TEST FIRE — LAST ' + t.windowHours + ' H OF THE REAL STORE: ' +
      t.matchCount + ' MATCH' + (t.matchCount === 1 ? '' : 'ES') + ' WOULD HAVE BEEN DELIVERED</div>';
    for (const mth of (t.matches || []).slice(0, 10)) {
      h += '<div class="ar-test-row"><span class="ar-test-title">' + esc(mth.title) + '</span><span class="ar-test-why">' + esc(mth.whyLine) + '</span></div>';
    }
    for (const n of (t.triggerNotes || [])) h += '<div class="ar-test-note">' + esc(n) + '</div>';
    return h + '</div>';
  }

  /* ---------------- builder ---------------- */
  function blankDraft() {
    return { name: '', match: { keywords: [], keywordMode: 'any', domains: [], countries: [], regions: [], places: [], sources: [], entities: [], minScore: null, minSources: 1,
      triggers: { instability: [], prediction: [], chokepoint: [] } },
      delivery: { mode: 'instant', quietMode: 'global', quietStart: '23:00', quietEnd: '06:00', muteUntil: null, webhookUrl: '' } };
  }
  function builderHtml() {
    const d = S.draft, m = d.match, cat = S.catalogs || { domains: [], groups: [], chokepoints: [], regions: [], forecasts: [] };
    let h = '<div class="ar-builder"><div class="ar-bhead">' + (S.editingId ? 'EDIT RULE' : 'NEW RULE') + '</div>';
    h += '<label class="ar-lab">Start from a template</label><div class="ar-templates">' +
      S.templates.map(t => '<button type="button" class="ap-mini" data-ar="tpl" data-id="' + esc(t.id) + '" title="' + esc(t.blurb) + '">' + esc(t.name.toUpperCase()) + '</button>').join('') + '</div>';
    h += '<label class="ar-lab">Name</label><input type="text" class="ar-in" data-f="name" value="' + esc(d.name) + '" placeholder="e.g. Hormuz shipping trouble">';
    h += '<label class="ar-lab">Keywords / phrases (comma separated)</label><input type="text" class="ar-in" data-f="keywords" value="' + esc((m.keywords || []).join(', ')) + '" placeholder="hormuz, tanker, blockade">' +
      '<span class="ar-seg"><button type="button" data-f="kwmode" data-v="any"' + (m.keywordMode !== 'all' ? ' class="on"' : '') + '>ANY</button><button type="button" data-f="kwmode" data-v="all"' + (m.keywordMode === 'all' ? ' class="on"' : '') + '>ALL</button></span>';
    h += '<label class="ar-lab">Topics</label><div class="ar-checks">' +
      (cat.domains || []).map(dm => '<label class="ar-check"><input type="checkbox" data-f="domain" value="' + esc(dm) + '"' + ((m.domains || []).includes(dm) ? ' checked' : '') + '> ' + esc(dm) + '</label>').join('') + '</div>';
    h += '<label class="ar-lab">Countries (comma separated)</label><input type="text" class="ar-in" data-f="countries" value="' + esc((m.countries || []).join(', ')) + '" placeholder="Iran, Ukraine">';
    h += '<label class="ar-lab">Regions</label><div class="ar-checks">' +
      (cat.regions || []).map(r => '<label class="ar-check"><input type="checkbox" data-f="region" value="' + esc(r.id) + '"' + ((m.regions || []).includes(r.id) ? ' checked' : '') + '> ' + esc(r.name) + '</label>').join('') + '</div>';
    h += '<label class="ar-lab">Place + radius — name, lat, lon, km (one per line)</label><textarea class="ar-in" data-f="places" rows="2" placeholder="Strait of Hormuz, 26.56, 56.27, 150">' +
      esc((m.places || []).map(p => p.name + ', ' + p.lat + ', ' + p.lon + ', ' + p.radiusKm).join('\n')) + '</textarea>';
    h += '<label class="ar-lab">Watched groups</label><div class="ar-checks">' +
      (cat.groups || []).map(g => '<label class="ar-check"><input type="checkbox" data-f="group" value="' + esc(g.id) + '" data-name="' + esc(g.name) + '"' +
        ((m.entities || []).some(e => e.kind === 'group' && e.id === g.id) ? ' checked' : '') + '> ' + esc(g.name) + '</label>').join('') + '</div>';
    h += '<label class="ar-lab">Minimum score</label><input type="number" class="ar-in ar-num" data-f="minScore" min="0" max="100" value="' + (m.minScore == null ? '' : m.minScore) + '" placeholder="any">' +
      '<label class="ar-lab">Minimum distinct sources</label><input type="number" class="ar-in ar-num" data-f="minSources" min="1" max="9" value="' + (m.minSources || 1) + '">';
    h += '<label class="ar-lab">Trigger — country instability crosses</label><div class="ar-trigrow"><input type="text" class="ar-in" data-f="trigCountry" placeholder="Country" value="' + esc(((m.triggers.instability || [])[0] || {}).country || '') + '">' +
      '<input type="number" class="ar-in ar-num" data-f="trigCrosses" min="1" max="100" placeholder="65" value="' + esc(((m.triggers.instability || [])[0] || {}).crosses || '') + '"></div>';
    h += '<label class="ar-lab">Trigger — chokepoint warnings (24 h) reach</label><div class="ar-trigrow"><select class="ar-in" data-f="trigChoke"><option value="">— none —</option>' +
      (cat.chokepoints || []).map(n => '<option value="' + esc(n) + '"' + (((m.triggers.chokepoint || [])[0] || {}).name === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
      '<input type="number" class="ar-in ar-num" data-f="trigChokeN" min="1" max="99" placeholder="3" value="' + esc(((m.triggers.chokepoint || [])[0] || {}).minWarnings || '') + '"></div>';
    h += '<label class="ar-lab">Trigger — forecast probability moves by (points)</label><div class="ar-trigrow"><select class="ar-in" data-f="trigForecast"><option value="">— none —</option>' +
      (cat.forecasts || []).map(f => '<option value="' + esc(f.id) + '"' + (((m.triggers.prediction || [])[0] || {}).id === f.id ? ' selected' : '') + '>' + esc(f.thread || f.id) + ' (' + Math.round(f.probability * 100) + '%)</option>').join('') + '</select>' +
      '<input type="number" class="ar-in ar-num" data-f="trigMove" min="2" max="90" placeholder="10" value="' + esc(((m.triggers.prediction || [])[0] ? Math.round(m.triggers.prediction[0].moveBy * 100) : '')) + '"></div>';
    h += '<label class="ar-lab">Delivery</label><div class="ar-trigrow"><select class="ar-in" data-f="dmode">' +
      [['instant', 'Instant'], ['digest-hourly', 'Hourly digest'], ['digest-daily', 'Daily digest']].map(([v, l]) => '<option value="' + v + '"' + (d.delivery.mode === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
      '<select class="ar-in" data-f="dquiet">' + [['global', 'Quiet: follow global'], ['off', 'Quiet: off'], ['custom', 'Quiet: custom']].map(([v, l]) => '<option value="' + v + '"' + (d.delivery.quietMode === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>';
    if (d.delivery.quietMode === 'custom') h += '<div class="ar-trigrow"><input type="time" class="ar-in" data-f="dqstart" value="' + esc(d.delivery.quietStart) + '"><input type="time" class="ar-in" data-f="dqend" value="' + esc(d.delivery.quietEnd) + '"></div>';
    h += '<label class="ar-lab">Also POST to a webhook (optional)</label><input type="url" class="ar-in" data-f="dhook" value="' + esc(d.delivery.webhookUrl || '') + '" placeholder="https://your-endpoint.example/alerts">';
    if (S.testResult && S.testFor === 'draft') h += testHtml();
    h += '<div class="ar-actions"><button type="button" class="ap-mini" data-ar="testdraft">TEST FIRE — LAST 24 H</button>' +
      '<button type="button" class="ap-mini go" data-ar="save">' + (S.editingId ? 'SAVE CHANGES' : 'CREATE RULE') + '</button>' +
      '<button type="button" class="ap-mini" data-ar="cancel">CANCEL</button></div></div>';
    return h;
  }
  function readDraft(root) {
    const d = S.draft, m = d.match;
    const v = f => { const el = root.querySelector('[data-f="' + f + '"]'); return el ? el.value : ''; };
    d.name = v('name').trim();
    m.keywords = v('keywords').split(',').map(s => s.trim()).filter(Boolean);
    m.domains = [...root.querySelectorAll('[data-f="domain"]:checked')].map(x => x.value);
    m.countries = v('countries').split(',').map(s => s.trim()).filter(Boolean);
    m.regions = [...root.querySelectorAll('[data-f="region"]:checked')].map(x => x.value);
    m.places = v('places').split('\n').map(line => {
      const parts = line.split(',').map(s => s.trim());
      if (parts.length < 4) return null;
      const lat = Number(parts[parts.length - 3]), lon = Number(parts[parts.length - 2]), radiusKm = Number(parts[parts.length - 1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      return { name: parts.slice(0, parts.length - 3).join(', '), lat, lon, radiusKm: Number.isFinite(radiusKm) ? radiusKm : 100 };
    }).filter(Boolean);
    m.entities = [...root.querySelectorAll('[data-f="group"]:checked')].map(x => ({ kind: 'group', id: x.value, name: x.dataset.name }));
    m.minScore = v('minScore') === '' ? null : Number(v('minScore'));
    m.minSources = Math.max(1, Number(v('minSources')) || 1);
    m.triggers.instability = v('trigCountry').trim() ? [{ country: v('trigCountry').trim(), crosses: Number(v('trigCrosses')) || 65 }] : [];
    m.triggers.chokepoint = v('trigChoke') ? [{ name: v('trigChoke'), minWarnings: Number(v('trigChokeN')) || 3 }] : [];
    m.triggers.prediction = v('trigForecast') ? [{ id: v('trigForecast'), moveBy: (Number(v('trigMove')) || 10) / 100 }] : [];
    d.delivery.mode = v('dmode'); d.delivery.quietMode = v('dquiet');
    d.delivery.quietStart = v('dqstart') || '23:00'; d.delivery.quietEnd = v('dqend') || '06:00';
    d.delivery.webhookUrl = v('dhook').trim();
    return d;
  }

  /* ---------------- inbox ---------------- */
  function inboxHtml() {
    let h = '<div class="ar-head"><span class="ar-title">DELIVERED ALERTS</span><span class="ar-pro">' + S.inbox.unread + ' UNREAD · ' + S.inbox.total + ' TOTAL</span>' +
      (S.inbox.unread ? '<button type="button" class="ap-mini go" data-ar="readall">MARK ALL READ</button>' : '') + '</div>';
    if (S.notice) h += '<div class="ap-notice">' + esc(S.notice) + '</div>';
    if (!S.inbox.items.length) h += '<div class="ap-empty">Nothing delivered yet. When a rule matches the live store, the alert lands here with the reason it fired.</div>';
    for (const it of S.inbox.items) {
      h += '<div class="ar-alert' + (it.read ? '' : ' unread') + (it.deliveryState !== 'delivered' ? ' held' : '') + '">' +
        '<div class="ar-alert-top"><span class="ar-alert-rule">' + esc(it.ruleName || 'RULE') + '</span><span class="ar-alert-time">' + fmtWhen(it.ts) + '</span></div>' +
        '<div class="ar-alert-title">' + esc(it.title) + '</div>' +
        (it.summary ? '<div class="ar-alert-sum">' + esc(it.summary) + '</div>' : '') +
        '<div class="ar-alert-why">WHY: ' + esc(it.whyLine || '') +
        (it.deliveryState === 'held-quiet' ? ' · HELD BY QUIET HOURS' : it.deliveryState === 'digest-pending' ? ' · WAITING FOR DIGEST' : it.deliveryState === 'in-digest' ? ' · SENT IN A DIGEST' : '') +
        (it.webhook ? (it.webhook.ok ? ' · WEBHOOK DELIVERED' : ' · WEBHOOK FAILED (' + esc(it.webhook.status || it.webhook.error || '?') + ')') : '') + '</div>' +
        (it.url ? '<a class="ar-alert-link" href="' + esc(it.url) + '" target="_blank" rel="noopener">OPEN SOURCE</a>' : '') +
        '</div>';
    }
    return h;
  }

  /* ---------------- actions ---------------- */
  async function act(kind, id, root) {
    try {
      S.notice = '';
      if (kind === 'new') { S.draft = blankDraft(); S.editingId = null; S.view = 'builder'; S.testResult = null; }
      if (kind === 'cancel') { S.view = 'list'; S.draft = null; S.testResult = null; }
      if (kind === 'tpl') {
        const t = S.templates.find(x => x.id === id);
        if (t) { const base = blankDraft(); S.draft = { ...base, name: t.name, match: { ...base.match, ...(t.rule.match || {}) }, delivery: { ...base.delivery, ...(t.rule.delivery || {}) } }; S.view = 'builder'; }
      }
      if (kind === 'edit') {
        const r = S.rules.find(x => x.id === id);
        if (r) { S.draft = JSON.parse(JSON.stringify(r)); S.editingId = id; S.view = 'builder'; S.testResult = null; }
      }
      if (kind === 'toggle' || kind === 'mute' || kind === 'unmute') {
        const r = S.rules.find(x => x.id === id); if (!r) return;
        const patch = kind === 'toggle' ? { enabled: !r.enabled } : kind === 'mute' ? { delivery: { muteUntil: Date.now() + 24 * 3600e3 } } : { delivery: { muteUntil: null } };
        await getJson('/api/alerts/rules/' + encodeURIComponent(id), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
        await refresh();
      }
      if (kind === 'dup') { await getJson('/api/alerts/rules/' + encodeURIComponent(id), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ duplicate: true }) }); await refresh(); }
      if (kind === 'del') { await getJson('/api/alerts/rules/' + encodeURIComponent(id), { method: 'DELETE' }); await refresh(); }
      if (kind === 'test') {
        const r = S.rules.find(x => x.id === id); if (!r) return;
        S.testResult = await getJson('/api/alerts/rules/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rule: r, windowHours: 24 }) });
        S.testFor = id;
      }
      if (kind === 'testdraft') {
        readDraft(root);
        S.testResult = await getJson('/api/alerts/rules/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rule: S.draft, windowHours: 24 }) });
        S.testFor = 'draft';
      }
      if (kind === 'save') {
        readDraft(root);
        const url = S.editingId ? '/api/alerts/rules/' + encodeURIComponent(S.editingId) : '/api/alerts/rules';
        await getJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(S.draft) });
        S.view = 'list'; S.draft = null; S.editingId = null; S.testResult = null;
        await refresh();
      }
      if (kind === 'readall') {
        await getJson('/api/alerts/inbox/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
        await refresh();
      }
    } catch (e) { S.notice = e.message; }
    render();
  }
  function render() {
    if (!S.root) return;
    S.root.innerHTML = S.tab === 'inbox' ? inboxHtml() : listHtml();
    wire(S.root);
    if (S.view === 'builder') {
      // The builder renders below the rules list inside the panel's
      // own scroll — bring it into view or it opens off-screen.
      const b = S.root.querySelector('.ar-builder');
      if (b && b.scrollIntoView) requestAnimationFrame(() => b.scrollIntoView({ block: 'start' }));
    }
  }
  function wire(root) {
    for (const b of root.querySelectorAll('[data-ar]')) {
      b.onclick = ev => { ev.stopPropagation(); act(b.dataset.ar, b.dataset.id, root); };
    }
    for (const b of root.querySelectorAll('[data-f="kwmode"]')) {
      b.onclick = () => { readDraft(root); S.draft.match.keywordMode = b.dataset.v; render(); };
    }
    const quietSel = root.querySelector('[data-f="dquiet"]');
    if (quietSel) quietSel.onchange = () => { readDraft(root); render(); };
  }
  function mount(root, tab) {
    S.root = root; S.tab = tab || 'rules';
    if (!S.loaded) { render(); refresh().then(render).catch(e => { S.notice = e.message; render(); }); }
    else render();
  }
  /* External entry (alert-create.js): open the builder with a draft
   * pre-filled from another surface's context. */
  function openBuilder(prefill) {
    S.draft = { ...blankDraft(), ...(prefill || {}) };
    if (prefill && prefill.match) S.draft.match = { ...blankDraft().match, ...prefill.match };
    if (prefill && prefill.delivery) S.draft.delivery = { ...blankDraft().delivery, ...prefill.delivery };
    S.editingId = null; S.view = 'builder'; S.testResult = null;
    if (window.CIAlertsPanel) {
      window.CIAlertsPanel.state.tab = 'rules';
      window.CIAlertsPanel.setOpen(true);
    }
    if (!S.loaded) refresh().then(render).catch(() => render());
  }

  window.CIAlertRules = { mount, refresh, openBuilder, state: S };
})();
