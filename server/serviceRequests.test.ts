import assert from "node:assert/strict";
import test from "node:test";
import { basementWaterFinding, comparedWithHomes, requestLines, surgeLine } from "../shared/serviceRequests";
import { against, buildNearbyRequests, countAround, surgeDays, type HomesAround, type RequestRow } from "./serviceRequests";

const row = (sr_type: string, street_address: string, created_date: string): RequestRow => ({ sr_type, street_address, created_date: `${created_date}T09:00:00.000`, latitude: "41.9", longitude: "-87.7" });
const WATER = "Water in Basement Complaint", RATS = "Rodent Baiting/Rat Complaint", NOW = "2026-12-28T12:00:00.000Z";
const homes: HomesAround = { generatedAt: NOW, sample: 100, surgeDays: ["2025-08-17"], homes: { basement: [80, 10, 10], street: [100], sewer: [100], rats: [10, 10, 80], dumping: [100], basementSince2019: [50, 40, 10] } };

test("each address counts once, by block, by quarter mile and by year", () => {
  const d = buildNearbyRequests([
    row(RATS, "2810 W SAMPLE ST", "2026-05-01"), row(RATS, "2810 W SAMPLE ST", "2026-06-01"), row(RATS, "2790 W SAMPLE ST", "2026-06-01"),
    row(RATS, "2811 W SAMPLE PL", "2026-06-01"), row(RATS, "2812 W SAMPLE ST", "2024-06-01"),
  ], "2807 W Sample St, Chicago, IL 60600", NOW, homes);
  const rats = d.topics.find((t) => t.id === "rats")!;
  assert.deepEqual([rats.block, rats.near], [1, 3]);
  assert.deepEqual(rats.byYear, [0, 0, 0, 0, 0, 1, 0, 3]);
  assert.deepEqual(d.years[0], 2019);
  assert.deepEqual(d.here, []);
});

test("a report at the property itself is found, dated and asked about, even on a slab", () => {
  const d = buildNearbyRequests([row(WATER, "2807 W SAMPLE ST", "2025-08-17"), row(WATER, "2807 W SAMPLE ST", "2025-08-17"), row(WATER, "2807 W SAMPLE PL", "2025-08-18")], "2807 West Sample Street, Chicago, IL", NOW, homes);
  assert.deepEqual(d.here, [{ id: "basement", date: "2025-08-17" }]);
  assert.deepEqual([d.basement.near, d.basement.surge, d.basement.peak], [2, 1, "2025-08"]);
  assert.match(basementWaterFinding(d, { basement: "Slab", source: "Places" })!.body, /at this address to the City on August 17, 2025\. Ask what/);
  assert.match(requestLines(d).join("\n"), /^\nCITY 311 REPORTS/);
});

test("nearby reports are raised only when well above the usual, and never for a slab", () => {
  const near = (fewerAt: number, count: number) => ({ ...buildNearbyRequests([], "2807 W Sample St", NOW, homes), basement: { near: count, compared: { fewerAt, moreAt: 0 }, surge: 3, peak: "2022-09" } });
  assert.equal(basementWaterFinding(near(74, 30), { source: "Places" }), null);
  assert.equal(basementWaterFinding(near(90, 4), { source: "Places" }), null);
  assert.equal(basementWaterFinding(near(90, 30), { basement: "Slab", source: "Places" }), null);
  const f = basementWaterFinding(near(90, 30), { basement: "Full", source: "Places" })!;
  assert.match(f.body, /30 different addresses.*more than around 90% of Chicago homes/);
  assert.match(f.title, /Double-Check/);
  assert.match(surgeLine(near(90, 30))!, /^3 of the 30 .*jumped citywide\. The most came in September 2022\.$/);
});

test("shares come from the homes counted, and a missing list says nothing", () => {
  assert.deepEqual(against([80, 10, 10], 2), { fewerAt: 90, moreAt: 0 });
  assert.deepEqual(against([80, 10, 10], 0), { fewerAt: 0, moreAt: 20 });
  assert.equal(comparedWithHomes({ fewerAt: 30, moreAt: 40 }), "about typical");
  assert.equal(comparedWithHomes({ fewerAt: 0, moreAt: 71 }), "fewer than 71%");
  const d = buildNearbyRequests([row(WATER, "2790 W SAMPLE ST", "2026-06-01")], "2807 W Sample St", NOW, null);
  assert.equal(d.sample, null);
  assert.equal(d.basement.compared, null);
  assert.equal(d.basement.surge, null);
  assert.equal(basementWaterFinding(d, { source: "Places" }), null);
});

test("distance and surge days are measured", () => {
  const spot = { lat: 41.9, lon: -87.7 };
  assert.deepEqual(countAround([spot], [spot, { lat: 41.9036, lon: -87.7 }, { lat: 41.9037, lon: -87.7 }, { lat: 41.9, lon: -87.7048 }, { lat: 41.9, lon: -87.7049 }]), [3]);
  const rows = [...Array.from({ length: 40 }, () => row(WATER, "1 N SAMPLE ST", "2025-08-17")), row(WATER, "1 N SAMPLE ST", "2025-01-01"), row(WATER, "1 N SAMPLE ST", "2025-01-02")];
  assert.deepEqual(surgeDays(rows), ["2025-08-17"]);
});
