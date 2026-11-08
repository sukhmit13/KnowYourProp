/** Only document-stated facts, never conclusions inferred from an index label. */
export interface JudgmentDetails {
  basis: string | null;
  creditor: string | null;
  debtor: string | null;
  court: string | null;
  case_number: string | null;
}

export const isJudgmentRecord = (doc: any): boolean =>
  doc?.doc_type === "judgment_lien" || doc?.category === "judgment"
  || /\bjudg(?:e)?ment\b/i.test(doc?.documentType || "");

const fields = ["basis", "creditor", "debtor", "court", "case_number"] as const;
const normalized = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

/** Require literal supporting text for each detail; a plausible model guess is
 * not evidence of what a judgment concerns. Null also records a completed read. */
export function groundedJudgmentDetails(value: unknown, text: string): JudgmentDetails {
  const source = normalized(text);
  const details = {} as JudgmentDetails;
  for (const field of fields) {
    const candidate = (value as any)?.[field];
    details[field] = typeof candidate === "string" && candidate.trim()
      && candidate.length <= 500 && source.includes(normalized(candidate))
      && !(field === "basis" && /^(?:memorandum of |notice of |lien for )?judg(?:e)?ment(?: lien)?[.]?$/i.test(candidate.trim()))
      ? candidate.trim() : null;
  }
  return details;
}

export function needsJudgmentDetails(doc: any): boolean {
  return isJudgmentRecord(doc) && !doc.index_only
    && !Object.prototype.hasOwnProperty.call(doc, "judgment_details");
}

export function judgmentPresentation(doc: any) {
  const supported = doc && !doc.index_only
    && Object.prototype.hasOwnProperty.call(doc, "judgment_details")
    && ["high", "medium"].includes(doc.extraction_confidence);
  const details: JudgmentDetails | null = supported ? doc.judgment_details : null;
  return {
    basis: details?.basis || "Not specified in the available recorded document",
    creditor: details?.creditor || "Not identified in the available document",
    debtor: details?.debtor || "Not identified in the available document",
    court: details?.court || "Not specified",
    caseNumber: details?.case_number || "Not specified",
    amount: supported && typeof doc.amount === "number" && Number.isFinite(doc.amount)
      && doc.amount > 0 ? doc.amount : null,
  };
}
