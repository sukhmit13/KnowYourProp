import assert from "node:assert/strict";
import test from "node:test";
import { exemptionAmount, exemptionAmountSummary, formatExemptionValue, mergeExemptions } from "./exemptions";

test("the Assessor's page wins, and the bill fills in amounts the page leaves out", () => {
  const [year] = mergeExemptions(
    [{ year: "2025", homeowner: 703.5, senior: null, seniorFreeze: null, receiptStatus: { senior: "received", seniorFreeze: "not_received" } }],
    [{ year: "2025", amounts: { homeowner: 700, senior: 562.8, seniorFreeze: 90, disabledPersons: 0 } }])!;
  assert.equal(exemptionAmount(year, "homeowner"), 703.5);
  assert.equal(exemptionAmount(year, "senior"), 562.8);
  assert.equal(exemptionAmount(year, "seniorFreeze"), null, "the page says No");
  assert.equal(formatExemptionValue(year, "disabledPersons"), "None on the bill");
  assert.equal(formatExemptionValue(year, "homeImprovement"), "Not reported");
});

test("either source alone is enough, and neither is not the same as none", () => {
  assert.equal(mergeExemptions(null, null), null);
  const [none] = mergeExemptions(null, [{ year: "2025", amounts: { homeowner: 0 } }])!;
  assert.equal(exemptionAmountSummary(none), "None");
  assert.deepEqual(mergeExemptions([{ year: "2019", homeowner: 1 }], [{ year: "2025", amounts: {} }])!.map(row => row.year), ["2025", "2019"]);
});
