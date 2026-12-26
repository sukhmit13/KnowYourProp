import assert from "node:assert/strict";
import test from "node:test";
import { buildStats, newestDate, parseCsv, tooOld } from "./airbnbStats";
import { fiscalYearOn, fromLayer } from "./fairMarketRents";
import { lotAreaFrom } from "./lotArea";
import { allActiveRentals, askRentcast, computeStats } from "./rentcast";
import { listedBuilding, restrictedPrecinct } from "./shortTermRentalRules";

test("Airbnb file: quoted fields, newest release, short stays only, median of listed prices", () => {
  const listings = parseCsv('id,host_id,neighbourhood_cleansed,room_type,bedrooms,price,minimum_nights,number_of_reviews_ltm,estimated_occupancy_l365d,estimated_revenue_l365d,name\n1,a,West Town,Entire home/apt,2,"$1,200.00",2,0,0,,"Loft, with\nview ""A"""\n2,a,West Town,Entire home/apt,2,$200.00,2,0,0,,x\n3,b,West Town,Entire home/apt,,,2,0,0,,x\n4,b,West Town,Entire home/apt,2,$90.00,32,0,0,,x\n');
  assert.equal(listings.length, 4);
  assert.equal(listings[0].name, 'Loft, with\nview "A"');
  const area = buildStats(listings, [], "2026-09-19").westtown;
  assert.equal(area.totalListings, 3);
  assert.equal(area.monthlyOnly, 1);
  assert.equal(area.entireHome?.medianListedPrice, 700);
  assert.deepEqual(area.entireHome?.bedroomBreakdown.map((b) => b.label), ["2 bedrooms", "Bedrooms not stated"]);
  assert.deepEqual(area.peakMonths, []);
  assert.throws(() => buildStats([{ id: "1" }], [], "2026-09-19"), /missing/);
  const link = (d: string) => `https://data.insideairbnb.com/united-states/il/chicago/${d}/data/listings.csv.gz`;
  assert.equal(newestDate(link("2026-06-01") + link("2026-09-19")), "2026-09-19");
});

test("HUD's year comes from HUD, and an incomplete reply is refused", () => {
  assert.equal(fiscalYearOn(new Date("2026-09-30T12:00:00Z")), 2026);
  assert.equal(fiscalYearOn(new Date("2026-10-01T12:00:00Z")), 2027);
  const features = Array.from({ length: 60 }, (_, i) => ({ attributes: { ID: 60600 + i, SAFMR_0BR: 1, SAFMR_1BR: 2, SAFMR_2BR: 3, SAFMR_3BR: 4, SAFMR_4BR: 5 } }));
  const table = fromLayer({ features }, { description: "<b>Fiscal Year&nbsp;2026</b>" });
  assert.equal(table.fiscalYear, 2026);
  assert.equal(table.byZip["60618"].twoBed, 3);
  assert.throws(() => fromLayer({ features }, { description: "" }));
  assert.throws(() => fromLayer({ features: features.slice(0, 5) }, { description: "Fiscal Year 2026" }));
});

test("parcel map lot size: repeats agree, differing shapes give no answer", () => {
  const body = (...areas: number[]) => ({ features: areas.map((a) => ({ attributes: { "SHAPE.AREA": a } })) });
  assert.equal(lotAreaFrom(body(3000.4, 3000.4)), 3000);
  assert.equal(lotAreaFrom(body(3000, 5000)), null);
  assert.equal(lotAreaFrom(body()), null);
});

test("rent medians are true medians and missing days stay missing", () => {
  assert.equal(computeStats([1000, 2000, 3000, 9000], []).median, 2500);
  assert.equal(computeStats([1000], []).medianDom, null);
});

test("prohibited buildings match by parcel or by address on the same side of the street", () => {
  const list = [{ pin: "14-20-330-012-1001", address_number: "1412-1418", street_direction: "W", street_name: "Belmont", street_type: "AVE" }];
  assert.ok(listedBuilding(list, ["14203300120000"], ""));
  assert.ok(listedBuilding(list, [], "1414 W Belmont Ave, Chicago, IL"));
  assert.equal(listedBuilding(list, [], "1415 W Belmont Ave, Chicago, IL"), null);
  assert.equal(listedBuilding(list, [], "1414 E Belmont Ave, Chicago, IL"), null);
});

test("restricted precincts: matched on the lines in force, and repealed or future ones ignored", () => {
  const row = (over = {}) => ({ ward: "13", precinct: "26", ordinance_effective_date: "2023-11-12T00:00:00", ...over });
  const at = { old: null, from2023: "13-26", from2025: "13-1" };
  assert.equal(restrictedPrecinct([row()], at, "2026-12-01").status, "yes");
  assert.equal(restrictedPrecinct([row({ repeal_ordinance_effective_date: "2024-01-01" })], at, "2026-12-01").status, "no");
  assert.equal(restrictedPrecinct([row({ ordinance_effective_date: "2027-01-01" })], at, "2026-12-01").status, "no");
  assert.equal(restrictedPrecinct([], { ...at, from2025: null }, "2026-12-01").status, "unknown");
  assert.equal(restrictedPrecinct([row({ ward: "41", ordinance_effective_date: "2018-01-01" })], { ...at, old: "41-26" }, "2026-12-01").status, "unknown");
});

test("Airbnb estimates come from reviewed listings, need five of them, and expire with their file", () => {
  const row = (id: number, reviews: number, nights: string, income: string) => ({
    id: String(id), host_id: "a", neighbourhood_cleansed: "West Town", room_type: "Entire home/apt", bedrooms: "2", price: "$100.00", minimum_nights: "2",
    number_of_reviews_ltm: String(reviews), estimated_occupancy_l365d: nights, estimated_revenue_l365d: income, availability_365: "0",
  });
  const five = [60, 90, 120, 150, 180].map((nights, i) => row(i, 10, String(nights), String(nights * 100)));
  const home = buildStats([...five, row(9, 0, "0", "")], [], "2026-09-19").westtown.entireHome!;
  assert.deepEqual([home.count, home.reviewed, home.medianNights, home.medianIncome], [6, 5, 120, 12000]);
  assert.equal(buildStats(five.slice(1), [], "2026-09-19").westtown.entireHome!.medianIncome, null);
  assert.equal(tooOld("2026-09-19", Date.parse("2026-12-25")), false);
  assert.equal(tooOld("2025-09-22", Date.parse("2026-12-25")), true);
});

test("a RentCast call that drops or is rate limited is tried again; a refusal is not", async () => {
  const real = globalThis.fetch;
  const run = async (...answers: (number | Error)[]) => {
    let calls = 0;
    globalThis.fetch = (async () => { const a = answers[calls++]; if (a instanceof Error) throw a; return new Response("[]", { status: a }); }) as any;
    const status = await askRentcast("https://example.test", { pauseMs: 1 }).then((r) => r.status, () => "threw");
    return [status, calls];
  };
  try {
    assert.deepEqual(await run(200), [200, 1]);
    assert.deepEqual(await run(new Error("dropped"), 429, 200), [200, 3]);
    assert.deepEqual(await run(401, 200), [401, 1]);
    assert.deepEqual(await run(500, 500, 500, 200), [500, 3]);
    assert.deepEqual(await run(new Error("a"), new Error("b"), new Error("c")), ["threw", 3]);
  } finally { globalThis.fetch = real; }
});

test("crowded areas are read to the last page, once per listing, and a failed page gives no answer", async () => {
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${from + i}` }));
  const run = async (...pages: any[]) => {
    const urls: string[] = [];
    const found = await allActiveRentals(41.88, -87.63, 0.75, async (url) => { const p = pages[urls.push(url) - 1]; return new Response(JSON.stringify(p), { status: p ? 200 : 500 }); }).then((r) => r.length, () => "none");
    return [found, urls.length, urls.at(-1)!.match(/offset=(\d+)/)![1]];
  };
  assert.deepEqual(await run(rows(0, 96)), [96, 1, "0"]);
  assert.deepEqual(await run(rows(0, 500), rows(499, 500), rows(999, 0)), [999, 3, "1000"]);
  assert.deepEqual(await run(rows(0, 500), null), ["none", 2, "500"]);
});
