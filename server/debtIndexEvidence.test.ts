import test from "node:test";
import assert from "node:assert/strict";
import { withRecorderReleaseEvidence } from "./debtIndexEvidence";
import { reconcile } from "./debtReconcile";
import type { ExtractedRecorderDoc } from "./recorderDocIngest";

const mortgage = (id: string) => ({
  doc_number: id, doc_type: "mortgage", lender: "Example Bank", borrower: "Example Owner",
  recording_date: "1992-12-30", original_amount: 303000, maturity_date: "1997-12-24",
  interest_rate: 4.75, pins: [], references_docs: [], extraction_confidence: "high",
} as unknown as ExtractedRecorderDoc);
const release = { ...mortgage("20000001"), doc_type: "release", recording_date: "1995-08-25",
  references_docs: ["10000001/2"] } as ExtractedRecorderDoc;
const docs = [mortgage("10000001"), mortgage("10000002"), mortgage("10000003"), release];
const index: any = { searchVerified: true, documents: [{ documentNumber: "20000001", category: "release",
  detailStatus: "complete", releasesDocNumbers: ["10000001", "10000002", "10000003"] }] };

test("official explicit release references resolve shorthand OCR without rewriting its cached extraction", () => {
  assert.equal(reconcile(docs).active.length, 3);
  const merged = withRecorderReleaseEvidence(docs, index);
  const result = reconcile(merged);
  assert.equal(result.active.length, 0);
  assert.equal(result.satisfied.length, 3);
  assert.ok(result.satisfied.every(doc => doc.satisfied_by === "20000001" && doc.satisfy_match === "doc-ref"));
  assert.deepEqual(release.references_docs, ["10000001/2"]);
  assert.equal(result.satisfied[0].effective_interest_rate, 4.75);
  assert.equal(result.satisfied[0].effective_maturity_date, "1997-12-24");
});

test("failed searches and unfinished detail reads cannot satisfy mortgages", () => {
  for (const input of [
    { ...index, searchFailed: true }, { ...index, searchVerified: false },
    { ...index, documents: [{ ...index.documents[0], detailStatus: "pending" }] },
    { ...index, documents: [{ ...index.documents[0], detailStatus: "unavailable" }] },
  ]) assert.equal(reconcile(withRecorderReleaseEvidence(docs, input)).active.length, 3);
});

test("wrong release identity, malformed references and non-release rows cannot clear debt", () => {
  for (const row of [
    { ...index.documents[0], documentNumber: "99999999" },
    { ...index.documents[0], category: "mortgage" },
    { ...index.documents[0], releasesDocNumbers: ["10000001/2", "bad"] },
  ]) assert.equal(reconcile(withRecorderReleaseEvidence(docs, { ...index, documents: [row] })).active.length, 3);
});
