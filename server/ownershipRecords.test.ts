import { mergePropertyClaims } from "../shared/recorderFilingDetails";
import test from "node:test";
import assert from "node:assert/strict";
import { saleRecordFromCounty } from "./pinResolver";
import { deriveResult } from "./lienSearch";

test("the county's sale date is kept as published", () => {
  const dec = saleRecordFromCounty({ sale_date: "2023-12-20T00:00:00.000", sale_price: "250000", doc_no: "2400313424", is_mydec_date: true, num_parcels_sale: "3" });
  assert.equal(dec.saleDate, "2023-12-20T00:00:00.000");
  assert.equal(dec.dateIsExact, true);
  assert.equal(dec.parcelsInSale, 3);
  assert.equal(dec.multiParcelSale, true);
  const old = saleRecordFromCounty({ sale_date: "2001-12-01T00:00:00.000", sale_price: "1", doc_no: "20000051", is_multisale: true });
  assert.equal(old.saleDate.slice(0, 4), "2001");
  assert.equal(old.parcelsInSale, undefined);
  assert.equal(old.multiParcelSale, true);
});
const doc = (documentNumber: string, category: string, documentType: string, recordedDate: string, grantor: string, grantee: string, extra = {}) =>
  ({ documentNumber, category, documentType, recordedDate, grantor, grantee, ...extra }) as any;
test("an old tax lien stays open and later loans are weighed in one place, not here", () => {
  const r = deriveResult("17071170240000", [
    doc("1000000001", "lien", "FEDERAL TAX LIEN", "01/05/2019", "OWNER", "IRS"),
    doc("1000000002", "lien", "JUDGMENT", "01/05/2020", "OWNER", "CREDITOR"),
    doc("1000000003", "mortgage", "MORTGAGE", "05/01/2020", "OWNER", "ALPHA BANK"),
    doc("1000000004", "release", "RELEASE", "03/01/2023", "OMEGA SERVICING", "OWNER", { releasesDocNumbers: ["1000000003"] }),
  ], null, false);
  const by = (n: string) => [...r.liens, ...r.mortgages].find((d: any) => d.documentNumber === n) as any;
  assert.equal(by("1000000003").isReleased, true);
  assert.equal(by("1000000001").isReleased, false);
  assert.equal(by("1000000001").isProbablyCleared, false);
  assert.equal(by("1000000002").isReleased, false);
  assert.equal(by("1000000002").isProbablyCleared, false);
  assert.equal(mergePropertyClaims(r, null, []).find(c => c.documentNumber === "1000000002").status, "likely_cleared");
});
