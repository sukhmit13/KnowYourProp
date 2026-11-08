import assert from "node:assert/strict";
import { test } from "node:test";
import { groundedJudgmentDetails, isJudgmentRecord, judgmentPresentation, needsJudgmentDetails } from "./judgmentDetails";

test("judgment details must be literal document evidence, not a guessed cause", () => {
  const details = groundedJudgmentDetails({
    basis: "unpaid rent", creditor: "Example Creditor",
    debtor: "Example Debtor", court: "Circuit Court",
    case_number: "2025-L-123",
  }, "Circuit Court\nExample Creditor against Example Debtor\nCase 2025-L-123\nMemorandum of Judgment");
  assert.equal(details.basis, null);
  assert.equal(details.creditor, "Example Creditor");
  assert.equal(details.debtor, "Example Debtor");
  assert.equal(details.case_number, "2025-L-123");
  assert.equal(groundedJudgmentDetails({ basis: "Memorandum of Judgment" }, "Memorandum of Judgment").basis, null);
  assert.equal(groundedJudgmentDetails({ basis: "unpaid rent" }, "Judgment for unpaid\nrent").basis, "unpaid rent");
});

test("legacy judgment extractions need a one-time reread, completed unknowns do not", () => {
  assert.equal(needsJudgmentDetails({ doc_type: "judgment_lien" }), true);
  assert.equal(needsJudgmentDetails({ doc_type: "judgment_lien", judgment_details: groundedJudgmentDetails(null, "") }), false);
  assert.equal(needsJudgmentDetails({ doc_type: "mortgage" }), false);
  assert.equal(needsJudgmentDetails({ doc_type: "judgment_lien", index_only: true }), false);
  assert.equal(isJudgmentRecord({ documentType: "Memorandum of Judgement" }), true);
});

test("low confidence, index amounts and unknown causes are not displayed as judgment facts", () => {
  assert.equal(judgmentPresentation(null).amount, null);
  assert.match(judgmentPresentation({ grantor: "Not necessarily a creditor" }).creditor, /Not identified/);
  const doc = { extraction_confidence: "high", amount: 50000,
    judgment_details: { basis: "breach of contract", creditor: "Creditor", debtor: "Debtor", court: "Court", case_number: "123" } };
  assert.equal(judgmentPresentation(doc).basis, "breach of contract");
  assert.equal(judgmentPresentation(doc).amount, 50000);
  assert.equal(judgmentPresentation({ ...doc, extraction_confidence: "low" }).amount, null);
  assert.match(judgmentPresentation({ ...doc, extraction_confidence: "low" }).basis, /Not specified/);
  assert.equal(judgmentPresentation({ ...doc, index_only: true }).amount, null);
});
