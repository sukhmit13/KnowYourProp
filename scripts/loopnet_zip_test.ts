/**
 * Shows whether LoopNet (through Apify) can be asked for one Chicago neighborhood, or for one address.
 * A ZIP cannot: the scraper turns "Chicago, IL 60622" into a box around the whole city.
 * Changes nothing on the site. Each search has a spending cap, and all four together cannot pass $0.50.
 * Needs APIFY_API_TOKEN.  npx tsx scripts/loopnet_zip_test.ts
 */
const ACTOR = "acts/memo23~apify-loopnet-search-cheerio";
const SHOP = { lat: 41.9033, lon: -87.6764 };
const SEARCH = "https://www.loopnet.com/search";
const PLACES = ["wicker-park", "ukrainian-village", "west-town", "east-village", "bucktown", "logan-square", "humboldt-park", "river-north", "loop", "west-loop", "chatham", "beverly"];
const lease = (place: string) => ({ url: `${SEARCH}/commercial-real-estate/${place}-chicago-il/for-lease/` });
const WAYS: { name: string; input: Record<string, unknown>; cap: number }[] = [
  { name: "Twelve neighborhoods, two listings each", input: { startUrls: PLACES.map(lease), maxItems: 2 }, cap: 0.1 },
  { name: "Wicker Park, for lease", input: { startUrls: [lease("wicker-park")], maxItems: 60 }, cap: 0.2 },
  { name: "Wicker Park, for sale", input: { startUrls: [{ url: `${SEARCH}/commercial-real-estate/wicker-park-chicago-il/for-sale/` }], maxItems: 10 }, cap: 0.1 },
  { name: "Three single addresses", input: { addresses: ["1856 W Chicago Ave, Chicago, IL 60622", "1200 N Ashland Ave, Chicago, IL 60622", "522 N Claremont Ave, Chicago, IL 60612"], maxItems: 5 }, cap: 0.1 },
];
const TELLING = /in box=|404|no place|not found|could not|couldn't|using https|warn|error|address|0 for-/i;

async function apify(path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`https://api.apify.com/v2/${path}`, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Bearer ${process.env.APIFY_API_TOKEN}`, "content-type": "application/json" },
  });
  if (!res.ok) throw new Error(`Apify answered ${res.status}`);
  return res;
}
const data = async (path: string, body?: unknown) => ((await (await apify(path, body)).json()) as any).data;

function miles(lat: number, lon: number) {
  const r = Math.PI / 180, a = Math.sin((lat - SHOP.lat) * r / 2) ** 2 + Math.cos(lat * r) * Math.cos(SHOP.lat * r) * Math.sin((lon - SHOP.lon) * r / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a));
}
function short(v: unknown, n = 60) {
  const t = v == null || v === "" ? "-" : String(typeof v === "object" ? JSON.stringify(v) : v);
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

/** The scraper's own report on a run, and the lines of its log that talk about the search. */
async function report(run: any): Promise<string[]> {
  const out: string[] = [];
  try {
    const s = await (await apify(`key-value-stores/${run.defaultKeyValueStoreId}/records/RUN_SUMMARY`)).json() as any;
    for (const u of s.perUrl ?? [s]) out.push(`   Its own report: ${u.outcome}, ${u.items ?? s.itemsReturned} listings, LoopNet says ${u.expectedTotal ?? "no total"}${u.truncated ? ", cut short" : ""}`);
  } catch { out.push("   Its own report: none"); }
  try {
    const seen = new Set<string>();
    for (const raw of (await (await apify(`logs/${run.id}`)).text()).split("\n")) {
      const line = raw.replace(/^\S+Z\s*/, "").replaceAll(`${SEARCH}/commercial-real-estate`, "").replace(/(token|key|password|auth)[=:]\S+/gi, "$1=hidden").trim();
      const like = line.replace(/\d+/g, "#");
      if (!TELLING.test(line) || seen.has(like)) continue;
      seen.add(like);
      out.push(`   log: ${short(line, 230)}`);
      if (seen.size >= 32) break;
    }
  } catch { out.push("   log: not available"); }
  return out;
}

async function ask(way: (typeof WAYS)[number]): Promise<string> {
  const out = [`\n${way.name.toUpperCase()}`];
  try {
    let run = await data(`${ACTOR}/runs?maxTotalChargeUsd=${way.cap}&timeout=420`, {
      ...way.input, includeListingDetails: false, downloadImages: false, moreResults: false,
      proxy: { useApifyProxy: true, apifyProxyGroups: ["RESIDENTIAL"] },
    });
    const from = Date.now();
    while (["READY", "RUNNING"].includes(run.status) && Date.now() - from < 8 * 60_000) {
      await new Promise((done) => setTimeout(done, 5_000));
      run = await data(`actor-runs/${run.id}`);
    }
    const items = await (await apify(`datasets/${run.defaultDatasetId}/items?limit=100`)).json() as any[];
    const zips: Record<string, number> = {};
    for (const i of items) { const z = short(i.zip ?? i.postalCode); zips[z] = (zips[z] ?? 0) + 1; }
    const count = (test: (i: any) => unknown) => items.filter(test).length;
    const near = count((i) => typeof i.latitude === "number" && miles(i.latitude, i.longitude) <= 0.75);
    out.push(`   ${run.status} in ${Math.round((Date.now() - from) / 1000)}s, ${items.length} listings, $${Number(run.usageTotalUsd ?? 0).toFixed(3)}, charged for ${JSON.stringify(run.chargedEventCounts ?? {})}`);
    out.push(`   ZIPs: ${Object.entries(zips).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([z, n]) => `${z} (${n})`).join(", ") || "none"}`);
    out.push(`   Within 0.75 mi ${near}, map point ${count((i) => typeof i.latitude === "number")}, size ${count((i) => i.sizeFormatted || i.totalSize)}, price ${count((i) => i.price)}, spaces listed ${count((i) => i.spaces?.length)}, PIN ${count((i) => i.summary?.parcelNumber)}, on-market date ${count((i) => i.dateOnMarket)}, created date ${count((i) => i.summary?.createdDate)}`);
    out.push(...await report(run));
    for (const i of items.slice(0, 24)) out.push(`   ${short(i.address)} | ${short(i.zip)} | ${short(i.listingType)} | ${short(i.price)} | ${short(i.sizeFormatted)} | ${short(i.propertyType)} | on market ${short(i.dateOnMarket)} | updated ${short(i.dateUpdated ?? i.summary?.lastUpdated)}`);
  } catch (error) { out.push(`   Could not be checked: ${(error as Error).message}`); }
  return out.join("\n");
}

async function main() {
  if (!process.env.APIFY_API_TOKEN) throw new Error("Missing APIFY_API_TOKEN");
  console.log("Asking LoopNet for neighborhoods and single addresses. This can take a few minutes.");
  await Promise.all(WAYS.map(async (way) => console.log((await ask(way)).slice(0, 9000))));
  console.log("\nDone. Copy everything above.");
}
main().then(() => process.exit(0), (error) => { console.error((error as Error).message); process.exit(1); });
