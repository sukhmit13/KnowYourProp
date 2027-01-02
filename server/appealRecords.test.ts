import assert from "node:assert/strict";
import test from "node:test";
import { demolitions, fillHistories, lotsFor, section, soldThenLowered, titleRead, type Asks, type Place } from "./appealRecords";
import { ReportRecord } from "./reportRecord";

const PIN = "99010000010000", OTHER = "99010000020000";
const at: Place = { pin: PIN, year: 2026, class: "205", township: "Sample", townshipCode: "77", neighborhood: "77010", lat: 41.9, lon: -87.7 };
const asked: { set: string; params: Record<string, string> }[] = [];
const asks = (rows: Record<string, any[]>): Asks => {
  const get = async (set: string, params: Record<string, string>) => { asked.push({ set, params }); return rows[set] ?? []; };
  return { county: get, city: get, state: get, map: async () => ({}) };
};

test("a neighbor keeps its condition, each office's value and who lowered it", async () => {
  const [lot] = await lotsFor([{ pin: OTHER, class: "205", neighborhood: "77010", miles: 0.1 }], 2021, asks({
    "x54s-btds": [{ pin: OTHER, year: "2025", card: "1", class: "205", char_bldg_sf: "1500", char_land_sf: "3000", char_yrblt: "1900", char_repair_cnd: "Below Average", char_gar1_size: "1 cars", char_fbath: "1" }],
    "uzyt-m557": [{ pin: OTHER, year: "2025", class: "205", mailed_tot: "30000", mailed_land: "5000", mailed_bldg: "25000", certified_tot: "28000", certified_land: "5000", certified_bldg: "23000", board_tot: "20000", board_land: "5000", board_bldg: "15000" }],
    "7pny-nedm": [1, 2].map(() => ({ pin: OTHER, tax_year: "2025", assessor_totalvalue: "28000", bor_totalvalue: "20000", changereasondescription: "Comparables" })),
    "y282-6ig3": [{ pin: OTHER, year: "2025", mailed_tot: "30000", certified_tot: "28000" }, { pin: OTHER, year: "2024", mailed_tot: "30000", certified_tot: "0" }],
    "wvhk-k5uv": [{ pin: OTHER, sale_date: "2024-05-01T00:00:00", sale_price: "210000", sale_filter_less_than_10k: false, sale_filter_deed_type: true, sale_filter_same_sale_within_365: false }],
    "3723-97qp": [{ pin: OTHER, year: "2024", prop_address_full: "1 OLD SAMPLE ST" }, { pin: OTHER, year: "2026", prop_address_full: "1 N SAMPLE ST" }],
  }).county);
  assert.equal(lot.address, "1 N SAMPLE ST");
  assert.deepEqual([lot.buildings[0].cards[0].condition, lot.buildings[0].cards[0].garage, lot.buildings[0].cards[0].air], ["Below Average", "1 cars", null]);
  assert.equal(lot.values[0].board!.building, 15000);
  // The same Board result filed twice is one reduction, and a missing value is not a cut to nothing.
  assert.deepEqual(lot.lowered.map((w) => [w.office, w.before, w.after]), [["Board of Review", 28000, 20000], ["Assessor", 30000, 28000]]);
  assert.equal(lot.sales[0].notASaleDeed, true);
});

test("no name of a neighbor, buyer, seller or attorney is ever asked for", async () => {
  asked.length = 0;
  const a = asks({
    "wvhk-k5uv": [{ pin: OTHER, sale_date: "2025-05-01", sale_price: "200000" }], "7pny-nedm": [{ pin: OTHER, tax_year: "2025", assessor_totalvalue: "30000", bor_totalvalue: "20000" }],
    "it54-y4c6": [{ line_1_primary_pin: "99-01-000-002-0000", line_4_instrument_date: "2025-04-20", line_11_full_consideration: "200000", line_7_property_advertised: true }],
  });
  const [home] = await soldThenLowered(at, 200_000, [2025], a);
  assert.deepEqual([home.price, home.after, home.office, home.state], [200000, 20000, "Board of Review", { advertised: true, related: false, bankOwned: false }]);
  await lotsFor([{ pin: OTHER, class: "205", neighborhood: "1", miles: 0 }], 2021, a.county); await demolitions(at, 2020, a);
  assert.ok(asked.length > 8);
  for (const q of asked) { assert.ok(q.params.$select, q.set); assert.doesNotMatch(q.params.$select, /name(?<!street_name)|appellant|attorney|buyer|seller|contact|\*/i); }
});

test("a source that doesn't answer fails the lookup instead of reading as none", async () => {
  const broken: Asks["county"] = async (set) => { if (set === "7pny-nedm") throw new Error("down"); return []; };
  await assert.rejects(lotsFor([{ pin: OTHER, class: "205", neighborhood: "1", miles: 0 }], 2021, broken), /down/);
});

test("a saved report section is used as it is, and nothing is looked up again", async () => {
  const body = { taxYearMostRecent: 2025 }, record = new ReportRecord(null, [{ path: "/api/property-tax", params: { pin: PIN, address: "x" }, body, fetchedAt: "2026-12-30T00:00:00Z" }]);
  const got = await section("taxes", "/api/property-tax", { pin: PIN, address: "y" }, "POST", record, async () => { throw new Error("asked"); }, [], { pin: PIN });
  assert.deepEqual(got, { status: "from the report", source: got.source, data: body, collected: "2026-12-30T00:00:00Z" });
});

test("without a report the section is asked for, again while it is still being read, and says so when it never arrives", async () => {
  let n = 0;
  const bill = async () => (++n < 3 ? { treasurerLookupStatus: "pending" } : { taxYearMostRecent: 2025 }) as any;
  assert.equal((await section("taxes", "/api/property-tax", { pin: PIN }, "POST", null, bill, [0, 0, 0])).status, "looked up");
  const never = await section("taxes", "/api/property-tax", { pin: PIN }, "POST", null, async () => ({ treasurerLookupStatus: "pending" }) as any, [0]);
  assert.deepEqual([never.status, (never as any).why], ["not checked", "still being read"]);
  assert.equal((await section("taxes", "/api/property-tax", { pin: PIN }, "POST", null, async () => null, [0, 0])).status, "not checked");
});

test("deeds count as read only once their details are in", () => {
  assert.equal(titleRead({ scrapedAt: "2026-12-30", documents: [] }), true);
  assert.equal(titleRead({ scrapedAt: "2026-12-30", detailsPending: true }), false);
  assert.equal(titleRead({ scrapedAt: null, documents: [] }), false);
});

test("an appeal history that is missing is asked for once more, and named if it still isn't there", async () => {
  const got = await fillHistories({ appealHistory: null, assessorAppeals: [] }, PIN, { appealHistory: async () => [{ taxYear: "2025" }], assessorAppeals: async () => { throw new Error("not needed"); }, exemptionHistory: async () => null });
  assert.deepEqual([got.data.appealHistory.length, got.data.assessorAppeals.length, got.missing], [1, 0, ["exemptionHistory"]]);
});
