// Demo analytics — PostHog pageviews for the public demo only.
//
// Why this exists (2026-12-30, analytics lane): the main site shell is
// instrumented (src/lib/analytics.js in the site repo), but the demo is a
// separate static bundle and recorded nothing — the funnel's demo step
// was unmeasured. This snippet mirrors the site shell's config exactly:
// same project key, same host, anonymous only.
//
// Rules carried over from the site shell:
// - person_profiles "never": the capture call carries
//   $process_person_profile:false, PostHog's capture-API equivalent —
//   no person profiles are created, visitors are counted anonymously.
// - Autocapture OFF: the only event is one deliberate $pageview per page.
// - Session recording OFF: nothing is recorded, ever.
// - Fire-and-forget: any failure is swallowed; the demo works identically
//   with analytics unreachable.
// The `surface` property separates demo traffic inside the shared
// project: demo-entry / demo-board / demo-terminal / demo-country /
// demo-region, alongside the /demo/… path.
(function () {
  try {
    var KEY = "phc_tYbvQEzuX3R47bZHNDKM8Ak5V95Vune9ybuE39EHQLRH";
    var HOST = "https://us.i.posthog.com";
    var file = (location.pathname.split("/").pop() || "").toLowerCase();
    var surface = {
      "": "demo-entry",
      "index.html": "demo-entry",
      "board.html": "demo-board",
      "terminal.html": "demo-terminal",
      "country.html": "demo-country",
      "region.html": "demo-region",
    }[file];
    if (!surface) return;
    var distinct =
      window.crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : "demo-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    var payload = JSON.stringify({
      api_key: KEY,
      event: "$pageview",
      properties: {
        distinct_id: distinct,
        $process_person_profile: false,
        $current_url: location.href,
        path: location.pathname,
        surface: surface,
      },
    });
    var url = HOST + "/capture/";
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
    } else {
      fetch(url, { method: "POST", body: payload, keepalive: true, mode: "no-cors" }).catch(function () {});
    }
  } catch (e) {
    /* analytics must never break the demo */
  }
})();
