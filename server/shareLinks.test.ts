import assert from "node:assert/strict";
import test from "node:test";
import { buyerKeyFor, publicRunView, readReportKey, sharedKeyFor } from "./shareLinks";
process.env.SHARE_LINK_SECRET = "test-secret";

test("each signed key opens only its own report", () => {
  for (const key of [buyerKeyFor(568), sharedKeyFor(568).key]) {
    assert.equal(readReportKey(key)?.runId, 568);
    assert.equal(readReportKey(key.replace("568-", "569-")), null);
  }
});

test("a shared link lasts 30 days and its expiry cannot be edited", () => {
  const now = Date.UTC(2026, 11, 25), day = 86_400_000;
  const { key } = sharedKeyFor(568, now);
  assert.equal(readReportKey(key, now + 29 * day)?.expired, false);
  assert.equal(readReportKey(key, now + 31 * day)?.expired, true);
  const [id, expiry, sig] = key.split("-");
  assert.equal(readReportKey(`${id}-${Number(expiry) + 999999}-${sig}`, now), null);
  assert.equal(readReportKey(`${id}-${sig}`, now), null, "a shared key cannot be turned into a permanent one");
});

test("the buyer's own link does not expire", () => {
  assert.deepEqual(readReportKey(buyerKeyFor(568), Date.UTC(2040, 0, 1)), { kind: "buyer", runId: 568, expired: false });
});

test("a bare report number or a guessed key is refused", () => {
  for (const key of ["568", 568, "", null, undefined, "568-", `568-${"a".repeat(64)}`, `${buyerKeyFor(568)}0`]) {
    assert.equal(readReportKey(key), null, String(key));
  }
});

test("shared reports leave out the buyer and private notes", () => {
  const view = publicRunView({
    id: 1, address: "1 N State St", userId: "buyer@example.com", label: "Offer 2", lastFreeformDescription: "secret plan",
    lastReferralNeeds: ["lender"], lastProjectType: "Two-Flat",
    reportContext: { valuation: { purchasePrice: 1 }, funnelAnswers: { projectType: "Two-Flat", freeformDescription: "secret plan", referralNeeds: ["lender"] } },
  });
  assert.doesNotMatch(JSON.stringify(view), /buyer@example|secret plan|Offer 2|lender/);
  assert.equal(view.lastProjectType, "Two-Flat");
  assert.deepEqual(view.reportContext.valuation, { purchasePrice: 1 });
});
