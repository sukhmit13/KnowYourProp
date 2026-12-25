import test from "node:test";
import assert from "node:assert/strict";
import { listingNeedsRecheck, marketStatus } from "../shared/marketStatus";

const now = Date.parse("2026-12-25T12:00:00Z");
const snap = (s: object) => ({ statusLabel: "", checkedAt: "2026-12-24T12:00:00Z", sourceName: "Redfin", ...s });

test("on the market, for lease and under contract read plainly", () => {
  assert.equal(marketStatus(snap({ status: "active", listPrice: 500000 }), [], now)!.detail, "asking $500,000");
  assert.equal(marketStatus(snap({ status: "active", statusLabel: "For Lease" }), [], now)!.label, "For lease");
  const pending = marketStatus(snap({ status: "pending", statusLabel: "Contingent", listPrice: 1 }), [], now)!;
  assert.equal(pending.label, "Under contract");
  assert.match(pending.detail!, /^contingent/);
});

test("a recent sale says whether the county shows it yet", () => {
  const s = snap({ status: "off_market", soldDate: "2026-12-10", soldPrice: 615000 });
  assert.equal(marketStatus(s, [{ saleDate: "2019-05-01T00:00:00.000" }], now)!.detail, "$615,000 · not in county sale records yet");
  assert.equal(marketStatus(s, [{ saleDate: "2026-12-08T00:00:00.000" }], now)!.detail, "$615,000 · also in county sale records");
  assert.equal(marketStatus(s, undefined, now)!.detail, "$615,000", "no claim when county records did not answer");
  assert.equal(marketStatus(s, [], now)!.label, "Sold Dec 10, 2026");
});

test("a month-only date, or one only in the label, still counts", () => {
  assert.equal(marketStatus(snap({ status: "off_market", soldDate: "2026-10" }), [], now)!.label, "Sold Oct 2026");
  assert.equal(marketStatus(snap({ status: "off_market", statusLabel: "Sold Mar 2026" }), [], now)!.label, "Sold Mar 2026");
});

test("old sales, withdrawn listings and impossible dates are not called sold", () => {
  for (const s of [{ soldDate: "2017-04-01" }, { statusLabel: "Delisted" }, { soldDate: "2027-03-01" }, { soldDate: "unknown" }])
    assert.equal(marketStatus(snap({ status: "off_market", ...s }), [], now)!.state, "not_listed");
  assert.equal(marketStatus(null), null);
});

test("only an on-market answer older than two weeks is looked up again", () => {
  const old = "2026-12-01T00:00:00Z";
  assert.equal(listingNeedsRecheck({ status: "pending", checkedAt: old }, now), true);
  assert.equal(listingNeedsRecheck({ status: "active", checkedAt: "2026-12-20T00:00:00Z" }, now), false);
  assert.equal(listingNeedsRecheck({ status: "off_market", checkedAt: old }, now), false);
});
