// functions/api/pro/claim.js — thin relay for the Pro key claim flow
// (2026-12-30, fulfillment lane). The claim page at /pro/claim posts
// {email, sessionId} here; this function forwards the JSON unchanged to
// the Crucix server's POST /api/pro/claim, which verifies the pair
// against the order and mints the replacement key. The relay holds no
// state and never sees a key except inside the response it passes back.
//
// Modeled on functions/api/pro/webhook.js (same env conventions):
//   PRO_RECEIVER_URL       — full URL of the server's /api/pro/webhook;
//                            the claim receiver is the same origin with
//                            the path swapped to /api/pro/claim.
//   PRO_CLAIM_RECEIVER_URL — optional explicit override.
//   PRO_RELAY_SECRET       — shared secret sent as x-pro-relay-secret.

export async function onRequestPost({ request, env }) {
  const receiver =
    env.PRO_CLAIM_RECEIVER_URL ||
    (env.PRO_RECEIVER_URL ? env.PRO_RECEIVER_URL.replace(/\/api\/pro\/webhook\/?$/, "/api/pro/claim") : null);
  if (!receiver || !env.PRO_RELAY_SECRET) {
    return new Response(JSON.stringify({ ok: false, error: "pro claim relay is not configured" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
  const raw = await request.text();
  const res = await fetch(receiver, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-pro-relay-secret": env.PRO_RELAY_SECRET,
    },
    body: raw,
  });
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { "Content-Type": "application/json" } });
}
