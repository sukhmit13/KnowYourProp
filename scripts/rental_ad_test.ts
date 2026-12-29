/**
 * Reads the rental ads for up to six Chicago addresses the way the report does, checks them against RentCast, and prints what a report would show. The ads are not saved.
 *   npx tsx scripts/rental_ad_test.ts "1234 N Sample Ave, Chicago, IL 60600" "56 W Example St Unit 2, Chicago, IL 60601"
 */
import { lookupLocation } from "../server/gis";
import { findRentalAds } from "../server/rentalAds";
import { getRentcastPropertyHistory } from "../server/rentcast";
import { ALWAYS, byUnit, checkText, monthlyCost, moveInCost, newerAd, priceCheck, rentalState, said, STATE_LABEL, TOPICS, type Topic } from "../shared/rentalAds";

const addresses = process.argv.slice(2);
if (!addresses.length || addresses.length > 6) { console.error("Give 1 to 6 Chicago addresses, each in quotes."); process.exit(1); }
const usd = (n: number | null) => (n == null ? "no rent" : `$${n.toLocaleString("en-US")}`), log = console.log;
console.log = () => {};
for (const typed of addresses) {
  const address = /chicago/i.test(typed) ? typed : `${typed}, Chicago, IL`, notes: string[] = [];
  log(`\n===== ${address}`);
  const [found, history] = await Promise.all([
    findRentalAds(address, undefined, (line) => notes.push(line)).catch((err) => { notes.push(`Ads: ${err?.message}`); return null; }),
    lookupLocation(address).then((at) => getRentcastPropertyHistory(address, Number(at?.lat), Number(at?.lon))).catch((err) => { notes.push(`RentCast: ${err?.message}`); return null; }),
  ]);
  for (const note of notes) log(`  (${note})`);
  const ads = found?.ads ?? [], items = history?.items ?? [];
  log(`  RENTCAST: ${history ? `${items.length} listing${items.length === 1 ? "" : "s"}` : "no answer"}`);
  for (const item of items.slice(0, 8)) {
    const check = priceCheck(item, ads, history!.fetchedAt);
    log(`    ${item.unit ? `Unit ${item.unit}, ` : ""}${usd(item.price)}, listed ${item.listedDate?.slice(0, 10) ?? "?"}, removed ${item.removedDate?.slice(0, 10) ?? "no"} -> ${STATE_LABEL[rentalState(item, items, { now: history!.fetchedAt, ads })]}. ${check ? checkText(check) : "No other site covers it"}`);
  }
  const newer = newerAd(items, ads);
  if (newer) log(`  NEWER AD RentCast does not have: ${newer.site}, ${usd(newer.rent)}, listed ${newer.listed}, removed ${newer.removed ?? "no"}`);
  if (!ads.length) log("  ADS: none matched this address and unit");
  for (const group of byUnit(ads)) {
    log(`  ADS${group[0].unit ? `, unit ${group[0].unit}` : ""}:`);
    for (const ad of group) log(`    ${ad.site}: last asking ${usd(ad.rent)}, listed ${ad.listed ?? "?"}, removed ${ad.removed ?? "no"}  ${ad.url}`);
    log(`    Monthly Cost: ${monthlyCost(group) ?? "nothing past the rent is stated"}`);
    log(`    Cost to Move In: ${moveInCost(group) ?? "not stated"}`);
    for (const topic of Object.keys(TOPICS) as Topic[]) { const text = said(group, topic); if (text || ALWAYS.includes(topic)) log(`    ${TOPICS[topic]}: ${text ?? "not mentioned"}`); }
  }
}
process.exit(0);
