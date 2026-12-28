import assert from "node:assert/strict";
import test from "node:test";
import { feetToStreet, pairSides, yearlyTotals, type Side } from "./streetTraffic";
import { busRouteNumber, changeFrom2019, changeFromTwoYearsAgo, monthName } from "../shared/transit";

const side = (id: string, road: string | null, dir: string, s: [number, number], e: [number, number], avg: number): Side => ({ id, road, dir, from: null, to: null, s, e, avg });

test("a street's two directions are added together, and nothing else is", () => {
  const south = side("-6742", "WESTERN", "SB", [41.892, -87.687], [41.889, -87.687], 6450);
  const north = side("99", "WESTERN", "NB", [41.889, -87.687], [41.892, -87.687], 10861);
  const nextBlock = side("5", "WESTERN", "NB", [41.895, -87.687], [41.898, -87.687], 9000);
  const cross = side("7", "OHIO", "EB", [41.889, -87.687], [41.892, -87.687], 3000);
  const got = pairSides([south, nextBlock, cross, north]);
  assert.deepEqual(got.map((x) => [x.sides.map((y) => y.id), x.avg]), [[["-6742", "99"], 17311], [["5"], 9000], [["7"], 3000]]);
  assert.equal(pairSides([side("1", null, "NB", [1, 1], [2, 2], 1), side("2", null, "SB", [2, 2], [1, 1], 1)]).length, 2);
});

test("distance is to the street itself, not to the middle of the block", () => {
  assert.ok(feetToStreet(41.89, -87.687, [41.889, -87.687], [41.899, -87.687]) < 1);
  const d = feetToStreet(41.89, -87.6833, [41.889, -87.687], [41.899, -87.687]);
  assert.ok(d > 980 && d < 1030, String(d));
});

test("a year needs half a year of counts on every side", () => {
  const row = (year: string, segmentid: string, avg_count: string, days: string) => ({ year, segmentid, avg_count, days });
  assert.deepEqual(yearlyTotals([row("2024", "a", "100", "300"), row("2025", "a", "100.4", "365"), row("2025", "b", "50.2", "365"), row("2026", "a", "90", "350"), row("2026", "b", "40", "20")], 2), [{ year: 2025, avgCount: 151 }]);
});

test("lettered bus routes keep their number", () => {
  assert.deepEqual(["J14 Jeffery Jump", "X49 Western Express", "49B North Western", "N5 South Shore Night Bus", "65 Grand", "Shuttle"].map(busRouteNumber), ["J14", "X49", "49B", "N5", "65", null]);
  assert.equal(monthName("2026-10"), "October 2026");
});

test("ridership change compares the same months, and only when enough of them were counted", () => {
  const months: Record<string, { weekday: number }> = {};
  for (let i = 0; i < 36; i++) months[new Date(Date.UTC(2023, 10 + i, 1)).toISOString().slice(0, 7)] = { weekday: i < 12 ? 100 : i < 24 ? 500 : 110 };
  assert.equal(changeFromTwoYearsAgo(months, "2026-10"), 10);
  for (const m of ["2025-12", "2026-01"]) months[m] = { weekday: 0 }; // closed: left out, not counted as a drop
  assert.equal(changeFromTwoYearsAgo(months, "2026-10"), 10);
  for (const m of ["2026-02", "2026-03"]) delete months[m];
  assert.equal(changeFromTwoYearsAgo(months, "2026-10"), null);
});

test("ridership is also compared with 2019, and a station that was not open then has no figure", () => {
  const months: Record<string, { weekday: number }> = {};
  const fill = (from: number, count: number, weekday: number) => { for (let i = 0; i < count; i++) months[new Date(Date.UTC(from, i, 1)).toISOString().slice(0, 7)] = { weekday }; };
  fill(2025, 24, 65);
  assert.equal(changeFrom2019(months, "2026-10"), null);
  fill(2019, 12, 100);
  assert.equal(changeFrom2019(months, "2026-10"), -35);
});
