import assert from "node:assert/strict";
import test from "node:test";
import { additionRoom, roomLines, roomRows, sideRule } from "./additionRoom";
import type { MeasuredLot, Side } from "./lotLayout";

const lot = (over: object = {}) => ({ status: "measured", lotWidth: 35, lotDepth: 125, mapSqft: 4375, building: { width: 25, depth: 45, footprint: 1100, height: 33 }, front: 22, behind: 58,
  sides: [{ side: "South" as Side, feet: 10, exact: 10.4 }, { side: "North" as Side, feet: 0, exact: 0 }], over: 1, rear: [], past: 0, pastEnd: null, since: [], ...over }) as unknown as MeasuredLot;

test("side rules by district, and none where another rule applies", () => {
  assert.deepEqual(sideRule("RS-3"), { share: 0.2, least: 2, leastShare: 0.08, most: null });
  assert.equal(sideRule("RM-5")!.most, 5);
  for (const other of ["B3-2", "PD 12", "RM-6", "M1-2", "", null]) assert.equal(sideRule(other), null);
});

test("a wide lot has a little room to the side by right and more with staff approval", () => {
  const r = additionRoom(lot(), "RS-3", "30 feet", true)!;
  assert.deepEqual([r.side!.side, r.side!.byRight, r.side!.withStaff], ["South", 3, 7]);
  assert.deepEqual([r.back!.needed, r.back!.byRight, r.up!.limit - r.up!.now], [35, 23, -3]);
  assert.equal(r.tight!.side, "North");
  assert.match(roomLines(r).join("\n"), /Up\. By right: Probably not\./);
});

test("a standard lot has none to the side", () => {
  const r = additionRoom(lot({ lotWidth: 25, building: { width: 20, depth: 50, footprint: 1000, height: 20 }, sides: [{ side: "East", feet: 2 }, { side: "West", feet: 3 }], over: 0 }), "RS-3", "30 feet", true)!;
  assert.equal(r.side, null);
  assert.deepEqual(roomRows(r).map((x) => x.byRight), ["Possibly one more floor: about 10 ft left", "About 23 ft deeper", "None"]);
});

test("nothing is claimed where the maps do not settle a line, or a limit is not a plain number", () => {
  const r = additionRoom(lot({ over: 4 }), "RS-3", "Depends on frontage", true)!;
  assert.deepEqual([r.side, r.up, r.tight, r.sideUnclear], [null, null, null, true]);
  assert.equal(roomRows(r).at(-1)!.byRight, "Not clear");
  assert.equal(additionRoom(lot({ building: null }), "RS-3", "30 feet", true), null);
});
