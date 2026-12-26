import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "./db";
import { rentalCacheIsFresh, withRentalCacheLock, writeRentalSource } from "./rentalCache";
import { getRentcastMarket, getRentcastRadius, radiusCacheKey } from "./rentcast";
import { buildResult, fetchCrexiData, readCachedCrexi } from "./crexi";

const day = 86_400_000;
const now = 1_800_000_000_000;

test("residential listings expire at 14 days; commercial listings and ZIP averages at 30 days", () => {
  for (const [type, days] of [["radius", 14], ["commercial", 30], ["market", 30]] as const) {
    assert.equal(rentalCacheIsFresh(type, now - days * day + 1, now), true);
    assert.equal(rentalCacheIsFresh(type, now - days * day, now), false);
  }
  assert.equal(rentalCacheIsFresh("market", now + 1, now), false);
  assert.equal(rentalCacheIsFresh("market", NaN, now), false);
});

test("residential keys share equivalent locations but distinguish search radius and ZIP context", () => {
  assert.equal(radiusCacheKey(41.900001, -87.700001, 0.75, "60647"), radiusCacheKey(41.900002, -87.700002, 0.75, "60647"));
  assert.notEqual(radiusCacheKey(41.9, -87.7, 0.75, "60647"), radiusCacheKey(41.9, -87.7, 1, "60647"));
  assert.notEqual(radiusCacheKey(41.9, -87.7, 0.75, "60647"), radiusCacheKey(41.9, -87.7, 0.75, "60622"));
  assert.notEqual(radiusCacheKey(41.901, -87.7), radiusCacheKey(41.909, -87.7));
});

const items = [
  { address: "100 N TEST ST", listingType: "For Lease", lat: 41.90, lon: -87.70, price: "$20 /SF/YR", squareFootage: 1000, propertyType: "Retail" },
  { address: "200 N OTHER ST", listingType: "For Lease", lat: 41.93, lon: -87.70, price: "$30 /SF/YR", squareFootage: 2000, propertyType: "Retail" },
  { address: "Unknown location", listingType: "For Lease", price: "$25 /SF/YR", squareFootage: 1500 },
];

test("one shared commercial ZIP dataset is filtered independently for each property", () => {
  const date = new Date(now).toISOString();
  const first = buildResult(items, date, 41.90, -87.70, "100 N TEST ST");
  const second = buildResult(items, date, 41.93, -87.70, "200 N OTHER ST");
  assert.deepEqual(first.listings.map(x => x.address), ["100 N TEST ST"]);
  assert.deepEqual(second.listings.map(x => x.address), ["200 N OTHER ST"]);
  assert.equal(first.fetchedAt, date);
  assert.equal(second.fetchedAt, date);
});

test("one listing with an unreadable price does not take down the rest of the ZIP", () => {
  for (const price of [25, { min: 20 }, ["$20"], true]) {
    const shown = buildResult([{ ...items[0], address: "Odd", price }, items[0]], new Date().toISOString(), 41.90, -87.70, "");
    assert.deepEqual(shown.listings.map((l) => l.address), ["100 N TEST ST"]);
  }
});

test("persistent cached rental data is reused by repeat and concurrent callers without network requests", async () => {
  const zip = "99998";
  const commercialKey = `loopnet:${zip}:raw:v1`;
  const residentialKey = radiusCacheKey(41.90, -87.70, 0.75, zip);
  const keys = [commercialKey, residentialKey, zip];
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("No external requests permitted in cache test"); };
  try {
    await withRentalCacheLock("test-rental-seed", async client => {
      await writeRentalSource(client, commercialKey, "commercial-loopnet", { items, ts: Date.now() - 13 * day });
      await client.query(
        `INSERT INTO rentcast_cache (cache_key, cache_type, data, fetched_at) VALUES ($1,'radius',$2::jsonb,$3)
         ON CONFLICT (cache_key) DO UPDATE SET cache_type='radius',data=EXCLUDED.data,fetched_at=EXCLUDED.fetched_at`,
        [residentialKey, JSON.stringify({ lat: 41.90, lng: -87.70, radiusMiles: 0.75, totalListings: 2, overall: { medianRent: 2100 }, byBedroom: [] }), Date.now() - 13 * day],
      );
      await client.query(
        `INSERT INTO rentcast_cache (cache_key, cache_type, data, fetched_at) VALUES ($1,'market',$2::jsonb,$3)
         ON CONFLICT (cache_key) DO UPDATE SET cache_type='market',data=EXCLUDED.data,fetched_at=EXCLUDED.fetched_at`,
        [zip, JSON.stringify({ zipCode: zip, overall: { medianRent: 2000 }, byBedroom: [], trend: [] }), Date.now() - 29 * day],
      );
    });
    const [one, two, residential, repeated, market] = await Promise.all([
      fetchCrexiData(41.90, -87.70, zip, "100 N TEST ST"),
      fetchCrexiData(41.93, -87.70, zip, "200 N OTHER ST"),
      getRentcastRadius(41.90, -87.70, zip),
      getRentcastRadius(41.90, -87.70, zip),
      getRentcastMarket(zip),
    ]);
    assert.equal(one.listings[0].address, "100 N TEST ST");
    assert.equal(two.listings[0].address, "200 N OTHER ST");
    assert.equal(residential?.overall.medianRent, 2100);
    assert.equal(repeated?.fetchedAt, residential?.fetchedAt);
    assert.equal(market?.overall.medianRent, 2000);
    const evidence = await readCachedCrexi(zip, 41.93, -87.70);
    assert.equal(evidence?.listings[0].address, "200 N OTHER ST");
    assert.equal(await readCachedCrexi("99997", 41.93, -87.70), null);
    assert.equal(calls, 0);
    const originalFetchedAt = Date.now() - 15 * day;
    await pool.query("UPDATE rentcast_cache SET fetched_at = $2 WHERE cache_key = $1", [residentialKey, originalFetchedAt]);
    const staleOne = await getRentcastRadius(41.90, -87.70, zip);
    const staleTwo = await getRentcastRadius(41.90, -87.70, zip);
    assert.equal(staleOne?.isStale, true);
    assert.equal(staleTwo?.isStale, true);
    assert.equal(staleOne?.fetchedAt, originalFetchedAt);
    assert.equal(staleTwo?.overall.medianRent, 2100);
    assert.ok(calls <= 3, "A failed provider request must not repeat during its retry cooldown");
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query("DELETE FROM rentcast_cache WHERE cache_key = ANY($1::text[])", [[...keys, `retry:${residentialKey}`]]);
  }
});

test.after(async () => { await pool.end(); });
