import assert from "node:assert/strict";
import test from "node:test";
import { primaryResidencePlanningScenario as planningScenario, homegrownDownPaymentScenario } from "./insightReportFinancials";
import { calculatePMT } from "../client/src/lib/valuation";

const inputs = () => ({
  run: {
    lastRole: "owner_primary",
    listingSnapshot: { status: "pending", listPrice: 525000, squareFeet: 1300, sourceUrl: "https://example.com/subject",
      hoaDues: { amount: 140, frequency: "monthly", raw: "Association Fee $140 monthly" } },
  },
  taxYears: [{ year: 2025, billed: 8725.73, completeAnnualBill: true }],
  comparableListings: [{ price: 3400 }, { price: 4500 }] as any[],
  insurance: { annual: 1820, source: "ZIP average." } as { annual: number; source: string } | null,
  rates: { current: { rate: 7.11, date: "2026-11-12" }, nearPriorSale: { rate: 2.93, date: "2021-06-17" } },
});

test("rent-out planning uses the existing payment engine and explicitly supplied carrying inputs", () => {
  const result = planningScenario(inputs())!;
  const pi = calculatePMT(525000 * 0.8, 7.11, 30);
  assert.equal(result.assumptions.annualInsuranceEstimate, 1820);
  assert.ok(Math.abs(result.monthlyPrincipalAndInterest - pi) < 1e-8);
  assert.ok(Math.abs(result.monthlyCarryingCost - (pi + 8725.73 / 12 + 1820 / 12 + 140)) < 1e-8);
  assert.equal(result.grossRentCoverageRangePercent.min, 3400 / result.monthlyCarryingCost * 100);
  assert.equal(result.rateOnlyComparison?.samePriceAndDownPayment, true);
  assert.match(result.label, /not saved calculator/);
});

test("no insurance figure means no scenario, rather than a guess", () => {
  assert.equal(planningScenario({ ...inputs(), insurance: null }), null);
});

test("unknown association dues cannot silently become zero carrying cost", () => {
  const input = inputs();
  input.run.listingSnapshot.hoaDues = null as any;
  assert.equal(planningScenario(input), null);
  input.run.listingSnapshot.hoaDues = { amount: 0, frequency: "monthly", raw: "HOA dues $0/month" };
  assert.ok(planningScenario(input));
});

test("partial taxes, absent benchmark, sparse comps and off-market prices suppress the scenario", () => {
  const partial = inputs(); partial.taxYears[0].completeAnnualBill = false;
  assert.equal(planningScenario(partial), null);
  const missing = inputs(); missing.rates.current = null as any;
  assert.equal(planningScenario(missing), null);
  const sparse = inputs(); sparse.comparableListings = sparse.comparableListings.slice(0, 1);
  assert.equal(planningScenario(sparse), null);
  const historical = inputs(); historical.run.listingSnapshot.status = "off_market";
  assert.equal(planningScenario(historical), null);
});

test("saved user scenarios are not silently replaced by an illustrative default", () => {
  const input = inputs();
  (input.run as any).reportContext = { valuation: { purchasePrice: 510000 } };
  assert.equal(planningScenario(input), null);
});

test("a detached primary residence uses the same engine when zero HOA is explicitly sourced", () => {
  const input = inputs();
  (input.run.listingSnapshot as any).propertyType = "Single Family";
  input.run.listingSnapshot.hoaDues = { amount: 0, frequency: "monthly", raw: "HOA: $0 per month" };
  const result = planningScenario(input)!;
  assert.equal(result.assumptions.monthlyAssociationDues, 0);
  assert.ok(result.monthlyCarryingCost > result.monthlyPrincipalAndInterest);
  input.run.lastRole = "investor";
  assert.equal(planningScenario(input), null);
});

test("HomeGrown grant offsets cash within the 20% down payment, not the loan twice", () => {
  const result = homegrownDownPaymentScenario(525000, "A", 3844.18)!;
  assert.equal(result.totalDownPayment, 105000);
  assert.equal(result.loanPrincipal, 420000);
  assert.equal(result.awards[0].potentialGrant, 70000);
  assert.equal(result.awards[0].buyerDownPaymentContribution, 35000);
  assert.equal(result.awards[3].buyerDownPaymentContribution, 65000);
  assert.equal(result.incomeLimits[0].programIncomeCap, 102120);
  assert.equal(result.incomeLimits[0].ami80Published, 68050);
  assert.equal(result.singlePersonAt100kExample.potentialGrant, 40000);
  assert.equal(result.affordabilityCheck?.singlePerson20PctScenarioExceedsDtiEvenAtIncomeCap, true);
  assert.match(result.occupancy, /renting out.*repayment/);
});

test("assistance respects the 25% price cap and the buyer's 1% minimum contribution", () => {
  const result = homegrownDownPaymentScenario(200000, "A")!;
  assert.equal(result.awards[0].potentialGrant, 50000);
  assert.equal(result.awards[0].buyerDownPaymentContribution, 2000);
  assert.equal(result.awards[0].remainingGrantForEligibleClosingCosts, 12000);
  assert.equal(homegrownDownPaymentScenario(-1, "A"), null);
});
