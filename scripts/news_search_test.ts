/**
 * Runs In the News and the Nearby Construction articles for one address and prints what it found, how long it took and what it cost. Answers already saved are reused for free.
 * Needs ANTHROPIC_API_KEY and DATABASE_URL.  npx tsx scripts/news_search_test.ts "522 N Claremont Ave"
 */
import { buildNews, buildProjectNews, liveSources, locate, spent } from "../server/newsReport";

const address = process.argv[2];
if (!address) { console.error('Give one address, such as "522 N Claremont Ave".'); process.exit(1); }
const at = await locate(address);
if (!at) { console.error("That address was not found in Chicago."); process.exit(1); }
const place = { address, ...at, use: process.argv[3] ?? null };
const started = Date.now(), [news, projects] = await Promise.all([buildNews(place, liveSources), buildProjectNews(place, liveSources)]);
console.log(`\n${news.neighborhood}${news.wider ? ` (and ${news.wider})` : ""}\n${news.takeaway ? `${news.takeaway.headline}\n${news.takeaway.text}` : "No takeaway"}`);
for (const [name, stories] of [["This property", news.property], ["Neighborhood", news.neighborhoodNews], ["Development close by (shown in Nearby Construction)", [...projects.stories, ...news.development]]] as const) {
  console.log(`\n${name}: ${stories.length}`);
  for (const s of stories) console.log(`  ${s.date} [${s.kind}] ${s.headline} (${s.address ?? "no address"}${s.miles == null ? "" : `, ${s.miles.toFixed(1)} mi`}) ${s.sources[0].url}`);
}
console.log(`\nProjects searched: ${projects.searches.map((s) => `${s.label} (${s.why})`).join("; ") || "none"}`);
console.log(`\nNot checked: ${[...[...news.searches, ...projects.searches].filter((s) => !s.checked).map((s) => s.label), ...Array.from(new Set([...news.missedRecords, ...projects.missedRecords]))].join(", ") || "nothing"}`);
console.log(`Took ${Math.round((Date.now() - started) / 1000)}s. New spending: about $${spent.dollars.toFixed(2)}.`);
process.exit(0);
