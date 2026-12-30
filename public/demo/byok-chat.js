// BYOK CHAT PANEL (2026-12-29) — desktop app only (terminal.html).
// Bring your own key: the user connects THEIR OWN model (their API
// key, or a local model endpoint). This panel is inert unless the
// app backend answers GET /api/byok/status with its JSON shape —
// the web demo is a static no-save bundle with no such backend, so
// the panel can never appear there (no hosted chat in the demo).
// Keys are write-only: the form's key field is never populated from
// the server; saving sends a new key, and the listing shows only
// "key stored".
(function () {
  var root = document.getElementById('byok-chat-root');
  if (!root) return;

  fetch('/api/byok/status').then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
    if (!st || st.byok !== true) return; // not the desktop app backend — stay absent
    init();
  }).catch(function () { /* demo / offline — stay absent */ });

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function init() {
    var state = { providers: [], providerId: null, messages: [], busy: false, pendingConfirm: null };

    var toggle = el('button', 'byok-toggle', 'AGENT CHAT · YOUR MODEL');
    toggle.type = 'button';
    var panel = el('div', 'byok-panel');
    panel.style.display = 'none';
    root.appendChild(toggle);
    root.appendChild(panel);

    var head = el('div', 'byok-head');
    head.appendChild(el('span', 'byok-title', 'AGENT CHAT'));
    var settingsBtn = el('button', 'byok-mini', 'MODEL SETTINGS');
    settingsBtn.type = 'button';
    var closeBtn = el('button', 'byok-mini', 'CLOSE');
    closeBtn.type = 'button';
    head.appendChild(settingsBtn);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var settings = el('div', 'byok-settings');
    settings.style.display = 'none';
    settings.appendChild(el('p', 'byok-note', 'Connect your own model. Your API key is stored only on this machine (in the app data folder) and is sent only to the provider URL below — never to Antarctic Labs, never shown back. A local model (Ollama, llama.cpp) needs no key.'));
    var fLabel = input('text', 'Label (e.g. My OpenAI)');
    var fUrl = input('text', 'Base URL (e.g. https://api.openai.com/v1 or http://127.0.0.1:11434/v1)');
    var fModel = input('text', 'Model (e.g. gpt-4o, claude-sonnet-4-5, llama3.1)');
    var fKey = input('password', 'API key (write-only — never displayed)');
    settings.appendChild(fLabel); settings.appendChild(fUrl); settings.appendChild(fModel); settings.appendChild(fKey);
    var saveBtn = el('button', 'byok-send', 'SAVE PROVIDER');
    saveBtn.type = 'button';
    settings.appendChild(saveBtn);
    var provList = el('div', 'byok-provlist');
    settings.appendChild(provList);
    panel.appendChild(settings);

    var bar = el('div', 'byok-bar');
    var select = document.createElement('select');
    select.className = 'byok-select';
    bar.appendChild(select);
    panel.appendChild(bar);

    var msgs = el('div', 'byok-msgs');
    panel.appendChild(msgs);

    var inputRow = el('div', 'byok-inputrow');
    var text = document.createElement('textarea');
    text.className = 'byok-input';
    text.rows = 2;
    text.placeholder = 'Ask your model — it can read the terminal and run paper actions…';
    var sendBtn = el('button', 'byok-send', 'SEND');
    sendBtn.type = 'button';
    inputRow.appendChild(text);
    inputRow.appendChild(sendBtn);
    panel.appendChild(inputRow);

    function input(type, ph) {
      var i = document.createElement('input');
      i.type = type; i.className = 'byok-field'; i.placeholder = ph;
      return i;
    }

    function renderProviders() {
      select.innerHTML = '';
      state.providers.forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.label + ' · ' + p.model + (p.keySet ? ' · key stored' : ' · no key');
        select.appendChild(o);
      });
      if (!state.providerId && state.providers.length) state.providerId = state.providers[0].id;
      select.value = state.providerId || '';
      provList.innerHTML = '';
      state.providers.forEach(function (p) {
        var row = el('div', 'byok-provrow');
        row.appendChild(el('span', null, p.label + ' — ' + p.baseUrl + ' — ' + p.model + (p.keySet ? ' — key stored' : ' — no key')));
        var rm = el('button', 'byok-mini', 'REMOVE');
        rm.type = 'button';
        rm.addEventListener('click', function () {
          fetch('/api/byok/providers/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id }) })
            .then(function (r) { return r.json(); }).then(function (out) { if (out.ok) { state.providers = out.result.providers; renderProviders(); } });
        });
        row.appendChild(rm);
        provList.appendChild(row);
      });
      renderEmptyState();
    }

    function renderEmptyState() {
      if (state.providers.length || state.messages.length) return;
      msgs.innerHTML = '';
      var d = el('div', 'byok-empty');
      d.appendChild(el('p', null, 'No model connected yet.'));
      d.appendChild(el('p', 'byok-note', 'Open MODEL SETTINGS and plug in your own API key — or a local model endpoint on this machine. Nothing is hosted by Antarctic Labs: your key stays on this machine and your model does the thinking on your account. Until then, this panel is just a socket.'));
      msgs.appendChild(d);
    }

    function addMsg(cls, textContent) {
      var d = el('div', 'byok-msg ' + cls, textContent);
      msgs.appendChild(d);
      msgs.scrollTop = msgs.scrollHeight;
      return d;
    }

    function loadProviders() {
      fetch('/api/byok/providers').then(function (r) { return r.json(); }).then(function (out) {
        if (out && out.ok) { state.providers = out.result.providers; renderProviders(); }
      }).catch(function () {});
    }

    saveBtn.addEventListener('click', function () {
      var payload = { label: fLabel.value, baseUrl: fUrl.value, model: fModel.value };
      if (fKey.value) payload.apiKey = fKey.value;
      fetch('/api/byok/providers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); }).then(function (out) {
          if (out.ok) {
            state.providers = out.result.providers;
            state.providerId = out.result.provider.id;
            fKey.value = '';
            renderProviders();
            settings.style.display = 'none';
            addMsg('byok-sys', 'Provider saved: ' + out.result.provider.label + ' (' + out.result.provider.model + ')');
          } else {
            addMsg('byok-sys', 'Could not save provider: ' + ((out.error && out.error.message) || 'unknown error'));
          }
        }).catch(function (e) { addMsg('byok-sys', 'Could not save provider: ' + e.message); });
    });

    settingsBtn.addEventListener('click', function () {
      settings.style.display = settings.style.display === 'none' ? 'block' : 'none';
    });
    closeBtn.addEventListener('click', function () { panel.style.display = 'none'; });
    toggle.addEventListener('click', function () {
      panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
    });
    select.addEventListener('change', function () { state.providerId = select.value; });

    function renderConfirm(cr) {
      state.pendingConfirm = cr;
      var card = el('div', 'byok-confirm');
      card.appendChild(el('p', 'byok-confirm-title', 'CONFIRM DESTRUCTIVE ACTION'));
      card.appendChild(el('p', null, cr.action));
      card.appendChild(el('p', 'byok-note', JSON.stringify(cr.summary || {})));
      card.appendChild(el('p', 'byok-note', 'To commit, the app must send this exact text: "' + cr.confirmationText + '" — the buttons below do that for you. Nothing has been executed yet.'));
      var row = el('div', 'byok-inputrow');
      var okBtn = el('button', 'byok-send byok-danger', 'CONFIRM — ' + cr.confirmationText);
      okBtn.type = 'button';
      var noBtn = el('button', 'byok-mini', 'CANCEL');
      noBtn.type = 'button';
      row.appendChild(okBtn); row.appendChild(noBtn);
      card.appendChild(row);
      msgs.appendChild(card);
      msgs.scrollTop = msgs.scrollHeight;
      noBtn.addEventListener('click', function () {
        state.pendingConfirm = null;
        card.remove();
        addMsg('byok-sys', 'Cancelled — nothing was executed.');
      });
      okBtn.addEventListener('click', function () {
        okBtn.disabled = true;
        fetch('/api/byok/confirm', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: cr.action, params: cr.params, confirmationToken: cr.confirmationToken, confirmationText: cr.confirmationText }),
        }).then(function (r) { return r.json(); }).then(function (out) {
          card.remove();
          state.pendingConfirm = null;
          if (out.ok) {
            addMsg('byok-sys', 'Confirmed and executed: ' + cr.action);
            state.messages.push({ role: 'tool', tool_call_id: cr.toolCallId, content: JSON.stringify({ ok: true, result: out.result }) });
            state.messages.push({ role: 'user', content: 'Confirmed and executed. Continue.' });
            sendChat();
          } else {
            addMsg('byok-sys', 'Confirmation refused: ' + ((out.error && (out.error.code + ' — ' + out.error.message)) || 'unknown error'));
          }
        }).catch(function (e) { addMsg('byok-sys', 'Confirmation failed: ' + e.message); });
      });
    }

    function sendChat() {
      if (state.busy) return;
      if (!state.providerId) { settings.style.display = 'block'; addMsg('byok-sys', 'Connect a model first (MODEL SETTINGS).'); return; }
      state.busy = true;
      sendBtn.disabled = true;
      fetch('/api/byok/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: state.providerId, messages: state.messages }),
      }).then(function (r) { return r.json(); }).then(function (out) {
        state.busy = false;
        sendBtn.disabled = false;
        if (!out.ok) { addMsg('byok-sys', 'Chat failed: ' + ((out.error && (out.error.code + ' — ' + out.error.message)) || 'unknown error')); return; }
        var res = out.result;
        state.messages = res.messages || state.messages;
        (res.events || []).forEach(function (ev) { addMsg('byok-sys', '▸ ' + ev.name + ' — ' + (ev.ok ? 'ok' : 'refused/failed')); });
        if (res.reply) addMsg('byok-assistant', res.reply);
        if (res.confirmationRequired) renderConfirm(res.confirmationRequired);
        if (res.truncated) addMsg('byok-sys', res.reply || 'Tool-round limit reached.');
      }).catch(function (e) {
        state.busy = false;
        sendBtn.disabled = false;
        addMsg('byok-sys', 'Chat failed: ' + e.message);
      });
    }

    sendBtn.addEventListener('click', function () {
      var v = text.value.trim();
      if (!v) return;
      text.value = '';
      if (!state.messages.length) msgs.innerHTML = '';
      state.messages.push({ role: 'user', content: v });
      addMsg('byok-user', v);
      sendChat();
    });
    text.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.click(); }
    });

    loadProviders();
    renderEmptyState();
  }
})();
