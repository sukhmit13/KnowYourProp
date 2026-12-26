/**
 * Runs In the News for one address and prints what it found, how long it took and what it cost. Answers already saved are reused for free.
 * Needs ANTHROPIC_API_KEY and DATABASE_URL.  npx tsx scripts/news_search_test.ts "522 N Claremont Ave"
 */
import { buildNews, liveSources, locate, spent } from "../server/newsReport";

const address = process.argv[2];
if (!address) { console.error('Give one address, such as "522 N Claremont Ave".'); process.exit(1); }
const at = await locate(address);
if (!at) { console.error("That address was not found in Chicago."); process.exit(1); }
const started = Date.now(), news = await buildNews({ address, ...at, use: process.argv[3] ?? null }, liveSources);
console.log(`\n${news.neighborhood}${news.wider ? ` (and ${news.wider})` : ""}\n${news.takeaway ? `${news.takeaway.headline}\n${news.takeaway.text}` : "No takeaway"}`);
for (const [name, stories] of [["This property", news.property], ["Neighborhood", news.neighborhoodNews], ["Development close by", news.development]] as const) {
  console.log(`\n${name}: ${stories.length}`);
  for (const s of stories) console.log(`  ${s.date} [${s.kind}] ${s.headline} (${s.address ?? "no address"}${s.miles == null ? "" : `, ${s.miles.toFixed(1)} mi`}) ${s.sources[0].url}`);
}
console.log(`\nNot checked: ${[...news.searches.filter((s) => !s.checked).map((s) => s.label), ...news.missedRecords].join(", ") || "nothing"}`);
console.log(`Took ${Math.round((Date.now() - started) / 1000)}s. New spending: about $${spent.dollars.toFixed(2)}.`);
process.exit(0);
