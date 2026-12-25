import test from "node:test";
import assert from "node:assert/strict";
import { zoningHistoryStatus } from "./zoningHistoryStatus";

const completed = { cityCouncil: { complete: true }, zba: { checked: true, complete: false } };
test("successful no-match searches are not mislabeled as archive failures", () => {
  const status = zoningHistoryStatus(completed, 0);
  assert.equal(status.badge, "No actions found");
  assert.match(status.empty, /searches completed/);
  assert.match(status.empty, /historical archive coverage remains limited/);
  assert.doesNotMatch(status.summary, /since the 2004/);
});
test("unfinished source searches never assert a confirmed no-match result", () => {
  for (const coverage of [
    { ...completed, cityCouncil: { complete: false } },
    { ...completed, zba: { checked: false } },
    {},
  ]) {
    assert.equal(zoningHistoryStatus(coverage, 0).badge, "Search incomplete");
  }
});
test("missing responses and request failures are unavailable, not no matches", () => {
  assert.equal(zoningHistoryStatus(undefined, 0).badge, "Search unavailable");
  assert.equal(zoningHistoryStatus(completed, 0, true).badge, "Search unavailable");
});
test("returned actions remain visible even when another search is incomplete", () => {
  assert.equal(zoningHistoryStatus(completed, 1).badge, "1 recorded action");
  assert.equal(zoningHistoryStatus({ ...completed, cityCouncil: { complete: false } }, 2).badge,
    "2 actions · search incomplete");
});
