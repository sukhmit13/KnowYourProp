import { computeValuationMetrics } from "../client/src/lib/valuation";
import { normalizeListingHoa } from "../shared/listingHoa";
import type { LocalRentalListing } from "./rentalComparables";
import { homegrown2026IncomeLimits } from "./homegrownZones";

export function homegrownDownPaymentScenario(purchasePrice: number, zone: "A" | "B", monthlyCarryingCost?: number) {
  if (!(purchasePrice > 0) || !Number.isFinite(purchasePrice)) return null;
  const totalDownPayment = purchasePrice * 0.2;
  const minimumOwnFunds = purchasePrice * 0.01;
  const awards = zone === "A"
    ? [{ maxAmiPercent: 80, award: 70000 }, { maxAmiPercent: 90, award: 60000 },
      { maxAmiPercent: 100, award: 50000 }, { maxAmiPercent: 120, award: 40000 }]
    : [{ maxAmiPercent: 80, award: 50000 }, { maxAmiPercent: 90, award: 40000 },
      { maxAmiPercent: 100, award: 30000 }, { maxAmiPercent: 120, award: 20000 },
      { maxAmiPercent: 150, award: 10000 }];
  const incomeLimits = homegrown2026IncomeLimits(zone);
  const singlePersonAt100kGrant = Math.min(zone === "A" ? 40000 : 20000, purchasePrice * 0.25);
  return {
    label: "Scenario A: illustrative 20% total down payment with potential HomeGrown assistance",
    zone, purchasePrice, totalDownPayment, loanPrincipal: purchasePrice - totalDownPayment,
    minimumOwnFunds, incomeLimits, incomeLimitYear: 2026, effective: "2026-05-01 until superseded",
    awards: awards.map(({ maxAmiPercent, award }) => {
      const potentialGrant = Math.min(award, purchasePrice * 0.25);
      const appliedTowardDownPayment = Math.min(potentialGrant, totalDownPayment - minimumOwnFunds);
      return { maxAmiPercent, potentialGrant, appliedTowardDownPayment,
        buyerDownPaymentContribution: totalDownPayment - appliedTowardDownPayment,
        remainingGrantForEligibleClosingCosts: potentialGrant - appliedTowardDownPayment };
    }),
    singlePersonAt100kExample: {
      illustrativeOnly: true, grossAnnualHouseholdIncome: 100000,
      incomeCap: incomeLimits[0].programIncomeCap, potentialGrant: singlePersonAt100kGrant,
      buyerDownPaymentContribution: Math.max(minimumOwnFunds, totalDownPayment - singlePersonAt100kGrant),
    },
    affordabilityCheck: monthlyCarryingCost && monthlyCarryingCost > 0 ? {
      modeledMonthlyHousingCost: monthlyCarryingCost, maximumBackEndDtiPercent: 38,
      annualGrossIncomeNeededBeforeOtherDebts: monthlyCarryingCost * 12 / 0.38,
      singlePersonIncomeCap: incomeLimits[0].programIncomeCap,
      singlePerson20PctScenarioExceedsDtiEvenAtIncomeCap: monthlyCarryingCost * 12 / incomeLimits[0].programIncomeCap > 0.38,
      qualification: "Scenario screening, not borrower denial. Assumes no other monthly debt and the modeled rate/insurance; actual underwriting can differ. Income-cap eligibility alone does not establish affordability.",
    } : null,
    interpretation: "Grant offsets the buyer's contribution within the same 20% total down payment; do not also subtract it from the loan principal. Amounts exclude closing costs/reserves and require administrator approval, remaining funds, eligible fixed-rate mortgage, no current homeownership and buyer qualification. Do not guess the unpublished intermediate 90%-AMI dollar threshold.",
    occupancy: "Five years as the buyer's primary residence; renting out during that period can trigger repayment of the unforgiven grant. Do not present assistance plus immediate rent-out as compatible or today's rents as a five-year forecast.",
    sources: ["https://www.chicago.gov/city/en/depts/doh/provdrs/renters/svcs/ami_chart.html",
      "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers/svcs/HomeGrown.html",
      "https://nhschicago.org/homegrown/"],
  };
}

/** A labeled planning scenario, not saved user inputs or an invented rent roll.
 * Reuses the website's existing payment engine and conventional-loan defaults. */
export function primaryResidencePlanningScenario(input: {
  run: any; taxYears: any[]; comparableListings: LocalRentalListing[];
  rates: { current?: { rate: number; date: string } | null; nearPriorSale?: { rate: number; date: string } | null } | null;
}) {
  const { run, rates } = input;
  if (run.reportContext?.valuation || run.lastRole !== "owner_primary") return null;
  const listing = run.listingSnapshot;
  const hoa = normalizeListingHoa(listing?.hoaDues);
  const tax = [...input.taxYears].filter(row => row.completeAnnualBill && row.billed >= 0)
    .sort((a, b) => Number(b.year) - Number(a.year))[0];
  if (!["active", "pending"].includes(listing?.status) || !(listing.listPrice > 0)
    || !listing.sourceUrl || !(listing.squareFeet > 0) || !hoa || !tax || !rates?.current
    || input.comparableListings.length < 2) return null;
  const insuranceEstimate = Math.round(listing.squareFeet * 200 * 0.007);
  const assumptions = {
    purchasePrice: listing.listPrice, downPaymentPercent: 20, termYears: 30,
    annualInsuranceEstimate: insuranceEstimate, annualBilledTaxes: tax.billed, taxYear: tax.year,
    monthlyAssociationDues: hoa.monthly, rate: rates.current.rate, rateDate: rates.current.date,
    sources: {
      priceAndDues: listing.sourceUrl,
      financing: "Website conventional-loan preset: 20% down / 30 years; dated PMMS benchmark, not a borrower quote.",
      insurance: "Website preliminary estimate: supplied square footage × $200 × 0.007, rounded to annual dollars; not an insurance quote.",
    },
  };
  const inputs = {
    loanType: "conventional", purchasePriceInput: String(assumptions.purchasePrice),
    interestRateInput: String(assumptions.rate), presetDownPaymentPercent: 20, presetTermYears: 30,
    annualTaxesInput: String(tax.billed), annualInsuranceInput: String(insuranceEstimate),
    annualHoa: hoa.monthly * 12, selectedNoi: 0, noiIncludesPropertyExpenses: false,
    sbaBusinessPrice: "", sbaRealEstatePrice: "", sbaBusinessDownPercent: "",
    sbaBusinessTermYears: "", sbaBusinessInterestRate: "", sbaRealEstateDownPercent: "",
    sbaRealEstateTermYears: "", sbaRealEstateInterestRate: "",
  };
  const metrics = computeValuationMetrics(inputs);
  const prices = input.comparableListings.map(row => row.price);
  const minRent = Math.min(...prices), maxRent = Math.max(...prices);
  const priorRateMetrics = rates.nearPriorSale
    ? computeValuationMetrics({ ...inputs, interestRateInput: String(rates.nearPriorSale.rate) }) : null;
  return {
    label: "Illustrative primary-residence purchase / hypothetical rent-out planning scenario; not saved calculator inputs",
    assumptions,
    monthlyPrincipalAndInterest: metrics.monthlyPI,
    monthlyCarryingCost: metrics.monthlyHousingCost,
    carryingCostDefinition: "Principal + interest + billed property tax + modeled insurance + stated association dues.",
    observedComparableAskingRentRange: { min: minRent, max: maxRent, count: prices.length },
    grossRentCoverageRangePercent: {
      min: minRent / metrics.monthlyHousingCost * 100,
      max: maxRent / metrics.monthlyHousingCost * 100,
      calculation: "Comparable monthly asking rent ÷ modeled monthly carrying cost × 100.",
    },
    roundedDisplay: {
      monthlyCarryingCost: Math.round(metrics.monthlyHousingCost),
      grossCoveragePercentMin: Math.round(minRent / metrics.monthlyHousingCost * 100),
      grossCoveragePercentMax: Math.round(maxRent / metrics.monthlyHousingCost * 100),
      monthlyPIIncreaseAtCurrentBenchmark: priorRateMetrics ? Math.round(metrics.monthlyPI - priorRateMetrics.monthlyPI) : null,
      basis: "Nearest whole dollar / percentage point; exact figures remain above.",
    },
    rateOnlyComparison: priorRateMetrics ? {
      samePriceAndDownPayment: true, priorBenchmark: rates.nearPriorSale,
      monthlyPIAtPriorBenchmark: priorRateMetrics.monthlyPI,
      monthlyPIIncrease: metrics.monthlyPI - priorRateMetrics.monthlyPI,
    } : null,
    qualification: "Observed asking-rent range, not a subject rent guarantee. Gross coverage excludes vacancy, repairs, management and rental restrictions; it is not positive cash flow or lender approval. Owner-occupied financing is a purchase assumption, not a new rental-loan quote.",
  };
}
