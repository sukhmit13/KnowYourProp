import test from "node:test";
import assert from "node:assert/strict";
import { readTimesForSale, timeForSaleLike } from "../shared/timeForSale";

const kind = (propertyType: string, medianDaysOnMarket: number | null, totalListings: number) => ({ propertyType, medianDaysOnMarket, totalListings });
const rows = readTimesForSale({ dataByPropertyType: [kind("Single Family", 60.6, 40), kind("Condo", 35, 90), kind("Multi-Family", 80, 12), kind("Townhouse", 20, 2), kind("Land", null, 9)] });

test("each home is compared with its own kind, and too few homes give no figure", () => {
  assert.deepEqual(rows.map((r) => [r.type, r.medianDays]), [["Single Family", 61], ["Condo", 35], ["Multi-Family", 80]]);
  assert.equal(timeForSaleLike(rows, { classCode: "2-05", units: 1 })?.medianDays, 61);
  assert.equal(timeForSaleLike(rows, { classCode: "299", condo: true, units: 1 })?.medianDays, 35);
  assert.equal(timeForSaleLike(rows, { classCode: "211", units: 2 })?.medianDays, 80);
});

test("no comparison is made up", () => {
  assert.equal(timeForSaleLike(rows, { classCode: "295", units: 1 }), null);
  assert.equal(timeForSaleLike(rows, { classCode: "517", units: null }), null);
  assert.equal(timeForSaleLike(rows, { classCode: "205", units: null }), null);
  assert.equal(timeForSaleLike(null, { classCode: "205", units: 1 }), null);
  assert.deepEqual(readTimesForSale(undefined), []);
});
