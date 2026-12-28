import assert from "node:assert/strict";
import test from "node:test";
import { exemptionAmount, exemptionRules, ownerExemptionsApply, seniorFreezeRule, exemptionAmountSummary, formatExemptionValue, mergeExemptions } from "./exemptions";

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

test("the senior freeze shows this year's income limit, next year's, and no old figure after the last one on file", () => {
  assert.equal(seniorFreezeRule(2026), "65 or older, with a total household income of $75,000 or less for tax year 2026, counted from 2025 income. You apply every year. The limit is $77,000 for tax year 2027.");
  assert.match(seniorFreezeRule(2028), /\$79,000 or less for tax year 2028/);
  assert.doesNotMatch(seniorFreezeRule(2029), /\$/);
  assert.match(exemptionRules(2026).at(-1)!.rule, /homeowner, senior and senior freeze exemptions together/);
  assert.deepEqual(["205", "299", "211", "241", "517", null].map(ownerExemptionsApply), [true, true, true, false, false, false]);
});
