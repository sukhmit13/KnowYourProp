import type { LienDocument } from "@shared/schema";
import { validateRecorderScrape } from "./recorderSearchValidation.mjs";

export type RecorderScrape = {
  documents: LienDocument[]; scrapedAt: string; ownerName: string | null;
  legalDescriptionPins: Array<{ pin: string; address: string }>;
  deedGrantor: string | null; deedGrantee: string | null;
};

export function normalizeRecorderCheckpoint(result: any): RecorderScrape {
  if (result?.error) throw new Error("Recorder lookup failed");
  validateRecorderScrape(result);
  const name = (value: unknown) => typeof value === "string" && value.trim().length > 1
    && !/^NAME,|PROPERTY INDEX NUMBER|ADDRESS IS ONLY FOR INFORMATIONAL/i.test(value.trim())
    ? value.trim().toUpperCase() : null;
  const seen = new Set<string>();
  const documents = result.documents.filter((doc: any) => {
    if (!doc.documentNumber || seen.has(doc.documentNumber)) return false;
    seen.add(doc.documentNumber); return true;
  }).map((doc: any): LienDocument => ({
    documentNumber: doc.documentNumber, documentType: doc.documentType || "",
    recordedDate: doc.recordedDate || "", grantor: doc.grantor || "", grantee: doc.grantee || "",
    amount: typeof doc.amount === "number" ? doc.amount : 0, category: doc.category || "other",
    ...(doc.viewLink ? { viewLink: doc.viewLink } : {}),
    ...(doc.maturityDate ? { maturityDate: doc.maturityDate } : {}),
    ...(Array.isArray(doc.releasesDocNumbers) ? { releasesDocNumbers: doc.releasesDocNumbers } : {}),
    ...(["pending", "complete", "unavailable"].includes(doc.detailStatus) ? { detailStatus: doc.detailStatus } : {}),
  }));
  if (result.documents.length && !documents.length) throw new Error("Recorder returned no recognized instruments");
  return { documents, scrapedAt: result.scrapedAt || new Date().toISOString(),
    ownerName: name(result.ownerName), deedGrantor: name(result.deedGrantor), deedGrantee: name(result.deedGrantee),
    legalDescriptionPins: Array.isArray(result.legalDescriptionPins) ? result.legalDescriptionPins : [] };
}

/** Accept complete JSON frames only; a truncated final frame cannot erase a
 * previously validated index. Also supports the previous single-JSON format.
 */
export function createRecorderProgressReader(onResult: (result: RecorderScrape) => void) {
  let buffer = "";
  const parse = (line: string) => {
    if (!line.trim()) return;
    try { onResult(normalizeRecorderCheckpoint(JSON.parse(line))); } catch { /* Retain the last verified frame. */ }
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      if (buffer.length > 2 * 1024 * 1024) throw new Error("Recorder output frame exceeds limit");
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        parse(buffer.slice(0, index)); buffer = buffer.slice(index + 1);
      }
    },
    end() { parse(buffer); buffer = ""; },
  };
}

/** A detail page still pending when its lookup has ended was not read. */
export const settleRecorderDocuments = (documents: LienDocument[]): LienDocument[] => documents.map(doc =>
  doc.detailStatus === "pending" ? { ...doc, detailStatus: "unavailable" } : doc);

export function settleRecorderCheckpoint(result: RecorderScrape): RecorderScrape {
  return { ...result, documents: settleRecorderDocuments(result.documents) };
}
