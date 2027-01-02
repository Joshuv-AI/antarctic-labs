/* TAK BRIDGE — self-contained Team module (verdict round, 2027-01-01).
 * TAK moved OUT of Tools and INTO Team at the operator's direction: it is a
 * team-position / device bridge, not a standalone analysis tool.
 * One mount function, no dependencies on Team or Tools files:
 *   window.CITakModule.mount(el)  — renders into el, wires itself.
 * Needs: tak-module.css on the page + POST /api/tools/tak/test on the
 * server (already shipped). Settings persist in localStorage
 * ('ci-tak-v1', same key the Tools card used — existing settings carry over).
 *
 * PLAIN-LANGUAGE EXPLAINER (the copy rendered at the top of the module):
 * "TAK shares live positions with your team. Devices running a TAK app
 *  (like ATAK on Android) send where they are; this bridge is the door
 *  they connect through. Point it at your team's TAK server, choose
 *  what leaves this machine and what comes in, and your team's tracks
 *  and chat can flow both ways. This app does not run a TAK server
 *  itself — TEST ENDPOINT checks that a server answers at the address
 *  you enter; live sharing starts when that server accepts the
 *  connection."
 */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function postJson(path, payload) {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status)); return j; }); });
  }
  var SHARES = ['Export my tracks + markers', 'Import partner tracks', 'Import partner chat'];
  var SHARE_DEFAULTS = [true, true, false];
  var EXPLAINER = 'TAK shares live positions with your team. Devices running a TAK app (like ATAK on Android) send where they are; this bridge is the door they connect through. Point it at your team\u2019s TAK server below, choose what leaves this machine and what comes in, and your team\u2019s tracks and chat can flow both ways. This app does not run a TAK server itself \u2014 TEST ENDPOINT checks that a server answers at the address you enter; live sharing starts when that server accepts the connection.';
  function mount(el) {
    if (!el) return;
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('ci-tak-v1') || '{}'); } catch (e) {}
    el.innerHTML =
      '<div class="citak-plain"><b>TAK BRIDGE</b> \u00B7 TEAM POSITION SHARING \u00B7 CURSOR-ON-TARGET <span class="citak-chip">PRO</span><br>' + esc(EXPLAINER) + '</div>' +
      '<div class="citak-grid">' +
        '<div class="citak-kv">' +
          '<div class="row"><span class="k">ENDPOINT</span><span class="v"><input class="citak-in" id="citak-endpoint" type="text" placeholder="tak.example.org:8089" value="' + esc(saved.endpoint || '') + '"></span></div>' +
          '<div class="row"><span class="k">STATUS</span><span class="v">NOT CONNECTED</span></div>' +
          '<div class="row"><span class="k">FEEDS OUT</span><span class="v">0</span></div>' +
          '<div class="row"><span class="k">FEEDS IN</span><span class="v">0</span></div>' +
          '<div class="row"><span class="k">LAST MSG</span><span class="v">\u2014</span></div>' +
        '</div>' +
        '<div class="citak-share"><div class="citak-eyebrow">SHARE \u2014 WHAT FLOWS, AND WHICH WAY</div>' +
        SHARES.map(function (n, i) {
          var on = (saved.shareVersion === 2 && saved['share' + i] !== undefined) ? !!saved['share' + i] : SHARE_DEFAULTS[i];
          return '<label class="citak-check"><input type="checkbox" data-citak-share="' + i + '"' + (on ? ' checked' : '') + '> ' + n + '</label>';
        }).join('') + '</div>' +
      '</div>' +
      '<div style="margin-top:12px"><button type="button" class="citak-btn" id="citak-save">SAVE SETTINGS</button> ' +
      '<button type="button" class="citak-btn" id="citak-test">TEST ENDPOINT</button></div>' +
      '<div class="citak-plain" id="citak-msg" style="margin-top:12px"></div>';
    el.querySelector('#citak-save').addEventListener('click', function () {
      var out = { endpoint: el.querySelector('#citak-endpoint').value.trim(), shareVersion: 2 };
      el.querySelectorAll('[data-citak-share]').forEach(function (c) { out['share' + c.getAttribute('data-citak-share')] = c.checked; });
      try { localStorage.setItem('ci-tak-v1', JSON.stringify(out)); } catch (e) {}
      el.querySelector('#citak-msg').textContent = 'Saved on this device. Live sharing itself needs a TAK bridge service connected to the endpoint \u2014 that service is not part of this app.';
    });
    el.querySelector('#citak-test').addEventListener('click', function () {
      var msg = el.querySelector('#citak-msg');
      var endpoint = el.querySelector('#citak-endpoint').value.trim();
      msg.textContent = 'Testing ' + (endpoint || '\u2026') + ' \u2014 one connection attempt from the server.';
      postJson('/api/tools/tak/test', { endpoint: endpoint }).then(function (j) {
        msg.textContent = j.reachable
          ? 'Reachable \u2014 something answered at ' + j.endpoint + ' in ' + j.ms + ' ms. That proves a server is listening there; it does not prove it speaks TAK or would accept this client.'
          : 'Not reachable \u2014 ' + (j.reason || 'no answer') + ' at ' + j.endpoint + '. Check the address, the port, and any firewall on the server.';
      }).catch(function (e) { msg.textContent = e.message; });
    });
  }
  window.CITakModule = { mount: mount, explainer: EXPLAINER };
})();
