import assert from "node:assert/strict";
import test from "node:test";
import { lotPlanSvg } from "../shared/lotPlan";
import { behindFeet, countySizeNote, frontFeet, isMeasured, isWideLot, widthNote, layoutLines, mapsDisagree, rearDoubt, sideFeet, withCountySize, spaceBehind, type MeasuredLot } from "../shared/lotLayout";
import { aduFor } from "../shared/lotRules";
import { compareWidths, getLotPhoto, measureLayout, outlineWork, servesHouse, squareCorners } from "./lotLayout";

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

test("an outline past the rear line leaves the front alone and gives the space behind as a range", () => {
  const m = measure([building(3, 15, 23, 65), building(1, 100, 23, 132)]);
  assert.deepEqual([m.past, m.pastEnd], [7, "rear"]);
  assert.equal(behindFeet(m), "60 to 67");
  assert.equal(frontFeet(m), "15");
  assert.match(layoutLines(m).join("\n"), /Front setback: 15 ft/);
});

test("the main building's height reaches the Insight Report with what it does not say", () => {
  const m = measure([building(3, 15, 23, 65)]), with33 = { ...m, building: { ...m.building!, height: 33 } };
  assert.match(layoutLines(with33).join("\n"), /Main building height: about 33 ft\. Highest point.*chimneys included.*Compare it with the zoning height limit/);
  assert.doesNotMatch(layoutLines({ ...m, building: { ...m.building!, height: null } }).join("\n"), /Main building height/);
});

test("the County's lot size settles a rear line the City's map draws short, and only then", () => {
  const short = measure([building(3, 15, 23, 65), building(1, 100, 23, 132)]);
  const m = withCountySize(short, 3300);
  assert.deepEqual([m.lotDepth, m.front, m.behind, m.past, behindFeet(m), mapsDisagree(m)], [132, 15, 67, 0, "67", null]);
  assert.equal(Math.max(...m.picture!.lot.map((p) => p[1])), 132);
  assert.match(layoutLines(m).join("\n"), /132 ft deep\. The City's map draws it 125 ft deep, but the County records 3,300 sq ft/);
  for (const sqft of [null, 3125, 4000]) assert.deepEqual(withCountySize(short, sqft), { ...short, countySqft: sqft });
  const fits = measure([building(3, 15, 23, 65)]);
  assert.equal(countySizeNote(withCountySize(fits, 3125)), "Matches the County's lot size, 3,125 sq ft");
  // Which line is off is not known, so nothing moves.
  const differs = withCountySize(fits, 3300);
  assert.deepEqual([differs.lotDepth, differs.lotWidth], [125, 25]);
  assert.match(countySizeNote(differs)!, /3,300 sq ft, but the City's lot lines enclose about 3,125 sq ft, so a lot line may be off/);
  assert.equal(countySizeNote(withCountySize(fits, null)), null);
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
  assert.equal(outlineWork({ permit_type: "PERMIT - EXPRESS PERMIT PROGRAM", work_type: "Electrical Work", work_description: "NEW METER TO COACH HOUSE" }), null, "wiring a coach house doesn't change its outline");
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

/** Where a point in degrees lands in the drawing, going through the photo's own box as the page does. */
const onPhoto = (m: MeasuredLot, x: number, y: number) => {
  const { box: [w, s, e, n], place: [a, b, c, d, tx, ty] } = m.picture!, [lon, lat] = at([x, y]);
  const u = (lon - w) / (e - w), v = (n - lat) / (n - s);
  return [a * u + c * v + tx, b * u + d * v + ty].map((x) => Math.round(x) + 0);
};

test("the marks land on the same spot as the photo, whichever way the lot faces", () => {
  const south = measure([building(3, 15, 23, 65)]);
  // The street is south, so the photo is turned upside down: the southeast corner is the front left.
  assert.deepEqual(onPhoto(south, 25, 0), [0, 0]);
  assert.deepEqual(onPhoto(south, 3, 65), [22, 65]);
  assert.deepEqual(south.picture!.north, [-0, 1].map((n) => n || 0));
  const north = measure([building(3, 15, 23, 65)], box(0, 0, 25, 125), [[[-300, 155], [300, 155]].map(at)]);
  assert.deepEqual(onPhoto(north, 0, 125), [0, 0]);
  assert.deepEqual(onPhoto(north, 23, 15), [23, 110]);
  const west = measure([building(15, 3, 65, 23)], box(0, 0, 125, 25), [[[-30, -300], [-30, 300]].map(at)]);
  assert.deepEqual(onPhoto(west, 0, 0), [0, 0]);
  assert.deepEqual(onPhoto(west, 65, 23), [23, 65]);
  for (const m of [south, north, west]) {
    const xs = m.picture!.buildings[0].map((p) => Math.round(p[0])), ys = m.picture!.buildings[0].map((p) => Math.round(p[1]));
    assert.deepEqual([Math.min(...ys), Math.max(...ys)], [m.front, m.front! + 50]);
    assert.equal(Math.max(...xs) - Math.min(...xs), 20);
  }
});

test("nearly square corners become square and angled walls stay angled", () => {
  const angle = (r: number[][], i: number) => {
    const [a, b, c] = [r[(i + r.length - 1) % r.length], r[i], r[(i + 1) % r.length]];
    return Math.round((Math.abs(Math.atan2((a[0] - b[0]) * (c[1] - b[1]) - (a[1] - b[1]) * (c[0] - b[0]), (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]))) * 180) / Math.PI);
  };
  const skewed = squareCorners([[0, 0], [21, 0.8], [22, 50], [0.6, 49], [0, 0]]).slice(0, -1);
  assert.deepEqual([0, 1, 2, 3].map((i) => angle(skewed, i)), [90, 90, 90, 90]);
  const bay = squareCorners([[0, 0], [12, 0], [20, 8], [20, 50], [0, 50], [0, 0]]).slice(0, -1);
  assert.deepEqual(bay.map((p) => p.map((x) => Math.round(x) + 0)), [[0, 0], [12, 0], [20, 8], [20, 50], [0, 50]]);
});

test("a building over the line keeps its size unless it reaches well into the neighbor's lot", () => {
  assert.deepEqual([measure([building(3, 15, 23, 65), building(-2, 100, 24, 132)]).rear[0]].map((r) => [r.width, r.depth]), [[26, 32]]);
  assert.equal(measure([building(3, 15, 34, 65)]).building!.width, 22);
});

test("only a lot-sized piece of Chicago can be asked for", () => {
  for (const box of [[-87.7, 41.9, -87.6, 42], [-100, 41.9, -99.999, 41.901], [NaN, 1, 2, 3], []]) assert.throws(() => getLotPhoto(2025, box), RangeError);
  assert.throws(() => getLotPhoto(NaN, [-87.7, 41.9, -87.699, 41.901]), RangeError);
});

test("a garage close behind the house stays a separate building", () => {
  const m = measure([building(3, 15, 23, 90), building(3, 92, 23, 114)]);
  assert.equal(m.building!.depth, 75);
  assert.equal(m.rear[0].gap, 2);
});

test("the front line stays put when the building already fills the lot", () => {
  const m = measure([building(1, -6, 24, 124)]);
  assert.deepEqual([m.past, m.pastEnd, rearDoubt(m)], [6, "front", 0]);
  assert.deepEqual([frontFeet(m), behindFeet(m)], ["0", "1"]);
  assert.match(mapsDisagree(m)!, /front distance is not certain/);
});

test("the curb in front gives the sidewalk area, and none is guessed", () => {
  const house = building(3, 15, 23, 65), lot = box(0, 0, 25, 125);
  // The near curb, the far curb and the alley's behind the lot.
  const curbs = [-18, -48, 130].map((y) => [[-300, y], [300, y]].map(at));
  const m = measureLayout(lot, [house], street, curbs) as MeasuredLot;
  assert.equal(m.picture!.curb, 18);
  assert.ok(m.picture!.view[1] < -18);
  assert.equal(measure([house]).picture!.curb, undefined);
});

test("side setbacks are not given when the building crosses the side line", () => {
  assert.equal(sideFeet(measure([building(-5, 15, 16, 65)])), "Not clear");
  assert.match(sideFeet(measure([building(3, 15, 23, 65)])), /2.ft/);
});

test("a fence-thin strip in the outline is not building, a bay is", () => {
  const strip = { rings: [[[3, 15], [23, 15], [23, 65], [4, 65], [4, 85], [3, 85], [3, 15]].map(at)], height: 28 };
  assert.deepEqual([measure([strip]).building!.depth, measure([strip]).behind], [50, 60]);
  const bay = { rings: [[[4, 15], [22, 15], [22, 30], [24, 30], [24, 40], [22, 40], [22, 65], [4, 65], [4, 15]].map(at)], height: 28 };
  assert.equal(measure([bay]).building!.width, 20);
});

test("what is behind the lot is an alley, a named street or the next lot, and never a guess", () => {
  const lot = box(0, 0, 25, 125), behind = (lots: number[][], back?: number) => (measureLayout(lot, [], street, [], {
    lots: lots.map(([a, b, c, d]) => box(a, b, c, d)), streets: back ? [{ name: "W Back St", lines: [[[-300, back], [300, back]].map(at)] }] : [],
  }) as MeasuredLot).picture!.rear;
  assert.deepEqual(behind([[-10, 141, 40, 260]]), { kind: "alley" });
  assert.deepEqual(behind([[-10, 125, 40, 260]]), { kind: "lot" });
  assert.deepEqual(behind([[-10, 185, 40, 260]], 155), { kind: "street", name: "W Back St" });
  // A street past the lots behind is not what this lot meets.
  assert.deepEqual(behind([[-10, 141, 40, 200]], 210), { kind: "alley" });
  // Another alley meets this one right behind the lot.
  assert.deepEqual(behind([[-10, 141, 4, 260], [21, 141, 60, 260]]), { kind: "alley" });
  // Open land, or half a lot, settles nothing.
  assert.equal(behind([]), undefined);
  assert.equal(behind([[-10, 125, 12, 260], [13, 141, 40, 260]]), undefined);
  assert.equal(measure([]).picture!.rear, undefined);
});

test("the street in front is the stretch numbered for the house", () => {
  const stretch = { l_f_add: "1501", l_t_add: "1537", r_f_add: "1500", r_t_add: "1536" };
  assert.ok(servesHouse(stretch, 1503) && servesHouse(stretch, 1536));
  assert.ok(!servesHouse(stretch, 1481) && !servesHouse(stretch, 1539));
  assert.ok(!servesHouse({ l_f_add: "0", l_t_add: "0", r_f_add: "1444", r_t_add: "1480" }, 1453));
});

test("an outline drawn over one side line is moved back onto its lot", () => {
  // 35 feet of lot and a 25-foot building leave 10 feet, whatever the two maps' offset makes of it.
  const m = measure([building(11, 15, 36, 65)], box(0, 0, 35, 125));
  assert.deepEqual(m.sides.map((s) => `${s.side} ${s.feet}`).sort(), ["East 0", "West 10"]);
  assert.equal(Math.abs(m.moved!), 1);
  assert.equal(measure([building(3, 15, 23, 65)]).moved, 0);
});

test("lot widths are compared with regular lots only", () => {
  const rings = [...Array.from({ length: 22 }, (_, i) => box(i * 25, 0, i * 25 + 25, 125)), box(0, 0, 300, 125), box(0, 0, 50, 60)] as any;
  assert.deepEqual(compareWidths(35, rings), { feet: 660, lots: 22, middle: 25, narrower: 22 });
  assert.equal(compareWidths(35, rings.slice(0, 5)), null);
  const own = { ...measure([building(0, 15, 25, 65)], box(0, 0, 35, 125)), widths: compareWidths(35, rings) };
  assert.equal(widthNote(own), "Wider than 100% of the 22 regular lots within 660 feet, where the middle width is 25 ft");
  assert.equal(isWideLot(own), true);
});

test("the site plan labels every distance as approximate", () => {
  const m = measure([building(11, 15, 36, 65)], box(0, 0, 35, 125));
  const svg = lotPlanSvg(m, { street: "Sample Ave", coachHouse: true, sideAddition: { side: "West", feet: 3 }, driveway: "West" })!;
  for (const words of ["~15 ft", "front setback", "West side: ~10 ft", "~60 ft behind the building", "Space for a", "Driveway", "Sample Ave", "Lot ~125 ft deep"]) assert.ok(svg.includes(words), words);
  assert.ok(!lotPlanSvg(m)!.includes("Driveway"));
  assert.match(lotPlanSvg(measure([building(3, 15, 23, 65), building(1, 100, 23, 122, 14)]), { upright: true })!, /Rear building.*~22 × 22 ft/);
});
