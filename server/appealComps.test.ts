import assert from "node:assert/strict";
import test from "node:test";
import { appealLines, paidMore } from "../shared/appealComps";
import { blockOf, findAppealComps, oneBuilding, type Read } from "./appealComps";

const card = (pin: string, sqft = 1000, more = {}) => ({ pin, year: "2026.0", card: "1", char_bldg_sf: String(sqft), char_yrblt: "1920", pin_num_cards: "1", ...more });
const PIN = "10000000000000", near = Array.from({ length: 10 }, (_, i) => `2000000000000${i}`);
const parcel = (pin: string, lat = 41.9) => ({ pin, year: "2026", class: "205", lat: String(lat), lon: "-87.7", nbhd_code: "71010", township_code: "71", township_name: "Jefferson" });
const value = (pin: string, bldg: number) => ({ pin, year: "2026", class: "205", mailed_bldg: String(bldg + 500), mailed_tot: String(bldg + 5500), certified_bldg: String(bldg), certified_tot: String(bldg + 5000) });

/** Stands in for the county: made-up homes, one far outside the quarter mile. */
const county = (own: number, seen: string[] = [], klass = "205"): Read => async (dataset, params) => {
  seen.push(`${dataset} ${params.$select}`);
  const alone = params.$where.startsWith("pin='");
  if (dataset === "pabr-t5kh") return alone ? [{ ...parcel(PIN), class: klass }] : [parcel(PIN), ...near.map((p, i) => parcel(p, 41.9 + (i + 1) * 0.0002)), parcel("30000000000000", 41.95)];
  if (dataset === "x54s-btds") return alone ? [card(PIN)] : near.map((p) => card(p));
  if (dataset === "uzyt-m557") return alone ? [value(PIN, own)] : near.map((p) => value(p, 10_000));
  if (dataset === "7pny-nedm") return [{ pin: near[2], tax_year: "2025", result: "Decrease", assessor_totalvalue: "18000", bor_totalvalue: "15000" }];
  if (dataset === "wvhk-k5uv" && alone) return [{ sale_date: "2024-05-01T00:00:00", sale_price: "250000" }];
  if (dataset === "wvhk-k5uv") return [{ pin: near[4], sale_date: "2026-06-01T00:00:00", sale_price: "100000" }];
  return [];
};

test("a high value next to ten similar homes gives a case, nearest first, with all three kinds", async () => {
  const seen: string[] = [];
  const found = await findAppealComps(PIN, county(15_000, seen), async () => 0);
  assert.equal(found.answer, "case");
  assert.equal(found.township, "Jefferson");
  assert.equal(found.similar!.homes, 10);
  assert.equal(found.stage, "Assessor, after appeals");
  assert.equal(found.subject!.marketValue, 200_000);
  assert.equal(found.propertyClass, "205");
  assert.deepEqual(found.purchase, { date: "2024-05-01", price: 250_000 });
  assert.ok(paidMore(found));
  assert.ok(appealLines(found).some((line) => /weakens the case/.test(line)));
  assert.ok(Math.abs(found.cutShare! - 0.25) < 1e-9);
  assert.deepEqual(found.comps.map((c) => c.miles), [...found.comps.map((c) => c.miles)].sort((a, b) => a - b));
  assert.deepEqual(found.comps.find((c) => c.pin === near[2])!.won, { year: 2025, at: "Board of Review", before: 180_000, after: 150_000 });
  assert.deepEqual(found.comps.find((c) => c.pin === near[4])!.kinds, ["lower", "sold"]);
  assert.ok(!seen.some((q) => /appellant|attorney|agent|buyer|seller|mail_|owner/i.test(q)), "no names are asked for");
});

test("no case, no comps and no further lookups", async () => {
  const seen: string[] = [];
  const found = await findAppealComps(PIN, county(10_000, seen), async () => 0);
  assert.equal(found.answer, "none");
  assert.deepEqual(found.comps, []);
  assert.ok(!seen.some((q) => /7pny|wvhk/.test(q)));
});

test("condos and lots with two buildings are not compared", async () => {
  assert.equal((await findAppealComps(PIN, county(15_000, [], "299"), async () => 0)).skipped, "condo");
  assert.equal((await findAppealComps(PIN, county(15_000, [], "299"), async () => 0)).township, "Jefferson", "a condo owner still learns when to file");
  assert.equal((await findAppealComps(PIN, county(15_000, [], "517"), async () => 0)).skipped, "class");
  assert.equal(oneBuilding([card(PIN), card(PIN, 500, { card: "2" })]), "two-buildings");
  assert.equal(oneBuilding([card(PIN, 1000, { tieback_proration_rate: "0.5" })]), "two-buildings");
  assert.equal(oneBuilding([card(PIN, 0)]), "no-size");
  assert.deepEqual(oneBuilding([card(PIN, 900), card(PIN, 800, { year: "2025.0" })]), { sqft: 900, yearBuilt: 1920 });
});

test("the same block is both sides of the street between the cross streets", async () => {
  const on = await blockOf("1210 N EXAMPLE AVE", async () => ({ from: 1200, to: 1258 }) as any);
  assert.equal(on("1259 N EXAMPLE AVE"), true);
  assert.equal(on("1260 N EXAMPLE AVE"), false);
  assert.equal(on("1210 S EXAMPLE AVE"), false);
  assert.equal(on("1210 N SAMPLE AVE"), false);
  assert.equal((await blockOf(undefined))("1210 N EXAMPLE AVE"), false);
});
