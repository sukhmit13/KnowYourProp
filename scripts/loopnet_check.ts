/**
 * Asks whether three properties are themselves listed on LoopNet, using the site's own code. The first is for sale
 * there and named by its PIN, the second is for lease, and the third is a shop that was on neither list.
 * Reads 60622's for-sale listings (about 7 cents); its listings for lease are already saved.
 * Needs APIFY_API_TOKEN and DATABASE_URL.  npx tsx scripts/loopnet_check.ts
 */
import { getOwnListings } from "../server/loopnet";
import { daysListed } from "../shared/leaseMarket";
import { pool } from "../server/db";

const PLACES = [
  { address: "2149 W Division St, Chicago, IL 60622", pins: ["17063020040000"], expect: "for sale" },
  { address: "2100 W Division St, Chicago, IL 60622", pins: [], expect: "for lease" },
  { address: "1941 W Division St, Chicago, IL 60622", pins: ["17064000080000"], expect: "not listed" },
];

(async () => {
  console.log("Asking LoopNet about three properties. This should take under a minute.");
  for (const p of PLACES) {
    const from = Date.now();
    let own = await getOwnListings("60622", p.address, p.pins);
    while (own.status === "pending" && Date.now() - from < 3 * 60_000) {
      await new Promise((r) => setTimeout(r, 4000));
      own = await getOwnListings("60622", p.address, p.pins);
    }
    console.log(`\n${p.address} (expected: ${p.expect}), ${Math.round((Date.now() - from) / 1000)}s`);
    console.log(`   Read for sale: ${own.sale.checkedAt ?? "NOT CHECKED"}. Read for lease: ${own.lease?.checkedAt ?? "NOT CHECKED"}. ${own.status}`);
    if (!own.listings.length && own.sale.checkedAt && own.lease?.checkedAt) console.log("   Not on LoopNet in this ZIP.");
    for (const l of own.listings) console.log(`   FOR ${l.kind.toUpperCase()}${l.condo ? " (condo in the building)" : ""} | ${l.address} | matched by ${l.matchedBy} | ${l.price ?? (l.rent ? `${l.rent.low} to ${l.rent.high}/sf/yr` : "no price")} | ${daysListed(l.onMarket, own[l.kind]?.checkedAt ?? null)} days, since ${l.onMarket}`);
  }
  await pool.end();
  console.log("\nDone. Copy everything above.");
})();
