// Serves /tower-of-babel/<file>.txt — the Tower of Babel hosted texts.
//
// The TXT files live in the Joshuv-AI/antarctic-labs-texts repo under
// public/tower-of-babel/ (moved out of the main repo on 2026-10-16: 115k+ files
// made the main repo 8 GiB and pushed Cloudflare Pages builds past the
// 20-minute limit). This function proxies them from that repo's raw
// content, with edge caching so GitHub is only hit on the first request
// for each text.

const ORIGIN =
  "https://raw.githubusercontent.com/Joshuv-AI/antarctic-labs-texts/main/public/tower-of-babel/";

// Texts added from 2026-11 live in hash buckets <first char>/<sha1[:2]>/
// because the flat directory's git tree object passed GitHub's 50 MiB
// non-blob object size limit. Try the bucket path first, then flat.
async function bucketPrefix(file) {
  const digest = await crypto.subtle.digest(
    "SHA-1", new TextEncoder().encode(file));
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return file[0] + "/" + hex.slice(0, 2) + "/";
}

export async function onRequest(context) {
  let file = context.params.file || "";
  try {
    file = decodeURIComponent(file);
  } catch {
    /* keep the raw param */
  }
  // Only *.txt names belong to this function. Any other single-segment
  // path under /tower-of-babel/ is an app route (e.g. /tower-of-babel/library)
  // — fall through to the normal Pages asset handling so the SPA shell
  // serves instead of a hard 404.
  if (!file.endsWith(".txt")) {
    return context.next();
  }
  // Flat directory of generated names only — reject traversal outright.
  // (Names are mostly ASCII slugs, but a few legitimately contain accented
  // letters, e.g. sima-qian-...-tome-cinquième.txt — allow any name that
  // cannot traverse out of the flat directory.)
  if (file.includes("/") || file.includes("\\") || file.includes("..")) {
    return new Response("Not found", { status: 404 });
  }

  const cache = caches.default;
  const keyUrl = new URL(context.request.url);
  keyUrl.search = "";
  const cacheKey = new Request(keyUrl.toString(), { method: "GET" });
  if (context.request.method === "GET") {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const fetchOpts = { cf: { cacheTtl: 86400, cacheEverything: true } };
  // Bucket and flat layouts in parallel (2026-11-10): the sequential
  // order paid two GitHub round trips for every flat-layout text on a
  // cold edge cache — and flat is most of the catalog (everything
  // before the 2026-11 bucket move). Both fetches now start together;
  // the bucket copy wins when it exists (it is the canonical layout
  // for new texts), otherwise the already-in-flight flat response is
  // used, so a cold text costs one round trip of latency, not two.
  const encoded = encodeURIComponent(file);
  // Keep the upstream status alongside the response: a 404 is only
  // honest when BOTH layouts definitively answered 404. Any other
  // failure (GitHub 5xx, rate limit, network error) is transient —
  // answering 404 for it tells crawlers a real text does not exist,
  // so those cases answer 503 with a retry hint instead (error census
  // 2026-11-11: the old collapse-to-null made every upstream hiccup a
  // false 404).
  const tryFetch = (u) =>
    fetch(u, fetchOpts)
      .then((r) => ({ status: r.status, body: r.ok ? r.body : null }))
      .catch(() => ({ status: 0, body: null }));
  const bucketP = tryFetch(ORIGIN + (await bucketPrefix(file)) + encoded);
  const flatP = tryFetch(ORIGIN + encoded);
  const bucket = await bucketP;
  const flat = bucket.body ? null : await flatP;
  const upstream = bucket.body ? bucket : flat;
  if (!upstream || !upstream.body) {
    if (bucket.status === 404 && flat && flat.status === 404) {
      return new Response("Not found", { status: 404 });
    }
    return new Response("Text temporarily unavailable", {
      status: 503,
      headers: { "Retry-After": "300" },
    });
  }

  const res = new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
  if (context.request.method === "GET") {
    context.waitUntil(cache.put(cacheKey, res.clone()));
  }
  return res;
}
