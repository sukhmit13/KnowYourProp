import assert from "node:assert/strict";
import test from "node:test";
import { salesFrom, type SaleRow } from "./countySales";
import { classifyClass, getTransactionTrends, pricesBySize, yearlySales } from "./transactionTrends";
import { getComparableSales } from "./comparableSales";

const row = (pin: string, cls: string, price: number, over: Partial<SaleRow> = {}): SaleRow =>
  ({ pin, class: cls, sale_date: "2024-05-01T00:00:00.000", sale_price: String(price), doc_no: `d${pin}`, num_parcels_sale: "1", ...over });
const extras = new Set(["garage1", "garage2"]);

test("a condo sold with its garage space is one sale of one home; a garage space alone is no sale of a home", () => {
  const sales = salesFrom([
    row("home1", "299", 400000, { doc_no: "a", num_parcels_sale: "2" }), row("garage1", "299", 400000, { doc_no: "a", num_parcels_sale: "2" }),
    row("garage2", "299", 25000),
  ], extras);
  assert.equal(sales.length, 1);
  assert.equal(sales[0].only?.pin, "home1");
});

test("several properties at one price count once and never stand for one property's price", () => {
  const sales = salesFrom([row("a", "211", 900000, { doc_no: "x", num_parcels_sale: "2" }), row("b", "211", 900000, { doc_no: "x", num_parcels_sale: "2" })], extras);
  assert.equal(sales.length, 1);
  assert.equal(sales[0].only, null);
  assert.equal(salesFrom([row("a", "211", 900000, { num_parcels_sale: "3" })], extras)[0].only, null, "parcels of the sale that were not seen");
});

test("classes follow the Assessor's meanings", () => {
  for (const c of ["202", "203", "204", "205", "206", "207", "208", "209", "210", "234", "278", "295"]) assert.equal(classifyClass(c), "singleFamily", c);
  assert.equal(classifyClass("211"), "unit2to6");
  assert.equal(classifyClass("299"), "condo");
  for (const c of ["313", "314", "315", "391", "396"]) assert.equal(classifyClass(c), "apartments", c);
  for (const c of ["212", "318", "517", "522", "591", "592", "593", "599", "663B", "797A"]) assert.equal(classifyClass(c), "commercial", c);
  for (const c of ["EX", "100", "190", "201", "213", "241", "290", "300", "400", "417", "500", "550", "590", "580", "650", "nonsense"]) assert.equal(classifyClass(c), null, c);
});

test("years start in 2019, and a middle price needs five sales", () => {
  const years = yearlySales([1, 2, 3, 4, 5].map((n) => row(`h${n}`, "278", n * 100000)).concat(row("t", "211", 1)), extras, 2025);
  assert.deepEqual([years[0].year, years.length], [2019, 7]);
  const y = years.find((v) => v.year === 2024)!;
  assert.deepEqual([y.singleFamily, y.unit2to6, y.total, y.medianPrice!.singleFamily, y.medianPrice!.unit2to6], [5, 1, 6, 300000, null]);
});

/** Answers as the county would. Each dataset has its own rows. */
function county(sets: Record<string, any[] | ((where: string) => any[])>) {
  const asked: string[] = [];
  const before = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    const id = url.pathname.match(/resource\/([\w-]+)\.json/)![1];
    asked.push(id);
    const rows = sets[id];
    if (!rows) return new Response("down", { status: 503 });
    const where = `${url.searchParams.get("$select")} ${url.searchParams.get("$where")}`;
    return new Response(JSON.stringify(typeof rows === "function" ? rows(where) : rows), { status: 200 });
  }) as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = before; } };
}

test("only parcels inside the ZIP count, though the neighborhood runs past it", async () => {
  const c = county({
    "pabr-t5kh": [{ pin: "in", nbhd_code: "77030", township_code: "77" }],
    "3r7i-mrz4": (w) => (w.includes("max(year)") ? [{ y: "2026" }] : []),
    "wvhk-k5uv": (w) => (w.includes("max(sale_date)") ? [{ day: "2026-11-30T00:00:00.000" }] : [row("in", "211", 500000), row("out", "211", 600000)]),
    "x54s-btds": [],
  });
  try {
    const r = await getTransactionTrends("60612");
    assert.equal(r.years.at(-1)!.year, 2025);
    assert.equal(r.years.find((y) => y.year === 2024)!.unit2to6, 1);
    const asked = c.asked.length;
    await getTransactionTrends("60612");
    assert.equal(c.asked.length, asked, "kept for the next person");
  } finally { c.restore(); }
});

test("house prices are grouped by size, so bigger houses selling does not read as rising prices", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => [row(`small${n}`, "205", 600000 + n), row(`big${n}`, "278", 1200000 + n)]).concat(row("flat", "211", 1));
  const sizes = new Map(rows.map((r) => [r.pin, r.pin.startsWith("small") ? 1400 : 3000]));
  const { years, rows: bySize } = pricesBySize(rows, extras, sizes, 2025);
  assert.deepEqual(years, [2023, 2024, 2025]);
  assert.deepEqual(bySize.find((r) => r.key === "m")!.byYear, [{ sales: 0, median: null }, { sales: 5, median: 600003 }, { sales: 0, median: null }]);
  assert.equal(bySize.find((r) => r.key === "xl")!.byYear[1].median, 1200003);
});

test("a county that does not answer is an error, never zero sales", async () => {
  const c = county({});
  try {
    await assert.rejects(getTransactionTrends("60699"), /did not answer/);
    const comps = await getComparableSales(41.89, -87.68, "211");
    assert.match(comps.error!, /could not be retrieved/);
  } finally { c.restore(); }
});

test("an old saved answer is replaced, and an expired one is shown as old while it refreshes", async () => {
  const c = county({});
  try {
    const old = { zip: "60698", years: [{ year: 2022, unit2to4: 5 }] } as any;
    await assert.rejects(getTransactionTrends("60698", { read: async () => ({ result: old, fetchedAt: Date.now() }), write: async () => {} }));
    const years = yearlySales([], extras, 2025);
    const stale = await getTransactionTrends("60697", { read: async () => ({ result: { zip: "60697", years, houseSizes: { years: [], rows: [] } }, fetchedAt: Date.now() - 15 * 86_400_000 }), write: async () => {} });
    assert.equal(stale.isStale, true);
  } finally { c.restore(); }
});

test("comps come from every nearby sale, with sizes, and leave out sales farther than the circle", async () => {
  const c = county({
    "pabr-t5kh": [
      { pin: "near", lat: "41.8910", lon: "-87.6860", nbhd_code: "77030", township_code: "77" },
      { pin: "corner", lat: String(41.8911 + 0.0105), lon: String(-87.686 + 0.014), nbhd_code: "77030", township_code: "77" },
    ],
    "wvhk-k5uv": [row("near", "211", 700000), row("corner", "211", 800000), row("elsewhere", "211", 900000)],
    "x54s-btds": [{ pin: "near", year: "2026", card: "1", char_bldg_sf: "2000", char_beds: "4", char_fbath: "2" }, { pin: "near", year: "2026", card: "2", char_bldg_sf: "500", char_beds: "1", char_fbath: "1" }, { pin: "near", year: "2025", card: "1", char_bldg_sf: "9", char_beds: "9" }],
    "3723-97qp": [{ pin: "near", prop_address_full: "2247 W RACE AVE" }],
  });
  try {
    const r = await getComparableSales(41.8911, -87.686, "211", { sqft: 2500 });
    assert.equal(r.totalCandidates, 1);
    assert.equal(r.source, "county", "the state did not answer, so the county's file stands in and the page says so");
    const [comp] = r.comparables;
    assert.deepEqual([comp.pin, comp.sqft, comp.beds, comp.pricePerSqft, comp.address], ["near", 2500, 5, 280, "2247 W Race Ave"]);
  } finally { c.restore(); }
});
