// Serves /sitemap-index.xml — the sitemap index for the site.
//
// Base set:
//   1. /sitemap.xml          canonical site routes
//   2. /sitemap-core.xml     20,000-entry core set
//   3. /sitemap-priority.xml demand pages and Wave 1 entries
//
// Staged entry re-expansion, batch 1 (2026-12-11, Joshua approved):
// existing catalog entry shards 1, 2 and 3. Verified before listing:
// 16,807 + 16,849 + 16,808 = 50,464 unique URLs, no overlap with the
// 20,000-URL core or 64-URL priority sitemap, valid XML, and sampled
// first/middle/last entries from every shard returned 200 with exact
// self-canonicals. Shard 0 is intentionally not listed in this batch
// because 14,832 of its URLs already appear in the core.
//
// This does not restore all 168 shards at once. Later batches are added
// only after the recorded error/quota gates pass; rollback is removing
// the most recent shard numbers below. No crawler is blocked or metered.
// The entry-shard function itself is unchanged and remains edge-cached
// for 24 hours. This index uses a versioned internal cache key so a
// rollout or rollback is not masked by the previous cached index.

const SITE = "https://antarctic-labs.com";
const CACHE_TTL_SECONDS = 3600;
const INDEX_VERSION = "2026-12-11-entry-batch-1-shards-1-3";
const ENTRY_SHARDS = [1, 2, 3];

const SITEMAPS = [
  "/sitemap.xml",
  "/sitemap-core.xml",
  "/sitemap-priority.xml",
  ...ENTRY_SHARDS.map((n) => `/sitemap-entries/${n}.xml`),
];

const BODY =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  SITEMAPS.map(
    (path) => `  <sitemap>\n    <loc>${SITE}${path}</loc>\n  </sitemap>`,
  ).join("\n") +
  `\n</sitemapindex>\n`;

export async function onRequest(context) {
  const cache = caches.default;
  const cacheUrl = new URL(context.request.url);
  cacheUrl.searchParams.set("__sitemap_index_version", INDEX_VERSION);
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const res = new Response(BODY, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
  context.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
  return res;
}
