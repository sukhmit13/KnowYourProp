/**
 * Tries a different LoopNet scraper, one that opens LoopNet's own search page, on real Chicago ZIPs.
 * (The one the site uses turns any Chicago ZIP into a box around the whole city.)
 * Changes nothing on the site. Each search has a spending cap, and all three together cannot pass $0.50.
 * Needs APIFY_API_TOKEN.  npx tsx scripts/loopnet_zip_test.ts
 */
const ACTOR = "acts/topapi~loopnet-scraper";
const SHOP = { lat: 41.9033, lon: -87.6764 };
const link = (zip: string, kind = "lease") => ({ url: `https://www.loopnet.com/search/commercial-real-estate/chicago-il-${zip}/for-${kind}/` });
const WAYS: { name: string; input: Record<string, unknown>; cap: number }[] = [
  { name: "60622 for lease, full listings", input: { startUrls: [link("60622")], maxItems: 80, includeListingDetails: true }, cap: 0.25 },
  { name: "60622 for sale, full listings", input: { startUrls: [link("60622", "sale")], maxItems: 30, includeListingDetails: true }, cap: 0.15 },
  { name: "Seven more ZIPs for lease, three listings each", input: { startUrls: ["60612", "60618", "60647", "60607", "60611", "60619", "60643"].map((z) => link(z)), maxItems: 21, maxItemsPerSearch: 3 }, cap: 0.1 },
];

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

async function ask(way: (typeof WAYS)[number]): Promise<string> {
  const out = [`\n${way.name.toUpperCase()}`];
  try {
    // More memory finishes sooner at the same price: this scraper charges by the listing.
    let run = await data(`${ACTOR}/runs?maxTotalChargeUsd=${way.cap}&timeout=420&memory=1024`, way.input);
    const from = Date.now();
    while (["READY", "RUNNING"].includes(run.status) && Date.now() - from < 8 * 60_000) {
      await new Promise((done) => setTimeout(done, 5_000));
      run = await data(`actor-runs/${run.id}`);
    }
    const items = await (await apify(`datasets/${run.defaultDatasetId}/items?limit=100`)).json() as any[];
    const tally = (of: (i: any) => unknown) => {
      const n: Record<string, number> = {};
      for (const i of items) { const k = short(of(i)); n[k] = (n[k] ?? 0) + 1; }
      return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} (${v})`).join(", ") || "none";
    };
    const count = (test: (i: any) => unknown) => items.filter(test).length;
    const near = count((i) => typeof i.latitude === "number" && miles(i.latitude, i.longitude) <= 0.75);
    out.push(`   ${run.status} in ${Math.round((Date.now() - from) / 1000)}s, ${items.length} listings, $${Number(run.usageTotalUsd ?? 0).toFixed(3)}, charged for ${JSON.stringify(run.chargedEventCounts ?? {})}`);
    out.push(`   Listing ZIPs: ${tally((i) => i.zip)}`);
    out.push(`   LoopNet's own totals: ${tally((i) => `${/il-(\d{5})/.exec(i.searchUrl ?? "")?.[1] ?? short(i.searchLabel)} has ${i.searchTotal}`)}`);
    out.push(`   Within 0.75 mi of 1941 W Division ${near}, map point ${count((i) => typeof i.latitude === "number")}, price ${count((i) => typeof i.price === "number")}, price not listed ${count((i) => typeof i.price !== "number")}, spaces listed ${count((i) => i.spaces?.length)}, PIN ${count((i) => i.parcelNumber)}, on-market date ${count((i) => i.dateOnMarket)}, link ${count((i) => i.url)}`);
    out.push(`   Types: ${tally((i) => i.listingType)} / Price units: ${tally((i) => i.priceUnit)}`);
    if (way.input.includeListingDetails) for (const i of items) {
      const space = i.spaces?.[0];
      out.push(`   ${short(i.address, 30)} | ${short(i.zip)} | ${short(i.priceText)} (${short(i.price)} to ${short(i.priceMax)}, ${short(i.priceUnit)}) | ${short(i.spaceAvailableText)} | building ${short(i.buildingSizeSf)} | ${short(i.propertyType)} | since ${short(i.dateOnMarket)} | changed ${short(i.dateModified)} | PIN ${short(i.parcelNumber, 20)} | ${i.spaces?.length ?? 0} spaces${space ? `: ${short(space.size)} at ${short(space.rentPerSfYear)}, ${short(space.term, 20)}, ${short(space.spaceUse, 20)}, ${short(space.available, 20)}` : ""}`);
    }
    const sample = items.find((i) => i.spaces?.length);
    if (sample) out.push(`   Fields: ${Object.keys(sample).join(", ")}`, `   One space: ${JSON.stringify(sample.spaces[0])}`, `   Facts: ${Object.keys(sample.facts ?? {}).join(", ")}`);
  } catch (error) { out.push(`   Could not be checked: ${(error as Error).message}`); }
  return out.join("\n");
}

async function main() {
  if (!process.env.APIFY_API_TOKEN) throw new Error("Missing APIFY_API_TOKEN");
  console.log("Asking LoopNet through the other scraper. This should take a minute or two.");
  await Promise.all(WAYS.map(async (way) => console.log((await ask(way)))));
  console.log("\nDone. Copy everything above.");
}
main().then(() => process.exit(0), (error) => { console.error((error as Error).message); process.exit(1); });
