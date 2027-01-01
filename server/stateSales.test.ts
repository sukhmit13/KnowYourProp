import assert from "node:assert/strict";
import test from "node:test";
import { getComparableSales, priceRange, shortStreet, withoutRepeats } from "./comparableSales";
import { withStateFilings, type SaleRecord } from "./pinResolver";
import { companyKey, matchPurchases, streetKey } from "./sbaPurchases";
import { itemWords, readStateSale, worthNoting } from "./stateSales";

// Every name, address and parcel here is made up.
const area = String(9000 + Math.floor(Math.random() * 1000));
const pin = (n: number) => `${area}${String(n).padStart(6, "0")}0000`;
const dashed = (p: string) => `${p.slice(0, 2)}-${p.slice(2, 4)}-${p.slice(4, 7)}-${p.slice(7, 10)}-${p.slice(10)}`;
const recent = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
const filing = (n: number, price: number, over: object = {}) => ({
  declaration_id: `f${n}`, document_number: `26${n}`, date_recorded: recent, line_4_instrument_date: recent, line_1_street: `${n} N EXAMPLE ST`, line_1_primary_pin: dashed(pin(n)),
  line_2_total_parcels: "1", line_5_instrument_type: "Warranty Deed", line_7_property_advertised: true, line_11_full_consideration: String(price), ...over,
});

test("a filing says when a bank, a court or relatives were selling", () => {
  assert.equal(readStateSale(filing(1, 1)).kind, null);
  assert.equal(readStateSale(filing(1, 1, { line_10h_bank_reo: true })).kind, "Bank-Owned Sale");
  assert.equal(readStateSale(filing(1, 1, { line_5_instrument_type: "Judicial Sale Deed" })).kind, "Foreclosure or Court Sale");
  assert.equal(readStateSale(filing(1, 1, { line_10b_sale_between_related: true })).notMarket, true);
  assert.equal(readStateSale(filing(1, 1, { line_5_instrument_type: undefined })).notMarket, true, "no deed type: a transfer the state exempts, not a sale");
  assert.equal(readStateSale(filing(1, 1, { line_5_instrument_type: "Quit Claim Deed" })).notMarket, true);
});

test("the part of a price that is not the building is named in the filing's words", () => {
  assert.equal(itemWords([{ description: "FF&E", value: 5 }, { description: "Good Will", value: 9 }]), "goodwill and furniture, fixtures and equipment");
  assert.equal(itemWords([{ description: "see attached", value: 5 }]), null);
  assert.equal(worthNoting({ price: 600000, other: 100000 }), true);
  assert.equal(worthNoting({ price: 600000, other: 10 }), false);
});

test("the range is the middle half, or lowest to highest when there are few", () => {
  assert.deepEqual(priceRange([1, 2, 3, 4, 5, 6, 7, 8, 9]), { low: 3, high: 7, middleHalf: true });
  assert.deepEqual(priceRange([5, 1, 3]), { low: 1, high: 5, middleHalf: false });
  assert.equal(priceRange([]), null);
  const same = { pin: "a", distance: 0, buyer: null, filing: null, price: 5 };
  assert.equal(withoutRepeats([{ ...same, date: "2026-01-01" }, { ...same, date: "2026-03-01" }]).length, 1);
  assert.equal(withoutRepeats([{ ...same, date: "2024-01-01" }, { ...same, date: "2026-03-01" }]).length, 2);
});

test("comps match the number of homes, leave bank sales out of the figures, and never price several properties as one", async () => {
  const before = globalThis.fetch;
  const homes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const card = (n: number, use: string, number = "1") => ({ pin: pin(n), year: "2026", card: number, class: "211", char_bldg_sf: "2000", char_beds: "4", char_fbath: "2", char_apts: use, char_use: "2" });
  const sets: Record<string, any[]> = {
    "pabr-t5kh": [...homes.map((n) => ({ pin: pin(n), class: "211", lat: "41.8911", lon: "-87.6860", nbhd_code: "77030", township_code: "77" }))],
    "it54-y4c6": [
      filing(10, 510000, { line_8_current_use: "D", line_8_current_number_of: "3" }), filing(1, 500000, { line_8_current_use: "D", line_8_current_number_of: "2" }), filing(2, 510000), filing(3, 520000), filing(4, 530000), filing(5, 540000, { line_7_property_advertised: false, line_12a_total_personal: "90000" }),
      filing(6, 100000, { line_10h_bank_reo: true }), filing(7, 2000000, { line_2_total_parcels: "2" }), filing(8, 900000), filing(9, 505000),
    ],
    "ay2h-5hx3": [{ declaration_id: "f7", pin: pin(8) }], "b46z-jwev": [{ declaration_id: "f5", description: "Equipment", value: "90000" }],
    "x54s-btds": homes.map((n) => card(n, n === 8 ? "Three" : "Two")),
    "ydr8-5enu": [{ permit_type: "PERMIT - RENOVATION/ALTERATION", issue_date: "2025-01-05T00:00:00", reported_cost: "40000", pin_list: `${dashed(pin(1)).slice(0, 13)}`, street_number: "1", street_direction: "N", street_name: "EXAMPLE ST" }],
  };
  globalThis.fetch = (async (input: any) => {
    const id = String(input).match(/resource\/([\w-]+)\.json/)![1];
    return sets[id] ? new Response(JSON.stringify(sets[id])) : new Response("down", { status: 503 });
  }) as typeof fetch;
  try {
    const r = await getComparableSales(41.8911, -87.686, "211", { sqft: 2000, units: 2, buildings: 1, pin: dashed(pin(9)) });
    assert.equal(r.source, "state");
    const byPin = new Map(r.comparables.map((c) => [c.pin, c]));
    assert.equal(byPin.has(pin(7)), false, "one price for two buildings");
    assert.equal(byPin.has(pin(9)), false, "the property itself");
    assert.equal(r.totalCandidates, 8);
    assert.deepEqual([r.marketAnalysis.basedOnComps, r.marketAnalysis.basis, r.marketAnalysis.medianSalePrice, r.marketAnalysis.notCounted], [5, "units", 520000, 1]);
    assert.equal(byPin.get(pin(6))!.kind, "Bank-Owned Sale");
    assert.equal(byPin.get(pin(8))!.alike, false, "three homes, not two");
    const unsure = byPin.get(pin(10))!;
    assert.deepEqual([unsure.alike, unsure.units, unsure.filedUnits, unsure.pricePerUnit], [false, 2, 3, null], "county says two, filing says three");
    const split = byPin.get(pin(5))!;
    assert.deepEqual([split.salePrice, split.other, split.pricePerSqft, split.advertised], [540000, { amount: 90000, items: "equipment" }, null, false], "full price shown, no price per square foot");
    assert.deepEqual(byPin.get(pin(1))!.permits, [{ type: "Renovation", date: "2025-01-05", cost: 40000 }]);
    assert.deepEqual(byPin.get(pin(2))!.permits, []);
  } finally { globalThis.fetch = before; }
});

test("sale history gains what the state says, and only sales newer than the county's", () => {
  const county: SaleRecord[] = [{ saleDate: "2024-05-01T00:00:00.000", salePrice: 400000, sellerName: "", buyerName: "", deedType: "Warranty", docNo: "0002412345", year: "2024" }];
  const state = (doc: string, date: string, over: object = {}) => ({ ...readStateSale(filing(1, 400000, { document_number: doc, line_4_instrument_date: date, ...over })), buyer: "B", seller: "S", items: null });
  assert.equal(withStateFilings(county, [state("2412345", "2024-05-01", { line_8_current_use: "D", line_8_current_number_of: "3" })])[0].filedUnits, 3);
  const merged = withStateFilings(county, [state("2412345", "2024-05-01", { line_10h_bank_reo: true }), state("2699", "2026-12-01"), state("1999", "2019-01-01")]);
  assert.deepEqual(merged.map((s) => [s.saleDate.slice(0, 10), !!s.fromState, s.saleKind]), [["2026-12-01", true, undefined], ["2024-05-01", false, "Bank-Owned Sale"]]);
  const told = (over: object) => withStateFilings(county, [{ ...state("2412345", "2024-05-01"), ...over }])[0].notAdvertised;
  assert.deepEqual([told({ advertised: false }), told({ advertised: true }), told({ advertised: false, price: 10 })], [true, undefined, undefined], "said only when the filing leaves the box empty on a priced sale");
});

const loan = (over: object = {}) => ({ borrowerName: "Example Bakery, LLC", address: "10 North Sample Avenue", amount: 570000, approvalDate: "2024-03-01", months: 300, ...over });
const bought = (over: object = {}, buyers: string[] = []) => ({ ...readStateSale(filing(1, 600000, { line_1_street: "10 N SAMPLE AVE", line_4_instrument_date: "2024-03-20" })), buyers, ...over });

test("a loan goes with a sale only at the same address, near the same day, with the buyer or the price to back it", () => {
  assert.equal(matchPurchases([loan()], [bought()])[0]?.by, "price");
  assert.equal(matchPurchases([loan({ months: 84, amount: 90000 })], [bought({}, ["EXAMPLE BAKERY LLC"])])[0]?.by, "name");
  for (const [why, l, s] of [
    ["another address", {}, { street: "12 N SAMPLE AVE" }], ["south, not north", {}, { street: "10 S SAMPLE AVE" }], ["two years apart", {}, { date: "2026-03-20" }],
    ["price does not fit", { amount: 200000 }, {}], ["a short loan", { months: 120 }, {}], ["between relatives", {}, { notMarket: true }], ["no approval date", { approvalDate: null }, {}],
  ] as const) assert.equal(matchPurchases([loan(l) as any], [bought(s)])[0], null, why);
  assert.deepEqual(matchPurchases([loan(), loan({ borrowerName: "Other Cafe Inc" })], [bought()]), [null, null], "two borrowers cannot both have bought it");
  assert.equal(companyKey("The Example Bakery, L.L.C."), companyKey("EXAMPLE BAKERY LLC"));
  assert.deepEqual(streetKey("10-12 W. 47th Street Unit 2"), { key: "10 47TH", side: "W" });
});

test("street names read the same however the filer typed them", () => {
  assert.equal(shortStreet("2333 West Huron Street"), "2333 W HURON ST");
  assert.equal(shortStreet("10 N. WEST ST."), "10 N WEST ST");
  assert.equal(shortStreet("1514 N Milwaukee Avenue Unit 2"), "1514 N MILWAUKEE AVE UNIT 2");
});
