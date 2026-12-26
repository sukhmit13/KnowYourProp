import assert from "node:assert/strict";
import test from "node:test";
import { businessType, openingCounts } from "../shared/newBusinesses";
import { buildNewBusinesses, byCommunity, spot, type LicenseRow, type SiteRow } from "./newBusinesses";

const NOW = new Date("2026-12-26T12:00:00Z");
let account = 0;
const site = (name: string, first: string, last: string, over: Partial<SiteRow> = {}): SiteRow => ({ account_number: String(++account), site_number: "1", address: "100 W TEST ST", dba: name, legal: `${name} LLC`, first, last, renewed: first, does: "Hair Services", license: "Limited Business License", lat: "41.9", lon: "-87.6", ...over });
const issued = (s: SiteRow, over: Partial<LicenseRow> = {}): LicenseRow => ({ account_number: s.account_number, site_number: "1", address: s.address, doing_business_as_name: s.dba, license_description: "Limited Business License", business_activity: "Hair Services", application_type: "ISSUE", license_start_date: s.first, ...over });
const run = (sites: SiteRow[], recent: LicenseRow[]) => buildNewBusinesses(41.9, -87.6, 1, sites, recent, NOW);

test("a space with nobody licensed in the two years before is a new location", () => {
  const old = site("Long Gone", "2015-01-01", "2020-01-01"), fresh = site("Fresh Cuts", "2026-05-01", "2028-05-01");
  const { businesses, years } = run([old, fresh], [issued(fresh)]);
  assert.deepEqual([businesses[0].kind, businesses[0].before], ["newLocation", null]);
  assert.equal(years.mile.find((y) => y.year === 2026)?.newLocation, 1);
});

test("following a business whose license ended is a replacement, naming it", () => {
  const old = site("Old Cuts", "2018-01-01", "2026-03-15"), fresh = site("Fresh Cuts", "2026-05-01", "2028-05-01");
  assert.deepEqual(run([old, fresh], [issued(fresh)]).businesses[0].before, { name: "Old Cuts", ended: "2026-03-15" });
});

test("a renewal, an added license and a new account under the same name are not new businesses", () => {
  const here = site("Corner Cuts", "2018-01-01", "2028-01-01", { renewed: "2026-01-01" });
  const again = site("Corner Cuts", "2026-06-01", "2028-06-01");
  const { businesses, existing } = run([here, again], [issued(here, { license_start_date: "2026-04-01", license_description: "Tobacco" }), issued(again)]);
  assert.equal(businesses.length, 0);
  assert.equal(existing.length, 1);
});

test("an overlapping license is a replacement only when the type matches or the suite does; otherwise it is left open", () => {
  const old = site("Old Cuts", "2024-01-01", "2027-06-15"), fresh = site("Fresh Cuts", "2026-05-01", "2028-05-01");
  assert.deepEqual(run([old, fresh], [issued(fresh)]).businesses[0].before, { name: "Old Cuts", ended: null });
  const cafe = { ...old, does: "Coffee" };
  assert.deepEqual([run([cafe, fresh], [issued(fresh)]).businesses[0].kind, run([cafe, fresh], [issued(fresh)]).businesses[0].sharedWith], ["unclear", 1]);
  // Renewed after the newcomer arrived, so both are there.
  assert.equal(run([{ ...old, renewed: "2026-08-01" }, fresh], [issued(fresh)]).businesses[0].kind, "unclear");
  const inC2 = { ...cafe, address: "100 W TEST ST 1 C-2" }, newC2 = { ...fresh, address: "100 W TEST ST 1ST C2" };
  assert.equal(run([inC2, newC2], [issued(newC2)]).businesses[0].kind, "replaced");
});

test("a range and a number inside it on the same side are one place", () => {
  const old = site("Old Cuts", "2018-01-01", "2026-03-15", { address: "100-104 W TEST ST" }), fresh = site("Fresh Cuts", "2026-05-01", "2028-05-01", { address: "102 W TEST ST 1" });
  assert.equal(run([old, fresh], [issued(fresh)]).businesses[0].kind, "replaced");
  assert.equal(run([old, { ...fresh, address: "103 W TEST ST" }], [issued({ ...fresh, address: "103 W TEST ST" })]).businesses[0].kind, "newLocation");
});

test("a floor is not a suite", () => {
  assert.equal(spot("2540 W CHICAGO AVE 1ST")?.unit, "");
  assert.equal(spot("325 N HOYNE AVE 2 C-228")?.unit, "C228");
});

test("a year counts endings only once late renewals would have shown up", () => {
  const { years } = run([site("Done", "2018-01-01", "2024-02-01"), site("Late", "2018-01-01", "2026-09-01", { address: "200 W TEST ST" })], []);
  assert.deepEqual(years.mile.map((y) => y.ended), [0, 0, 0, 0, 0, 1, 0, null]);
  assert.equal(years.mile[0].licensed, 2);
});

test("types come from what the City says the business does", () => {
  assert.equal(businessType(["Preparation of Food and Dining on Premise With Seating", "Sale of Liquor Between 9pm and 2am"], []), "Restaurants & cafes");
  assert.equal(businessType(["Retail Sales of General Merchandise and Non-Perishable Food"], []), "Shops");
  assert.equal(businessType(["Retail Sales of Perishable Foods"], []), "Grocery & food shops");
  assert.equal(businessType([], ["Tavern"]), "Bars & nightlife");
  assert.deepEqual(openingCounts([{ kind: "replaced" }]), { total: 1, newLocation: 0, replaced: 1, unclear: 0 });
});

test("each year says what kinds arrived, and a main street needs ten businesses to be listed", () => {
  const spread = Array.from({ length: 10 }, (_, i) => site(`Shop ${i}`, "2019-02-01", "2028-01-01", { address: `${1601 + i * 2} W CHICAGO AVE`, does: "Coffee" }));
  const { years, streets } = run(spread, spread.map((s) => issued(s, { business_activity: "Nail Services" })));
  assert.deepEqual(years.mile[0].types, { "Salons & personal care": 10 });
  assert.deepEqual(streets.mile.map((s) => [s.name, s.years[0].licensed]), [["Chicago Ave", 10]]);
  assert.equal(run(spread.slice(1), []).streets.mile.length, 0);
});

test("a neighborhood split between two community areas is counted in each, a grazing edge is not", () => {
  const of = (community: string, count: number) => Array.from({ length: count }, (_, i) => ({ item: i, neighborhood: "Humboldt Park", community }));
  const split = byCommunity([...of("HUMBOLDT PARK", 80), ...of("WEST TOWN", 19), ...of("LOGAN SQUARE", 1)]);
  assert.deepEqual(Array.from(split, ([name, parts]) => [name, parts.get("Humboldt Park")!.length]), [["HUMBOLDT PARK", 81], ["WEST TOWN", 19]]);
});
