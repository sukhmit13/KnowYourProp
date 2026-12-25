import { genuineSales, isNewOrigination, parseFlexDate, type SaleRowLike } from "./lienDistress";
import { groundedJudgmentDetails, type JudgmentDetails } from "./judgmentDetails";

export interface RecorderFilingDetails extends JudgmentDetails {
  document_title: string | null;
}
const normalized = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
const docKey = (doc: any) => String(doc?.doc_number || doc?.documentNumber || "").replace(/[-\s]/g, "").replace(/^0+/, "");
const supported = (doc: any) => doc && !doc.index_only && ["high", "medium"].includes(doc.extraction_confidence);

export function groundedFilingDetails(value: any, text: string): RecorderFilingDetails {
  const title = value?.document_title;
  const details = groundedJudgmentDetails(value, text);
  if (details.basis && /^(?:claim for |notice of |certificate of )?(?:lien|levy|lis pendens)[.]?$/i.test(details.basis)) details.basis = null;
  return {
    ...details,
    document_title: typeof title === "string" && title.trim() && title.length <= 250
      && normalized(text).includes(normalized(title)) ? title.trim() : null,
  };
}

export function isClaimRecord(doc: any): boolean {
  if (["mortgage", "deed", "release", "satisfaction", "assignment", "modification", "subordination"].includes(doc?.doc_type)) return false;
  if (["mortgage", "release", "deed"].includes(doc?.category)) return false;
  if (/\brelease\b|\bsatisfaction\b|\bdismissal\b/i.test(doc?.documentType || "")) return false;
  return ["judgment_lien", "mechanics_lien", "tax_lien", "foreclosure", "lis_pendens", "notice_default"].includes(doc?.doc_type)
    || ["lien", "judgment", "federal_tax", "state_tax", "mechanic", "other_lien", "support", "foreclosure", "litigation"].includes(doc?.category)
    || /\blien\b|judg(?:e)?ment|foreclos|lis\s*pendens|levy|notice\s*of\s*default/i.test(doc?.documentType || "");
}

export function needsFilingDetails(doc: any, index?: any): boolean {
  return !doc?.index_only && (isClaimRecord(doc) || isClaimRecord(index))
    && !Object.prototype.hasOwnProperty.call(doc, "filing_details");
}

/** Titles describe instruments, not unpaid balances or final court outcomes. */
export function filingPresentation(index: any, doc?: any) {
  const details = supported(doc) ? doc.filing_details || doc.judgment_details : null;
  const evidenceTitle = supported(doc) ? doc.filing_details?.document_title || "" : "";
  const rawTitle = index?.documentType || "";
  const kindOf = (text: string): string | null => {
    if (/foreclos/i.test(text)) return /judg(?:e)?ment/i.test(text) ? "Foreclosure judgment" : "Foreclosure proceeding";
    if (/mechanic|contractor.*lien|construction.*lien/i.test(text)) return "Contractor / mechanic’s lien";
    if (/federal.*tax|tax.*federal/i.test(text)) return "Federal tax lien";
    if (/state.*tax|tax.*state/i.test(text)) return "State tax lien";
    if (/tax.*lien|lien.*tax/i.test(text)) return "Tax lien";
    if (/homeowner|condominium|\bhoa\b/i.test(text)) return "Association lien";
    if (/judg(?:e)?ment/i.test(text)) return "Judgment lien";
    if (/lis\s*pendens/i.test(text)) return "Lis pendens — litigation notice";
    if (/levy/i.test(text)) return "Levy filing";
    if (/notice.*default/i.test(text)) return "Notice of default";
    return null;
  };
  const canonical: Record<string, string> = {
    mechanics_lien: "Contractor / mechanic’s lien", tax_lien: "Tax lien",
    judgment_lien: "Judgment lien", foreclosure: "Foreclosure proceeding",
    lis_pendens: "Lis pendens — litigation notice", notice_default: "Notice of default",
    mechanic: "Contractor / mechanic’s lien", federal_tax: "Federal tax lien",
    state_tax: "State tax lien", judgment: "Judgment lien", litigation: "Litigation filing",
  };
  const sourceTitle = kindOf(evidenceTitle);
  const indexTitle = kindOf(rawTitle);
  const specificTax = sourceTitle === "Tax lien" || (!sourceTitle && supported(doc) && doc.doc_type === "tax_lien")
    ? /^(Federal|State) tax lien$/.test(indexTitle || "") ? indexTitle : null : null;
  const title = specificTax || sourceTitle || (supported(doc) && canonical[doc.doc_type])
    || kindOf(rawTitle) || canonical[index?.category] || "Recorded lien — type not identified";
  const isProceeding = /Foreclosure|Lis pendens|Litigation|Notice of default/.test(title);
  return {
    title, isProceeding,
    basis: details?.basis || "Underlying claim not specified in the available record",
    claimant: details?.creditor || "Not identified in the available document",
    debtor: details?.debtor || "Not identified in the available document",
    court: details?.court || "Not specified",
    caseNumber: details?.case_number || "Not specified",
    amount: supported(doc) && doc.filing_details && Number.isFinite(doc.amount) && doc.amount > 0 ? doc.amount as number : null,
    rawTitle: rawTitle || "Not specified",
    documentTitle: evidenceTitle || null,
  };
}

/** One property-scoped record per instrument, including proceedings; never
 * owner-name search hits. Explicit releases win over heuristic historical flags. */
export const isOpenClaim = (claim: any) => !claim.isReleased && !claim.isProbablyCleared;

/** A foreclosure filing this old with nothing after it is listed to verify, not reported as current. */
const FORECLOSURE_CURRENT_YEARS = 2;

/** The one reading of the filings that the report header, the section and the assistant all use. */
export function summarizeClaims(claims: any[], nowMs = Date.now()) {
  const oldest = new Date(nowMs);
  oldest.setUTCFullYear(oldest.getUTCFullYear() - FORECLOSURE_CURRENT_YEARS);
  const foreclosures: any[] = [], lawsuits: any[] = [], liens: any[] = [], verify: any[] = [];
  for (const claim of claims) {
    if (claim.isReleased) continue;
    const { title, isProceeding } = filingPresentation(claim, claim.extracted);
    if (!isOpenClaim(claim)) verify.push(claim);
    else if (!isProceeding) liens.push(claim);
    else if (!/Foreclosure|Notice of default/.test(title)) lawsuits.push(claim);
    else {
      const filed = parseFlexDate(claim.recordedDate || claim.recordingDate);
      // A filing with no readable date is never assumed to be old.
      (filed !== null && filed < oldest.getTime() ? verify : foreclosures).push(claim);
    }
  }
  return { foreclosures, lawsuits, liens, verify };
}

export const countOpenPropertyLiens = (index: any, snap: any, sales?: SaleRowLike[] | null): number =>
  summarizeClaims(mergePropertyClaims(index, snap, sales)).liens.length;

const nameWords = (name: string | null | undefined) => new Set((name || "").toUpperCase().split(/[^A-Z0-9]+/)
  .filter(word => word.length > 2 && !/^(LLC|INC|CORP|TRUST|TRUSTEE|THE|AND|COMPANY)$/.test(word)));

const DAY = 86_400_000;
/** Recording can trail a closing by weeks. */
const RECORDING_LAG = 60 * DAY;

/** The sequence of sales and loans says what happened to an older filing. A lender
 * needs its mortgage to come first, so a NEW loan after the filing (with a sale or a
 * refinance) is strong evidence it was settled. A sale with no mortgage found is not.
 * Modifications and assignments of an earlier loan prove nothing. */
function titleSequence(index: any, snap: any, sales?: SaleRowLike[] | null) {
  const loans = [
    ...[...(index?.documents || []), ...(index?.mortgages || [])].filter((doc: any) => doc.category === "mortgage" && isNewOrigination(doc))
      .map((doc: any) => ({ time: parseFlexDate(doc.recordedDate || doc.recordingDate), borrower: doc.grantor })),
    ...[...(snap?.active || []), ...(snap?.satisfied || []), ...(snap?.cleared_by_sale || [])]
      .map((loan: any) => ({ time: parseFlexDate(loan.recording_date), borrower: null })),
  ].filter((loan): loan is { time: number; borrower: any } => loan.time !== null).sort((a, b) => b.time - a.time);
  const closings = genuineSales(sales).map(sale => ({ ...sale, financed: loans.some(loan => {
    if (loan.time < sale.time - 7 * DAY || loan.time > sale.time + RECORDING_LAG) return false;
    const buyer = nameWords(sale.buyer), borrower = nameWords(loan.borrower);
    // A seller's late-recorded loan is not the buyer's financing.
    return !buyer.size || !borrower.size || Array.from(buyer).some(word => borrower.has(word));
  }) }));
  return { loans, closings };
}

export function mergePropertyClaims(index: any, snap: any, sales?: SaleRowLike[] | null): any[] {
  const { loans, closings } = titleSequence(index, snap, sales);
  const extracted = [...(snap?.claim_documents || []), ...(snap?.liens || []), ...(snap?.distress || [])];
  const byDoc = new Map(extracted.map((doc: any) => [docKey(doc), doc]));
  const rows = new Map<string, any>();
  for (const row of [...(index?.documents || []).filter(isClaimRecord),
    ...(index?.foreclosures || []), ...(index?.litigation || []), ...(index?.liens || [])]) {
    const key = docKey(row);
    if (key) rows.set(key, { ...rows.get(key), ...row });
  }
  for (const doc of extracted.filter(isClaimRecord)) {
    const key = docKey(doc);
    if (!key) continue;
    rows.set(key, { documentNumber: doc.doc_number, recordedDate: doc.recording_date, ...rows.get(key) });
  }
  return [...rows.values()].map(row => {
    const doc = byDoc.get(docKey(row));
    const release = (index?.documents || []).find((candidate: any) =>
      (candidate.category === "release" || /release|satisfaction/i.test(candidate.documentType || ""))
      && (candidate.releasesDocNumbers || []).some((ref: string) => docKey({ doc_number: ref }) === docKey(row)));
    const filed = parseFlexDate(row.recordedDate || row.recordingDate);
    const after = filed === null ? [] : closings.filter(sale => sale.time > filed);
    const { title, isProceeding } = filingPresentation(row, doc);
    // Tax liens stay attached to the property until released, whoever owns it.
    const taxLien = /tax/i.test(title);
    const financed = taxLien ? undefined : after.find(sale => sale.financed);
    // A loan recorded within weeks of the filing may have closed before it.
    const newLoan = taxLien || filed === null ? undefined : loans.find(loan => loan.time > filed + RECORDING_LAG);
    const sequence = financed ? `Likely cleared: sold with a mortgage in ${financed.year}. No release on record`
      : newLoan ? `Likely cleared: a new loan was recorded in ${new Date(newLoan.time).getUTCFullYear()}. No release on record`
      // Foreclosure cases usually end in a sale, financed or not.
      : isProceeding && after.length ? `Recorded before the ${after[0].year} sale. No dismissal on record` : null;
    // The debt summary marks any later sale as resolving a filing. Whether the sale
    // was financed decides that here, so its wording is not used.
    const evidence = /resolved by sale/i.test(doc?.enforceability || "") ? "" : doc?.enforceability || "";
    return {
      ...row, extracted: doc,
      isReleased: !!row.isReleased || !!release,
      isProbablyCleared: !!row.isProbablyCleared || doc?.state === "resolved"
        || /resolved|expired|satisfied/i.test(evidence) || !!sequence,
      resolutionNote: doc?.state === "resolved" ? "Reconciliation marked this proceeding historical — verify court disposition"
        : sequence ? sequence
        : evidence && evidence !== "live" ? evidence : row.resolutionNote
          || (after.length ? `Sold in ${after[0].year}${taxLien ? "" : " with no mortgage found"}. No release on record` : null),
    };
  });
}
