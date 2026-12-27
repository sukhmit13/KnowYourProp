import assert from "node:assert/strict";
import test from "node:test";
import { headerListing, listingAsShown, marketStatus } from "../shared/marketStatus";
import { likelyCashSale } from "../shared/recorderFilingDetails";

const now = Date.parse("2026-12-25T12:00:00Z");
const listing = (over: object = {}): any => ({ status: "active", statusLabel: "Active", listPrice: 625000, listedDate: "2026-10-01", checkedAt: "2026-12-10T12:00:00Z", sourceName: "Redfin", ...over });
const sale = (over: object = {}) => ({ saleDate: "2026-12-05", salePrice: 610000, docNo: "1", deedType: "Warranty Deed", dateIsExact: true, fromState: true, recordUrl: "https://data.illinois.gov/x", ...over });

test("a listing becomes sold when the parcel's own deed is recorded after it was listed", () => {
  const status = marketStatus(listing(), [sale()], now)!;
  assert.deepEqual([status.state, status.label, status.detail, status.sourceName], ["sold", "Sold Dec 5, 2026", "$610,000 · from the state's transfer filing", "Illinois transfer filing"]);
  assert.deepEqual(headerListing(listing(), [sale()], now).shown, { label: "Sold Dec 5, 2026", price: "$610,000", checkedAt: null });
  assert.equal(marketStatus(listing({ status: "not_found", wasOnMarket: true }), [sale()], now)!.state, "sold", "it has since left the listing sites");
  assert.match(marketStatus(listing(), [sale({ parcelsInSale: 3 })], now)!.detail!, /one price for several parcels/);
});

test("a deed that is not the listing's own sale changes nothing", () => {
  for (const [why, over] of [["before it was listed", { saleDate: "2026-08-01" }], ["a gift", { salePrice: 0 }], ["$10", { salePrice: 10 }], ["relatives", { relatedParties: true }], ["not a market deed", { nonMarketDeed: true }],
    ["foreclosure", { saleKind: "Foreclosure or Court Sale" }], ["quit claim", { deedType: "Quit Claim Deed" }], ["only the month is known", { dateIsExact: false }]] as const) {
    const l = listing();
    assert.equal(listingAsShown(l, [sale(over)]), l, why);
  }
  const lease = listing({ statusLabel: "For Lease" });
  assert.equal(listingAsShown(lease, [sale()]), lease, "a lease does not end with a deed");
  const again = listing({ listedDate: "2026-01-01", checkedAt: "2026-12-20T12:00:00Z" });
  assert.equal(listingAsShown(again, [sale({ saleDate: "2026-03-01" })]), again, "still for sale nine months later: listed again");
});

const deed = (date: string) => [{ saleDate: date, salePrice: 610000, buyerName: "EXAMPLE BUYER", sellerName: "EXAMPLE SELLER", dateIsExact: true, docNo: "1" }] as any;
const mortgage = (date: string, grantor = "EXAMPLE BUYER") => ({ documents: [{ category: "mortgage", documentType: "MORTGAGE", recordedDate: date, grantor, documentNumber: "9" }] });
test("likely cash needs a finished wait and no mortgage at all around the sale", () => {
  assert.equal(likelyCashSale({}, {}, deed("2026-06-01"), now)?.year, 2026);
  assert.equal(likelyCashSale(mortgage("2026-06-20"), {}, deed("2026-06-01"), now), null);
  assert.equal(likelyCashSale(mortgage("2026-07-25", "SOMEONE ELSE"), {}, deed("2026-06-01"), now), null, "a loan under another name still casts doubt");
  assert.equal(likelyCashSale({}, {}, deed("2026-12-01"), now), null, "too soon to know");
  assert.equal(likelyCashSale({}, {}, [], now), null);
});
