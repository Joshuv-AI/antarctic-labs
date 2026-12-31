// functions/api/homepage-subscribe.js — homepage email capture (buyer-journey
// F-4, 2026-12-30). The homepage closer form posts {email, website};
// `website` is a honeypot — a filled honeypot is silently accepted and
// dropped, so bots get a success response and no signal.
//
// V1 DESIGN, deliberately smallest (per the audit): each signup is
// forwarded by email to hello@antarctic-labs.com via Resend (the same
// provider the Tower API-key function uses) — the inbox IS the list
// until volume justifies a store. Upgrade path: bind a KV namespace
// SUBSCRIBERS and write email -> ISO timestamp in this handler.
//
// Env (Pages project settings): RESEND_API_KEY.

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "bad json" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const email = String((data && data.email) || "").trim();
  const honeypot = String((data && data.website) || "").trim();
  if (honeypot) {
    // Silently accept-and-drop.
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return new Response(JSON.stringify({ ok: false, error: "invalid email" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (!env.RESEND_API_KEY) {
    return new Response(JSON.stringify({ ok: false, error: "subscribe is not configured" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Antarctic Labs <hello@antarctic-labs.com>",
      to: ["hello@antarctic-labs.com"],
      subject: "Site signup",
      text: email,
    }),
  });
  if (!res.ok) {
    return new Response(JSON.stringify({ ok: false, error: "forward failed" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
