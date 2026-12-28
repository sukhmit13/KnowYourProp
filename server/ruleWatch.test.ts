import assert from "node:assert/strict";
import test from "node:test";
import { collectChanges, readMatters, ruleCheck } from "./ruleWatch";

const matter = (over: object = {}) => ({ recordNumber: "O2027-1", matterId: "A", title: "Section 17-2-0207", status: "90-Final", subStatus: "Passed as Substitute", introductionDate: "2027-01-05T00:00:00", finalActionDate: "2027-02-01T00:00:00", ...over });

test("passed ordinances and live proposals are kept, dead ones are not", () => {
  assert.equal(readMatters([matter()])[0].passed, "2027-02-01");
  assert.equal(readMatters([matter({ finalActionDate: null })])[0].passed, "2027-01-05");
  assert.equal(readMatters([matter({ status: "20-In Committee", subStatus: null, finalActionDate: null })])[0].passed, null);
  assert.equal(readMatters([matter({ subStatus: "Failed to Pass" }), matter({ subStatus: "Vetoed" }), matter({ title: undefined })]).length, 0);
});

test("a short or partial answer is refused so the saved copy stays", async () => {
  const pages = (count: number, last: number) => async (skip: number) => ({ data: Array(skip + 100 > last ? Math.max(0, last - skip) : 100).fill(matter()), meta: { count } });
  assert.equal((await collectChanges(pages(450, 450))).length, 450);
  await assert.rejects(collectChanges(pages(450, 420)), /420 of 450/);
  await assert.rejects(collectChanges(pages(50, 50)), /50 of 50/);
});

test("a check that has stopped says so", () => {
  const saved = { generatedAt: "2027-02-05T12:00:00Z", changes: readMatters([matter()]) };
  assert.equal(ruleCheck(new Date("2027-02-06T12:00:00Z"), saved).stale, false);
  assert.equal(ruleCheck(new Date("2027-02-12T12:00:00Z"), saved).stale, true);
  assert.deepEqual([ruleCheck(new Date(), null).stale, ruleCheck(new Date(), null).checkedAt], [true, null]);
});
