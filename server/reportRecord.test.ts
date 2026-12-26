import test from "node:test";
import assert from "node:assert/strict";
import { NEVER_STORED, ReportRecord, isFinished, sectionTitle } from "./reportRecord";
import { isComplete, watched, SHARED_PATHS } from "./sharedCache";

const entry = (path: string, params: Record<string, unknown>, body: any) => ({ path, params, body, fetchedAt: "2026-12-01T00:00:00Z" });

test("the report's own answer is used, and only for the same place", async () => {
  const record = new ReportRecord(null, [entry("/api/property-tax", { pin: "17-06-123-045-0000" }, { taxAmount: 5 })]);
  const live = async () => ({ taxAmount: 9 });
  assert.deepEqual(await record.use("/api/property-tax", { pin: "17061230450000" }, live), { taxAmount: 5 });
  assert.deepEqual(await record.use("/api/property-tax", { pin: "99999999999999" }, live), { taxAmount: 9 });
  assert.equal(record.reused, 1);
  // The fresh lookup is now part of the record too.
  assert.deepEqual(record.find("/api/property-tax", { pin: "99999999999999" }), { taxAmount: 9 });
});

test("failed or unfinished answers are never treated as the report", () => {
  assert.equal(isFinished({ status: "pending" }), false);
  assert.equal(isFinished({ apiError: true }), false);
  assert.equal(isFinished({ permits: [] }), true);
  assert.equal(sectionTitle("/api/scenarios"), null);
});

test("a source that was down is told apart from a source with nothing to report", async () => {
  const original = globalThis.fetch;
  const swallow = async (url: string) => { try { return (await (await fetch(url)).json()) as unknown; } catch { return []; } };
  assert.equal((await watched(() => swallow("data:application/json,[]"))).allAnswered, true);
  const down = await watched(() => swallow("http://127.0.0.1:1/"));
  assert.deepEqual(down, { value: [], allAnswered: false });
  assert.equal((await watched(() => swallow("data:application/json,{broken"))).allAnswered, false);
  assert.equal(globalThis.fetch, original);
});

test("incomplete public answers are not shared for two weeks", () => {
  assert.equal(isComplete("/api/geocoding/lookup", { zoning: "Zoning unavailable", officialAreas: {} }), false);
  assert.equal(isComplete("/api/geocoding/lookup", { zoning: "B3-2", officialAreas: { tif: { status: "unknown" } } }), false);
  assert.equal(isComplete("/api/geocoding/lookup", { zoning: "B3-2", officialAreas: { tif: { status: "no" } } }), false, "lot rules are missing");
  assert.equal(isComplete("/api/geocoding/lookup", { zoning: "B3-2", officialAreas: { tif: { status: "no" }, lot: { status: "yes" } } }), true);
  assert.equal(isComplete("/api/permits-violations-combined", { permits: {}, violations: { apiError: true } }), false);
});

test("Google content is never written to a report or shared", () => {
  for (const path of ["/api/google-places", "/api/open-status"]) {
    assert.ok(NEVER_STORED.has(path));
    assert.equal(SHARED_PATHS.has(path), false);
  }
});

test("nothing tied to a user is shared", () => {
  for (const path of Array.from(SHARED_PATHS)) assert.doesNotMatch(path, /run|user|auth|scenario|compare|chat|lien|admin/);
});

test("hand-typed voting, language and vehicle figures in older reports are looked up again", async () => {
  for (const old of [{ avg_dem_margin: 72.7 }, { linguisticDiversity: "high" }, { autoDependencyLevel: "low" }]) assert.equal(isFinished(old), false);
  assert.equal(isFinished({ presidential: [], questions: [] }), true);
});
