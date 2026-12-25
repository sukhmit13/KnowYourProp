import test from "node:test";
import assert from "node:assert/strict";
import { debtTimelinePollInterval, debtTimelineAttemptKey, titleDocumentsPending } from "./debtTimelineState";
import { isCurrentDebtSnapshot } from "../../../shared/debtSnapshotVersion";

const start = Date.parse("2026-11-07T20:58:00Z");
test("a long or disconnected build polls saved results until a fresh snapshot arrives", () => {
  assert.equal(debtTimelinePollInterval(null, start, start + 120000), 3_000);
  assert.equal(debtTimelinePollInterval("2026-11-07T20:50:00Z", start, start + 120000), 3_000);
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
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 4 }), false);
  assert.equal(isCurrentDebtSnapshot({ schema_version: 4, reconciliation_version: 5 }), true);
});
test("a refreshed Recorder index allows new reconciliation without repeated attempts for unchanged history", () => {
  assert.equal(debtTimelineAttemptKey("17-071170240000", "2026-11-07"), debtTimelineAttemptKey("17071170240000", "2026-11-07"));
  assert.notEqual(debtTimelineAttemptKey("17071170240000", "2026-11-07"), debtTimelineAttemptKey("17071170240000", "2026-11-08"));
});

test("the title status waits for releases and documents, and a failed read ends the wait", () => {
  const docs = { documents: [{}], scrapedAt: "2026-12-25T15:00:00Z" };
  const current = { snap: { schema_version: 4, reconciliation_version: 5 }, updatedAt: "2026-12-25T15:02:00Z" };
  const pending = (over: Partial<Parameters<typeof titleDocumentsPending>[0]>) => titleDocumentsPending({
    pin: "17-07-117-024-0000", city: "chicago", lienData: docs, snapshot: null,
    snapshotFetched: true, snapshotReadFailed: false, build: "idle", ...over });
  assert.equal(pending({ lienData: { ...docs, detailsPending: true }, snapshot: current }), true);
  assert.equal(pending({ snapshotFetched: false }), true);
  assert.equal(pending({}), true, "the read is about to start");
  assert.equal(pending({ build: "pending" }), true);
  assert.equal(pending({ snapshot: current }), false);
  assert.equal(pending({ snapshot: { ...current, updatedAt: "2026-12-25T14:00:00Z" } }), true, "new records arrived since");
  assert.equal(pending({ build: "error" }), false);
  assert.equal(pending({ snapshotReadFailed: true }), false);
  assert.equal(pending({ lienData: { documents: [] } }), false);
  assert.equal(pending({ city: "philadelphia" }), false);
  const owner = { ...docs, ownerLiensPending: true };
  assert.equal(pending({ lienData: owner, snapshot: current }), true, "the owner-name search is part of the section");
  assert.equal(pending({ lienData: { ...owner, ownerLienScrapedAt: "2026-11-01T00:00:00Z" }, snapshot: current }), false, "saved owner liens stay up");
});
