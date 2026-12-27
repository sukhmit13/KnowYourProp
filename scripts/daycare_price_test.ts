/**
 * Looks up the prices daycares near one address post on their own websites and prints what was found, why the rest were left out, and the cost.
 * Lookups already saved are reused for free. Needs ANTHROPIC_API_KEY and DATABASE_URL.
 *   npx tsx scripts/daycare_price_test.ts "522 N Claremont Ave"
 * To look up only some of them again, add part of each name: "nurturing" "learning place"
 */
import { notStarted, pricesByGroup } from "../shared/daycarePosted";
import { lookAgain, postedFor, spent } from "../server/daycarePosted";
import { locate } from "../server/newsReport";

const at = process.argv[2] ? await locate(process.argv[2]) : null;
if (!at) { console.error('Give one Chicago address, such as "522 N Claremont Ave".'); process.exit(1); }
const started = Date.now(), names = process.argv.slice(3);
let found = names.length ? { status: "ready", centers: await lookAgain(at, names) } : await postedFor(at, { start: true });
while (found.status === "working") { await new Promise((r) => setTimeout(r, 1_000)); found = await postedFor(at, { start: true }); }
for (const c of found.centers) {
  console.log(`\n${c.name}, ${c.address}: ${c.status}`);
  for (const g of pricesByGroup(c.prices)) console.log(`  ${g.group}: ${g.text}`);
  if (c.url) console.log(`  ${c.asOf ?? "no date on the page"}${notStarted(c.asOf) ? " (not in effect yet)" : ""}  ${c.url}`);
}
console.log(`\nTook ${Math.round((Date.now() - started) / 1000)}s. New spending: about $${spent.dollars.toFixed(2)}.`);
process.exit(0);
