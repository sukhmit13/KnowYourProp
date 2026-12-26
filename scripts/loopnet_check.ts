/**
 * Shows what the site itself finds for lease on LoopNet near two addresses, using the site's own code.
 * What it finds is saved for 30 days, so the reports open with it already there.
 * Needs APIFY_API_TOKEN and DATABASE_URL.  npx tsx scripts/loopnet_check.ts
 */
import { getLeaseMarket } from "../server/loopnet";
import { medianRent, priced, spanText } from "../shared/leaseMarket";
import { pool } from "../server/db";

const PLACES = [
  { address: "1941 W Division St, Chicago, IL 60622", lat: 41.9033, lon: -87.6764, zip: "60622" },
  { address: "544 E 79th St, Chicago, IL 60619", lat: 41.7514, lon: -87.6121, zip: "60619" },
];
const n = (v: number) => v.toLocaleString("en-US");

async function check(p: (typeof PLACES)[number]): Promise<string> {
  const from = Date.now();
  let m = await getLeaseMarket(p.lat, p.lon, p.zip, p.address);
  while (m.status === "pending" && Date.now() - from < 5 * 60_000) {
    await new Promise((r) => setTimeout(r, 4000));
    m = await getLeaseMarket(p.lat, p.lon, p.zip, p.address);
  }
  return [`\n${p.address.toUpperCase()}`,
    `   ${m.status} in ${Math.round((Date.now() - from) / 1000)}s. ZIPs read: ${m.zips.join(", ") || "none"}. Could not be checked: ${m.missingZips.join(", ") || "none"}. Still running: ${m.pendingZips.join(", ") || "none"}.`,
    `   ${m.listings.length} listings within ${m.radiusMiles} mi, median ${medianRent(m.listings) ?? "-"} from ${priced(m.listings)} with a price. No map point: ${m.unplaced}. LoopNet has more than came through: ${m.notReturned}. No size: ${m.listings.filter((l) => !l.size).length}.`,
    ...m.listings.map((l) => `   ${l.distanceMiles} mi | ${l.address} | ${l.zip} | ${l.use ?? "-"} | ${l.size ? `${spanText(l.size, n)} sf` : "no size"} | ${l.rent ? spanText(l.rent, String) : l.rentText ?? "no price"} | since ${l.onMarket ?? "-"} | ${l.spaces.length} spaces${l.here ? " | THIS ADDRESS" : l.sameStreet ? " | same street" : ""}`),
  ].join("\n");
}

(async () => {
  console.log("Reading LoopNet for two addresses. This should take a minute or two.");
  // One after the other: they can share a ZIP.
  for (const p of PLACES) console.log(await check(p).catch((e) => `\n${p.address}: ${e?.message}`));
  await pool.end();
  console.log("\nDone. Copy everything above.");
})();
