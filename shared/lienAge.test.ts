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
test("a sale moves older filings to verify, but never a tax lien", () => {
  const row = (n: string, documentType: string) => ({ documentNumber: n, documentType, category: "lien", recordedDate: "2015-01-01" });
  const index = { documents: [], liens: [row("1111111111", "LIEN"), row("2222222222", "FEDERAL TAX LIEN")] };
  const sales = [{ saleDate: "2020-06-01T00:00:00.000", salePrice: 300000, deedType: "Warranty" }];
  assert.equal(countOpenPropertyLiens(index, null, []), 2);
  assert.equal(countOpenPropertyLiens(index, null, sales), 1);
  const swept = mergePropertyClaims(index, null, sales).find(c => c.documentNumber === "1111111111");
  assert.equal(swept.isReleased, false);
  assert.match(swept.resolutionNote, /2020 sale/);
});
