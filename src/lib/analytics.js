// PostHog analytics — granular, anonymous-only event tracking.
//
// Design rules (Joshua's standing site rules):
// - Zero impact on first paint: posthog-js is a dynamic import, loaded on
//   idle after the app has mounted. If it fails to load, the site works
//   exactly as before — every call here is fire-and-forget and guarded.
// - No visual change, no banners, no consent popups.
// - Anonymous only: person_profiles "never" — no user profiles are created,
//   which also keeps us out of PostHog's per-profile charges. Visitors are
//   counted by PostHog's anonymous distinct id only.
// - Session recording is disabled (heavy DOM capture on a text reader, and
//   reading behavior is already covered by reader_progress events).
// - Autocapture is off: every event is one we deliberately named, so the
//   data stays clean enough to query.

const POSTHOG_KEY = "phc_tYbvQEzuX3R47bZHNDKM8Ak5V95Vune9ybuE39EHQLRH";
const POSTHOG_HOST = "https://us.i.posthog.com";

let phPromise = null;
let ph = null;
const queue = [];

const AI_REFERRERS = [
  ["chatgpt.com", "chatgpt"],
  ["chat.openai.com", "chatgpt"],
  ["perplexity.ai", "perplexity"],
  ["claude.ai", "claude"],
  ["gemini.google.com", "gemini"],
  ["copilot.microsoft.com", "copilot"],
  ["meta.ai", "meta_ai"],
  ["you.com", "you"],
  ["duckduckgo.com", "duckduckgo"], // carries a DuckAssist AI surface
];

function aiReferrer() {
  try {
    const ref = document.referrer || "";
    if (!ref) return null;
    const host = new URL(ref).hostname.toLowerCase();
    for (const [needle, name] of AI_REFERRERS) {
      if (host === needle || host.endsWith("." + needle)) return name;
    }
  } catch {
    /* referrer not parseable — treat as unknown */
  }
  return null;
}

function load() {
  if (phPromise) return phPromise;
  phPromise = import("posthog-js")
    .then((mod) => {
      const posthog = mod.default;
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        person_profiles: "never",
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: true,
        disable_session_recording: true,
        disable_surveys: true,
        respect_dnt: false,
        persistence: "localStorage+cookie",
      });
      const ai = aiReferrer();
      posthog.register({
        // "none" rather than null: PostHog drops null super-properties,
        // and an explicit value keeps AI-referral filtering clean.
        ai_referrer: ai || "none",
        is_ai_referred: Boolean(ai),
      });
      // Plain-text downloads: one delegated listener catches every
      // <a href="...txt"> click anywhere in the app, so download intent is
      // tracked without touching each link's component.
      document.addEventListener("click", (e) => {
        const a = e.target && e.target.closest ? e.target.closest("a") : null;
        if (!a) return;
        const href = a.getAttribute("href") || "";
        if (/\.txt($|\?)/.test(href)) {
          try {
            ph.capture("text_downloaded", { href });
          } catch {
            /* ignore */
          }
        }
      });
      ph = posthog;
      for (const [event, props] of queue.splice(0)) {
        try {
          ph.capture(event, props);
        } catch {
          /* never let analytics throw into the app */
        }
      }
      return ph;
    })
    .catch(() => null);
  return phPromise;
}

// Start loading on idle (or after a short delay on browsers without
// requestIdleCallback). Called once from the app shell.
export function initAnalytics() {
  if (typeof window === "undefined") return;
  installErrorCapture();
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(() => load(), { timeout: 3000 });
  } else {
    window.setTimeout(() => load(), 1500);
  }
}

export function track(event, props = {}) {
  if (ph) {
    try {
      ph.capture(event, props);
    } catch {
      /* ignore */
    }
    return;
  }
  queue.push([event, props]);
  load();
}

export function trackPageview(path) {
  track("$pageview", { $current_url: path, path });
}

// --- Client error capture (2026-11-15, error-watch QUEUED-2) -------------
// Until now no client-side exception was observable anywhere: PostHog held
// pageviews and custom events only, so a browser crash class could exist
// invisibly. These hooks forward window errors and unhandled promise
// rejections as `client_error` events through the same queue as every
// other event (an error before the idle load is queued and flushed when
// PostHog arrives; track() also starts the load, so the first error pulls
// the library in instead of waiting for idle). Deliberately bounded: at
// most 10 events per page load, identical message+stack deduped — a
// runaway error loop must never become an event storm. Resource-load
// errors (img/script/link) carry no message and are skipped: they are not
// exceptions. Nothing here changes any user-visible behavior.

const CLIENT_ERROR_CAP = 10;
let clientErrorsSent = 0;
const clientErrorsSeen = new Set();
let errorCaptureInstalled = false;

function buildTag() {
  try {
    const el = document.querySelector('script[src*="/assets/"]');
    const src = el && el.getAttribute("src");
    return src ? src.split("/").pop() : null;
  } catch {
    return null;
  }
}

// Benign browser layout warnings, not exceptions (error-watch RESIZE-1,
// 2026-11-17): Chrome/Firefox fire these from the ResizeObserver spec's
// own loop guard; they carry no actionable failure. On 2026-11-16 they
// were 133 of 133 client_error events, drowning any real error signal
// and spending the per-load cap, so they are filtered before counting.
const BENIGN_CLIENT_MESSAGES = [
  "ResizeObserver loop completed with undelivered notifications",
  "ResizeObserver loop limit exceeded",
];

function reportClientError(kind, message, stack, extra) {
  try {
    const msg = String(message || "unknown error").slice(0, 300);
    if (BENIGN_CLIENT_MESSAGES.some((b) => msg.includes(b))) return;
    const stk = stack ? String(stack).slice(0, 2000) : "";
    const key = `${kind}:${msg}:${stk.slice(0, 120)}`;
    if (clientErrorsSeen.has(key) || clientErrorsSent >= CLIENT_ERROR_CAP) {
      return;
    }
    clientErrorsSeen.add(key);
    clientErrorsSent += 1;
    track("client_error", {
      kind,
      message: msg,
      stack: stk,
      path: window.location.pathname,
      url: window.location.href,
      build: buildTag(),
      ...(extra || {}),
    });
  } catch {
    /* the reporter itself must never throw into the app */
  }
}

// Script resource-load failures (error-watch CLIENT-SCRIPT-1221,
// 2026-12-21): cross-origin script errors reach window.onerror only as
// an opaque "Script error." with an empty stack — on 2026-12-20 that was
// 725 events, all from one automated Chrome/Linux population, with no
// way to name the failing script. A script that fails to LOAD instead
// fires a capture-phase error event whose target carries its src, so
// record those (script tags only, query string stripped) under the
// same cap/dedupe as exceptions. Load failures of images/links stay
// skipped — they are not the blind spot being closed.
function reportScriptResourceError(target) {
  try {
    const src = (target && target.getAttribute && target.getAttribute("src")) || "";
    if (!src) return;
    const u = new URL(src, window.location.href);
    reportClientError("resource-script", `script load failed: ${u.origin}${u.pathname}`, "", {});
  } catch {
    /* ignore */
  }
}

function installErrorCapture() {
  if (errorCaptureInstalled) return;
  errorCaptureInstalled = true;
  window.addEventListener("error", (e) => {
    if (!e || (!e.message && !e.error)) return; // resource-load error
    reportClientError("error", e.message, e.error && e.error.stack, {
      filename: e.filename ? String(e.filename).slice(0, 300) : "",
      lineno: e.lineno || 0,
    });
  });
  window.addEventListener(
    "error",
    (e) => {
      const t = e && e.target;
      if (t && t.tagName === "SCRIPT" && t !== window) {
        reportScriptResourceError(t);
      }
    },
    true
  );
  window.addEventListener("unhandledrejection", (e) => {
    const r = e && e.reason;
    reportClientError(
      "unhandledrejection",
      (r && r.message) || String(r),
      r && r.stack
    );
  });
}
