import { genuineSales, isNewOrigination, parseFlexDate, type SaleRowLike } from "./lienDistress";
import { lienPastTimeLimit } from "./lienAge";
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

/** Banks are often a "National Association"; an owners' association is something else. */
const ownersAssociation = (name: string | null | undefined) =>
  /\b(?:association|assn|assoc|condominiums?|homeowners?)\b/i.test((name || "").replace(/\b(?:national|savings|loan|banking|trust)\s+(?:association|assn|assoc)\b/gi, ""));
const cityOfChicago = (name: string | null | undefined) => /\bcity of chicago\b/i.test(name || "");

type LawsuitCause = "contractor’s lien" | "mortgage foreclosure" | "association dues" | "building violation" | "foreclosure" | "other lawsuit" | "cause not stated";
/** What the lawsuit is about, from the words of the document only. */
function lawsuitCause(details: any): LawsuitCause {
  const text = `${details?.document_title || ""} ${details?.basis || ""}`;
  if (/mechanic|contractor|labor (?:and|&|or) materials?/i.test(text)) return "contractor’s lien";
  if (/foreclos/i.test(text) && /mortgage|trust deed|deed of trust/i.test(text)) return "mortgage foreclosure";
  if (/common expenses|(?:unpaid|delinquent|association|condominium) assessments?|association (?:lien|dues)/i.test(text)
    || (/foreclos|assessment/i.test(text) && ownersAssociation(details?.creditor))) return "association dues";
  if (/building code|municipal code|code violations?|building violations?|violations? of|unsafe|demoli/i.test(text)) return "building violation";
  if (/foreclos/i.test(text)) return "foreclosure";
  return details?.basis ? "other lawsuit" : "cause not stated";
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
  const instrument = specificTax || sourceTitle || (supported(doc) && canonical[doc.doc_type])
    || kindOf(rawTitle) || canonical[index?.category] || "Recorded lien — type not identified";
  const isProceeding = /Foreclosure|Lis pendens|Litigation|Notice of default/.test(instrument);
  const cause = isProceeding && supported(doc) && doc.filing_details ? lawsuitCause(doc.filing_details) : null;
  const named = !!cause && !/foreclosure|cause not stated/.test(cause);
  const title = !cause || /Notice of default/.test(instrument) ? instrument
    : /Foreclosure/.test(instrument) ? named && cause !== "other lawsuit" ? `${instrument}: ${cause}` : instrument
    : `Lis pendens: ${cause}`;
  return {
    title, isProceeding, cause,
    isForeclosure: /Foreclosure|Notice of default/.test(instrument) || cause === "mortgage foreclosure" || cause === "foreclosure",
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

/** The one reading of the filings that the report header, the section and the assistant all use. */
export function summarizeClaims(claims: any[]) {
  const foreclosures: any[] = [], lawsuits: any[] = [], liens: any[] = [], verify: any[] = [];
  for (const claim of claims) {
    if (claim.isReleased) continue;
    const { isProceeding, isForeclosure } = filingPresentation(claim, claim.extracted);
    (!isOpenClaim(claim) ? verify : isForeclosure ? foreclosures : isProceeding ? lawsuits : liens).push(claim);
  }
  return { foreclosures, lawsuits, liens, verify };
}

export const countOpenPropertyLiens = (index: any, snap: any, sales?: SaleRowLike[] | null): number =>
  summarizeClaims(mergePropertyClaims(index, snap, sales)).liens.length;

const nameWords = (name: string | null | undefined) => new Set((name || "").toUpperCase().split(/[^A-Z0-9]+/)
  .filter(word => word.length > 2 && !/^(LLC|INC|CORP|TRUST|TRUSTEE|THE|AND|COMPANY)$/.test(word)));

const DAY = 86_400_000;
/** Recording can trail a closing by weeks, so a loan this soon after a filing may have closed before it. */
const RECORDING_LAG = 60 * DAY;

/** The sequence of sales and loans says what happened to an older filing. A lender
 * needs its mortgage to come first, so a NEW loan after the filing (with a sale or a
 * refinance) is strong evidence it was settled. A sale with no mortgage found is not.
 * Modifications and assignments of an earlier loan prove nothing. */
function titleSequence(index: any, snap: any, sales?: SaleRowLike[] | null) {
  const loans = [
    ...[...(index?.documents || []), ...(index?.mortgages || [])].filter((doc: any) => doc.category === "mortgage" && isNewOrigination(doc))
      .map((doc: any) => ({ time: parseFlexDate(doc.recordedDate || doc.recordingDate), borrower: doc.grantor, doc: doc.documentNumber })),
    ...[...(snap?.active || []), ...(snap?.satisfied || []), ...(snap?.cleared_by_sale || [])]
      .map((loan: any) => ({ time: parseFlexDate(loan.recording_date), borrower: null, doc: loan.doc_number })),
  ].filter((loan): loan is { time: number; borrower: any; doc: any } => loan.time !== null).sort((a, b) => b.time - a.time);
  const closings = genuineSales(sales).map(sale => ({ ...sale, financed: loans.find(loan => {
    if (loan.time < sale.time - 7 * DAY || loan.time > sale.time + RECORDING_LAG) return false;
    const buyer = nameWords(sale.buyer), borrower = nameWords(loan.borrower);
    // A seller's late-recorded loan is not the buyer's financing.
    return !buyer.size || !borrower.size || Array.from(buyer).some(word => borrower.has(word));
  }) }));
  return { loans, closings };
}

/** Each genuine sale, newest first, with the mortgage recorded alongside it if there is one. */
export const saleFinancing = (index: any, snap: any, sales?: SaleRowLike[] | null) => titleSequence(index, snap, sales).closings;

/** Deeds that finish a foreclosure by order of the court. Land-trust "trustee's deeds" and deeds in lieu are not. */
function courtSaleDeeds(index: any): { time: number; doc: any }[] {
  return [...(index?.documents || []), ...(index?.deeds || [])]
    .filter((doc: any) => doc.category === "deed" && !/in lieu/i.test(doc.documentType || "")
      && (/judicial|sheriff|foreclos/i.test(doc.documentType || "") || /judicial sales|sheriff/i.test(doc.grantor || "")))
    .map((doc: any) => ({ time: parseFlexDate(doc.recordedDate || doc.recordingDate), doc: doc.documentNumber }))
    .filter((deed, i, all): deed is { time: number; doc: any } => deed.time !== null && all.findIndex(other => other.time === deed.time) === i)
    .sort((a, b) => a.time - b.time);
}

/** Whether a filing on a condo parcel is against this unit or the whole building. */
function condoScope(row: any, doc: any): "unit" | "building" | "unclear" {
  const { isProceeding, isForeclosure, cause, title } = filingPresentation(row, doc);
  const details = supported(doc) ? doc.filing_details || doc.judgment_details : null;
  const pins = new Set((supported(doc) ? doc.pins || [] : []).map((pin: string) => pin.replace(/\D/g, "")).filter((pin: string) => pin.length === 14));
  // Two PINs can be one home and its parking space.
  if (pins.size > 2 || ownersAssociation(details?.debtor) || (isProceeding && cityOfChicago(details?.creditor))) return "building";
  if (isForeclosure || cause === "association dues" || /tax|judgment|association/i.test(title)) return "unit";
  return details?.debtor && pins.size ? "unit" : "unclear";
}

/**
 * Every filing against the property, with what has resolved it. Only something recorded after the
 * filing can: a release or dismissal naming it, a court-ordered foreclosure sale, or a new mortgage.
 * Age alone never does. A sale without a mortgage, a quitclaim or a loan modification does not either.
 */
export function mergePropertyClaims(index: any, snap: any, sales?: SaleRowLike[] | null, { isCondo = false, nowMs = Date.now() } = {}): any[] {
  const { loans, closings } = titleSequence(index, snap, sales);
  const courtSales = courtSaleDeeds(index);
  const extracted = [...(snap?.claim_documents || []), ...(snap?.liens || []), ...(snap?.distress || [])];
  // Later lists repeat a document with more known about it.
  const byDoc = new Map<string, any>();
  for (const doc of extracted) byDoc.set(docKey(doc), { ...byDoc.get(docKey(doc)), ...doc });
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
  const filedOn = (row: any) => parseFlexDate(row.recordedDate || row.recordingDate);
  const releaseOf = (row: any) => (index?.documents || []).find((candidate: any) =>
    (candidate.category === "release" || /release|satisfaction|dismiss/i.test(candidate.documentType || ""))
    && (candidate.releasesDocNumbers || []).some((ref: string) => docKey({ doc_number: ref }) === docKey(row)));
  const isReleased = (row: any) => !!row.isReleased || !!byDoc.get(docKey(row))?.released_by || !!releaseOf(row);
  const year = (time: number) => new Date(time).getUTCFullYear();
  /** Names the record behind a status, so it can be looked up. */
  const cite = (record: { time: number; doc: any }) =>
    ` (${record.doc ? `document #${record.doc}, ` : ""}recorded ${new Date(record.time).toLocaleDateString("en-US", { timeZone: "UTC" })})`;

  // A court sale ends the foreclosure it came from: the newest one still open when its deed was recorded.
  const endedBy = new Map<string, { time: number; doc: any }>();
  const openForeclosures = Array.from(rows.values())
    .filter(row => filedOn(row) !== null && !isReleased(row) && filingPresentation(row, byDoc.get(docKey(row))).isForeclosure)
    .sort((a, b) => filedOn(b)! - filedOn(a)!);
  for (const deed of courtSales) {
    const ended = openForeclosures.find(row => filedOn(row)! < deed.time && !endedBy.has(docKey(row)));
    if (!ended) continue;
    const caseOf = (row: any) => (byDoc.get(docKey(row))?.filing_details?.case_number || "").replace(/\W/g, "").toUpperCase();
    // The same case is often recorded more than once.
    for (const row of openForeclosures) {
      if (row === ended || (caseOf(ended) && caseOf(row) === caseOf(ended) && filedOn(row)! < deed.time)) endedBy.set(docKey(row), deed);
    }
  }

  return Array.from(rows.values()).map(row => {
    const doc = byDoc.get(docKey(row));
    const { title, isProceeding } = filingPresentation(row, doc);
    const filed = filedOn(row);
    const scope = isCondo ? condoScope(row, doc) : null;
    const base = { ...row, extracted: doc, scope, isReleased: isReleased(row), isProbablyCleared: false, resolutionNote: null as string | null };
    if (base.isReleased) return { ...base, status: "released" };
    const settle = (status: "ended" | "likely_cleared" | "verify", resolutionNote: string) => ({ ...base, status, isProbablyCleared: true, resolutionNote });

    const courtSale = endedBy.get(docKey(row));
    if (courtSale !== undefined) return settle("ended", `Ended by a court-ordered foreclosure sale. The deed was recorded in ${year(courtSale.time)}${cite(courtSale)}`);

    const after = filed === null ? [] : closings.filter(sale => sale.time > filed);
    const financed = after.find(sale => sale.financed);
    const newLoan = filed === null ? undefined : loans.find(loan => loan.time > filed + RECORDING_LAG);
    const event = financed ? `Sold with a mortgage in ${financed.year}${cite(financed.financed!)}` : newLoan ? `A new mortgage was recorded in ${year(newLoan.time)}${cite(newLoan)}` : null;
    // A unit's sale or loan says nothing about a filing against the whole building.
    if (event && scope === "unclear") return settle("verify", `${event}, but the record does not show whether this was filed against the unit or the building. No release on record`);
    if (event && scope !== "building") return settle("likely_cleared", `Likely cleared: ${event.charAt(0).toLowerCase()}${event.slice(1)}. No release on record${
      // The IRS and the state can let a new lender go first and leave the lien in place.
      !financed && /tax/i.test(title) ? ". The lender may instead have been placed ahead of this lien" : ""}`);

    const pastLimit = isProceeding ? null : lienPastTimeLimit(title, row.recordedDate || row.recordingDate, nowMs)
      ?? lienPastTimeLimit(row.documentType, row.recordedDate || row.recordingDate, nowMs);
    if (pastLimit) return settle("verify", pastLimit);
    return { ...base, status: "open", resolutionNote:
      scope === "building" ? "Filed against the building. A sale or loan on this unit does not clear it. No release on record"
        : after.length ? `Sold in ${after[0].year} with no mortgage found. No release on record` : null };
  });
}

const CASH_WAIT = 90 * DAY;
/**
 * The newest sale when no mortgage of any borrower was recorded around it, so it was likely paid in cash. Only for a
 * finished county search, and only once a loan would have had time to be recorded. Private loans may never be recorded.
 */
export function likelyCashSale(index: any, snap: any, sales?: SaleRowLike[] | null, now = Date.now()): { time: number; year: number } | null {
  const { loans, closings } = titleSequence(index, snap, sales), sale = closings[0];
  if (!sale || sale.financed || now - sale.time < CASH_WAIT) return null;
  return loans.some(loan => loan.time >= sale.time - 30 * DAY && loan.time <= sale.time + CASH_WAIT) ? null : { time: sale.time, year: sale.year };
}
