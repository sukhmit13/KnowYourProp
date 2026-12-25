import test from "node:test";
import assert from "node:assert/strict";
import { debtTimelinePollInterval, debtTimelineAttemptKey } from "./debtTimelineState";
import { isCurrentDebtSnapshot } from "../../../shared/debtSnapshotVersion";

const start = Date.parse("2026-11-07T20:58:00Z");
test("a long or disconnected build polls saved results until a fresh snapshot arrives", () => {
  assert.equal(debtTimelinePollInterval(null, start, start + 120000), 10000);
  assert.equal(debtTimelinePollInterval("2026-11-07T20:50:00Z", start, start + 120000), 10000);
  assert.equal(debtTimelinePollInterval("2026-11-07T21:00:00Z", start, start + 130000), false);
});
test("polling is bounded and does not run before a build starts", () => {
  assert.equal(debtTimelinePollInterval(null, 0, start), false);
  assert.equal(debtTimelinePollInterval(null, start, start + 600000), false);
});
test("snapshots predating official release reconciliation are not current", () => {
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 3, reconciliation_version: 1 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 1 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 2 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 3 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 4 }), true);
});
test("a refreshed Recorder index allows new reconciliation without repeated attempts for unchanged history", () => {
  assert.equal(debtTimelineAttemptKey("17-071170240000", "2026-11-07"), debtTimelineAttemptKey("17071170240000", "2026-11-07"));
  assert.notEqual(debtTimelineAttemptKey("17071170240000", "2026-11-07"), debtTimelineAttemptKey("17071170240000", "2026-11-08"));
});
