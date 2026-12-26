import assert from "node:assert/strict";
import test from "node:test";
import { fiveYearsBefore, indexContractors, matchingWork, recentWork } from "./contractorIndex";

const permit = (date: string, work: string, cost: string, type = "CONTRACTOR-GENERAL CONTRACTOR") => ({
  issue_date: `${date}T00:00:00.000`, permit_type: "PERMIT - RENOVATION/ALTERATION", work_description: work, reported_cost: cost,
  street_number: "1", street_direction: "N", street_name: "STATE ST", community_area: "32",
  contact_1_type: type, contact_1_name: "acme  build", contact_2_type: "OWNER", contact_2_name: "SOMEBODY",
});

test("a contractor's permits are counted once each and filtered by the work on them", async () => {
  const now = new Date("2026-12-26T00:00:00Z");
  const index = await indexContractors([
    permit("2026-12-01", "BATHROOM REMODEL IN SINGLE FAMILY HOME", "1000"),
    permit("2024-01-01", "BATHROOM REMODEL IN SINGLE FAMILY HOME", "3000"),
    permit("2023-01-01", "RETAIL STOREFRONT", "0", "CONTRACTOR-ELECTRICAL"),
  ], now);
  assert.equal(index.contractors.length, 1);
  const [acme] = index.contractors;
  assert.equal(acme.name, "ACME BUILD");
  assert.equal(acme.totalPermits, 3);
  assert.equal(acme.recentActivity, 1);
  assert.equal(acme.topNeighborhoods[0].name, "Loop");
  assert.deepEqual(matchingWork(index, { scope: "bathroom", strict: true })(acme), { permits: 2, costs: [1000, 3000] });
  assert.deepEqual(matchingWork(index, { role: "electrical" })(acme), { permits: 1, costs: [] });
  assert.equal(matchingWork(index, { role: "electrical", scope: "bathroom" })(acme).permits, 0);
  assert.equal(recentWork(index, acme)[0].propertyContext, "single-family");
});

test("two permits are too few to list, and five years moves with the date", async () => {
  assert.equal((await indexContractors([permit("2026-01-01", "ROOF", "5"), permit("2026-01-02", "ROOF", "5")])).contractors.length, 0);
  assert.equal(fiveYearsBefore(new Date("2026-12-26T00:00:00Z")), "2021-12-26");
});
