import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "./db";
import { buildMarket, getLeaseMarket, getOwnListings, ownListings, readLeaseMarket, readZip, saleHere, sameStreet, toSaved, toSavedSale, zipsWithinReach } from "./loopnet";
import { medianRent } from "../shared/leaseMarket";

const at = { lat: 41.9033, lon: -87.6764 }, home = "1941 W Division St, Chicago, IL 60622";
const row = (over: any = {}) => ({
  listingId: "1", searchType: "for-lease", address: "2028 W Division St", zip: "60622", latitude: 41.9034, longitude: -87.6785, url: "https://www.loopnet.com/Listing/x/1/",
  priceText: "$45.00 SF/YR", price: 45, priceUnit: "SF/YR", buildingSizeSf: 1271, propertyType: "Retail", dateOnMarket: "6/5/2026", facts: {}, spaces: [], searchTotal: 2, ...over,
});

test("only facts are kept from a listing", () => {
  const saved = toSaved(row({ description: "words", photos: ["p"], imageUrl: "i", brokerName: "b", brokerPhone: "1" }))!;
  assert.deepEqual(Object.keys(saved).sort(), ["address", "id", "lat", "lon", "onMarket", "rent", "rentText", "size", "spaces", "url", "use", "zip"]);
  assert.equal(saved.onMarket, "2026-06-05");
  assert.equal(toSaved(row({ url: "javascript:alert(1)" }))!.url, null);
  assert.equal(toSaved(row({ searchType: "for-sale" })), null);
});

test("rents keep their range, months become years, and anything else is left in LoopNet's words", () => {
  const rent = (over: any) => toSaved(row(over))!.rent;
  assert.deepEqual(rent({}), { low: 45, high: 45 });
  assert.deepEqual(rent({ priceText: "$20.00 - $25.50 SF/YR", price: 20 }), { low: 20, high: 25.5 });
  assert.deepEqual(rent({ priceText: "$2.00 SF/MO", price: 2, priceUnit: "SF/MO" }), { low: 24, high: 24 });
  assert.deepEqual(rent({ spaces: [{ rentPerSfYear: 19 }, { rentPerSfYear: 30 }, {}] }), { low: 19, high: 30 });
  assert.equal(rent({ priceText: "$1,500 /MO", price: 1500, priceUnit: "MO" }), null);
  assert.equal(rent({ priceText: "Price Upon Request", price: null, priceUnit: null }), null);
});

test("the size is the space for lease, never the whole building's", () => {
  const size = (over: any) => toSaved(row(over))!.size;
  assert.deepEqual(size({ facts: { "Total Space Available": "1,271 SF" } }), { low: 1271, high: 1271 });
  assert.deepEqual(size({ buildingSizeSf: 73132, spaces: [{ sizeMinSf: 500, sizeMaxSf: 7323 }] }), { low: 500, high: 7323 });
  assert.equal(size({ facts: { "Building Size": "1,271 SF" } }), null);
  assert.equal(size({}), null);
  assert.deepEqual(size({ facts: { "Building Size": "9,000 SF" } }), { low: 1271, high: 1271 });
});

test("listings from the wrong part of the city are no answer, and neither is an empty one", () => {
  const far = Array.from({ length: 9 }, (_, i) => row({ listingId: `f${i}`, zip: "60607" }));
  assert.equal(readZip("60622", [row(), ...far]), null);
  assert.equal(readZip("60622", []), null);
  assert.deepEqual([readZip("60622", [row(), row()])!.items.length, readZip("60622", [row()])!.total], [1, 2]);
});

test("a listing across a ZIP line is within reach", () => {
  const zips = zipsWithinReach(at.lat, at.lon, "60622");
  assert.ok(zips.includes("60622") && zips.includes("60642"), zips.join());
  assert.ok(!zips.includes("60619") && zips.length <= 5, zips.join());
});

test("street and building matching", () => {
  assert.deepEqual(sameStreet("1939-1943 W Division St", home), { street: true, here: true });
  assert.deepEqual(sameStreet("1940-1944 W Division St", home), { street: true, here: false });
  assert.deepEqual(sameStreet("1941 N Division St", home), { street: false, here: false });
  assert.deepEqual(sameStreet("544 E 79th Pl", "544 E 79th St, Chicago, IL"), { street: false, here: false });
  assert.deepEqual(sameStreet("544 East 79th Street", "544 E 79th St Unit 2, Chicago, IL"), { street: true, here: true });
  assert.deepEqual(sameStreet("Halsted & Blackhawk St", home), { street: false, here: false });
});

test("closest first, unpriced kept but out of the median, out of reach left out, gaps named", () => {
  const items = [row(), row({ listingId: "2", address: "1928 W Division St", longitude: -87.6761, priceText: "Price Upon Request", price: null, priceUnit: null }),
    row({ listingId: "3", latitude: 41.93 }), row({ listingId: "4", latitude: null })].map((r) => toSaved(r)!);
  const market = buildMarket([{ zip: "60622", saved: { items, total: 6, ts: Date.now() } }, { zip: "60642", saved: null }], at.lat, at.lon, home);
  assert.deepEqual(market.listings.map((l) => l.id), ["2", "1"]);
  assert.equal(medianRent(market.listings), 45);
  assert.deepEqual([market.missingZips, market.unplaced, market.notReturned, market.status], [["60642"], 1, 2, "complete"]);
});

test("each ZIP is paid for once, shared, and a failure never reads as nothing nearby", async () => {
  const realFetch = globalThis.fetch, token = process.env.APIFY_API_TOKEN, wipe = () => pool.query("DELETE FROM rentcast_cache WHERE cache_key LIKE 'loopnet:606%:lease:v2'").catch(() => {});
  const started: string[] = [];
  let done = false;
  process.env.APIFY_API_TOKEN = "secret";
  globalThis.fetch = (async (url: any, o: any = {}) => {
    const u = String(url), json = (b: unknown) => new Response(JSON.stringify(b));
    assert.ok(!u.includes("secret"));
    if (o.method === "POST") {
      const zip = /il-(\d{5})/.exec(o.body)![1];
      started.push(zip);
      return zip === "60647" ? new Response("", { status: 402 }) : json({ data: { id: zip, defaultDatasetId: zip } });
    }
    if (u.includes("actor-runs")) return json({ data: { status: done ? "SUCCEEDED" : "RUNNING" } });
    const zip = /datasets\/(\d+)/.exec(u)![1];
    return json(zip === "60622" ? [row()] : []);
  }) as any;
  try {
    await wipe();
    const ask = () => getLeaseMarket(at.lat, at.lon, "60622", home);
    const [first] = await Promise.all([ask(), ask()]);
    assert.equal(first.status, "pending");
    const paid = started.length;
    assert.equal(new Set(started).size, paid);
    done = true;
    const ready = await ask();
    assert.equal(ready.status, "complete");
    assert.deepEqual([ready.listings.length, ready.zips], [1, ["60622"]]);
    assert.ok(ready.missingZips.includes("60642"));
    await ask();
    assert.equal(started.length, paid);
    assert.equal((await readLeaseMarket(at.lat, at.lon, "60622"))!.listings.length, 1);
    assert.equal(await readLeaseMarket(41.7, -87.55, "60617"), null);
  } finally {
    globalThis.fetch = realFetch;
    if (token === undefined) delete process.env.APIFY_API_TOKEN; else process.env.APIFY_API_TOKEN = token;
    await wipe();
  }
});

const sale = (over: any = {}) => toSavedSale(row({ searchType: "for-sale", listingId: "s1", address: "1941 W Division St", price: 1800000, parcelNumber: "17-06-400-008-0000", listingType: "PropertyForSale", ...over }))!;
test("this property's sale listing is tied by PIN first, and a range on another parcel is the neighbor", () => {
  const pin = "17064000080000";
  assert.deepEqual(sale().pins, [pin]);
  assert.equal(saleHere(sale({ address: "1939 W Division St" }), home, [pin]), "pin");
  assert.equal(saleHere(sale({ parcelNumber: null }), home, [pin]), "address");
  assert.equal(saleHere(sale({ address: "1935-1945 W Division St", parcelNumber: "17-06-400-009-0000" }), home, [pin]), null);
  assert.equal(saleHere(sale({ address: "1943 W Division St", parcelNumber: null }), home, [pin]), null);
  assert.equal(ownListings(home, [pin], [sale({ listingType: "ConsolidatedCondosForSale" })])[0].condo, true);
});

test("a listed property is read again after a day, one that is not after a week", async () => {
  const realFetch = globalThis.fetch, token = process.env.APIFY_API_TOKEN, zip = "60699";
  const put = (kind: string, items: any[], days: number) => pool.query(
    `INSERT INTO rentcast_cache (cache_key, cache_type, data, fetched_at) VALUES ($1,'commercial-loopnet',$2::jsonb,0) ON CONFLICT (cache_key) DO UPDATE SET data = EXCLUDED.data`,
    [`loopnet:${zip}:${kind}`, JSON.stringify({ items, ts: Date.now() - days * 86_400_000 })]);
  let started = 0;
  process.env.APIFY_API_TOKEN = "secret";
  globalThis.fetch = (async () => { started++; return new Response(JSON.stringify({ data: { id: "r", defaultDatasetId: "d" } })); }) as any;
  try {
    await put("lease:v2", [toSaved(row())], 2); await put("sale:v1", [sale()], 2);
    const other = await getOwnListings(zip, "100 N State St, Chicago", []);
    assert.deepEqual([other.listings.length, other.status, started], [0, "complete", 0]);
    const own = await getOwnListings(zip, home, []);
    assert.deepEqual([own.listings.length, own.sale.pending, own.lease.pending, started], [1, true, false, 1]);
    assert.ok(own.sale.checkedAt);
    started = 0;
    const flats = await getOwnListings("60698", "100 N State St, Chicago", [], false);
    assert.deepEqual([flats.lease, flats.sale.pending, started], [null, true, 1], "no commercial space, so only the sale lookup is paid for");
  } finally {
    globalThis.fetch = realFetch;
    if (token === undefined) delete process.env.APIFY_API_TOKEN; else process.env.APIFY_API_TOKEN = token;
    await pool.query("DELETE FROM rentcast_cache WHERE cache_key LIKE 'loopnet:60699:%'");
  }
});

test.after(async () => { await pool.end(); });
