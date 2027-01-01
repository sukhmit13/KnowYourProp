import type { LienDocument } from "./schema";

/** Recordings that change how the land may be used: easements, covenants, restrictions, shared walls and encroachments. */
const LAND_RECORD = /\beas(e)?ments?\b|\besmts?\b|\bcovenants?\b|\brestrictions?\b|\brestrictive\b|\bparty\s*wall\b|\bencroach/i;
/** A deed or mortgage that mentions one is still a deed or mortgage. */
const DEED_OR_LOAN = /\bdeeds?\b|\bmortgage|\bmtg\b|\blien\b/i;

export const isLandRecord = (documentType?: string | null) =>
  LAND_RECORD.test(documentType || "") && !DEED_OR_LOAN.test(documentType || "");

/** "Grant of Easement" is not a deed, and "Release of Easement" does not release a loan. */
export const withLandRecordsSorted = (documents: LienDocument[]): LienDocument[] =>
  documents.map((doc) => isLandRecord(doc.documentType) && doc.category !== "other" ? { ...doc, category: "other" as const } : doc);

export interface RecordedLimit { documentNumber: string; type: string; recordedDate: string; ended: boolean }

const time = (date: string) => Date.parse(date) || 0;
const title = (text: string) => text.trim().toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Of|And|For|To|The)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());

/** Newest first. Names of the people on the document are left out. */
export const recordedLimits = (documents?: Pick<LienDocument, "documentNumber" | "documentType" | "recordedDate">[] | null): RecordedLimit[] =>
  (documents ?? []).filter((doc) => isLandRecord(doc.documentType)).map((doc) => ({
    documentNumber: doc.documentNumber, type: title(doc.documentType), recordedDate: doc.recordedDate,
    ended: /release|terminat|vacat|abrogat/i.test(doc.documentType),
  })).sort((a, b) => time(b.recordedDate) - time(a.recordedDate));
