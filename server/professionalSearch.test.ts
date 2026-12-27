import assert from "node:assert/strict";
import test from "node:test";
import { rollUp } from "../shared/professionalRollUp";
import { previewOf } from "../shared/professionalRecord";

const permit = (id: string, date: string, contacts: any[], more = {}) => ({ id, permitNumber: `N-${id}`, issueDate: date, permitType: "PERMIT - RENOVATION/ALTERATION", workDescription: "Replace roof per Alex Sample 312-555-0100", contacts, ...more });
const sales = [{ saleDate: "2015-04-01T00:00:00.000", buyerName: "SAMPLE ALEX" }, { saleDate: "2021-05-01T00:00:00.000", buyerName: "OTHER PAT" }];
const gc = { name: "ALEX SAMPLE", type: "CONTRACTOR-GENERAL CONTRACTOR", city: "CHICAGO, IL" };

test("the list shown before names gives trade, work and year and never a name, firm, city, number or description", () => {
  const record = rollUp({
    permitData: { permits: [permit("77", "2018-03-02", [gc, { name: "Bright Wire Inc", type: "CONTRACTOR-ELECTRICAL" }])] }, zoningHistoryData: { items: [
      { type: "zba", date: "2017-01-01", description: "Relief for Alex Sample", zoningAttorney: { name: "Jo Counsel", firm: "Counsel Group" } }], coverage: {} },
    taxAppealData: [{ attorneyFirstName: "Tay", attorneyLastName: "Appeal", attorneyFirmName: "Appeal Partners", taxYear: "2020", result: "Decrease" }], assessorAppeals: [], sales,
    lienData: { documents: [{ category: "mortgage", documentNumber: "1", grantee: "Lender Bank", recordedDate: "2016-01-01", amount: 5 }] },
  });
  const preview = previewOf(record), text = JSON.stringify(preview);
  for (const secret of ["alex", "sample", "bright", "wire", "counsel", "tay", "partners", "bank", "312", "chicago", "n-77", "replace roof"]) assert.doesNotMatch(text.toLowerCase(), new RegExp(secret), secret);
  assert.equal(preview.found, 4, "the lender is not counted");
  assert.match(text, /Electrical Contractor/);
  assert.match(text, /Renovation or alteration/);
  assert.match(text, /"year":"2018"/);
});

test("a general contractor who held the deed that day is the owner, with the trades on the same permit", () => {
  const people = rollUp({ permitData: { permits: [permit("1", "2018-03-02", [gc, { name: "Bright Wire Inc", type: "CONTRACTOR-ELECTRICAL" }])] }, sales }).groups[0].entries;
  const owner = people.find((entry) => entry.name === "ALEX SAMPLE")!;
  assert.equal(owner.role, "Owner as General Contractor");
  assert.match(owner.jobs[0].note!, /On the deed at the time, from a 2015 sale\. Also on this permit: Bright Wire Inc \(Electrical Contractor\)/);
});

test("a later or earlier owner, a company of the same name, or no sale is not called the owner", () => {
  const role = (date: string, name: string, known: any) => rollUp({ permitData: { permits: [permit("1", date, [{ ...gc, name }])] }, sales: known }).groups[0].entries[0].role;
  assert.equal(role("2022-01-01", "ALEX SAMPLE", sales), "General Contractor");
  assert.equal(role("2014-01-01", "ALEX SAMPLE", sales), "General Contractor");
  assert.equal(role("2018-01-01", "ALEX SAMPLE CONSTRUCTION", sales), "General Contractor");
  assert.equal(role("2018-01-01", "ALEX SAMPLE", null), "General Contractor");
});

test("nothing found is told apart from a source that did not answer", () => {
  const empty = { permitData: { permits: [], olderPermits: [] }, zoningHistoryData: { items: [], coverage: {} }, taxAppealData: [], assessorAppeals: [] };
  const answered = previewOf(rollUp(empty));
  assert.deepEqual([answered.found, answered.unchecked], [0, []]);
  assert.deepEqual(previewOf(rollUp({ ...empty, taxAppealData: null })).unchecked, ["Board of Review appeals"]);
});
