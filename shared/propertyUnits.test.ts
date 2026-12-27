import assert from "node:assert/strict";
import test from "node:test";
import { cardUnits, commercialUnits, countyUnits, propertyUnits, filedUnits, residentialUnits, type CountyBuilding } from "./propertyUnits";
import { permitsAt, permitUnits, statedChange } from "./permitUnits";
import { classCode, classMeaning } from "./assessorClasses";
import { buildListingChecks } from "./listingChecks";

const building = (dwellings: number | null, propertyClass = "211"): CountyBuilding =>
  ({ propertyClass, dwellings, commercial: null, squareFeet: null, yearBuilt: null, type: null, bedrooms: null, fullBaths: null, halfBaths: null });

test("a house is one home, never an apartment building", () => {
  for (const cls of ["202", "205", "206", "207", "278"]) assert.equal(cardUnits({ class: cls, char_apts: "None", char_use: "Single-Family" }).dwellings, 1);
  assert.match(classMeaning("2-06")!, /story residence/i);
  assert.equal(classCode("211.0"), "211");
});

test("flats use the recorded count, and a blank stays unknown", () => {
  assert.equal(cardUnits({ class: "211", char_apts: "Three", char_use: "Multi-Family" }).dwellings, 3);
  assert.equal(cardUnits({ class: "211", char_use: "Multi-Family" }).dwellings, null);
  const blank = residentialUnits([building(null)], 2026);
  assert.equal(blank.dwellings, null);
  assert.deepEqual(blank.range, [2, 6]);
});

test("a class 212 count includes its store", () => {
  assert.deepEqual(cardUnits({ class: "212", char_apts: "Two", char_ncu: "1" }), { dwellings: 1, commercial: 1 });
  assert.equal(cardUnits({ class: "212", char_apts: "Two" }).dwellings, null);
});

test("every building on the parcel counts", () => {
  assert.equal(residentialUnits([building(2), building(1, "207")], 2026).dwellings, 3);
  assert.equal(residentialUnits([building(2), building(null)], 2026).dwellings, null);
});

test("stores, hotel rooms and nursing beds are not homes", () => {
  assert.deepEqual(commercialUnits({ tot_units: "10", _1brunits: "8" }, "Mixed Use", 2024), { dwellings: 8, commercial: 2, year: 2024, from: "commercial" });
  assert.equal(commercialUnits({ tot_units: "120" }, "HOTELS-FULL SERVICE", 2025)!.dwellings, null);
  assert.equal(commercialUnits({ tot_units: "4" }, "Retail", 2025), null);
});

test("reports saved before this still read correctly", () => {
  assert.equal(countyUnits({ apartments: "Two", propertyClass: "211" })!.dwellings, 2);
  assert.equal(countyUnits({ apartments: "None", buildingUse: "Single-Family", propertyClass: "206" })!.dwellings, 1);
  assert.equal(countyUnits({ apartments: "Two", propertyClass: "212" }), null);
  assert.equal(countyUnits(null), null);
});

test("permits are read only when they state a whole-building change", () => {
  assert.deepEqual(statedChange("CONVERT FROM 6 DU TO 7 DU, INTERIOR RENOVATIONS"), { from: 6, count: 7 });
  assert.deepEqual(statedChange("DECONVERT EXISTING 2-UNIT TO A RENOVATED SINGLE FAMILY RESIDENCE"), { from: 2, count: 1 });
  assert.deepEqual(statedChange("DE-CONVERSION FROM (11) D.U. TO (8) D.U."), { from: 11, count: 8 });
  assert.deepEqual(statedChange("REHABILITATION AND DECONVERSION OF EXISTING MASONRY TWO-FLAT. NEW GARAGE"), { from: 2, count: 1 });
  for (const text of ["DECONVERT BASEMENT TO ORIGINAL STORAGE IN AN EXISTING 2 STORY 2 UNIT DWELLING", "DECONVERT TWO-FLAT BASEMENT APARTMENT",
    "INTERIOR REMODELING TO 3 REAR DWELLING UNITS IN EXISTING 6-FLAT BUILDING", "CONVERT 2 UNITS TO 3 UNITS; REVISED TO CONVERT 2 UNITS TO 4 UNITS", ""]) assert.equal(statedChange(text), null, text);
});

const county = { dwellings: 2, commercial: null, year: 2025, from: "residential" as const };
const permit = (status: string, text = "DECONVERT 2 UNITS TO SINGLE FAMILY") => ({ permitNumber: "1", issueDate: "2022-04-04", status, workDescription: text });

test("a finished permit replaces a county count it starts from; an unfinished one is only shown", () => {
  assert.deepEqual([propertyUnits({ county, permits: [permit("COMPLETE")] })].map(u => [u.count, u.source, u.disagree]), [[1, "permit", true]]);
  const open = propertyUnits({ county, permits: [permit("ACTIVE")] });
  assert.deepEqual([open.count, open.source, open.claims.length], [2, "county", 2]);
  assert.equal(propertyUnits({ county: { ...county, dwellings: 3 }, permits: [permit("COMPLETE")] }).source, "county");
  assert.equal(permitUnits([permit("REVOKED")]), null);
});

test("your number wins, the county beats the listing, and nothing becomes a guess", () => {
  assert.equal(propertyUnits({ chosen: 4, county, listing: 3 }).count, 4);
  assert.equal(propertyUnits({ county, listing: 3 }).count, 2);
  assert.equal(propertyUnits({ county: null, listing: 3, board: { count: 5 } }).count, 3);
  assert.equal(propertyUnits({ board: { count: 5 } }).count, null);
  assert.equal(propertyUnits({}).count, null);
});

test("a neighboring lot's permits never describe this building", () => {
  const data = { permits: [{ sourceAddress: "1 A ST" }, { sourceAddress: "3 A ST" }], olderPermits: [{}] };
  assert.equal(permitsAt(["1 A St, Chicago, IL", null], data).length, 2);
});

test("the listing's unit count is checked against the county before zoning", () => {
  const claim = [{ field: "unitCount" as const, value: 3, raw: "3" }];
  const same = buildListingChecks(claim, { assessorApartments: 3, zoningMaxUnits: 2 })[0];
  assert.equal(same.result, "match");
  assert.equal(same.recordLabel, "3 units");
  assert.equal(buildListingChecks(claim, { assessorApartments: 2, zoningMaxUnits: 5 })[0].result, "differs");
  assert.equal(buildListingChecks(claim, { zoningMaxUnits: 5 })[0].result, "permitted");
});

test("a past sale's filing adds its count, fills a blank, and never overrides the county", () => {
  const sales = [{ saleDate: "2016-04-01", filedUnits: 3 }, { saleDate: "2024-06-05T00:00:00.000", filedUnits: 2, recordUrl: "u" }, { saleDate: "2025-01-01", filedUnits: 9, parcelsInSale: 2 }, { saleDate: "2026-01-01" }];
  const sale = filedUnits(sales)!;
  assert.deepEqual(sale, { count: 2, date: "2024-06-05", url: "u", earlier: [{ count: 3, date: "2016-04-01" }] });
  assert.equal(filedUnits([]), null);
  assert.deepEqual([propertyUnits({ county, sale }).disagree, propertyUnits({ county: { ...county, dwellings: 4 }, sale }).count, propertyUnits({ county: { ...county, dwellings: 4 }, sale }).disagree], [false, 4, true]);
  assert.deepEqual([propertyUnits({ county: null, sale, listing: 5 }).count, propertyUnits({ county: null, sale, listing: 5 }).source], [2, "sale"]);
  assert.equal(propertyUnits({ county: { ...county, dwellings: null, from: "condo" }, sale }).claims.length, 0);
});
