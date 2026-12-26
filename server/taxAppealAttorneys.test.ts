import assert from "node:assert/strict";
import test from "node:test";
import { rankAppealAttorneys } from "../shared/taxAppealAttorneys";
import { sortAppealAttorneys } from "./taxAppealAttorneys";

const row = (over: object) => ({ attny: "1", attorneycode: "Attorney", attorney_firstname: "A", attorney_lastname: "B", attorney_firmname: "OLD FIRM", majorclass: "Residential", parcels: "10", assessor: "100", board: "60", last_year: "2022", ...over });
const crowd = Array.from({ length: 200 }, (_, i) => row({ attny: `c${i}` }));

test("one attorney number is one attorney, under the newest firm name", () => {
  const list = sortAppealAttorneys([...crowd, row({}), row({ attorney_firmname: "NEW FIRM", majorclass: "Multi Family Incentive", last_year: "2025", parcels: "3" })], 2021, "2026-12-26T00:00:00Z");
  const one = list.attorneys.find((a) => a.id === "1")!;
  assert.equal(one.firm, "NEW FIRM");
  assert.deepEqual(one.by, { residential: { parcels: 10, reduction: 40 }, multifamily: { parcels: 3, reduction: 40 } });
  assert.equal(list.lastYear, 2025);
});

test("owners appealing for themselves are not attorneys, and unnamed ones are only counted", () => {
  const list = sortAppealAttorneys([...crowd, row({ attny: "self", attorneycode: "Individual/Pro Se" }), row({ attny: "x", attorney_firstname: null, attorney_lastname: null })], 2021, "2026-12-26T00:00:00Z");
  assert.equal(list.attorneys.length, 200);
  assert.equal(list.unnamedParcels, 10);
});

test("a short answer from the county is refused", () => {
  assert.throws(() => sortAppealAttorneys([row({})], 2021, "2026-12-26T00:00:00Z"), /only 1/);
});

test("the average leaves out attorneys with only a few parcels", () => {
  const one = (id: string, parcels: number, reduction: number) => ({ id, name: id, firm: "", lastYear: 2025, by: { commercial: { parcels, reduction } } });
  const list = [one("small", 2, 1_000_000), one("big", 200, 2_000)];
  assert.deepEqual(rankAppealAttorneys(list, "all", "average").map((a) => a.id), ["big"]);
  assert.deepEqual(rankAppealAttorneys(list, "commercial", "parcels").map((a) => a.id), ["big", "small"]);
  assert.deepEqual(rankAppealAttorneys(list, "residential", "parcels"), []);
});
