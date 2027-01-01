// Generates the crawler sitemap files as STATIC assets at build time
// (prebuild), replacing the Pages Functions that used to serve them:
//
//   /sitemap-index.xml        was functions/sitemap-index.xml.js
//   /sitemap-core.xml         was functions/sitemap-core.xml.js
//   /sitemap-priority.xml     was functions/sitemap-priority.xml.js
//   /sitemap-entries/<n>.xml  was functions/sitemap-entries/[n].js
//                             (advertised shards only — see ENTRY_SHARDS)
//
// Why: every one of these responses is a pure function of data that is
// already fixed at build time (code constants, the demand-pages module,
// catalog-bootstrap.json, catalog-shards/). As Functions they burned the
// free plan's daily invocation quota on the site's hottest crawler
// paths, and when the quota ran out the platform answered these URLs
// with the SPA shell at 200 (shell-as-content, seen 2026-12-17 through
// 2026-12-20, e.g. /sitemap-index.xml returning the 17,518-byte shell).
// As static assets they are served by the Pages asset server, which
// does not consume Function invocations and does not depend on the
// Workers quota at all. public/_routes.json excludes these paths from
// Functions and public/_headers carries the same cache TTLs the
// functions set (index 1h, the rest 24h).
//
// Output bodies are byte-identical to the functions they replace; the
// templates below are copied from them. The one intentional difference:
// sitemap-priority.xml's Text of the Day <lastmod> is the build date
// instead of the serving date (the same build-date convention
// scripts/generate-sitemap.mjs already uses for sitemap.xml).
//
// ENTRY_SHARDS is the staged entry re-expansion list from the old
// sitemap-index function (batch 1, 2026-12-11, Joshua approved; batch 2
// released 2026-12-22 under the sitemap queue gates: last complete day
// Dec 20 ET Googlebot entry 5xx 0.28% (n=359), canonical entry 5xx
// 0.10%, full clean UTC day, canary PASS; batch 3 released 2026-12-28
// under the sitemap queue gates: last complete day Dec 27 ET Googlebot
// entry 5xx 0.00% (n=547), canonical entry 5xx ex-bots 0.39%, no quota
// blowout and no shell window in the Dec 27 error-watch record). Batch 4
// released 2026-12-29 under the sitemap queue gates: last complete day
// Dec 28 ET Googlebot entry 5xx 0.00% (n=617), canonical entry 5xx
// ex-bots 0.05%, no quota blowout and no shell window in the Dec 28
// error-watch record (canary samples that responded served real content;
// the day's FAIL samples were VM-egress timeouts, site unmeasured). Batch 5
// released 2027-01-01 under the sitemap queue gates: last complete day
// Dec 31 ET Googlebot entry 5xx 0.00% (n=632), canonical entry 5xx
// ex-bots 0.01%, no quota blowout in the Dec 31 error-watch record
// (cleanest day in the series; canary ALL-PASS slots served real content,
// Darwin .txt cached shell HITs judged INCIDENT-1119 residue not a
// fail-open day, follow-up re-probe real, and this run's 9/9 batch-5
// entry probes HTTP 200 with self-canonicals). Only
// the advertised shards are generated: the remaining shards stay on the
// on-demand function (functions/sitemap-entries/[n].js is KEPT), which
// reads live catalog data for any other valid shard number. When a
// later batch is approved, add its shard numbers here AND to the
// sitemap index below in the same change — the index is generated from
// this same list, so the two cannot drift apart.
//
// Freshness contract: the sitemaps are regenerated on every site build
// from the catalog files in the same commit. (The functions read the
// catalog from the main branch at request time, so a data-only push
// refreshed them without a build; while catalog expansion is paused
// that distinction is moot, and any publish cycle that needs fresher
// sitemaps can run a build.)
//
// Failure policy: any missing input, empty output, or count mismatch
// exits non-zero and fails the build. A failed build leaves the
// previous deployment live; a silently missing static file would 404
// (these paths are excluded from Functions in _routes.json), which is
// the one outcome worse than the old behavior.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = join(here, "..");
const publicDir = join(siteRoot, "public");

const SITE = "https://antarctic-labs.com";
const ENTRY_SHARDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

function fail(message) {
  console.error(`[generate-sitemap-static] ERROR: ${message}`);
  process.exit(1);
}

// Same helpers the functions used (functions/_lib/tower-catalog.js).
function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
function entryUrl(artifactId) {
  return `${SITE}/tower-of-babel/library/${artifactId}`;
}
function urlsetBody(urls) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`).join("\n") +
    `\n</urlset>\n`
  );
}
function readJson(path, label) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    fail(`missing input ${label} (${path})`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    fail(`unparseable input ${label} (${path})`);
  }
}

// --- /sitemap-index.xml -------------------------------------------------
const SITEMAPS = [
  "/sitemap.xml",
  "/sitemap-core.xml",
  "/sitemap-priority.xml",
  ...ENTRY_SHARDS.map((n) => `/sitemap-entries/${n}.xml`),
];
const indexBody =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  SITEMAPS.map(
    (path) => `  <sitemap>\n    <loc>${SITE}${path}</loc>\n  </sitemap>`,
  ).join("\n") +
  `\n</sitemapindex>\n`;
writeFileSync(join(publicDir, "sitemap-index.xml"), indexBody);
console.log(`sitemap-index.xml written: ${SITEMAPS.length} sitemaps`);

// --- /sitemap-core.xml ----------------------------------------------------
// The first 20,000 catalog records — the same prefix the old function
// read via getBootstrapRecords() from catalog-bootstrap.json.
const bootstrap = readJson(
  join(publicDir, "catalog-bootstrap.json"),
  "catalog-bootstrap.json",
);
if (!Array.isArray(bootstrap) || !bootstrap.length) {
  fail("catalog-bootstrap.json is not a non-empty array");
}
const coreUrls = [];
for (const r of bootstrap) {
  const id = r && r.artifact_id;
  if (id) coreUrls.push(entryUrl(id));
}
if (!coreUrls.length) fail("sitemap-core.xml would be empty");
writeFileSync(join(publicDir, "sitemap-core.xml"), urlsetBody(coreUrls));
console.log(
  `sitemap-core.xml written: ${coreUrls.length} urls from ${bootstrap.length} bootstrap records`,
);

// --- /sitemap-entries/<n>.xml (advertised shards) -------------------------
const countData = readJson(
  join(publicDir, "catalog-shards", "count.json"),
  "catalog-shards/count.json",
);
const shardCount = countData && countData.catalog_shards;
if (!Number.isInteger(shardCount) || shardCount < 1) {
  fail("catalog-shards/count.json has no valid catalog_shards count");
}
mkdirSync(join(publicDir, "sitemap-entries"), { recursive: true });
for (const n of ENTRY_SHARDS) {
  if (n < 0 || n >= shardCount) {
    fail(`advertised shard ${n} is outside the live shard count ${shardCount}`);
  }
  const file = `catalog-${String(n).padStart(2, "0")}.json`;
  const records = readJson(
    join(publicDir, "catalog-shards", file),
    `catalog-shards/${file}`,
  );
  if (!Array.isArray(records) || !records.length) {
    fail(`catalog shard ${n} is not a non-empty array`);
  }
  const urls = [];
  for (const r of records) {
    const id = r && r.artifact_id;
    if (id) urls.push(entryUrl(id));
  }
  if (!urls.length) fail(`sitemap-entries/${n}.xml would be empty`);
  writeFileSync(
    join(publicDir, "sitemap-entries", `${n}.xml`),
    urlsetBody(urls),
  );
  console.log(
    `sitemap-entries/${n}.xml written: ${urls.length} urls from ${records.length} shard records`,
  );
}

// --- /sitemap-priority.xml -------------------------------------------------
const { PRIORITY_PATHS, DEMAND_LASTMOD } = await import(
  "../functions/_lib/demand-pages.js"
);
const { TEXT_OF_THE_DAY_PATH } = await import(
  "../functions/_lib/from-the-stacks.js"
);
if (!Array.isArray(PRIORITY_PATHS) || !PRIORITY_PATHS.length) {
  fail("PRIORITY_PATHS from demand-pages.js is not a non-empty array");
}
const priorityUrls = PRIORITY_PATHS.map(
  (p) =>
    `  <url>\n    <loc>${escapeXml(SITE + p)}</loc>\n    <lastmod>${DEMAND_LASTMOD}</lastmod>\n  </url>`,
).join("\n");
const today = new Date().toISOString().slice(0, 10);
const stacksUrl = `  <url>\n    <loc>${escapeXml(SITE + TEXT_OF_THE_DAY_PATH)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
const priorityBody =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${priorityUrls}\n${stacksUrl}\n</urlset>\n`;
writeFileSync(join(publicDir, "sitemap-priority.xml"), priorityBody);
console.log(
  `sitemap-priority.xml written: ${PRIORITY_PATHS.length + 1} urls`,
);
