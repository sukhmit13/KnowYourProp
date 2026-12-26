/**
 * Accuracy test of the listing status at the top of a report, against statuses a person confirmed in the MLS.
 * Saves nothing to any report. Needs ANTHROPIC_API_KEY and RENTCAST_API_KEY.
 *   npx tsx scripts/listing_status_test.ts "522 N Claremont Ave = not for sale" "1 W Example St = for sale 525000"
 * or --file addresses.txt with one per line. Statuses: for sale, for lease, under contract, sold, not for sale.
 */
import fs from "node:fs";
import { headerListing, isLease, marketStatus } from "../shared/marketStatus";

type Truth = "for_sale" | "for_lease" | "under_contract" | "sold" | "not_listed";
const NAMES: Array<[RegExp, Truth]> = [
  [/^(not|off|none|cancel|expired|withdrawn)/i, "not_listed"],
  [/^(for sale|active)/i, "for_sale"],
  [/^for (lease|rent)/i, "for_lease"],
  [/^(under contract|pending|contingent)/i, "under_contract"],
  [/^(sold|closed)/i, "sold"],
];
const MOST = 30, AT_ONCE = 4;
const stop = (message: string): never => { console.error(message); process.exit(1); };
const say = console.log;

interface Case { address: string; truth: Truth; price: number | null }
function readCase(line: string): Case {
  const [address, answer = ""] = line.split(/\s*=\s*/);
  const truth = NAMES.find(([name]) => name.test(answer))?.[1];
  if (!address || !truth) return stop(`Not understood: "${line}". Write it as: 522 N Claremont Ave = for sale 525000`);
  return { address: /chicago/i.test(address) ? address : `${address}, Chicago, IL`, truth, price: Number(answer.replace(/\D/g, "")) || null };
}

async function timed<T>(work: Promise<T>): Promise<{ value: T | null; ms: number }> {
  const from = Date.now();
  const value = await work.catch((err) => { console.warn(`  problem: ${String(err?.message).slice(0, 120)}`); return null; });
  return { value, ms: Date.now() - from };
}

async function check({ address, truth, price }: Case) {
  const { fetchListingSnapshot } = await import("../server/listingSnapshot");
  const { askSecondSource } = await import("../server/listingSecondSource");
  const { fetchSaleHistory, findPin } = await import("../server/pinResolver");
  const countySales = async () => { const { pin } = await findPin(address); return pin ? fetchSaleHistory(pin) : null; };
  const [search, sale, county] = await Promise.all([timed(fetchListingSnapshot(address)), timed(askSecondSource(address, "sale")), timed(countySales())]);
  const snapshot = search.value;
  if (snapshot?.status === "active") snapshot.secondSource = isLease(snapshot.statusLabel) ? await askSecondSource(address, "lease") : sale.value ?? undefined;
  const sales = county.value ?? undefined;
  const { shown, why } = headerListing(snapshot, sales);
  const state = marketStatus(snapshot, sales)?.state ?? null;
  const priceWrong = !!shown?.price && price != null && Number(shown.price.replace(/\D/g, "")) !== price;
  const result = shown ? (state === truth && !priceWrong ? "RIGHT" : "WRONG") : truth === "not_listed" ? "RIGHT" : "LEFT OUT";
  return { address, truth, price, state, shown, why, result, rentcast: sale.value, searchMs: search.ms, secondMs: sale.ms };
}
type Result = Awaited<ReturnType<typeof check>>;

const plain = (state: string | null | undefined) => state?.replace("_", " ") ?? "did not answer";
const money = (n: number | null | undefined) => (n ? ` $${n.toLocaleString("en-US")}` : "");

async function main() {
  const args = process.argv.slice(2), at = args.indexOf("--file");
  const lines = at >= 0 ? fs.readFileSync(args[at + 1], "utf8").split("\n") : args;
  const cases = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).map(readCase);
  if (!cases.length) stop('Give at least one address, such as "522 N Claremont Ave = not for sale"');
  if (cases.length > MOST) stop(`At most ${MOST} addresses at a time, to cap the cost.`);
  for (const key of ["ANTHROPIC_API_KEY", "RENTCAST_API_KEY"]) if (!process.env[key]) stop(`${key} is missing.`);

  console.log = () => {};
  const results: Result[] = [];
  for (let from = 0; from < cases.length; from += AT_ONCE) {
    results.push(...await Promise.all(cases.slice(from, from + AT_ONCE).map(check)));
    say(`checked ${results.length} of ${cases.length}`);
  }

  say("\nLISTING STATUS TEST");
  for (const r of results) {
    const top = r.shown ? [r.shown.label, r.shown.price].filter(Boolean).join(" · ") : `nothing${r.why ? ` (${r.why})` : ""}`;
    const seen = r.rentcast?.lastSeenAt ? `, last seen ${r.rentcast.lastSeenAt.slice(0, 10)}` : "";
    say(`\n${r.address}`);
    say(`  You said:   ${plain(r.truth)}${money(r.price)}`);
    say(`  Web search: ${plain(r.state)} (${Math.round(r.searchMs / 1000)}s)`);
    say(`  RentCast:   ${plain(r.rentcast?.state)}${money(r.rentcast?.price)}${seen} (${(r.secondMs / 1000).toFixed(1)}s)`);
    say(`  Header:     ${top}`);
    say(`  Result:     ${r.result}`);
  }
  const count = (test: (r: Result) => boolean) => results.filter(test).length;
  const alone = (forSale: (r: Result) => boolean) =>
    `${count((r) => forSale(r) && r.truth !== "for_sale")} wrong "for sale", ${count((r) => !forSale(r) && r.truth === "for_sale")} missed`;
  say(`\nSUMMARY of ${results.length}`);
  say(`  Header wrong:          ${count((r) => r.result === "WRONG")} (must be 0)`);
  say(`  Header right:          ${count((r) => r.result === "RIGHT")}`);
  say(`  Real status left out:  ${count((r) => r.result === "LEFT OUT")}`);
  say(`  Web search on its own: ${alone((r) => r.state === "for_sale")}`);
  say(`  RentCast on its own:   ${alone((r) => r.rentcast?.state === "active")}`);
  say("(end)");
}

main().then(() => process.exit(0), (err) => stop(String(err?.message ?? err)));
