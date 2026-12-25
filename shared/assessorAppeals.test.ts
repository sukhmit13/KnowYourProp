import assert from "node:assert/strict";
import test from "node:test";
import { assessorOutcome, assessorReducedYears, readAssessorAppeals } from "./assessorAppeals";

const row = (year: string, extra = {}) => ({ year, case_no: `${year}-1`, status: "closed", change: "change", mailed_tot: "100.0", certified_tot: "80.0", ...extra });
const outcome = (extra = {}) => assessorOutcome(readAssessorAppeals([row("2024", extra)])[0]);

test("reads the county's rows: newest first, 2021 on, odd year and name formats", () => {
  const appeals = readAssessorAppeals([row("2020"), row("2021"), row("2026.0", { agent_name: "MICHAEL J.  ELLIOTT", reason_desc1: "A", reason_desc2: "A" })]);
  assert.deepEqual(appeals.map(a => a.taxYear), [2026, 2021]);
  assert.equal(appeals[0].filedBy, "MICHAEL J. ELLIOTT");
  assert.deepEqual(appeals[0].reasons, ["A"]);
  assert.equal(appeals[1].filedBy, null);
});

test("a reduction needs both the county's decision and a lower value", () => {
  assert.equal(outcome().label, "Reduced $20");
  assert.equal(outcome({ certified_tot: "120" }).label, "Increased $20");
  assert.equal(outcome({ change: "no change" }).label, "No change");
  assert.equal(outcome({ status: "open" }).label, "Open");
  assert.equal(outcome({ certified_tot: undefined }).kind, "unknown");
  assert.equal(outcome({ change: undefined }).label, "Decision not recorded");
});

test("several cases in one year count as one reduced year", () => {
  assert.deepEqual(assessorReducedYears(readAssessorAppeals([row("2024"), row("2024"), row("2023", { change: "no change" })])), [2024]);
});
