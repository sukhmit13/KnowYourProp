import assert from "node:assert/strict";
import test from "node:test";
import { behindFeet, frontFeet, isMeasured, layoutLines, spaceBehind, type MeasuredLot } from "../shared/lotLayout";
import { aduFor } from "../shared/lotRules";
import { measureLayout, outlineWork } from "./lotLayout";

// A made-up block in feet: the street runs east-west along y = -30, and lots run north from y = 0.
const LAT = 41.9, LON = -87.7, FEET = 364567;
const at = ([x, y]: number[]): [number, number] => [LON + x / (FEET * Math.cos((LAT * Math.PI) / 180)), LAT + y / FEET];
const box = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]].map(at);
const building = (x1: number, y1: number, x2: number, y2: number, height = 28) => ({ rings: [box(x1, y1, x2, y2)], height });
const street = [[[-300, -30], [300, -30]].map(at)];
const measure = (buildings: ReturnType<typeof building>[], lot = box(0, 0, 25, 125), line = street) => measureLayout(lot, buildings, line) as MeasuredLot;

test("setbacks, size and the space behind", () => {
  const m = measure([building(3, 15, 23, 65)]);
  assert.deepEqual([m.lotWidth, m.lotDepth, m.front, m.behind], [25, 125, 15, 60]);
  assert.deepEqual(m.building, { width: 20, depth: 50, footprint: 1000, height: 28 });
  assert.deepEqual(m.sides.map((s) => `${s.side} ${s.feet}`).sort(), ["East 2", "West 3"]);
  assert.match(spaceBehind(m), /About 60 feet .* so about 45 feet after a 15-foot gap\.$/);
});

test("the front is the end at the street, whichever way the lot runs", () => {
  const m = measure([building(3, 15, 23, 65)], box(0, 0, 25, 125), [[[-300, 155], [300, 155]].map(at)]);
  assert.deepEqual([m.front, m.behind], [60, 15]);
});

test("a rear building keeps its own size and gap", () => {
  const m = measure([building(3, 15, 23, 65), building(1, 100, 23, 122, 14)]);
  assert.equal(m.behind, 60);
  assert.deepEqual(m.rear, [{ width: 22, depth: 22, footprint: 484, height: 14, gap: 35 }]);
  assert.match(spaceBehind(m), /Another building already stands there/);
});

test("a neighbor leaning over the line is not this building", () => {
  const m = measure([building(3, 15, 23, 65), building(-20, 15, 2, 110)]);
  assert.equal(m.behind, 60);
  assert.equal(m.rear.length, 0);
});

test("touching pieces are one building", () => {
  const m = measure([building(3, 15, 23, 65), building(5, 66, 20, 80)]);
  assert.equal(m.building!.depth, 65);
  assert.equal(m.behind, 45);
});

test("an outline past the rear line turns the distances into ranges", () => {
  const m = measure([building(3, 15, 23, 65), building(1, 100, 23, 132)]);
  assert.deepEqual([m.past, m.pastEnd], [7, "rear"]);
  assert.equal(behindFeet(m), "60 to 67");
  assert.equal(frontFeet(m), "8 to 15");
  assert.match(layoutLines(m).join("\n"), /Front setback: 8 to 15 ft/);
});

test("lots that cannot be read as front and back are not measured", () => {
  assert.equal(measure([], [[0, 0], [60, 0], [0, 125], [0, 0]].map(at)).status, "irregular");
  assert.equal(measure([], box(0, 0, 125, 40)).status, "irregular");
  assert.equal(measure([], box(0, 0, 25, 125), []).status, "irregular");
});

test("an empty lot has no distances", () => {
  const m = measure([]);
  assert.ok(isMeasured(m) && m.building === null && m.behind === null);
  assert.match(spaceBehind(m), /no building/);
});

test("only permits that could move an outline count", () => {
  assert.equal(outlineWork({ permit_type: "PERMIT - WRECKING/DEMOLITION" }), "Demolition");
  assert.equal(outlineWork({ permit_type: "PERMIT - NEW CONSTRUCTION" }), "New construction");
  assert.equal(outlineWork({ permit_type: "PERMIT - RENOVATION/ALTERATION", work_description: "REAR ADDITION TO EXISTING HOME" }), "Building addition");
  assert.equal(outlineWork({ permit_type: "PERMIT - RENOVATION/ALTERATION", work_description: "INTERIOR KITCHEN. NO ADDITION" }), null);
  assert.equal(outlineWork({ permit_type: "PERMIT - ELECTRIC WIRING", work_description: "NEW OUTLETS" }), null);
});

test("the coach house rule carries the measured space", () => {
  const facts = { zoning: "RT-4" } as Parameters<typeof aduFor>[0];
  const why = (layout?: MeasuredLot | null) => aduFor(facts, { homes: 2, layout }).rows.find((r) => r.key === "coach")!.why;
  assert.match(why(measure([building(3, 15, 23, 65)])), /About 60 feet from the back of the building/);
  assert.match(why(null), /could not be measured/);
  assert.doesNotMatch(why(), /measured/);
});
