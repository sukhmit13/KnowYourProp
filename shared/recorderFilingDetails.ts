import { genuineSaleAnchor, parseFlexDate, type SaleRowLike } from "./lienDistress";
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

/** One count for the summary, the section header and the list below it. */
export function countOpenPropertyLiens(index: any, snap: any, sales?: SaleRowLike[] | null): number {
  return mergePropertyClaims(index, snap, sales)
    .filter(claim => isOpenClaim(claim) && !filingPresentation(claim, claim.extracted).isProceeding).length;
}

export function mergePropertyClaims(index: any, snap: any, sales?: SaleRowLike[] | null): any[] {
  const sale = genuineSaleAnchor(sales);
  const extracted = [...(snap?.claim_documents || []), ...(snap?.liens || []), ...(snap?.distress || [])];
  const byDoc = new Map(extracted.map((doc: any) => [docKey(doc), doc]));
  const rows = new Map<string, any>();
  for (const row of [...(index?.documents || []).filter(isClaimRecord),
    ...(index?.foreclosures || []), ...(index?.lisPendens || []), ...(index?.liens || [])]) {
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
    // Closings normally settle older filings, so these are listed to verify instead of as open.
    // Tax liens can outlive a sale and stay open.
    const filed = parseFlexDate(row.recordedDate || row.recordingDate);
    const beforeSale = !!sale && filed !== null && filed < sale.time
      && !/tax/i.test(filingPresentation(row, doc).title);
    return {
      ...row, extracted: doc,
      isReleased: !!row.isReleased || !!release,
      isProbablyCleared: !!row.isProbablyCleared || doc?.state === "resolved"
        || /resolved|expired|satisfied/i.test(doc?.enforceability || "") || beforeSale,
      resolutionNote: doc?.state === "resolved" ? "Reconciliation marked this proceeding historical — verify court disposition"
        : doc?.enforceability && doc.enforceability !== "live" ? doc.enforceability : row.resolutionNote
          || (beforeSale ? `Recorded before the ${sale!.year} sale — no release found, verify` : null),
    };
  });
}
