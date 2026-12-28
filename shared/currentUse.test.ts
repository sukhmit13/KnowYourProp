import assert from "node:assert/strict";
import test from "node:test";
import { approvalFor, settleExisting, useOfLicense, type CurrentUse, existingUseFinding } from "./currentUse";
import type { ZoningAnswer } from "./specialDistricts";

const no: ZoningAnswer = { permission: "not_allowed", message: "" };
const tavern: CurrentUse = { use: "Tavern / Bar", name: "Sample Tap", since: "2002-03-01", sinceBeforeRecords: true, through: "2028-11-15", gap: null };
const ans = (over: Partial<CurrentUse> = {}, base = no) => settleExisting("Tavern / Bar", base, { ...tavern, ...over });

test("a use licensed without an 18-month gap is grandfathered in, with the proof", () => {
  const a = ans();
  assert.equal(a.existing, "grandfathered");
  assert.match(a.message, /Sample Tap is licensed here through November 2028/);
  assert.match(a.message, /since 2002 or earlier, with no gap/);
  assert.match(a.message, /a new owner or tenant keeps it/);
  const inR = settleExisting("Tavern / Bar", no, tavern, null, "RS-3").message;
  assert.match(inR, /variation from the Zoning Board/);
  assert.match(inR, /City Council has to approve/);
  assert.doesNotMatch(inR, /new owner or tenant keeps it/);
  assert.equal(ans({ gap: { from: "2010-01-01", to: "2011-01-01", months: 12 } }).existing, "grandfathered");
});
test("an 18-month gap is said to be unsettled, with what would settle it", () => {
  const a = ans({ gap: { from: "2010-01-01", to: "2012-01-01", months: 24 } });
  assert.equal(a.existing, "unsettled");
  assert.match(a.message, /What would settle it/);
});
test("the ruling only changes for the use that is here, and only where zoning stands in the way", () => {
  assert.equal(settleExisting("Gas Station", no, tavern).existing, undefined);
  assert.equal(ans({}, { permission: "permitted", message: "" }).existing, undefined);
  assert.equal(ans({}, { permission: "special_use", message: "" }).existing, "here");
  assert.equal(settleExisting("Tavern / Bar", no, null).existing, undefined);
});
test("a granted special use for the same kind of business answers it, a denied one does not", () => {
  const item = { date: "2015-06-19", title: "ZBA Case 100-15-S", description: "Special use: to establish a tavern", ordinanceId: "100-15-S", decision: "Granted" };
  assert.deepEqual(approvalFor("Tavern / Bar", [item]), { date: "2015-06-19", id: "100-15-S" });
  assert.equal(approvalFor("Tavern / Bar", [{ ...item, decision: "Denied" }]), null);
  assert.equal(approvalFor("Gas Station", [item]), null);
  assert.match(settleExisting("Tavern / Bar", no, tavern, { date: "2015-06-19", id: "100-15-S" }).message, /granted a special use for it in 2015/);
});
test("licenses are read by activity, or by their old name", () => {
  assert.equal(useOfLicense("Filling Station", undefined), "Gas Station");
  assert.equal(useOfLicense("Regulated Business License", "Hotel - 7 or More Sleeping Rooms"), "Hotel / Motel");
  assert.equal(useOfLicense("Regulated Business License", "Vacation Rental Building Containing Five or More Dwelling Units For Transient Occupancy"), null);
  assert.equal(useOfLicense("Limited Business License", "Retail Sales of General Merchandise"), null);
});
test("a grandfathered tavern in a residential district becomes an offer condition, any other use does not", () => {
  const f = (use: string, zoning: string, here = tavern) => existingUseFinding(use, settleExisting(use, no, here, null, zoning), here, zoning);
  assert.match(f("Tavern / Bar", "RS-3")!.title, /^Grandfathered In, but .*City Council/);
  assert.match(f("Tavern / Bar", "RS-3")!.body, /City Council has to approve/);
  assert.match(f("Tavern / Bar", "B1-1")!.title, /^Grandfathered In: The Tavern Can Stay/);
  assert.equal(f("Tavern / Bar", "RS-3", { ...tavern, gap: { from: "2010-01-01", to: "2012-01-01", months: 24 } })!.status, "yellow");
  assert.equal(f("Gas Station", "RS-3"), null);
});
