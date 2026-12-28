import assert from "node:assert/strict";
import test from "node:test";
import { rollUp } from "./professionalRollUp";
import { closingOf } from "./titleCompany";

test("only a title company is kept, never the person who prepared the form", () => {
  assert.deepEqual(closingOf({ preparer: "PAT SAMPLE - FIDELITY NATIONAL TITLE INSURANCE CO", escrow: "OC25012345" }), { company: "Fidelity National Title", escrow: "OC25012345" });
  assert.deepEqual(closingOf({ preparer: "PAT SAMPLE - SAMPLE LAW GROUP", escrow: "77-1" }), { escrow: "77-1" });
  assert.deepEqual(closingOf({ preparer: "PAT TITLE" }), {});
  assert.deepEqual(closingOf({ preparer: "PAT SAMPLE - TITLE LAW OFFICE P.C." }), {});
});
test("a company is recognized by its file number only from the year that was checked", () => {
  assert.deepEqual(closingOf({ preparer: "PAT SAMPLE", escrow: "PT25-12345", date: "2025-03-01" }), { company: "Proper Title", byNumber: true, escrow: "PT25-12345" });
  assert.equal(closingOf({ escrow: "OC19012345", date: "2019-03-01" }).company, undefined);
  assert.equal(closingOf({ escrow: "25GNW123456", date: "2025-03-01" }).company, undefined);
});
test("the professional record lists the company, and says when the last filing names none", () => {
  const sale = (saleDate: string, closing?: any) => ({ saleDate, buyerName: "", closing });
  const named = rollUp({ sales: [sale("2025-03-01", { company: "Proper Title", byNumber: true, escrow: "PT25-12345" })] });
  assert.equal(named.groups[0].label, "Title Companies");
  assert.match(named.groups[0].entries[0].jobs[0].ref!, /PT25-12345/);
  assert.match(named.groups[0].entries[0].jobs[0].note!, /does not name/);
  assert.equal(named.unnamedClosing, undefined);
  assert.deepEqual(rollUp({ sales: [sale("2025-03-01", { escrow: "9" })] }).unnamedClosing, { date: "2025-03-01", escrow: "9" });
  assert.equal(rollUp({ sales: [sale("2025-03-01")] }).unnamedClosing, undefined, "a filing that was not read says nothing");
});
