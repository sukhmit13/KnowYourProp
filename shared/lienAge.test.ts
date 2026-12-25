import test from "node:test";
import assert from "node:assert/strict";
import { lienPastTimeLimit } from "./lienAge";
import { countOpenPropertyLiens, mergePropertyClaims } from "./recorderFilingDetails";

const now = Date.UTC(2026, 11, 25);
test("each kind of lien ages by its own legal limit", () => {
  assert.equal(lienPastTimeLimit("FEDERAL TAX LIEN", "2020-01-01", now), null);
  assert.match(lienPastTimeLimit("FEDERAL TAX LIEN", "2014-01-01", now)!, /10-year/);
  assert.equal(lienPastTimeLimit("MEMORANDUM OF JUDGMENT", "2021-01-01", now), null);
  assert.match(lienPastTimeLimit("MEMORANDUM OF JUDGMENT", "2018-01-01", now)!, /7-year/);
  assert.match(lienPastTimeLimit("MECHANICS LIEN", "2023-01-01", now)!, /2-year/);
  for (const kind of ["WATER LIEN", "STATE TAX LIEN", "LIEN", "ASSOCIATION LIEN", ""])
    assert.equal(lienPastTimeLimit(kind, "2005-01-01", now), null);
});
const row = (documentNumber: string, documentType: string) => ({ documentNumber, documentType, category: "lien", recordedDate: "2015-01-01" });
const liens = [row("1111111111", "MECHANICS LIEN"), row("2222222222", "FEDERAL TAX LIEN"), row("4444444444", "LIEN")];
const sale = { saleDate: "2020-06-01T00:00:00.000", salePrice: 300000, deedType: "Warranty", buyerName: "JANE ROE" };
const loan = { documentNumber: "3333333333", documentType: "MORTGAGE", category: "mortgage", recordedDate: "06/20/2020", grantor: "ROE JANE" };
const claim = (documents: any[], n: string, sales: any[] = [sale]) =>
  mergePropertyClaims({ documents, liens }, null, sales).find(c => c.documentNumber === n);

test("a financed sale makes an older lien likely cleared, never released, tax liens included", () => {
  assert.equal(countOpenPropertyLiens({ documents: [loan], liens }, null, [sale]), 0);
  assert.equal(claim([loan], "4444444444").isReleased, false);
  assert.match(claim([loan], "4444444444").resolutionNote, /Likely cleared: sold with a mortgage in 2020 \(document #3333333333, recorded 6\/20\/2020\)\. No release on record/);
  assert.equal(claim([loan], "2222222222").status, "likely_cleared");
  assert.equal(claim([loan], "2222222222").isReleased, false);
});
test("a sale with no mortgage found keeps the lien open and says so", () => {
  for (const documents of [[], [{ ...loan, recordedDate: "02/10/2015" }], [{ ...loan, documentType: "MORTGAGE MODIFICATION" }]]) {
    assert.equal(countOpenPropertyLiens({ documents, liens }, null, [sale]), 1, "the other two are past their legal limits: to verify");
    assert.deepEqual(["1111111111", "2222222222"].map(n => claim(documents, n).status), ["verify", "verify"]);
    assert.match(claim(documents, "4444444444").resolutionNote, /Sold in 2020 with no mortgage found/);
  }
});
test("an earlier financed sale still counts when the latest sale was cash", () => {
  const cash = { ...sale, saleDate: "2024-03-01", buyerName: "CASH BUYER" };
  assert.match(claim([loan], "4444444444", [sale, cash]).resolutionNote, /2020/);
});
test("the debt summary cannot clear a lien through a cash sale", () => {
  const snap = { liens: [{ doc_number: "4444444444", doc_type: "lien", recording_date: "2015-01-01", enforceability: "resolved by sale — verify" }] };
  const merged = mergePropertyClaims({ documents: [], liens }, snap, [sale]).find(c => c.documentNumber === "4444444444");
  assert.equal(merged.isProbablyCleared, false);
});
test("a refinance after the lien also makes it likely cleared, even with no sale", () => {
  const refi = { ...loan, recordedDate: "09/01/2018", grantor: "SAM POE" };
  assert.equal(countOpenPropertyLiens({ documents: [refi], liens }, null, []), 0);
  assert.match(claim([refi], "2222222222", []).resolutionNote, /placed ahead of this lien/);
  assert.match(claim([refi], "4444444444", []).resolutionNote, /Likely cleared: a new mortgage was recorded in 2018 \(document #3333333333, recorded 9\/1\/2018\)\. No release on record/);
  assert.equal(claim([refi], "4444444444", []).isReleased, false);
  const modification = { ...refi, documentType: "MORTGAGE MODIFICATION" };
  assert.equal(claim([modification], "4444444444", []).isProbablyCleared, false);
});
test("a cash sale followed by the new owner's loan is likely cleared by that loan", () => {
  assert.match(claim([{ ...loan, recordedDate: "06/20/2021" }], "4444444444").resolutionNote, /new mortgage was recorded in 2021/);
});
