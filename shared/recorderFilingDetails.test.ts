import assert from "node:assert/strict";
import { test } from "node:test";
import { filingPresentation, groundedFilingDetails, isClaimRecord, mergePropertyClaims, needsFilingDetails, summarizeClaims } from "./recorderFilingDetails";

const mechanic = {
  doc_number: "12345678", doc_type: "mechanics_lien", extraction_confidence: "high",
  amount: 12023.43, recording_date: "2026-03-09",
  filing_details: { document_title: "Claim for Mechanics Lien", basis: "labor and materials",
    creditor: "Example Construction", debtor: "Example Owner", court: null, case_number: null },
};
test("generic index LIEN gets the document-supported contractor classification and parties", () => {
  const facts = filingPresentation({ documentType: "LIEN" }, mechanic);
  assert.equal(facts.title, "Contractor / mechanic’s lien");
  assert.equal(facts.claimant, "Example Construction");
  assert.equal(facts.basis, "labor and materials");
  assert.equal(facts.amount, 12023.43);
});
test("foreclosure judgment is distinct from a money judgment and lis pendens is not automatically foreclosure", () => {
  const facts = filingPresentation({ documentType: "JUDGMENT" }, { ...mechanic,
    doc_type: "judgment_lien", filing_details: { ...mechanic.filing_details, document_title: "Judgment of Foreclosure and Sale" } });
  assert.equal(facts.title, "Foreclosure judgment");
  assert.equal(facts.isProceeding, true);
  assert.equal(filingPresentation({ documentType: "LIS PENDENS" }).title, "Lis pendens — litigation notice");
  assert.equal(filingPresentation({ documentType: "JUDGMENT" }).title, "Judgment lien");
});
test("specific raw labels are used but generic labels and grantor roles are not guessed", () => {
  assert.equal(filingPresentation({ documentType: "FEDERAL TAX LIEN" }).title, "Federal tax lien");
  assert.equal(filingPresentation({ documentType: "STATE TAX LIEN" }).title, "State tax lien");
  assert.equal(filingPresentation({ documentType: "FEDERAL TAX LIEN" }, {
    ...mechanic, doc_type: "tax_lien", filing_details: { ...mechanic.filing_details, document_title: "Tax Lien" },
  }).title, "Federal tax lien");
  assert.equal(filingPresentation({ documentType: "CERTIFICATE OF LEVY" }).title, "Levy filing");
  const facts = filingPresentation({ documentType: "LIEN", grantor: "Not necessarily claimant", amount: 500000 });
  assert.equal(facts.title, "Recorded lien — type not identified");
  assert.match(facts.claimant, /Not identified/);
  assert.equal(facts.amount, null);
  assert.match(facts.basis, /not specified/);
  assert.equal(isClaimRecord({ documentType: "CERTIFICATE OF LEVY", category: "other" }), true);
  assert.equal(isClaimRecord({ documentType: "RELEASE OF JUDGMENT", category: "other" }), false);
});
test("unverified extraction details do not refine generic labels", () => {
  const facts = filingPresentation({ documentType: "LIEN" }, { ...mechanic, extraction_confidence: "low" });
  assert.equal(facts.title, "Recorded lien — type not identified");
  assert.equal(facts.amount, null);
});
test("literal evidence is required for filing title, cause and parties", () => {
  const facts = groundedFilingDetails({ ...mechanic.filing_details, court: "Imagined Court" },
    "Claim for Mechanics Lien\nExample Construction supplied labor and materials to Example Owner");
  assert.equal(facts.document_title, "Claim for Mechanics Lien");
  assert.equal(facts.basis, "labor and materials");
  assert.equal(facts.court, null);
});
test("historical claims have a one-time details upgrade, completed missing details are reusable", () => {
  assert.equal(needsFilingDetails({ doc_type: "other" }, { documentType: "LIEN" }), true);
  assert.equal(needsFilingDetails(mechanic), false);
  assert.equal(needsFilingDetails({ doc_type: "mortgage" }), false);
  assert.equal(needsFilingDetails({ doc_type: "mechanics_lien", filing_details: null }), false);
});
test("property events include proceedings, retain explicit releases and deduplicate; owner search hits stay separate", () => {
  const row = { documentNumber: "12345678", documentType: "LIEN" };
  const merged = mergePropertyClaims({
    documents: [row, { documentNumber: "22222222", category: "release", releasesDocNumbers: ["12345678"] },
      { documentNumber: "33333333", documentType: "LIS PENDENS" }],
    liens: [row], ownerLiens: [{ documentNumber: "99999999", documentType: "JUDGMENT" }],
  }, { claim_documents: [mechanic], liens: [mechanic],
    distress: [{ doc_number: "33333333", doc_type: "lis_pendens", state: "resolved" }] });
  assert.equal(merged.length, 2);
  assert.equal(merged.find(row => row.documentNumber === "12345678").isReleased, true);
  assert.equal(merged.find(row => row.documentNumber === "33333333").isProbablyCleared, true);
  assert.equal(merged.some(row => row.documentNumber === "99999999"), false);
});

test("one reading decides foreclosures, lawsuit notices and liens", () => {
  const now = Date.parse("2026-12-25T00:00:00Z");
  const read = (documents: any[], sales: any[] = [], snap: any = null) => {
    const r = summarizeClaims(mergePropertyClaims({ documents }, snap, sales), now);
    return [r.foreclosures.length, r.lawsuits.length, r.liens.length, r.verify.length];
  };
  const foreclosure = { documentNumber: "2600100001", documentType: "LIS PENDENS FORECLOSURE", category: "foreclosure", recordedDate: "03/02/2026" };
  const lawsuit = { documentNumber: "2600100002", documentType: "LIS PENDENS", category: "litigation", recordedDate: "03/02/2026" };
  assert.deepEqual(read([foreclosure]), [1, 0, 0, 0]);
  assert.deepEqual(read([lawsuit]), [0, 1, 0, 0], "a lawsuit notice is not a foreclosure");
  assert.deepEqual(read([lawsuit], [], { foreclosure_active: true, distress: [{ doc_number: "2600100002", doc_type: "lis_pendens", state: "active" }] }), [0, 1, 0, 0]);
  const release = { documentNumber: "2600200001", documentType: "RELEASE", category: "release", recordedDate: "06/01/2026", releasesDocNumbers: ["2600100001"] };
  assert.deepEqual(read([foreclosure, release]), [0, 0, 0, 0], "released");
  assert.deepEqual(read([foreclosure, { ...release, releasesDocNumbers: undefined }]), [1, 0, 0, 0], "why the status waits for the release to be read");
  assert.deepEqual(read([foreclosure], [{ saleDate: "2026-09-01", salePrice: 500000, deedType: "Warranty Deed" }]), [0, 0, 0, 1]);
  assert.deepEqual(read([foreclosure], [{ saleDate: "2026-09-01", salePrice: 500000, deedType: "Quit Claim Deed" }]), [1, 0, 0, 0]);
  assert.deepEqual(read([{ ...foreclosure, recordedDate: "02/09/2012" }]), [0, 0, 0, 1], "old with nothing after it: verify, never called clear");
  assert.deepEqual(read([{ ...foreclosure, recordedDate: "" }]), [1, 0, 0, 0]);
});
