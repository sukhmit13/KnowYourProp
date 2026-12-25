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
    doc_type: "judgment_lien", filing_details: { ...mechanic.filing_details, document_title: "Judgment of Foreclosure and Sale", basis: null } });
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
    distress: [{ doc_number: "33333333", doc_type: "lis_pendens", released_by: "44444444" }] });
  assert.equal(merged.length, 2);
  assert.equal(merged.find(row => row.documentNumber === "12345678").isReleased, true);
  assert.equal(merged.find(row => row.documentNumber === "33333333").isReleased, true);
  assert.equal(merged.some(row => row.documentNumber === "99999999"), false);
});

const now = Date.parse("2026-12-25T00:00:00Z");
const merge = (documents: any[], sales: any[] = [], snap: any = null, isCondo = false) =>
  mergePropertyClaims({ documents }, snap, sales, { isCondo, nowMs: now });
const read = (documents: any[], sales: any[] = [], snap: any = null, isCondo = false) => {
  const r = summarizeClaims(merge(documents, sales, snap, isCondo));
  return [r.foreclosures.length, r.lawsuits.length, r.liens.length, r.verify.length];
};
const filing = (documentNumber: string, documentType: string, category: string, recordedDate: string, more = {}) =>
  ({ documentNumber, documentType, category, recordedDate, ...more });
const scan = (doc_number: string, doc_type: string, filing_details: any, pins = ["14281200301001"]) =>
  ({ doc_number, doc_type, extraction_confidence: "high", pins, filing_details: { document_title: null, basis: null, creditor: null, debtor: "Pat Owner", court: null, case_number: null, ...filing_details } });
const foreclosure = filing("2600100001", "LIS PENDENS FORECLOSURE", "foreclosure", "03/02/2020");
const lawsuit = filing("2600100002", "LIS PENDENS", "litigation", "03/02/2020");
const contractor = filing("2600100003", "MECHANICS LIEN", "lien", "03/02/2026");
const irs = filing("2600100004", "FEDERAL TAX LIEN", "lien", "03/02/2020");
const mortgage = filing("2600300001", "MORTGAGE", "mortgage", "09/10/2026");
const sale = (deedType = "Warranty Deed", saleDate = "2026-09-01") => ({ saleDate, salePrice: 500000, deedType });

test("nothing recorded after it: a foreclosure or lawsuit stays open however old", () => {
  assert.deepEqual(read([foreclosure]), [1, 0, 0, 0]);
  assert.deepEqual(read([{ ...foreclosure, recordedDate: "02/09/2002" }]), [1, 0, 0, 0]);
  assert.deepEqual(read([{ ...foreclosure, recordedDate: "" }, mortgage], [sale()]), [1, 0, 0, 0], "no readable date: nothing can be shown to follow it");
  assert.deepEqual(read([lawsuit]), [0, 1, 0, 0], "a lawsuit notice is not a foreclosure");
});
test("a release or dismissal that names the filing resolves it, one that does not changes nothing", () => {
  const release = (type: string, refs?: string[]) => filing("2600200001", type, "release", "06/01/2020", { releasesDocNumbers: refs });
  assert.deepEqual(read([foreclosure, release("RELEASE", ["2600100001"])]), [0, 0, 0, 0]);
  assert.deepEqual(read([foreclosure, { ...release("DISMISSAL", ["2600100001"]), category: "other" }]), [0, 0, 0, 0]);
  assert.deepEqual(read([foreclosure, release("RELEASE", ["9999999999"])]), [1, 0, 0, 0]);
  assert.deepEqual(read([foreclosure, release("RELEASE")]), [1, 0, 0, 0]);
});
test("a new mortgage, from a sale or a refinance, clears every kind of filing", () => {
  assert.deepEqual(read([foreclosure, lawsuit, contractor, irs, mortgage]), [0, 0, 0, 4]);
  const [taxed] = merge([irs, mortgage]);
  assert.equal(taxed.status, "likely_cleared");
  assert.match(taxed.resolutionNote, /new mortgage was recorded in 2026 \(document #2600300001, recorded 9\/10\/2026\)\. No release on record\. The lender may instead have been placed ahead/);
  const [sold] = merge([irs, mortgage], [sale()]);
  assert.match(sold.resolutionNote, /sold with a mortgage in 2026 \(document #2600300001, recorded 9\/10\/2026\)\. No release on record$/);
  assert.deepEqual(read([{ ...lawsuit, recordedDate: "08/01/2026" }, mortgage]), [0, 1, 0, 0], "a loan within weeks may have closed first");
  assert.deepEqual(read([{ ...lawsuit, recordedDate: "08/01/2026" }, mortgage], [sale()]), [0, 0, 0, 1], "unless the sale it paid for came after");
});
test("cash sales, quitclaims, modifications, assignments and mortgage releases clear nothing", () => {
  assert.deepEqual(read([foreclosure, lawsuit, contractor], [sale()]), [1, 1, 1, 0]);
  assert.match(merge([foreclosure], [sale()])[0].resolutionNote, /Sold in 2026 with no mortgage found\. No release on record/);
  assert.deepEqual(read([foreclosure], [sale("Quit Claim Deed")]), [1, 0, 0, 0]);
  for (const documentType of ["MORTGAGE MODIFICATION", "ASSIGNMENT OF MORTGAGE", "RELEASE OF MORTGAGE"])
    assert.deepEqual(read([foreclosure, { ...mortgage, documentType }]), [1, 0, 0, 0], documentType);
});
test("a court-ordered sale ends its own foreclosure and nothing else", () => {
  const deed = filing("2600400001", "JUDICIAL DEED", "deed", "05/01/2022");
  assert.deepEqual(read([foreclosure, lawsuit, irs, deed]), [0, 1, 1, 1]);
  assert.match(merge([foreclosure, deed])[0].resolutionNote, /Ended by a court-ordered foreclosure sale\. The deed was recorded in 2022 \(document #2600400001, recorded 5\/1\/2022\)/);
  const older = { ...foreclosure, documentNumber: "1200100001", recordedDate: "03/02/2012" };
  assert.deepEqual(read([older, foreclosure, deed]), [1, 0, 0, 1], "another foreclosure is not assumed to be the same one");
  const same = { claim_documents: [scan("1200100001", "foreclosure", { case_number: "2012 CH 1" }), scan("2600100001", "foreclosure", { case_number: "2012-CH-1" })] };
  assert.deepEqual(read([older, foreclosure, deed], [], same), [0, 0, 0, 2]);
  for (const documentType of ["TRUSTEE'S DEED", "DEED IN LIEU OF FORECLOSURE", "WARRANTY DEED"])
    assert.deepEqual(read([foreclosure, { ...deed, documentType }]), [1, 0, 0, 0], documentType);
  assert.deepEqual(read([foreclosure, { ...deed, recordedDate: "05/01/2019" }]), [1, 0, 0, 0]);
});
test("contractor liens and judgments past their legal limit are to verify, never cleared", () => {
  const [old] = merge([{ ...contractor, recordedDate: "03/02/2020" }]);
  assert.equal(old.status, "verify");
  assert.match(old.resolutionNote, /2-year limit/);
  assert.equal(merge([filing("1", "JUDGMENT OF FORECLOSURE", "foreclosure", "03/02/2010")])[0].status, "open");
});
test("a lis pendens is named by what its document says", () => {
  const title = (details: any) => filingPresentation(lawsuit, scan("2600100002", "lis_pendens", details));
  assert.equal(title({ basis: "to foreclose a mortgage recorded as document 123", creditor: "Wells Fargo Bank, National Association" }).title, "Lis pendens: mortgage foreclosure");
  assert.equal(title({ basis: "to foreclose a mortgage" }).isForeclosure, true);
  assert.equal(title({ basis: "foreclosure of mechanics lien" }).title, "Lis pendens: contractor’s lien");
  assert.equal(title({ basis: "foreclosure of mechanics lien" }).isForeclosure, false);
  assert.equal(title({ basis: "violations of the Municipal Code of Chicago", creditor: "City of Chicago" }).title, "Lis pendens: building violation");
  assert.equal(title({ basis: "foreclosure of lien for unpaid assessments", creditor: "2819 Clark Condominium Association" }).title, "Lis pendens: association dues");
  assert.equal(title({ basis: "partition of real estate" }).title, "Lis pendens: other lawsuit");
  assert.equal(title({}).title, "Lis pendens: cause not stated");
  assert.equal(filingPresentation(lawsuit).title, "Lis pendens — litigation notice", "not read yet");
});
test("condo building filings stay open through a unit's sale and loan, and unclear ones are to verify", () => {
  const building = (details: any, pins?: string[]) => ({ claim_documents: [scan("2600100002", "lis_pendens", details, pins)] });
  const city = building({ creditor: "City of Chicago", basis: "violations of the building code" });
  const association = building({ creditor: "Acme Roofing", debtor: "2819 Clark Condominium Association", basis: "breach of contract" });
  const units = building({ creditor: "Acme", basis: "breach of contract" }, ["14281200301001", "14281200301002", "14281200301003"]);
  for (const snap of [city, association, units]) {
    const [row] = merge([lawsuit, mortgage], [sale()], snap, true);
    assert.deepEqual([row.scope, row.status], ["building", "open"]);
    assert.match(row.resolutionNote, /does not clear it/);
  }
  assert.equal(merge([lawsuit, mortgage], [sale()], city, false)[0].status, "likely_cleared", "not a condo");
  const [unread] = merge([lawsuit, mortgage], [sale()], null, true);
  assert.deepEqual([unread.scope, unread.status], ["unclear", "verify"]);
  const dues = building({ creditor: "2819 Clark Condominium Association", basis: "foreclosure of lien for unpaid assessments" });
  assert.deepEqual(merge([lawsuit, mortgage], [], dues, true).map(r => [r.scope, r.status]), [["unit", "likely_cleared"]]);
  const bank = building({ creditor: "US Bank National Association", debtor: "Pat Owner", basis: "to foreclose a mortgage" });
  assert.equal(merge([lawsuit], [], bank, true)[0].scope, "unit");
});
