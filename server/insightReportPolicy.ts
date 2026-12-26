import { validateInsightReportContent, type InsightReportContent } from "./insightReportTemplate";
import { exemptionAmount, exemptionReceived, type ExemptionRecord } from "../shared/exemptions";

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
    role: run.lastRole ?? null, intent: run.lastTransactionType ?? null, entityType: run.lastEntityType ?? null,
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
        homeownerExemptionPublishedAmount: receipt ? exemptionAmount(receipt, "homeowner") : null,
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
}, opts: { requiredOnly?: boolean } = {}) {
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
  if (!policy.rentalBenchmarkComparisonAvailable && /\bZIP(?:[- ]wide)?\b.{0,70}\b(?:rents?|rentals?)\b|\b(?:rents?|rentals?)\b.{0,70}\bZIP(?:[- ]wide)?\b/i.test(narrative)) {
    throw new Error("Editorial review: ZIP rents require a supplied same-bedroom comparison to actual local comparables, not a standalone fallback.");
  }
  if (!content.metadata.title_status.flagged && content.findings.some(f => /\btitle\b|\bforeclosure\b|\bliens?\b/i.test(f.title))) {
    throw new Error("Editorial review: title is exception-only. No routine no-flags, clean-title, or missing-title-data finding when no supported current issue is flagged.");
  }
  // Preferences: asked for, but never a reason to withhold an otherwise sound report.
  if (opts.requiredOnly) return;
  const names = policy.taxAttorneyNames?.length ? policy.taxAttorneyNames : policy.professionalNames;
  // "Jennifer L. Kanik" is the recorded "JENNIFER L KANIK".
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ");
  if (names?.length && !names.some(name => plain(findings).includes(plain(name)))) {
    throw new Error(`Editorial review: include a recorded property professional by name: ${names.join("; ")}. Attribute their historical role, not an endorsement.`);
  }
  if (policy.homeGrownMatched && !content.findings.some(f => /\bHomeGrown\b/i.test(`${f.title} ${f.body}`))) {
    throw new Error("Editorial review: a supported HomeGrown area match needs its own purchase-assistance finding, with eligibility distinguished from geography.");
  }
}

/** Returns a publishable version of a draft by removing only the offending
 * cards, or null when the problem is elsewhere or too little would remain. */
export function salvageInsightDraft(raw: string, policy: Parameters<typeof validateInsightEditorialPolicy>[1]): InsightReportContent | null {
  try {
    const content = validateInsightReportContent(JSON.parse(raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "").trim()));
    const passes = (candidate: InsightReportContent) => {
      try { validateInsightEditorialPolicy(candidate, policy, { requiredOnly: true }); return true; } catch { return false; }
    };
    let findings = content.findings;
    for (const finding of content.findings) {
      // A card is at fault if the draft fails with that card alone.
      if (!passes({ ...content, findings: [finding] })) findings = findings.filter(f => f !== finding);
    }
    const salvaged = { ...content, findings };
    return findings.length >= 4 && passes(salvaged) ? salvaged : null;
  } catch {
    return null;
  }
}

/** The editorial checks, stated up front so the first draft can satisfy them. */
export function insightRequirements(policy: Parameters<typeof validateInsightEditorialPolicy>[1]): string {
  const names = policy.taxAttorneyNames?.length ? policy.taxAttorneyNames : policy.professionalNames;
  const rules = [
    'Never say title is clean or closing is straightforward.',
    'Unless metadata.title_status.flagged is true, no finding title may mention title, foreclosure or liens.',
    !policy.rentalBenchmarkComparisonAvailable && 'Do not mention ZIP-code rents.',
    policy.excludeDevelopmentAnalysis && 'This is a condo unit purchase: no zoning, FAR, expansion or buildable-area content.',
    !!names?.length && `One finding must name a recorded property professional exactly as written here, with their historical role: ${names.join("; ")}.`,
    policy.homeGrownMatched && 'One finding must cover HomeGrown purchase assistance and use the word HomeGrown.',
  ].filter(Boolean);
  return `\n\nREQUIRED CHECKS (a draft that breaks one is rejected):\n- ${rules.join("\n- ")}`;
}
