// STAGED — NOT PUSHED. The site repo has ONE pusher (the site lane);
// the parent coordinates this file's landing. Source of truth for the
// receiver it fronts: ~/workspace/crucix-revamp/src/routes-pro.js +
// src/pro-orders.js (Pro fulfillment lane, 2026-12-30).
//
// functions/api/pro/webhook.js — the PUBLIC Stripe webhook endpoint
// for Antarctic Labs Pro, modeled on the site's existing /api/donate
// + Tower API-key function pattern (verify at the edge, D1/JSON store,
// Resend for mail — here the mint lives in the Crucix server, so this
// function is a verifying relay, not the mint).
//
// What it does:
//   1. Verifies the Stripe signature at the edge (WebCrypto HMAC —
//      the same scheme the receiver verifies again server-side).
//   2. Forwards the RAW body byte-identically, with the original
//      stripe-signature header, to PRO_RECEIVER_URL (the Crucix
//      server's POST /api/pro/webhook) plus the shared relay secret.
//      The receiver re-verifies the Stripe signature itself and does
//      the mint + email; this function never sees a key.
//
// Env (Pages project settings — set at deploy time, never in code):
//   STRIPE_WEBHOOK_SECRET  — the endpoint's whsec_... from Stripe
//   PRO_RECEIVER_URL       — https URL of the Crucix /api/pro/webhook
//   PRO_RELAY_SECRET       — shared secret the receiver checks on the
//                            x-pro-relay-secret header (defense in
//                            depth alongside the Stripe signature)
//
// FINAL STEP it waits on: Stripe reconnected -> register
// https://antarctic-labs.com/api/pro/webhook for
// checkout.session.completed -> paste the endpoint secret into the
// Pages env above.

const enc = new TextEncoder();

async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEq(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

export async function onRequestPost({ request, env }) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.PRO_RECEIVER_URL || !env.PRO_RELAY_SECRET) {
    return new Response(JSON.stringify({ ok: false, error: 'pro webhook relay is not configured' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
  const raw = await request.text();
  const header = request.headers.get('stripe-signature') || '';
  let t = null; const v1s = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    if (k === 'v1') v1s.push(v);
  }
  if (!t || !v1s.length) return new Response('missing signature', { status: 400 });
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > 300) return new Response('stale signature', { status: 400 });
  const expected = await hmacHex(env.STRIPE_WEBHOOK_SECRET, `${t}.${raw}`);
  if (!v1s.some(v => timingSafeEq(v, expected))) return new Response('bad signature', { status: 400 });

  const res = await fetch(env.PRO_RECEIVER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'stripe-signature': header,
      'x-pro-relay-secret': env.PRO_RELAY_SECRET,
    },
    body: raw,
  });
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { 'Content-Type': 'application/json' } });
}
