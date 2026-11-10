import assert from "node:assert/strict";
import test from "node:test";
import { activeListingMonthlyHoa, normalizeListingHoa } from "./listingHoa";

test("explicit recurring dues normalize cadence and preserve zero and cents", () => {
  for (const [frequency, amount, monthly] of [["monthly", 425.5, 425.5], ["quarterly", 900, 300], ["annually", 3600, 300], ["monthly", 0, 0]] as const) {
    const hoaDues = { amount, frequency, raw: `Association dues $${amount} ${frequency}` };
    assert.equal(activeListingMonthlyHoa({ status: "active", hoaDues }), monthly);
  }
  for (const amount of [-1, Infinity, NaN, "500", null]) {
    assert.equal(normalizeListingHoa({ amount, frequency: "monthly", raw: "HOA" }), null);
  }
  assert.equal(normalizeListingHoa({ amount: 400, frequency: "unknown", raw: "HOA $400" }), null);
  assert.equal(normalizeListingHoa({ amount: 400, frequency: "monthly", raw: "" }), null);
});

test("nonactive listings never prefill HOA, even when dues are published", () => {
  for (const status of ["pending", "off_market", "not_found", undefined]) {
    assert.equal(activeListingMonthlyHoa({ status, hoaDues: { amount: 400, frequency: "monthly", raw: "$400/month HOA" } }), null);
  }
});

test("existing saved listing facts prefill only an unambiguous explicit cadence", () => {
  for (const [fact, expected] of [
    ["HOA dues: $425.50/month", 425.5],
    ["Monthly HOA fee: $600", 600],
    ["Association assessments $900 per quarter", 300],
    ["Condo fees $3,600 annually", 300],
    ["HOA: $0/month", 0],
  ] as const) {
    assert.equal(activeListingMonthlyHoa({ status: "active", keyFacts: [fact] }), expected, fact);
  }
  for (const fact of [
    "HOA: $500", "HOA dues $400–$500/month", "Special assessment $500/month",
    "Estimated HOA $500/month", "Previous HOA dues $500/month", "Annual taxes $5,000",
    "HOA $500/month and special assessment $100/month",
  ]) {
    assert.equal(activeListingMonthlyHoa({ status: "active", keyFacts: [fact] }), null, fact);
  }
  assert.equal(activeListingMonthlyHoa({ status: "active", keyFacts: ["HOA $500/month", "HOA $600/month"] }), null);
  assert.equal(activeListingMonthlyHoa(null), null);
});
