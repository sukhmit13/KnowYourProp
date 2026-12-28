import assert from "node:assert/strict";
import test from "node:test";
import { nearestTracks, readTracks } from "./lTracks";

const row = (lines: string, type: string, lat: number) => ({ lines, type, the_geom: { type: "MultiLineString", coordinates: [[[-87.7, lat], [-87.6, lat]]] } });
test("a subway is listed only when it is closer than tracks above ground", () => {
  const near = (rows: any[]) => nearestTracks(41.9, -87.65, { stretches: readTracks(rows), mapYear: "2024" });
  const both = near([row("Sample Line", "Elevated or At Grade", 41.91), row("Other Line", "Subway", 41.901)]);
  assert.equal(both.subway?.lines, "Other Line");
  assert.ok(Math.abs(both.above!.distanceFt - 3646) < 5);
  assert.equal(near([row("Sample Line", "Elevated or At Grade", 41.901), row("Other Line", "Subway", 41.91)]).subway, null);
});
test("a stretch of an unknown kind is left out", () => assert.equal(readTracks([row("Sample Line", "", 41.9)]).length, 0));
