import assert from "node:assert/strict";
import { test } from "node:test";
import { getNearbySchools, newestDataset, sortSchools } from "./schoolsNearby";

test("the newest school year wins, and maps or odd names are not datasets", () => {
  const listed = [
    { id: "old", name: "Chicago Public Schools - School Locations SY2425", type: "dataset" },
    { id: "new", name: "Chicago Public Schools - School Locations SY2526", type: "dataset" },
    { id: "map", name: "Chicago Public Schools - School Locations SY2627", type: "map" },
    { id: "bad", name: "Chicago Public Schools - School Locations SY2930 draft", type: "dataset" },
  ];
  assert.deepEqual(newestDataset("locations", listed), { id: "new", year: "2025–26" });
  assert.equal(newestDataset("high", listed), null);
});

test("a short download is refused", () => {
  const empty = { year: "2025–26", rows: [] };
  assert.throws(() => sortSchools({ locations: empty, profiles: empty, elementary: empty, middle: empty, high: empty }, "2026-01-01"), /usable CPS schools/);
});

test("every school in range is counted, nearest first, and the neighborhood schools are named", async () => {
  const near = await getNearbySchools(41.8911, -87.6854); // 522 N Claremont Ave
  assert.ok(near.elementary.length > 6 && near.high.length > 4);
  assert.ok(near.elementary.every((s, i, all) => !i || all[i - 1].distanceMiles <= s.distanceMiles));
  assert.deepEqual(near.zones.map((z) => z.level), ["elementary", "high"]);
  assert.ok(near.zones.every((z) => [...near.elementary, ...near.high].some((s) => s.schoolId === z.schoolId && s.servesAddress && s.attendanceBoundary)));
  assert.ok(!JSON.stringify(near).includes("Level 1"));
});

test("a neighborhood school outside the radius is still named, and Lake Michigan has none", async () => {
  const far = await getNearbySchools(41.8016, -87.6166, 0.2);
  assert.ok(far.zones.some((z) => z.level === "high" && z.distanceMiles! > 0.2));
  assert.deepEqual((await getNearbySchools(41.9, -87.5)).zones, []);
});
