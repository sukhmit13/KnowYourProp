import { currentListingHint } from "./listingSnapshot";
import test from "node:test";
import assert from "node:assert/strict";
import { daysToSale, listingNeedsRecheck, headerListing, needsSecondSource } from "../shared/marketStatus";
import { askSecondSource, readSecondSource, stillForSale, isOtherListing, withMissingFacts, withPage, withSecondSource } from "./listingSecondSource";
import { applyStatusCheck } from "./listingStatus";
import { listingNumbers } from "./listingAddress";

const now = Date.parse("2026-12-26T18:00:00Z"), checkedAt = "2026-12-26T15:00:00Z";
const second = { name: "RentCast", kind: "sale", state: "active", price: 525000, listedDate: "2026-12-01T00:00:00.000Z", lastSeenAt: "2026-12-26T06:00:00Z", checkedAt };
const listing = (over: object = {}): any => ({ status: "active", statusLabel: "Active", listPrice: 525000, listedDate: "2026-12-01", checkedAt, secondSource: second, ...over });
const top = (l: any, county: any = [{ saleDate: "2013-11-01" }]) => headerListing(l, county, now);

test("for sale is stated only when two sources agree today and no deed followed", () => {
  assert.deepEqual(top(listing()).shown, { label: "For sale", price: "$525,000", checkedAt });
  const hidden: [string, any, any?][] = [
    ["not found again", listing({ unconfirmedAt: checkedAt })],
    ["over a day old", listing({ checkedAt: "2026-12-25T17:00:00Z" })],
    ["no date", listing({ checkedAt: undefined })],
    ["never asked", listing({ secondSource: undefined })],
    ["did not answer", listing({ secondSource: { ...second, state: "unavailable" } })],
    ["second answer is old", listing({ secondSource: { ...second, checkedAt: "2026-12-25T10:00:00Z" } })],
    ["has no listing", listing({ secondSource: { ...second, state: "none" } })],
    ["no longer listed", listing({ secondSource: { ...second, state: "inactive" } })],
    ["not seen for days", listing({ secondSource: { ...second, lastSeenAt: "2026-12-22T06:00:00Z" } })],
    ["last seen unknown", listing({ secondSource: { ...second, lastSeenAt: null } })],
    ["a rental answer", listing({ secondSource: { ...second, kind: "lease" } })],
    ["sold since listed", listing(), [{ saleDate: "2026-12-15" }]],
    ["recent deed, no listing date", listing({ listedDate: null, secondSource: { ...second, listedDate: null } }), [{ saleDate: "2026-11-10" }]],
    ["county did not answer", listing(), null],
    ["under contract", listing({ status: "pending", statusLabel: "Under contract" })],
  ];
  for (const [name, one, county] of hidden) {
    const { shown, why } = headerListing(one, county === null ? undefined : county ?? [], now);
    assert.equal(shown, null, name);
    assert.ok(why, `${name}: says what was missing`);
  }
});

test("off market and never listed say nothing at the top", () => {
  for (const status of ["off_market", "not_found"]) assert.deepEqual(top(listing({ status })), { shown: null, why: null });
  assert.deepEqual(top(null), { shown: null, why: null });
});

test("sold needs the county's deed, and never carries the listing site's price", () => {
  const sold = listing({ status: "off_market", soldDate: "2026-12-10", soldPrice: 615000, wasOnMarket: true, checkedAt: "2026-12-12T00:00:00Z" });
  assert.deepEqual(top(sold, [{ saleDate: "2026-12-08" }]).shown, { label: "Sold Dec 10, 2026", price: null, checkedAt: null });
  assert.equal(top(sold, []).shown, null);
  assert.equal(top(sold, undefined).shown, null);
});

test("the price shows only when both sources give the same one today", () => {
  assert.equal(top(listing({ secondSource: { ...second, price: 499000 } })).shown!.price, null);
  const kept: any = applyStatusCheck(listing({ checkedAt: "2026-12-25T10:00:00Z" }), { status: "active", listPrice: null, checkedAt } as any);
  assert.deepEqual([kept.listPrice, kept.priceSeenAt], [525000, "2026-12-25T10:00:00Z"], "an old price keeps the day it was seen");
  assert.equal(top({ ...kept, secondSource: second }).shown!.price, null);
  const seen: any = applyStatusCheck(kept, { status: "active", listPrice: 510000, checkedAt } as any);
  assert.deepEqual([seen.listPrice, seen.priceSeenAt], [510000, checkedAt]);
});

test("the second source is read for this address and unit only", () => {
  const row = (over: object) => ({ formattedAddress: "522 N Claremont Ave, Chicago, IL 60612", status: "Active", price: 525000, removedDate: null, lastSeenDate: "2026-12-26T06:00:00Z", ...over });
  const read = (rows: any, address = "522 N Claremont Ave, Chicago, IL 60612") => readSecondSource(rows, address, "sale", checkedAt).state;
  assert.equal(read([row({})]), "active");
  assert.equal(read([row({ status: "Inactive" })]), "inactive");
  assert.equal(read([row({ removedDate: "2026-12-20" })]), "inactive");
  assert.equal(read([]), "none");
  assert.equal(read([row({ formattedAddress: "524 N Claremont Ave, Chicago, IL 60612" })]), "none", "next door");
  assert.equal(read([row({ formattedAddress: "522 S Claremont Ave, Chicago, IL 60612" })]), "none", "south, not north");
  assert.equal(read([row({ formattedAddress: "522 N Claremont Ave, Unit 2, Chicago, IL 60612" })]), "none", "one unit is not the building");
  assert.equal(read([row({})], "522 N Claremont Ave Unit 2, Chicago, IL 60612"), "none", "the building is not one unit");
  assert.equal(read([row({ formattedAddress: "522 N Claremont Ave, Apt 2, Chicago, IL 60612" })], "522 N Claremont Ave Unit 2, Chicago, IL 60612"), "active");
  assert.equal(read([row({ status: "Active", lastSeenDate: "2025-01-01" }), row({ status: "Inactive" })]), "inactive", "the newest record decides");
  assert.equal(read({ error: "x" }), "unavailable");
});

test("it is not asked about contracts, unconfirmed leases or settled sales, and a failure is never read as off market", async () => {
  const urls: string[] = [];
  const answer = (status: number, body: any = []) => async (url: string) => { urls.push(url); return { ok: status === 200, status, json: async () => body }; };
  const soldLately = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
  for (const quiet of [listing({ status: "pending" }), listing({ status: "pending", unconfirmedAt: checkedAt }), listing({ statusLabel: "For Lease", unconfirmedAt: checkedAt }),
    listing({ status: "off_market", statusLabel: "Sold", soldDate: soldLately, daysOnMarket: 12, wasOnMarket: true, checkedAt: new Date().toISOString() })])
    assert.equal((await withSecondSource("1 N State St", quiet, answer(200))).secondSource, undefined);
  assert.equal(urls.length, 0);
  assert.equal((await askSecondSource("1 N State St", "sale", answer(404))).state, "none");
  assert.equal((await askSecondSource("1 N State St", "sale", answer(429))).state, "unavailable");
  assert.equal((await askSecondSource("1 N State St", "sale", async () => { throw new Error("down"); })).state, "unavailable");
  await withSecondSource("1 N State St", listing({ statusLabel: "For Lease" }), answer(200));
  assert.match(urls.at(-1)!, /listings\/rental\/long-term\?address=1%20N%20State%20St/);
});

test("a missing or failed second answer is asked again without paying for the search again", () => {
  assert.equal(needsSecondSource(listing({ secondSource: undefined }), now), true);
  assert.equal(needsSecondSource(listing(), now), false);
  assert.equal(needsSecondSource(listing({ status: "not_found", secondSource: undefined }), now), true, "a saved 'not listed' that nobody double-checked");
  assert.equal(needsSecondSource(listing({ status: "off_market", secondSource: { ...second, state: "none" } }), now), false);
  const failed = (at: string) => needsSecondSource(listing({ secondSource: { ...second, state: "unavailable", checkedAt: at } }), now);
  assert.deepEqual([failed("2026-12-26T17:55:00Z"), failed("2026-12-26T17:00:00Z")], [false, true]);
});

test("'not listed' is not repeated while the second source sees the home for sale", async () => {
  const today = new Date().toISOString(), address = "10 N Sample St, Chicago, IL 60601";
  const row = (over: object = {}) => ({ formattedAddress: address, status: "Active", price: 510000, removedDate: null, listedDate: "2026-12-01T00:00:00Z", lastSeenDate: today, ...over });
  const ask = (rows: any[]) => async () => ({ ok: true, status: 200, json: async () => rows });
  const missed = listing({ status: "off_market", statusLabel: "Delisted", whyHistorical: "No newer listing found.", secondSource: undefined, checkedAt: "2026-12-20T00:00:00Z", keyFacts: ["Side drive"] });
  const found: any = await withSecondSource(address, missed, ask([row()]));
  assert.deepEqual([found.status, found.listPrice, found.onlySecondSource, found.whyHistorical, found.keyFacts[0]], ["active", 510000, true, null, "Side drive"]);
  assert.equal(found.detailsCheckedAt, "2026-12-20T00:00:00Z");
  const header = headerListing(found, [], Date.now());
  assert.equal(header.shown, null, "one source alone never reaches the top of a report");
  assert.match(header.why!, /RentCast/);
  const never = { ...missed, status: "not_found", keyFacts: [], remarksSummary: null, sourceUrl: null, sourceName: null, listedDate: null };
  const bare: any = await withSecondSource(address, never, ask([row({ mlsNumber: "12000001", propertyType: "Single Family", bedrooms: 3, bathrooms: 1, squareFootage: 1500, listingAgent: { name: "Pat Sample" } })]));
  assert.deepEqual([bare.sourceName, bare.listedDate, bare.keyFacts], ["RentCast", "2026-12-01", ["Single Family", "3 bedrooms, 1 bath", "1,500 square feet", "MLS# 12000001"]]);
  assert.doesNotMatch(JSON.stringify(bare), /Pat Sample/, "no agent names");
  assert.equal(listingNumbers(bare, address).mls, "12000001", "the second search looks for that number");
  const { home: _home, ...oldAnswer } = bare.secondSource;
  assert.equal(needsSecondSource({ ...bare, secondSource: oldAnswer }), true, "saved without the home's facts: asked again when the report opens");
  assert.equal(needsSecondSource(bare), false, "asked once");
  const filled: any = await withSecondSource(address, { ...bare, keyFacts: [], sourceName: null, secondSource: oldAnswer }, ask([row({ mlsNumber: "12000001", squareFootage: 1500 })]));
  assert.deepEqual([filled.sourceName, filled.keyFacts.includes("1,500 square feet")], ["RentCast", true]);
  const dropped: any = await withSecondSource(address, bare, ask([]));
  assert.deepEqual([dropped.status, dropped.onlySecondSource], ["not_found", undefined], "its only source dropped it");
  const page: any = { ...bare, onlySecondSource: undefined, sourceUrl: "https://www.redfin.com/x", keyFacts: ["3 bedrooms, 1 bath", "MLS# 12000001"], squareFeet: null, claims: [] };
  assert.deepEqual(withMissingFacts(page).keyFacts.slice(2), ["1,500 square feet (RentCast)"], "only what the page left out, credited");
  assert.equal(withMissingFacts(withMissingFacts(page)).keyFacts.length, 3, "added once");
  const agreed: any = applyStatusCheck(found, { status: "active", statusLabel: "Active", listPrice: 510000, checkedAt: today } as any);
  assert.deepEqual(headerListing(agreed, [], Date.now()).shown, { label: "For sale", price: "$510,000", checkedAt: today }, "a second search that finds it settles it");
  for (const [name, rows] of [["gone", [row({ status: "Inactive" })]], ["not seen for days", [row({ lastSeenDate: "2026-11-01T00:00:00Z" })]], ["never listed", []]] as [string, any[]][])
    assert.equal((await withSecondSource(address, missed, ask(rows))).status, "off_market", name);
  const closed = { ...listing({ status: "off_market" }), soldDate: "2026-12-10" };
  assert.equal(stillForSale(closed, { ...second, checkedAt } as any).status, "off_market", "a reported sale of this listing stands");
});

test("a 'not listed' from before hidden addresses were recognized is looked up once more", () => {
  const saved = (checkedAt: string, sourceUrl: string | null) => ({ status: "not_found", statusLabel: "No listing found", sourceUrl, checkedAt });
  const now = Date.parse("2026-12-28T12:00:00Z"), url = "https://www.redfin.com/IL/Chicago/10-N-Sample-St-60601/home/555";
  assert.equal(listingNeedsRecheck(saved("2026-12-25T12:00:00Z", url), now), true);
  assert.equal(listingNeedsRecheck(saved("2026-12-25T12:00:00Z", null), now), false, "nothing known to recognize it by");
  assert.equal(listingNeedsRecheck(saved("2026-12-28T05:00:00Z", url), now), false);
});

test("the page found with the second source's facts must be that listing, not an older one", () => {
  const second: any = { name: "RentCast", kind: "sale", state: "active", price: 900_000, listedDate: "2026-12-01", lastSeenAt: "2026-12-28", checkedAt: "2026-12-28T04:00:00Z",
    home: { mls: "12000009", propertyType: "Single Family", beds: 5, baths: 3, squareFeet: 3000, lotSquareFeet: 3000, yearBuilt: 2026, daysOnMarket: 27 } };
  const listing: any = { status: "active", statusLabel: "For sale", onlySecondSource: true, secondSource: second, listPrice: 900_000, keyFacts: [], remarksSummary: null, checkedAt: second.checkedAt };
  const page = (more: any): any => ({ status: "active", statusLabel: "Active", sourceUrl: "https://example.com/1", listPrice: 900_000, bedrooms: 5, squareFeet: 3000, listedDate: null, daysOnMarket: null, keyFacts: [], remarksSummary: "New house.", checkedAt: "2026-12-28T04:01:00Z", ...more });
  assert.equal(withPage(listing, page({ listPrice: 200_000, bedrooms: null, squareFeet: null, remarksSummary: "Vacant lot." })), listing, "the lot before the house");
  assert.equal(withPage(listing, null), listing);
  const web = (more: any): any => page({ secondSource: second, ...more });
  assert.equal(isOtherListing(web({ listPrice: 200_000, bedrooms: null, listedDate: "2024-11-22" })), true, "the lot's old listing is not today's");
  assert.equal(isOtherListing(web({ listPrice: 200_000, bedrooms: null, listedDate: "2026-12-20" })), false, "the web's is newer");
  assert.equal(isOtherListing(web({ listPrice: 850_000 })), false, "a price cut");
  assert.equal(isOtherListing(web({ listPrice: 200_000 })), false, "the same home");
  const same: any = withPage(listing, page({}));
  assert.deepEqual([same.onlySecondSource, same.remarksSummary, same.listPrice, same.daysOnMarket], [undefined, "New house.", 900_000, 27]);
  const older: any = withPage(listing, page({ listPrice: 950_000, keyFacts: ["Listed for $950,000", "Roof deck"], remarksSummary: "New house. Asking $950,000." }));
  assert.deepEqual([older.onlySecondSource, older.listPrice, older.keyFacts, older.remarksSummary], [true, 900_000, ["Roof deck"], "New house."], "its description, not its price or its word that it is for sale");
  const hint = currentListingHint("10 N Sample St, Chicago, IL", listing);
  assert.match(hint, /new construction 5 bedroom Single Family \$900,000/);
  assert.equal(currentListingHint("10 N Sample St, Chicago, IL", { ...listing, onlySecondSource: undefined }), "");
});

test("a sold home is asked once for its listing date, and the days are only counted when the dates fit", async () => {
  const old = listing({ status: "off_market", statusLabel: "Sold", soldDate: "2025-11-17", listedDate: null, daysOnMarket: null, secondSource: undefined });
  let asked = 0;
  const answer = (over: object) => async () => { asked++; return { ok: true, status: 200, json: async () => [{ formattedAddress: "10 N Sample St, Chicago, IL 60601", status: "Inactive", price: 200000, listedDate: "2025-09-18T00:00:00.000Z", lastSeenDate: "2025-11-10T00:00:00.000Z", ...over }] }; };
  const read: any = await withSecondSource("10 N Sample St, Chicago, IL 60601", old, answer({}));
  assert.deepEqual([read.status, read.daysToSale, read.secondSource.state, asked], ["off_market", 60, "inactive", 1]);
  assert.equal(needsSecondSource(read), false, "asked once, not on every visit");
  const later: any = await withSecondSource("10 N Sample St, Chicago, IL 60601", old, answer({ status: "Active", listedDate: "2026-03-01T00:00:00.000Z" }));
  assert.equal(later.daysToSale, undefined, "listed again after the sale");
  assert.equal(daysToSale("2025-11", read.secondSource), null, "a month is not a day");
  assert.equal(daysToSale("2025-11-17", { ...read.secondSource, listedDate: "2021-01-01" }), null, "an older listing");
  assert.equal(daysToSale("2025-11-17", { ...read.secondSource, kind: "lease" }), null);
});
