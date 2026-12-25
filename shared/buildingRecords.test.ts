import assert from "node:assert/strict";
import { test } from "node:test";
import { permitStatus, readViolations } from "./buildingRecords";

const sale = (saleDate: string, extra = {}) => ({ saleDate, salePrice: 400_000, deedType: "WARRANTY", ...extra }) as any;
const loan = (recordedDate: string) => ({ documents: [{ category: "mortgage", documentType: "MORTGAGE", recordedDate, documentNumber: "1901" }] });
const open2018 = { violations: [{ id: "1", violationStatus: "OPEN", violationDate: "2018-05-01T00:00:00.000" }] };
const read = (over: any, data: any = open2018) => readViolations(data, { loansChecked: true, ...over })[0];

test("a later sale with a mortgage means likely resolved; cash, no sale or an earlier sale do not", () => {
  assert.equal(read({ sales: [sale("2019-06-01")], index: loan("06/10/2019") }).reading, "likely_resolved");
  const cash = read({ sales: [sale("2019-06-01")], index: { documents: [] } });
  assert.equal(cash.reading, "open"); assert.match(cash.note!, /no mortgage found/);
  assert.equal(read({ sales: [] }).reading, "open");
  assert.equal(read({ sales: [sale("2017-06-01")], index: loan("06/10/2017") }).reading, "open");
  assert.equal(read({ sales: [sale("2019-06-01", { deedType: "QUIT CLAIM" })], index: loan("06/10/2019") }).reading, "open");
  assert.equal(read({ sales: [], index: loan("06/10/2019") }).reading, "open", "a refinance alone is not a sale");
});
test("a condo unit's sale never resolves a building violation, and an unfinished search says so", () => {
  assert.equal(read({ sales: [sale("2019-06-01")], index: loan("06/10/2019"), isCondo: true }).reading, "open");
  assert.match(read({ sales: [sale("2019-06-01")], loansChecked: false }).note!, /not finished/);
});
test("the City's own status is kept, and reports saved with two lists still read", () => {
  const rows = readViolations({ violations: [], olderViolations: [{ violationStatus: "COMPLIED" }, { violationStatus: "NO ENTRY", violationDate: "2010-01-01" }] }, { loansChecked: true });
  assert.deepEqual(rows.map(r => r.reading), ["complied", "no_entry"]);
});
test("a permit status is the City's or says none is published", () => {
  assert.equal(permitStatus({ status: "" }).label, "Status not published");
  assert.deepEqual(permitStatus({ status: "SUSPENDED", milestone: "SUSPENDED" }), { label: "Suspended", tone: "stopped", step: null });
  assert.equal(permitStatus({ status: "COMPLETE", milestone: "CERTIFICATE OF OCCUPANCY ISSUED" }).step, "Certificate of occupancy issued");
});
