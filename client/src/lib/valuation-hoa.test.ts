import assert from "node:assert/strict";
import test from "node:test";
import { computeDscrLoanRatio, computeNoiModel, computeValuationMetrics, type ValuationInputs } from "./valuation";

const base: ValuationInputs = {
  loanType: "conventional", purchasePriceInput: "400000", interestRateInput: "6",
  presetDownPaymentPercent: 20, presetTermYears: 30, selectedNoi: 0,
  annualTaxesInput: "6000", annualInsuranceInput: "1200", noiIncludesPropertyExpenses: false,
  sbaBusinessPrice: "", sbaRealEstatePrice: "", sbaBusinessDownPercent: "",
  sbaBusinessTermYears: "", sbaBusinessInterestRate: "", sbaRealEstateDownPercent: "",
  sbaRealEstateTermYears: "", sbaRealEstateInterestRate: "",
};

test("HOA increases monthly housing cost, not principal and interest or PITI", () => {
  const without = computeValuationMetrics(base);
  const withHoa = computeValuationMetrics({ ...base, annualHoa: 5106 });
  assert.equal(withHoa.monthlyPI, without.monthlyPI);
  assert.equal(withHoa.monthlyPITI, without.monthlyPITI);
  assert.equal(withHoa.monthlyHousingCost, without.monthlyPITI + 425.5);
  assert.equal(withHoa.monthlyHoa, 425.5);
  assert.equal(withHoa.annualCashFlow, without.annualCashFlow - 5106);
  assert.equal(withHoa.annualOperatingCosts, without.annualOperatingCosts + 5106);
});

test("rental NOI and loan DSCR include HOA once; net NOI is not charged again", () => {
  const inputs = {
    residentialRentAnnual: 36000, commercialRentAnnual: 0, otherIncomeAnnual: 0,
    vacancyResiPct: 5, vacancyCommPct: 0, annualTaxes: 6000, annualInsurance: 1200,
    managementPctOfEgi: 6, repairsAnnual: 1000, utilitiesAnnual: 500, reservesAnnual: 250,
  };
  const without = computeNoiModel(inputs);
  const withHoa = computeNoiModel({ ...inputs, annualHoa: 6000 });
  assert.equal(withHoa.noi, without.noi - 6000);
  const metrics = computeValuationMetrics({ ...base, selectedNoi: withHoa.noi, annualHoa: 6000, noiIncludesPropertyExpenses: true });
  assert.equal(metrics.annualCashFlow, withHoa.noi - metrics.annualDebtService);
  assert.equal(computeDscrLoanRatio(36000, 18000, 6000, 1200, 6000), 36000 / 31200);
});

test("absent, zero and invalid optional dues leave legacy calculations unchanged", () => {
  const without = computeValuationMetrics(base);
  for (const annualHoa of [0, -200, NaN, Infinity]) {
    assert.deepEqual(computeValuationMetrics({ ...base, annualHoa }), without);
  }
});
