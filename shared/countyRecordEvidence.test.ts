import assert from "node:assert/strict";
import test from "node:test";
import { hasTaxBillEvidence, hasParcelDetailEvidence } from "./countyRecordEvidence";
import { taxStatusBadges } from "./taxSaleStatus";

test("production-shaped zero placeholder years do not prove a bill or current taxes", () => {
  const data = { totalAnnualTaxAmount: null, paymentStatus: "current" as const,
    taxYears: [2025, 2024].map(year => ({
      year, billed: 0, installment1: 0, installment2: 0, amountDue: 0, status: "unknown" as const,
    })) };
  assert.equal(hasTaxBillEvidence(data), false);
  assert.deepEqual(taxStatusBadges(data), []);
});

test("actual bill amounts, a first installment, and explicit verified zero totals remain evidence", () => {
  assert.equal(hasTaxBillEvidence({ totalAnnualTaxAmount: 0 }), true);
  assert.equal(hasTaxBillEvidence({ taxYears: [{ installment1: 4643.94 }] }), true);
  assert.equal(hasTaxBillEvidence({ totalAnnualTaxAmount: 8725.73 }), true);
  assert.equal(hasTaxBillEvidence({ totalAnnualTaxAmount: NaN }), false);
});

test("resolved PIN, class, tax year and bill-only responses are not parcel characteristics", () => {
  assert.equal(hasParcelDetailEvidence({ pin: "13224290020000", propertyClass: "592", taxYearMostRecent: 2026 }, {}), false);
  assert.equal(hasParcelDetailEvidence({ totalAnnualTaxAmount: 8725.73 }, {}), false);
  assert.equal(hasParcelDetailEvidence(null, { commercialData: { assessmentYear: 2026 } }), false);
  assert.equal(hasParcelDetailEvidence(null, { characteristicsData: { buildingSf: 1300 } }), true);
  assert.equal(hasParcelDetailEvidence({ yearBuilt: 1915 }, null), true);
  assert.equal(hasParcelDetailEvidence(null, { commercialData: { bldgSf: 4500 } }), true);
});
