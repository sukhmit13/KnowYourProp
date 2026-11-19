import assert from "node:assert/strict";
import test from "node:test";
import { askingPriceComparison, condoPurchasePolicy, questionnaireEvidence, taxExemptionEvidence, validateInsightEditorialPolicy } from "./insightReportPolicy";
import { compareRentalBenchmarks, normalizeLocalRentals, selectLocalRentalComps } from "./rentalComparables";
import { renderInsightReport, type InsightReportContent } from "./insightReportTemplate";

const draft = (text = "A supported purchase finding"): InsightReportContent => ({
  property_line: "Unit 2 condo", our_take: { headline: "Purchase economics matter", body: "Supported interpretation." },
  metadata: {
    last_sold: { value: "$447,000" }, zoning: { value: "RT-4" },
    property_taxes: { value: "$8,725.73" }, title_status: { value: "Not confirmed", flagged: false },
    landmark: { value: "Not designated" },
  },
  findings: [{ status: "yellow", title: text, body: "Evidence and a buyer consequence." }],
  steps: [{ title: "Consider the purchase", body: "Use the supported assumptions." }], sources: "County records.",
});

test("ordinary condo purchase excludes development despite generic multifamily selection", () => {
  const policy = condoPurchasePolicy({ lastProjectType: "Multi-Unit Residential" }, { matchedUnit: "2" });
  assert.equal(policy.excludeDevelopmentAnalysis, true);
  assert.equal(condoPurchasePolicy({ address: "Unit 2" }, {}).condoUnitPurchase, false);
  assert.equal(condoPurchasePolicy({ lastFreeformDescription: "I want an addition" }, { matchedUnit: "2" }).excludeDevelopmentAnalysis, false);
});

test("questionnaire retains requested specialists rather than only project type", () => {
  const answers = questionnaireEvidence({ lastReferralNeeds: ["residential_lender", "tax_attorney"], lastRole: "owner_primary" });
  assert.deepEqual(answers.requestedProfessionals, ["residential_lender", "tax_attorney"]);
  assert.equal(answers.role, "owner_primary");
});

test("same-year exemption receipt is separate from amount and future eligibility", () => {
  const evidence = taxExemptionEvidence({ taxYears: [
    { year: 2025, billed: 8725.73, installment1: 4643.94, installment2: 4081.79 },
    { year: 2024, billed: 8443.55 },
  ] }, [{ year: "2025", homeowner: null, receiptStatus: { homeowner: "received" } } as any]);
  assert.equal(evidence.years[0].homeownerExemptionReceipt, "received");
  assert.equal(evidence.years[0].homeownerExemptionPublishedAmount, null);
  assert.equal(evidence.years[0].completeAnnualBill, true);
  assert.equal(evidence.years[1].homeownerExemptionReceipt, "unknown");
  assert.equal(evidence.years[1].completeAnnualBill, false);
  assert.match(evidence.basis, /not tax rates/);
});

test("asking premium uses a current source and the actual recorded sale", () => {
  const sale = [{ salePrice: 447000, saleDate: "2021-07-07" }];
  const snapshot = { status: "active", listPrice: 522000, sourceUrl: "https://example.com/subject", checkedAt: "2026-11-18" };
  assert.equal(askingPriceComparison(snapshot, sale)?.askingPremiumDollars, 75000);
  assert.equal(askingPriceComparison({ ...snapshot, status: "off_market" }, sale), null);
  assert.equal(askingPriceComparison({ ...snapshot, sourceUrl: null }, sale), null);
});

test("editorial review rejects the actual failed condo draft themes", () => {
  for (const text of ["A clean-title condo buy", "Recorder data shows a clean title",
    "Flexible RT4 zoning", "FAR capacity is unclear", "This is not undeveloped land",
    "Get the building's FAR", "ZIP 60622 median rent is $2,745"]) {
    assert.throws(() => validateInsightEditorialPolicy(draft(text), { excludeDevelopmentAnalysis: true }), /Editorial review/);
  }
});

test("recorded tax attorneys cannot be replaced with a generic hire-an-attorney action", () => {
  assert.throws(() => validateInsightEditorialPolicy(draft(), { taxAttorneyNames: ["Recorded Attorney"] }), /include a recorded/);
  assert.doesNotThrow(() => validateInsightEditorialPolicy(draft("Recorded Attorney filed the unit's appeal"), { taxAttorneyNames: ["Recorded Attorney"] }));
});

test("HomeGrown requires a finding, not only a next-step mention", () => {
  const content = draft();
  content.steps[0].title = "Check HomeGrown";
  assert.throws(() => validateInsightEditorialPolicy(content, { homeGrownMatched: true }), /own purchase-assistance finding/);
  assert.doesNotThrow(() => validateInsightEditorialPolicy(draft("HomeGrown may offset the cash needed"), { homeGrownMatched: true }));
});

const rental = (overrides: any = {}) => ({
  formattedAddress: "1 Example St Unit 2", latitude: 41.9, longitude: -87.67, price: 3000,
  bedrooms: 2, bathrooms: 2, squareFootage: 1300, propertyType: "Condo", ...overrides,
});
test("rental radius is a strict 0.75-mile maximum, even when requested wider", () => {
  const rows = normalizeLocalRentals([rental(), rental({ formattedAddress: "Far listing", latitude: 41.93 }),
    rental({ formattedAddress: "No coordinates", latitude: null })], 41.9, -87.67, 3);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].distanceMiles, 0);
});

test("local comps preserve subject type, beds, size and bathroom screening", () => {
  const rows = normalizeLocalRentals([rental(), rental({ formattedAddress: "House", propertyType: "Single Family" }),
    rental({ formattedAddress: "Small unit", squareFootage: 600 }),
    rental({ formattedAddress: "One bath", bathrooms: 1 }),
    rental({ formattedAddress: "Half-bath mismatch", bathrooms: 1.5 }),
    rental({ formattedAddress: "Extra half-bath", bathrooms: 2.5 })], 41.9, -87.67);
  const comps = selectLocalRentalComps(rows, { bedrooms: 2, bathrooms: 2, squareFeet: 1300, propertyType: "Condo" });
  assert.equal(comps.listings.length, 1);
  assert.equal(selectLocalRentalComps(rows, { bedrooms: 2 }).listings.length, 0);
});

test("ZIP cross-check compares same-bedroom means and reports above, below or in line", () => {
  const rows = [{ price: 3400 }, { price: 3800 }, { price: 4300 }, { price: 4500 }] as any[];
  const market = (avgRent: number) => ({ zipCode: "60622", byBedroom: [
    { bedrooms: 1, avgRent: 1000 }, { bedrooms: 2, avgRent, totalListings: 140 },
  ] });
  const above = compareRentalBenchmarks(rows, 2, market(3000))!;
  assert.equal(above.localAverage, 4000);
  assert.equal(above.direction, "above");
  assert.equal(above.localCount, 4);
  assert.equal(above.limitedLocalSample, true);
  assert.equal(compareRentalBenchmarks(rows, 2, market(3900))?.direction, "in_line");
  assert.equal(compareRentalBenchmarks(rows, 2, market(5000))?.direction, "below");
  assert.equal(compareRentalBenchmarks(rows, 3, market(3900)), null);
  assert.equal(compareRentalBenchmarks([], 2, market(3900)), null);
  assert.doesNotThrow(() => validateInsightEditorialPolicy(draft("Four local condos average above the ZIP two-bedroom average"),
    { rentalBenchmarkComparisonAvailable: true }));
});

test("title appears only for a supported current flag", () => {
  const content = draft();
  const ordinary = renderInsightReport("Example condo", "November 19, 2026", content);
  assert.doesNotMatch(ordinary, /TITLE FLAG|TITLE STATUS|Not confirmed/);
  assert.match(ordinary, /repeat\(4,1fr\)/);
  assert.throws(() => validateInsightEditorialPolicy(draft("No current title flags"), {}), /exception-only/);
  content.metadata.title_status = { value: "Unresolved tax lien", flagged: true };
  const flagged = renderInsightReport("Example condo", "November 19, 2026", content);
  assert.match(flagged, /TITLE FLAG/);
  assert.match(flagged, /Unresolved tax lien/);
});
