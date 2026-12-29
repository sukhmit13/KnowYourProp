/**
 * Finds the rental ad for one Chicago address and prints each search, the pages that came up (* names this address), what was confirmed and the cost. Nothing is saved.
 *   npx tsx scripts/rental_ad_test.ts "1234 N Sample Ave, Chicago, IL"
 */
import { findRentalAds, spent } from "../server/rentalAds";
import { TOPICS } from "../shared/rentalAds";

const address = process.argv[2];
if (!address) { console.error("Give one Chicago address."); process.exit(1); }
const started = Date.now(), found = await findRentalAds(/chicago/i.test(address) ? address : `${address}, Chicago, IL`, undefined, console.log);
for (const ad of found.ads) {
  console.log(`\n${ad.unit ? `Unit ${ad.unit}` : "No unit given"}: ${ad.rent ? `$${ad.rent.toLocaleString("en-US")} a month` : "no rent confirmed"}${ad.gone ? ` (${ad.gone})` : ""}\n  ${ad.dated ?? "no date on the page"}  ${ad.url}`);
  for (const fact of ad.facts) console.log(`  ${TOPICS[fact.topic]}: ${fact.quote}`);
}
if (!found.ads.length) console.log("\nNo ad could be read and confirmed.");
for (const link of found.links) console.log(`Also on ${link.site}: ${link.url}`);
console.log(`\nTook ${Math.round((Date.now() - started) / 1000)}s, about $${spent.dollars.toFixed(3)}.`);
process.exit(0);
