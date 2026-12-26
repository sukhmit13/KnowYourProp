/**
 * Asks LoopNet (through Apify) for one ZIP and shows whether the report reads the answer correctly.
 * Also asks RentCast how many rentals sit near the Loop, because the site reads the first 500.
 * Changes nothing on the site. Needs RENTCAST_API_KEY, APIFY_API_TOKEN and DATABASE_URL.  npx tsx scripts/loopnet_test.ts
 */
import { buildResult } from "../server/crexi";

const SHOP = { address: "1941 W Division St, Chicago, IL 60622", lat: 41.9033, lon: -87.6764, zip: "60622" };
const say = (line = "") => console.log(line);

async function checkRentcast() {
  const query = new URLSearchParams({ latitude: "41.8837", longitude: "-87.6289", radius: "0.75", limit: "1", status: "Active", includeTotalCount: "true" });
  const res = await fetch(`https://api.rentcast.io/v1/listings/rental/long-term?${query}`, {
    headers: { "X-Api-Key": process.env.RENTCAST_API_KEY!, accept: "application/json" }, signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  say(`\nRENTCAST: ${res.headers.get("x-total-count") ?? "no count for"} active rentals within 0.75 mi of the Loop. The site reads the first 500.`);
}

async function apify(path: string, body?: unknown): Promise<any> {
  const res = await fetch(`https://api.apify.com/v2/${path}`, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Bearer ${process.env.APIFY_API_TOKEN}`, "content-type": "application/json" },
  });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.json();
}

async function checkLoopnet() {
  let run = (await apify("acts/memo23~apify-loopnet-search-cheerio/runs", {
    startUrls: [{ url: `https://www.loopnet.com/search/commercial-real-estate/chicago-il-${SHOP.zip}/for-lease/` }],
    maxItems: 60, includeListingDetails: true, downloadImages: false, moreResults: false,
    proxy: { useApifyProxy: true, apifyProxyGroups: ["RESIDENTIAL"] },
  })).data;
  const started = Date.now();
  while (["READY", "RUNNING"].includes(run.status) && Date.now() - started < 15 * 60_000) {
    await new Promise((done) => setTimeout(done, 15_000));
    run = (await apify(`actor-runs/${run.id}`)).data;
  }
  const items: any[] = await apify(`datasets/${run.defaultDatasetId}/items?limit=100`);
  say(`\nLOOPNET: ZIP ${SHOP.zip}, ${run.status} in ${Math.round((Date.now() - started) / 1000)}s, ${items.length} listings, Apify reports a cost of $${Number(run.usageTotalUsd ?? 0).toFixed(3)}`);
  if (!items.length) return;
  const count = (test: (i: any) => unknown) => items.filter(test).length;
  say(`  For lease ${count((i) => /lease|rent/i.test(i.listingType ?? ""))}, with a price ${count((i) => i.price || i.priceNumeric)}, with a map point ${count((i) => typeof (i.lat ?? i.latitude) === "number")}, with a size ${count((i) => i.squareFootage ?? i.buildingSize)}`);
  for (const [label, rows] of [["First 10, as the site does now", items.slice(0, 10)], [`All ${items.length}`, items]] as const) {
    const shown = buildResult(rows as any[], new Date().toISOString(), SHOP.lat, SHOP.lon, SHOP.address);
    say(`  ${label}: the report would show ${shown.count} spaces within ${shown.radiusMilesUsed} mi of 1941 W Division`);
  }
  say(`  Fields sent: ${Object.keys(items[0]).join(", ")}`);
  say("  What came back, word for word:");
  for (const i of items.slice(0, 15)) say(`      ${i.address ?? "-"} | ${i.listingType ?? "-"} | ${i.price ?? "no price"} (${i.priceNumeric ?? "-"}) | ${i.squareFootage ?? i.buildingSize ?? "no size"} | ${i.availability ?? "-"} | ${i.propertyType ?? "-"} | ${i.lat ?? i.latitude ?? "-"}, ${i.lon ?? i.longitude ?? "-"}`);
}

async function main() {
  const missing = ["RENTCAST_API_KEY", "APIFY_API_TOKEN"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing ${missing.join(" and ")}`);
  say("Checking LoopNet. It can take several minutes.");
  for (const [name, check] of [["RentCast", checkRentcast], ["LoopNet", checkLoopnet]] as const) {
    try { await check(); } catch (error) { say(`\n${name} could not be checked: ${(error as Error).message}`); }
  }
  say("\nDone. Copy everything above.");
}
main().then(() => process.exit(0), (error) => { console.error((error as Error).message); process.exit(1); });
