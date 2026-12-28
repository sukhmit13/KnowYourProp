import assert from "node:assert/strict";
import test from "node:test";
import { filedResidence, filedUnits, propertyUnits, type CountyUnits } from "./propertyUnits";
import { residenceNote, unitCheck, unitFinding, unitMatch, unitsByLotSize } from "./unitCheck";

const county = (dwellings: number | null, commercial: number | null = null): CountyUnits => ({ dwellings, commercial, year: 2025, from: "residential" });
const run = (c: CountyUnits | null, listing: number | null, more: any = {}) => unitCheck({ year: 2026, county: c, ...more,
  homes: propertyUnits({ county: c, listing, sale: more.sale ? { count: more.sale, date: "2020-05-01", url: null, earlier: [] } : null, permits: more.permits, chosen: more.chosen }) });

test("a listing that counts one more unit than the County is flagged, never called illegal", () => {
  const check = run(county(2), 3, { zoning: "RS-3", lotSf: 3125, sale: 3 })!;
  assert.equal(check.title, "Double-Check the Number of Units");
  assert.match(check.body, /listing counts three units, and the County shows two/);
  assert.match(check.body, /Records don't always match/, "a prompt to check, not an alarm");
  assert.doesNotMatch(check.body, /387/, "that rate was measured on sale filings, not listings");
  assert.match(check.body, /last sale filing also says three/);
  assert.match(check.body, /certificate of zoning compliance/);
  assert.doesNotMatch(check.body, /illegal|today's zoning/, "RS-3 may allow a two-flat here, so its limit is left out");
  assert.deepEqual(unitFinding(check)!.sources, ["Parcel & Building", "Active Listing"]);
});
test("zoning says whether the extra unit could be approved", () => {
  assert.match(run(county(2), 3, { zoning: "RT-4", lotSf: 3000 })!.body, /large enough for three/);
  assert.match(run(county(2), 3, { zoning: "RT-3.5", lotSf: 3000 })!.body, /allows two\. The City can approve one unit above/);
  assert.match(run(county(2), 4, { zoning: "RT-3.5", lotSf: 3000 })!.body, /needs proof it was legal/);
  assert.equal(unitsByLotSize("RS-3", 3125), null);
  assert.equal(unitsByLotSize("RT-4A", 3000), 3);
  assert.equal(unitsByLotSize("PD 12", 3000), null);
});
test("nothing is flagged when the counts can be explained", () => {
  assert.equal(run(county(2), 2), null);
  assert.equal(run(county(2, 1), 3), null, "the listing counted the storefront");
  assert.equal(run(county(2), 3, { condo: true }), null);
  assert.equal(run(county(2), 3, { chosen: 3 }), null, "the reader already gave the number");
  assert.equal(run(null, 3), null);
});
test("the last sale filing is compared when the listing agrees or is missing", () => {
  assert.match(run(county(2), null, { sale: 3 })!.body, /last sale filing counts three units, and the County shows two\..*387 of the 2,022/);
  assert.match(run(county(3), 2)!.body, /combined into one home.*with a permit/);
});
test("a newer filing without a count replaces an older count, and proves nothing by itself", () => {
  const sales = [{ saleDate: "2014-05-02", filedUnits: 2 }, { saleDate: "2024-06-03", filedResidence: true as const }];
  assert.equal(filedUnits(sales), null);
  assert.match(residenceNote(filedResidence(sales))!, /June 3, 2024\) calls this a residence.*doesn't settle.*May 2, 2014\) said two units/);
  assert.equal(filedResidence([...sales, { saleDate: "2026-02-01", filedUnits: 2 }]), null);
});
test("records that agree get a plain check mark line", () => {
  const homes = (listing: number | null, sale: number | null) => propertyUnits({ county: county(3), listing, sale: sale ? { count: sale, date: "2020-05-01", url: null, earlier: [] } : null });
  assert.equal(unitMatch(homes(3, 3)), "The County, the last sale filing and the listing all show three units.");
  assert.equal(unitMatch(homes(null, 3)), "The County and the last sale filing both show three units.");
  assert.equal(unitMatch(homes(null, null)), null, "one record has nothing to match");
  assert.equal(unitMatch(homes(2, 3)), null);
});
test("over five units there is no certificate to close, and a new building is not told it needs one", () => {
  assert.doesNotMatch(run(county(6), 7)!.body, /certificate/);
  assert.doesNotMatch(run(county(2), 3, { yearBuilt: 2026 })!.body, /need one to close/);
});
