import test from "node:test";
import assert from "node:assert/strict";
import { listingAsShown, listingNeedsRecheck, marketStatus, newestListing, reconcileListing } from "../shared/marketStatus";

const now = Date.parse("2026-12-25T12:00:00Z");
const snap = (s: object) => ({ statusLabel: "", checkedAt: "2026-12-24T12:00:00Z", sourceName: "Redfin", ...s });

test("on the market, for lease and under contract read plainly", () => {
  assert.equal(marketStatus(snap({ status: "active", listPrice: 500000 }), [], now)!.detail, "asking $500,000");
  assert.equal(marketStatus(snap({ status: "active", statusLabel: "For Lease" }), [], now)!.label, "For lease");
  const pending = marketStatus(snap({ status: "pending", statusLabel: "Contingent", listPrice: 1 }), [], now)!;
  assert.equal(pending.label, "Under contract");
  assert.match(pending.detail!, /^contingent/);
});

test("a neighbor's sale on a listing page is never repeated as this property's", () => {
  // Redfin's page for this address carries a card for another street marked "SOLD OCT 5, 2026".
  const county = [{ saleDate: "2013-11-01T00:00:00.000" }, { saleDate: "2001-09-01T00:00:00.000" }];
  const s = snap({ status: "off_market", statusLabel: "Sold Oct 2026", soldDate: "2026-10-05", soldPrice: 1200000,
    whyHistorical: "Redfin shows it sold on Oct 5, 2026. No newer listing was found.", remarksSummary: "Sold as-is with tenants in place.", keyFacts: ["Sold Oct 5, 2026 for $1,200,000", "Built 1879"] });
  for (const sales of [county, [], undefined, null]) {
    assert.deepEqual([marketStatus(s, sales, now)!.state, marketStatus(s, sales, now)!.detail], ["not_listed", null]);
    const shown: any = listingAsShown(s, sales);
    assert.deepEqual([shown.soldDate, shown.soldPrice, shown.statusLabel, shown.whyHistorical, shown.keyFacts], [null, null, "Off market", "No newer listing was found.", ["Built 1879"]]);
    assert.equal(shown.remarksSummary, "Sold as-is with tenants in place.");
  }
  const real = snap({ status: "off_market", soldDate: "2013-11-22", soldPrice: 475000 });
  assert.equal(listingAsShown(real, county), real, "a sale the county has is kept");
  const active = snap({ status: "active", keyFacts: ["Last sold in 2013"] });
  assert.equal(listingAsShown(active, county), active);
});

test("a recent sale says whether the county shows it yet", () => {
  const s = snap({ status: "off_market", soldDate: "2026-12-10", soldPrice: 615000, wasOnMarket: true });
  assert.equal(marketStatus(s, [{ saleDate: "2019-05-01T00:00:00.000" }], now)!.detail, "$615,000 · not in county sale records yet");
  assert.equal(marketStatus(s, [{ saleDate: "2026-12-08T00:00:00.000" }], now)!.detail, "$615,000 · also in county sale records");
  assert.equal(marketStatus(s, undefined, now)!.detail, "$615,000", "no claim when county records did not answer");
  assert.equal(marketStatus(s, [], now)!.label, "Reported sold Dec 10, 2026");
  assert.equal(marketStatus({ ...s, wasOnMarket: undefined }, [{ saleDate: "2026-12-08T00:00:00.000" }], now)!.label, "Sold Dec 10, 2026");
});

test("a month-only date, or one only in the label, still counts", () => {
  assert.equal(marketStatus(snap({ status: "off_market", soldDate: "2026-10" }), [{ saleDate: "2026-10-20" }], now)!.label, "Sold Oct 2026");
  assert.equal(marketStatus(snap({ status: "off_market", statusLabel: "Sold Mar 2026" }), [{ saleDate: "2026-03-09" }], now)!.label, "Sold Mar 2026");
});

test("old sales, withdrawn listings and impossible dates are not called sold", () => {
  for (const s of [{ soldDate: "2017-04-01" }, { statusLabel: "Delisted" }, { soldDate: "2027-03-01" }, { soldDate: "unknown" }])
    assert.equal(marketStatus(snap({ status: "off_market", ...s }), [], now)!.state, "not_listed");
  assert.equal(marketStatus(null), null);
});

test("on-market answers are looked up again daily, others less often", () => {
  const days = (n: number) => new Date(now - n * 864e5).toISOString();
  const due = (s: object, n: number) => listingNeedsRecheck(snap({ ...s, checkedAt: days(n) }), now);
  for (const status of ["active", "pending"]) {
    assert.equal(due({ status }, 0.5), false);
    assert.equal(due({ status }, 1), true);
  }
  assert.equal(due({ status: "not_found" }, 6), false);
  assert.equal(due({ status: "not_found" }, 7), true);
  assert.equal(due({ status: "off_market", soldDate: "2026-11-01", wasOnMarket: true }, 20), false);
  assert.equal(due({ status: "off_market", soldDate: "2026-11-01", wasOnMarket: true }, 30), true);
  assert.equal(due({ status: "off_market", soldDate: "2026-11-01" }, 7), true, "a sale nothing backs is looked at again sooner");
});

test("one empty search does not erase an on-market status, but two weeks of them do", () => {
  const was = snap({ status: "pending", listPrice: 625000, checkedAt: "2026-12-20T18:00:00Z" }) as any;
  const kept = reconcileListing(was, { status: "not_found", checkedAt: "2026-12-25T11:00:00Z" } as any);
  assert.equal(marketStatus(kept, [], now)!.label, "Under contract");
  assert.equal(marketStatus(kept, [], now)!.detail, "asking $625,000 · not found again on Dec 25");
  assert.equal(listingNeedsRecheck(kept, now), false, "the empty search counts as today's look");
  assert.equal(reconcileListing(kept, { status: "not_found", checkedAt: "2027-01-04T11:00:00Z" } as any).status, "not_found");
  assert.equal(reconcileListing(kept, { status: "off_market", checkedAt: "2026-12-26T11:00:00Z" } as any).status, "off_market");
  const again = reconcileListing(kept, { status: "active", checkedAt: "2026-12-26T11:00:00Z" } as any);
  assert.equal(again.unconfirmedAt, undefined);
  assert.equal(newestListing([null, was, kept]), kept);
});
