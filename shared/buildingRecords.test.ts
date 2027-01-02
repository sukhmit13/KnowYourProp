import assert from "node:assert/strict";
import { test } from "node:test";
import { hearingLines, oldListing, violationLines, permitStatus, readViolations, stopOrders, stopOrderWords, workDone, workLines } from "./buildingRecords";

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

const job = (issueDate: string, status: string, milestone = status, extra = {}) => ({ permitNumber: "1", permitType: "PERMIT - RENOVATION/ALTERATION", issueDate, status, milestone, ...extra });
const visit = (violationDate: string, extra = {}) => ({ violationDate, violationStatus: "OPEN", violationCode: "PL1", inspectionCategory: "PERMIT", bureau: "PLUMBING", ...extra });
test("an issued permit is never read as work done", () => {
  const p = job("2025-03-01", "ACTIVE", "INSPECTIONS");
  assert.deepEqual(workDone(p, [p], []), { stage: "unconfirmed", note: "Permit issued, construction not confirmed." });
  assert.match(workDone(job("2025-03-01", "ACTIVE", "PERMIT ISSUED (FEE DUE)"), [], []).note!, /fee still due/);
  assert.equal(workDone(job("2025-03-01", ""), [], [visit("2025-06-01")]).stage, "unpublished");
});
test("a visit for a permit means work began, and goes with the newest permit before it", () => {
  const old = job("2022-01-05", "ACTIVE", "INSPECTIONS"), newer = job("2024-02-01", "ACTIVE", "INSPECTIONS"), both = [newer, old], seen = [visit("2024-05-06")];
  assert.equal(workDone(newer, both, seen).stage, "began"); assert.match(workDone(newer, both, seen).note!, /May 6, 2024/);
  assert.equal(workDone(old, both, seen).stage, "unconfirmed");
  for (const other of [{ inspectionCategory: "COMPLAINT" }, { inspectionCategory: "PERIODIC" }, { bureau: "ELEVATOR" }, { violationCode: "CN190020" }, { violationStatus: "NO ENTRY" }])
    assert.equal(workDone(newer, both, [visit("2024-05-06", other)]).stage, "unconfirmed", JSON.stringify(other));
  assert.equal(workDone(newer, both, [visit("2023-12-01")]).stage, "unconfirmed", "a visit before the permit is not about it");
  assert.equal(workDone(old, [old], [visit("2026-06-01")]).stage, "unconfirmed", "too long after");
});
test("finished, stopped and lapsed permits say what the City says and no more", () => {
  const done = job("2021-01-01", "COMPLETE");
  assert.equal(workDone(done, [done], [visit("2021-06-01", { violationStatus: "COMPLIED" })]).note, "The City marks this work complete.");
  assert.match(workDone(done, [done], [visit("2021-06-01")]).note!, /still lists an item from its plumbing inspection as open/);
  assert.match(workDone(job("2024-01-01", "SUSPENDED"), [], []).note!, /180 days.*doesn't show how much was built/);
  const lapsed = job("2022-01-01", "EXPIRED", "INSPECTIONS");
  assert.match(workDone(lapsed, [lapsed], [visit("2022-09-01")]).note!, /inspector visited.*work stops for two years/);
  assert.deepEqual([permitStatus(job("2022-01-01", "COMPLETE", "CANCELLED")).tone, workDone(job("2022-01-01", "COMPLETE", "CANCELLED"), [], []).note], ["stopped", "This permit was cancelled."]);
  assert.equal(workDone(job("2025-01-01", "SUSPENDED", "SUSPENDED", { workDescription: "TENTS. ERECTION STARTS: 1/2/2025" }), [], []).note, null);
});
test("stop work orders are found by code or by the inspector's words, and a later finished permit is named", () => {
  const rows = [visit("2016-08-17", { inspectionCategory: "COMPLAINT", comments: "STOP ALL WORK ON PREMISES UNTIL PLANS ARE APPROVED" }), visit("2020-02-02", { violationCode: "NC2051", violationStatus: "COMPLIED", statusDate: "2020-03-01T00:00:00" }), visit("2021-01-01", { comments: "WORK HAS STOPPED LEAKING" })];
  const orders = stopOrders(rows);
  assert.deepEqual(orders.map(o => [o.date, o.closed]), [["2020-02-02", true], ["2016-08-17", false]]);
  assert.match(stopOrderWords(orders[0]), /marked it complied Mar 1, 2020/);
  assert.match(stopOrderWords(orders[1], [job("2017-05-03", "COMPLETE")]), /still lists it as open, but it marks work under a later permit from May 3, 2017 complete/);
  assert.match(stopOrderWords(orders[1], [job("2015-05-03", "COMPLETE")]), /as open\.$/);
  assert.match(workLines({ permits: [job("2017-05-03", "COMPLETE")] }, { violations: rows }).join("\n"), /not proof of work[\s\S]*Stop work order/);
  assert.deepEqual(workLines({ permits: [] }, { violations: [] }), []);
});

test("an old violation the City never closed out is called old, with the date it was last updated", () => {
  const now = new Date("2027-01-02T12:00:00"), row = (lastUpdated: string, violationStatus = "OPEN") => ({ violationStatus, violationDate: lastUpdated, lastUpdated });
  assert.match(oldListing(row("2013-07-17T15:57:33.000"), now)!, /last updated it in July 2013/);
  for (const other of [row("2025-07-17"), row("2013-07-17", "COMPLIED"), { violationStatus: "OPEN" }]) assert.equal(oldListing(other, now), null);
  const say = (data: any, over: any = {}) => violationLines(data, readViolations(data, { loansChecked: true, ...over }), now).join("\n");
  const three = { violations: [row("2013-07-17"), row("2025-07-17"), row("2012-01-01", "COMPLIED")] };
  assert.match(say(three), /Listed as open: 1, cited 2025-07-17/); assert.match(say(three), /Old, still listed as open: 1/); assert.match(say(three), /Marked complied.*: 1/);
  const financed = say(three, { sales: [sale("2019-06-01")], index: loan("06/10/2019") });
  assert.match(financed, /Likely resolved: 1, cited 2013-07-17\. Sold with a mortgage in 2019/); assert.doesNotMatch(financed, /Old, still/); assert.match(financed, /Listed as open: 1/);
  assert.match(say(null), /could not be checked/); assert.match(say({ violations: [], apiError: "x" }), /could not be checked/);
  assert.match(say({ violations: [], missedAddresses: ["1 Sample St"] }), /None found at the addresses checked/);
});

test("violations and hearings stay out of the Insight Report unless there are some, and say when they could not be checked", () => {
  assert.deepEqual(violationLines({ violations: [] }, []), []);
  assert.deepEqual(hearingLines([], { lists: [], latestList: "2026-09-01" }, []), []);
  const c = { disposition: "Liable", hearingDate: "2018-09-01", violationDate: "2018-05-01", violations: ["A"], fine: { low: 500, high: 500 } };
  assert.match(hearingLines([c], { lists: [], latestList: "2026-09-01" }, []).join(), /Outcome: Liable, meaning the hearing officer found.*\$500/);
  const rows = readViolations(open2018, { loansChecked: true, sales: [sale("2019-06-01")], index: loan("06/10/2019") });
  assert.match(hearingLines([c], { lists: ["2026-09-01"], latestList: "2026-09-01" }, rows).join(), /likely taken care of[\s\S]*on the latest list/);
  assert.equal(hearingLines(null, null, []).filter(l => /could not be checked/.test(l)).length, 2);
});
