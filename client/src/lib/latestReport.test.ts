import test from "node:test";
import assert from "node:assert/strict";
import { newestReportPath } from "./latestReport";

test("a signed-in user opens their newest report", () => {
  assert.equal(newestReportPath([
    { id: 4, createdAt: "2026-01-02T00:00:00Z" },
    { id: 9, createdAt: "2026-03-02T00:00:00Z" },
    { id: 7, createdAt: null },
  ]), "/run/9");
});

test("someone who has never run an address has no report to open", () => {
  assert.equal(newestReportPath([]), null);
});
