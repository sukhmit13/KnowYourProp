import assert from "node:assert/strict";
import test from "node:test";
import { lookupOpenStatuses } from "./openStatus";
import { buildResult } from "./google-places";

const biz = (name: string) => ({ name, address: "100 N State St" });
const listing = (name: string, businessStatus: string) => ({ name, address: "100 N State St, Chicago, IL", businessStatus });

const listed = (id: string, name: string, status: string) => ({ id, ...listing(name, status) });
function fakes(places: Record<string, ReturnType<typeof listed>>) {
  const ids = new Map<string, string>(), calls = { search: 0, byId: 0 };
  return {
    ids, calls,
    google: {
      search: async (b: { name: string }) => {
        calls.search++;
        if (b.name.startsWith("Broken")) throw new Error("down");
        return places[b.name] ? [places[b.name]] : [];
      },
      byId: async (id: string) => { calls.byId++; return Object.values(places).find((p) => p.id === id) ?? null; },
    },
    saved: { get: async (k: string) => ids.get(k), put: async (k: string, v: string) => void ids.set(k, v) },
  };
}

test("known listings are free, failures are unknown and retried, and only place IDs are saved", async () => {
  const f = fakes({ Gone: listed("id-gone", "Gone", "CLOSED_PERMANENTLY"), Kept: listed("id-kept", "Kept", "OPERATIONAL") });
  const run = () => lookupOpenStatuses([biz("Alpha"), biz("Gone"), biz("Missing"), biz("Broken"), biz("Kept")], 41.9, -87.6, [listing("Alpha", "OPERATIONAL")], f.google, f.saved);
  assert.deepEqual(await run(), ["open", "closed", "not_found", "unknown", "open"]);
  assert.equal(f.calls.search, 4);
  assert.deepEqual(Array.from(f.ids.values()).sort(), ["id-gone", "id-kept"]);
  await run();
  assert.equal(f.calls.search, 5, "only the failed lookup is tried again");
});

test("a saved place ID replaces the search, except when that listing is closed, retired or a different business", async () => {
  const f = fakes({
    Steady: listed("id-steady", "Steady", "OPERATIONAL"), Moved: listed("id-new", "Moved", "OPERATIONAL"),
    Shut: listed("id-shut", "Shut", "CLOSED_PERMANENTLY"), Taken: listed("id-taken", "Taken", "OPERATIONAL"),
    Other: listed("id-other", "Somebody Else", "OPERATIONAL"),
  });
  for (const [name, id] of [["steady", "id-steady"], ["moved", "id-retired"], ["shut", "id-shut"], ["taken", "id-other"]]) f.ids.set(`${name}|100 n state st`, id);
  assert.deepEqual(await lookupOpenStatuses([biz("Steady"), biz("Moved"), biz("Shut"), biz("Taken")], 41.9, -87.6, [], f.google, f.saved),
    ["open", "open", "closed", "open"]);
  assert.deepEqual(f.calls, { search: 3, byId: 4 });
  assert.equal(f.ids.get("moved|100 n state st"), "id-new");
  assert.equal(f.ids.get("taken|100 n state st"), "id-taken");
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
