import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "./db";
import { isRetrievalAttempt, updateMethodHealth, type RetrievalAttempt } from "./retrievalHealthPolicy";
import { resetFailedRecorderCaches } from "./recorderCacheRepair";
import { ownerSearchCacheUpdate } from "../shared/recorderEvidence";

const failure: RetrievalAttempt = { source: "recorder", scope: "parcel-search", method: "direct", outcome: "failure", elapsedMs: 1500, reason: "blocked" };
const at = new Date("2026-11-08T12:00:00Z");

test("failed owner searches never acquire fresh verification dates or erase same-owner evidence", () => {
  const cached = { ownerName: "TEST OWNER", ownerLiensJson: [{ documentNumber: "VALID" }], ownerLienScrapedAt: "2026-11-01T00:00:00Z" };
  const preserved = ownerSearchCacheUpdate("TEST OWNER", cached, null);
  assert.equal(preserved.ownerLiens[0].documentNumber, "VALID");
  assert.equal(preserved.ownerLienScrapedAt, "2026-11-01T00:00:00.000Z");
  assert.equal(ownerSearchCacheUpdate("DIFFERENT OWNER", cached, null).ownerLienScrapedAt, null);
  const emptyVerified = ownerSearchCacheUpdate("TEST OWNER", cached, { ownerLiens: [], scrapedAt: at.toISOString() });
  assert.deepEqual(emptyVerified.ownerLiens, []);
  assert.equal(emptyVerified.ownerLienScrapedAt, at.toISOString());
});
test("notify on the first primary failure, not only when both methods fail", () => {
  const first = updateMethodHealth(null, failure, at);
  assert.equal(first.notice, "first-failure");
  first.data.alertSentAt = at.toISOString();
  const again = updateMethodHealth(first.data, failure, at);
  assert.equal(again.notice, null);
  let data = again.data;
  for (let i = 0; i < 3; i++) data = updateMethodHealth(data, failure, at).data;
  assert.equal(data.failures, 5);
  assert.equal(updateMethodHealth(data, failure, at).notice, "repeated-failure");
  data.repeatAlertSentAt = at.toISOString();
  assert.equal(updateMethodHealth(data, failure, at).notice, null);
  assert.equal(data.failureMs, 7500);
});

test("recovery does not erase primary failures; invalid events and raw errors are not retained", () => {
  const recovered = updateMethodHealth(null, { ...failure, method: "firecrawl", outcome: "success", elapsedMs: 3000 }, at);
  assert.equal(recovered.notice, "recovered");
  assert.equal(recovered.data.successes, 1);
  assert.equal(updateMethodHealth(null, { ...failure, reason: "https://example.test?token=private" }, at).data.lastReason, "connection_or_source_error");
  assert.equal(isRetrievalAttempt({ ...failure, elapsedMs: -1 }), false);
  assert.equal(isRetrievalAttempt({ ...failure, method: "anything" }), false);
});

test("cache reset invalidates old failed states while retaining valid instruments and immutable extractions", async () => {
  const keys = ["00000000000001", "00000000000002", "00000000000003"];
  try {
    await pool.query(`INSERT INTO lien_cache(pin,documents_json,scraped_at,owner_liens_json,owner_lien_scraped_at)
      VALUES ($1,'[]','2026-11-01','[]','2026-11-01'),
      ($2,'[{"documentNumber":"TEST-IMMUTABLE"}]','2026-11-01','[{"documentNumber":"TEST-LIEN"}]','2026-11-01'),
      ($3,'[{"documentNumber":"TEST-VALID"}]','2026-11-08','[]','2026-11-08')
      ON CONFLICT(pin) DO UPDATE SET documents_json=EXCLUDED.documents_json,scraped_at=EXCLUDED.scraped_at,
      owner_liens_json=EXCLUDED.owner_liens_json,owner_lien_scraped_at=EXCLUDED.owner_lien_scraped_at`, keys);
    await resetFailedRecorderCaches();
    const result = await pool.query("SELECT * FROM lien_cache WHERE pin=ANY($1::text[]) ORDER BY pin", [keys]);
    assert.equal(result.rows[0].scraped_at, null);
    assert.equal(result.rows[0].owner_lien_scraped_at, null);
    assert.equal(result.rows[1].documents_json[0].documentNumber, "TEST-IMMUTABLE");
    assert.ok(result.rows[1].scraped_at);
    assert.ok(result.rows[1].owner_lien_scraped_at);
    assert.ok(result.rows[2].owner_lien_scraped_at, "New verified empty owner search retains its TTL");
  } finally { await pool.query("DELETE FROM lien_cache WHERE pin=ANY($1::text[])", [keys]); }
});

test.after(async () => { await pool.end(); });
