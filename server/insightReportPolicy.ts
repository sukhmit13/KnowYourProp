import type { InsightReportContent } from "./insightReportTemplate";
import { exemptionReceived, type ExemptionRecord } from "../shared/exemptions";

/** Evidence selection for the one-pager, separate from the calculator and UI. */
export function condoPurchasePolicy(run: any, parcel: any) {
  const listing = run.listingSnapshot;
  const condo = !!parcel?.matchedUnit
    || /\bcondo(?:minium)?\b/i.test(String(parcel?.propertyType ?? ""))
    || String(parcel?.characteristicsData?.propertyClass ?? "") === "299"
    || /\bcondo(?:minium)?\b/i.test([listing?.propertyType, listing?.remarksSummary, ...(listing?.keyFacts ?? [])].join(" "));
  const project = String(run.lastProjectType ?? "");
  const description = String(run.lastFreeformDescription ?? "");
  // A generic "Multi-Unit Residential" selection is not an expansion proposal.
  const developmentRequested = /\b(addition|expand|expansion|redevelop|new construction|build(?:ing)? an addition|combine units)\b/i.test(description)
    || /\b(new construction|redevelopment|addition)\b/i.test(project);
  return { condoUnitPurchase: condo, developmentRequested, excludeDevelopmentAnalysis: condo && !developmentRequested };
}

export function questionnaireEvidence(run: any) {
  return {
    role: run.lastRole ?? null, intent: run.lastTransactionType ?? null,
    selectedUse: run.lastProjectType ?? null, description: run.lastFreeformDescription ?? null,
    requestedProfessionals: run.lastReferralNeeds ?? [],
    savedQuestionnaire: run.reportContext?.funnelAnswers ?? null,
  };
}

export function taxExemptionEvidence(tax: any, exemptions?: ExemptionRecord[]) {
  const years = Array.isArray(tax?.taxYears) ? tax.taxYears : [];
  return {
    basis: "County billed dollars, not tax rates. Do not subtract exemptions again from a billed amount.",
    years: years.map((row: any) => {
      const receipt = exemptions?.find(record => Number(record.year) === Number(row.year));
      const homeowner = receipt
        ? exemptionReceived(receipt, "homeowner") ? "received"
          : receipt.receiptStatus?.homeowner === "not_received" ? "not_received" : "unknown"
        : "unknown";
      const first = typeof row.installment1 === "number" ? row.installment1 : null;
      const second = typeof row.installment2 === "number" ? row.installment2 : null;
      return {
        year: row.year, billed: row.billed ?? null, installment1: first, installment2: second,
        completeAnnualBill: first != null && second != null && typeof row.billed === "number"
          && Math.abs(first + second - row.billed) < 0.02,
        homeownerExemptionReceipt: homeowner,
        homeownerExemptionPublishedAmount: receipt?.homeowner ?? null,
        exemptionSource: receipt ? "Cook County Assessor exemption history, same tax year" : "same-year exemption receipt unavailable",
      };
    }),
    qualification: "Receipt in the seller's tax year does not establish the buyer's eligibility or future bill.",
  };
}

export function askingPriceComparison(snapshot: any, saleHistory: any[]) {
  if (!["active", "pending"].includes(snapshot?.status) || !(snapshot.listPrice > 0) || !snapshot.sourceUrl) return null;
  const sales = saleHistory.filter(sale => Number(sale.salePrice ?? sale.price ?? sale.amount) > 100)
    .sort((a, b) => Date.parse(b.saleDate ?? b.recordedDate ?? b.date) - Date.parse(a.saleDate ?? a.recordedDate ?? a.date));
  const sale = sales[0];
  if (!sale) return null;
  const priorPrice = Number(sale.salePrice ?? sale.price ?? sale.amount);
  return {
    askingPrice: snapshot.listPrice, askingSource: snapshot.sourceUrl, checkedAt: snapshot.checkedAt,
    priorRecordedPrice: priorPrice, priorRecordedDate: sale.saleDate ?? sale.recordedDate ?? sale.date,
    askingPremiumDollars: snapshot.listPrice - priorPrice,
    interpretationLimit: "An asking premium is not realized appreciation, renovation expenditure, or proof of value.",
  };
}

/** Reject known editorial failures rather than shipping another polished but irrelevant page. */
export function validateInsightEditorialPolicy(content: InsightReportContent, policy: {
  excludeDevelopmentAnalysis?: boolean;
  taxAttorneyNames?: string[];
  professionalNames?: string[];
  homeGrownMatched?: boolean;
  rentalBenchmarkComparisonAvailable?: boolean;
}) {
  const findings = content.findings.map(f => `${f.title} ${f.body}`).join("\n");
  const narrative = [content.our_take.headline, content.our_take.body, findings,
    ...content.steps.map(s => `${s.title} ${s.body}`)].join("\n");
  if (/\bclean[- ]title\b|\btitle (?:is |looks |appears )?clean\b|\bstraightforward closing\b/i.test(narrative)) {
    throw new Error("Editorial review: no clean-title or straightforward-closing conclusion from a Recorder search.");
  }
  if (policy.excludeDevelopmentAnalysis && /\bFAR\b|floor.area|expand(?:ing|s|able)?|expansion|buildable|undeveloped|flexible.{0,24}(?:RT-?4|district|zon(?:e|ing))|(?:RT-?4|zon(?:e|ing)).{0,24}flexib/i.test(narrative)) {
    throw new Error("Editorial review: ordinary condo-unit purchases must not contain FAR, expansion, undeveloped-land explanations, or zoning-flexibility cards/actions.");
  }
  if (policy.excludeDevelopmentAnalysis && content.findings.some(f => /\bRT-?4\b|zoning/i.test(f.title))) {
    throw new Error("Editorial review: do not spend a routine condo-purchase finding on its existing zoning category or a generic clean use path.");
  }
  if (!policy.rentalBenchmarkComparisonAvailable && /\bZIP(?:[- ]wide)?\b.{0,70}(?:rent|median|average)|(?:rent|median|average).{0,70}\bZIP(?:[- ]wide)?\b/i.test(narrative)) {
    throw new Error("Editorial review: ZIP rents require a supplied same-bedroom comparison to actual local comparables, not a standalone fallback.");
  }
  if (!content.metadata.title_status.flagged && content.findings.some(f => /\btitle\b|\bforeclosure\b|\bliens?\b/i.test(f.title))) {
    throw new Error("Editorial review: title is exception-only. No routine no-flags, clean-title, or missing-title-data finding when no supported current issue is flagged.");
  }
  const names = policy.taxAttorneyNames?.length ? policy.taxAttorneyNames : policy.professionalNames;
  if (names?.length && !names.some(name => findings.toLowerCase().includes(name.toLowerCase()))) {
    throw new Error(`Editorial review: include a recorded property professional by name: ${names.join("; ")}. Attribute their historical role, not an endorsement.`);
  }
  if (policy.homeGrownMatched && !content.findings.some(f => /\bHomeGrown\b/i.test(`${f.title} ${f.body}`))) {
    throw new Error("Editorial review: a supported HomeGrown area match needs its own purchase-assistance finding, with eligibility distinguished from geography.");
  }
}
