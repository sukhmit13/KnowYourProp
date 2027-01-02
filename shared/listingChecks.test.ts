import test from "node:test";
import assert from "node:assert/strict";
import { livingAreaClaim, buildListingChecks, houseClaims, listingCheckLines } from "./listingChecks";
import { isOnMarket, listingNeedsRecheck, marketStatus } from "./marketStatus";

const claim = (field: any, value: number) => [{ field, value, raw: "x" }];
const one = (field: any, value: number, context: object) => buildListingChecks(claim(field, value), context)[0];

test("taxes quoted from an earlier year match that year's bill", () => {
  const taxBills = [{ year: 2025, billed: 13_100 }, { year: 2024, billed: 11_987.42 }];
  const check = one("annualTaxes", 12_000, { taxBills });
  assert.deepEqual([check.result, check.recordSource], ["match", "County tax bill, 2024"]);
  assert.equal(one("annualTaxes", 9_000, { taxBills }).result, "differs");
  assert.equal(one("annualTaxes", 9_000, {}).result, "unavailable");
});

test("a lot size within 1% matches, and a different one is never called wrong", () => {
  assert.equal(one("lotSizeSf", 3_125, { lotSizeSf: 3_150 }).result, "match");
  assert.equal(one("lotSizeSf", 3_000, { lotSizeSf: 3_125 }).result, "differs");
});

test("a renovation is checked only when permit records were read", () => {
  assert.equal(one("renovationYear", 2020, {}).result, "unavailable");
  assert.equal(one("renovationYear", 2020, { permitYears: [] }).result, "differs");
  assert.equal(one("renovationYear", 2020, { permitYears: [2019, 2019] }).recordLabel, "City permits issued in 2019");
});

test("a page that does not show the address is not a listing", () => {
  const checkedAt = "2026-12-24T00:00:00Z", now = Date.parse("2026-12-25T12:00:00Z");
  const status = marketStatus({ status: "not_found", checkedAt, unverifiedUrl: "https://www.loopnet.com/x" })!;
  assert.deepEqual([status.label, isOnMarket(status)], ["Listing not confirmed", false]);
  assert.equal(listingNeedsRecheck({ status: "not_found", checkedAt, unverifiedUrl: "x" }, now), true);
  assert.equal(listingNeedsRecheck({ status: "not_found", checkedAt }, now), false);
});

test("a house's square footage is checked, a condo's or a second source's is not", () => {
  const house = { sourceUrl: "https://example.com/1", propertyType: "Single Family", squareFeet: 1_800 };
  assert.equal(buildListingChecks(livingAreaClaim(house), { livingArea: 1_400 })[0].result, "differs");
  assert.equal(buildListingChecks(livingAreaClaim(house), { livingArea: 1_800 })[0].result, "match");
  assert.deepEqual(livingAreaClaim({ ...house, propertyType: "Condo" }), []);
  assert.deepEqual(livingAreaClaim({ ...house, sourceUrl: null }), []);
});

test("bedrooms, baths and a garage are checked for a house, and neither side is called wrong", () => {
  const house = { sourceUrl: "https://example.com/1", propertyType: "Single Family", squareFeet: 1_800, bedrooms: 4, bathrooms: 2.5, status: "active", remarksSummary: "Nice.", keyFacts: ["2 car garage"] };
  const card = { bedrooms: 3, fullBaths: 2, halfBaths: 1, noGarage: true };
  const rows = buildListingChecks(houseClaims(house), { livingArea: 1_800, card });
  assert.deepEqual(rows.map((r) => [r.field, r.result]), [["livingArea", "match"], ["bedrooms", "differs"], ["bathrooms", "match"], ["garage", "differs"]]);
  assert.deepEqual([rows[1].claimLabel, rows[1].recordLabel, rows[3].recordLabel], ["4 bedrooms", "3 bedrooms", "No garage listed"]);
  const garage = (fact: string, on: object) => buildListingChecks(houseClaims({ ...house, keyFacts: [fact] } as any), { card: on }).find((r) => r.field === "garage");
  assert.equal(garage("Two-car detached garage", { garageSize: "2 cars" })!.result, "match");
  assert.equal(garage("Detached garage", { garageSize: "1.5 cars" })!.result, "match");
  assert.equal(garage("3 car garage", { garageSize: "1 cars" })!.result, "differs");
  assert.equal(garage("2 car garage", {})!.result, "unavailable");
  assert.equal(garage("No garage", { noGarage: true }), undefined);
  assert.deepEqual(houseClaims({ ...house, propertyType: "Condo" }), []);
  assert.match(listingCheckLines(rows).join("\n"), /Bedrooms: listing says 4 bedrooms; Cook County Assessor says 3 bedrooms\. DIFFERS/);
  assert.deepEqual(listingCheckLines([]), []);
});
