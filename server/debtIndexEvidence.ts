import type { LienDocument } from "@shared/schema";
import type { ExtractedRecorderDoc } from "./recorderDocIngest";

const documentKey = (value: string) => value.replace(/[-\s]/g, "");

/** Official, explicit "Prior Documents" links supplement OCR, never amount/name
 * guesses. Work on copies: immutable PDF extractions retain their provenance.
 */
export function withRecorderReleaseEvidence(
  docs: ExtractedRecorderDoc[],
  index: { documents: LienDocument[]; searchVerified?: boolean; searchFailed?: boolean },
): ExtractedRecorderDoc[] {
  if (!index.searchVerified || index.searchFailed) return docs;
  const releases = new Map<string, string[]>();
  for (const row of index.documents) {
    if (row.category !== "release" || (row.detailStatus && row.detailStatus !== "complete")) continue;
    const refs = (row.releasesDocNumbers || []).map(documentKey).filter(ref => /^\d{7,12}$/.test(ref));
    if (refs.length) releases.set(documentKey(row.documentNumber), refs);
  }
  return docs.map(doc => {
    if (doc.doc_type !== "release" && doc.doc_type !== "satisfaction") return doc;
    const refs = releases.get(documentKey(doc.doc_number));
    return refs ? { ...doc, references_docs: Array.from(new Set([...(doc.references_docs || []), ...refs])) } : doc;
  });
}
