import assert from "node:assert/strict";
import test from "node:test";
import { nearestRail, readRoutes, readStretches } from "./railTracks";

const track = (NET: string, PASSNGR: string | null, RROWNER1: string, lat: number) => ({ properties: { NET, PASSNGR, RROWNER1 }, geometry: { type: "LineString", coordinates: [[-87.7, lat], [-87.6, lat]] } });
const routes = readRoutes("shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nSL_IB_1,41.91,-87.5,3\nSL_IB_1,41.91,-87.8,1\n", "route_id, route_short_name, route_long_name\nSL, SL, Sample Line, x\n");
const near = (rows: any[]) => nearestRail(41.9, -87.65, { stretches: readStretches(rows, routes), mapYear: "2026" });

test("Metra tracks carry the line that runs on them, and freight tracks are listed apart", () => {
  const both = near([track("M", "C", "UP", 41.91), track("Y", null, "BNSF", 41.905)]);
  assert.deepEqual(both.commuter?.lines, ["Sample Line"]);
  assert.ok(Math.abs(both.commuter!.distanceFt - 3646) < 5);
  assert.deepEqual([both.other?.owner, both.other?.kind], ["BNSF", "rail yard"]);
});
test("abandoned, removed and out-of-service tracks and trails are left out", () => assert.equal(near(["A", "R", "X", "T"].map((net) => track(net, null, "UP", 41.901))).other, null));
test("a line is not named when its route runs elsewhere", () => assert.deepEqual(near([track("M", "C", "UP", 41.93)]).commuter?.lines, []));
test("a route without a line name is an error", () => assert.throws(() => readRoutes("h\nXX_IB_1,41.9,-87.6,1\n", "h\n")));
