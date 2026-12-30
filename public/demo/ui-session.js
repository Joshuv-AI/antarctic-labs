// UI SESSION (2026-12-29, public-edition lockdown) — the app server
// injects a per-boot session credential into this page's <head> (public
// edition, loopback loads only). This script reads it and attaches it
// to same-origin /api/ requests so the app's own UI can use its
// mutation/operator endpoints, while a third-party process — which
// never receives the credential — cannot. In the personal edition no
// meta tag is injected and this script is a no-op. The credential is
// never stored (no cookie, no localStorage): it lives only in this
// page's memory and rotates on every server boot.
(function () {
  try {
    var meta = document.querySelector('meta[name="crucix-ui-session"]');
    if (!meta || !meta.content) return;
    var token = meta.content;
    window.__crucixUiSession = token;
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var u = new URL(url, window.location.origin);
        if (u.origin === window.location.origin && u.pathname.indexOf('/api/') === 0) {
          if (typeof input === 'string') {
            init = init || {};
            var h = new Headers(init.headers || {});
            if (!h.has('X-Crucix-UI-Session')) h.set('X-Crucix-UI-Session', token);
            init.headers = h;
          } else if (input && typeof input === 'object') {
            var h2 = new Headers(input.headers || {});
            if (!h2.has('X-Crucix-UI-Session')) {
              h2.set('X-Crucix-UI-Session', token);
              input = new Request(input, { headers: h2 });
            }
          }
        }
      } catch (e) { /* never break a request over the session wrapper */ }
      return origFetch.call(this, input, init);
    };
  } catch (e) { /* no-op */ }
})();
