import assert from "node:assert/strict";
import test from "node:test";
import { lookupOpenStatuses } from "./openStatus";
import { buildResult } from "./google-places";

const biz = (name: string) => ({ name, address: "100 N State St" });
const listing = (name: string, businessStatus: string) => ({ name, address: "100 N State St, Chicago, IL", businessStatus });

test("known listings are free, answers are kept, failures are unknown and retried", async () => {
  let calls = 0;
  const search = async (b: { name: string }) => {
    calls++;
    if (b.name === "Broken") throw new Error("down");
    return b.name === "Gone" ? [listing("Gone", "CLOSED_PERMANENTLY")] : [];
  };
  const kept = new Map<string, any>();
  const saved = { get: async (k: string) => kept.get(k), put: async (k: string, v: any) => void kept.set(k, v) };
  const run = () => lookupOpenStatuses([biz("Alpha"), biz("Gone"), biz("Missing"), biz("Broken")], 41.9, -87.6, [listing("Alpha", "OPERATIONAL")], search, saved);
  assert.deepEqual(await run(), ["open", "closed", "not_found", "unknown"]);
  assert.equal(calls, 3);
  await run();
  assert.equal(calls, 4, "only the failed lookup is tried again");
});

test("permanently closed places are not competitors; a full page of results is marked as capped", () => {
  const item = (name: string, business_status: string) => ({
    name, business_status, rating: 4, formatted_address: "100 N State St, Chicago", geometry: { location: { lat: 41.9, lng: -87.6 } },
  });
  const few = buildResult([item("Open", "OPERATIONAL"), item("Gone", "CLOSED_PERMANENTLY"), item("Paused", "CLOSED_TEMPORARILY")], 41.9, -87.6, "x");
  assert.deepEqual(few.places.map((p) => p.name), ["Open", "Paused"]);
  assert.deepEqual([few.count, few.closed.length, few.capped], [2, 1, false]);
  assert.equal(buildResult(Array.from({ length: 20 }, (_, i) => item(`P${i}`, "OPERATIONAL")), 41.9, -87.6, "x").capped, true);
});
