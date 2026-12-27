import assert from "node:assert/strict";
import test from "node:test";
import { additionEvidence, additionFinding, basementDisagrees, buildingWords, describesBuilding, mayAddFloor, type FoundationCosts } from "../shared/additionCheck";
import { summarize, underpinningOnly } from "./foundationCosts";
import { numberEvidence } from "./insightProvenance";

const costs: FoundationCosts = { permits: 24, typical: 49_600, low: 42_800, high: 61_200, years: 5, through: "2026-12-27" };
const house = { propertyClass: "205", basement: "Full", exteriorWall: "Masonry", yearBuilt: 1908 };

test("only a reader who may build up gets the check", () => {
  for (const yes of ["considering an addition", "thinking about adding a second story", "add another floor", "dormer the attic", "build up", "second-story addition",
    "rear addition and add a third floor", "put a roof deck on it", "rooftop deck", "roof-top terrace"]) assert.ok(mayAddFloor(yes), yes);
  for (const no of ["rear addition", "an addition off the back", "two-story rear addition", "adding a two-story addition at the rear", "build back", "garage roof deck", "it has a roof deck", "back deck", "side addition for a mudroom",
    "Buying to live in. In addition, we have two dogs", "no addition planned", "additional parking", "a two-story house", "", null]) assert.ok(!mayAddFloor(no), String(no));
});

test("the building is described only where the County describes it", () => {
  assert.ok(describesBuilding(house));
  assert.ok(!describesBuilding({ ...house, propertyClass: "299" }));
  assert.ok(!describesBuilding({ ...house, propertyClass: "517" }));
  assert.ok(!describesBuilding({ propertyClass: "205" }));
  assert.equal(buildingWords(house), "a 1908 masonry building with a full basement");
  assert.equal(buildingWords({ basement: "Slab", yearBuilt: 1890, exteriorWall: "Frame" }), "an 1890 wood-frame building with a concrete slab and no basement");
});

test("a listing that claims a basement the County does not record is pointed out", () => {
  assert.ok(basementDisagrees({ basement: "Slab" }, "Partly finished basement"));
  assert.ok(!basementDisagrees({ basement: "Slab" }, "No basement."));
  assert.ok(!basementDisagrees({ basement: "Full" }, "Finished basement"));
  assert.ok(!basementDisagrees({ basement: "Slab" }, null));
});

test("the finding never says the building can carry it, and drops a cost it does not have", () => {
  const known = additionFinding({ structure: house, costs, listingDisagrees: false });
  assert.match(known.body, /24 recent City permits for that work alone reported \$43,000 to \$61,000\. That's a range from other homes, not a price/);
  assert.match(known.body, /An engineer has to see whether the building can carry another floor or a roof deck/);
  assert.deepEqual(known.sources, ["Parcel & Building", "Development Potential"]);
  assert.doesNotMatch(additionFinding({ structure: house, costs: null, listingDisagrees: false }).body, /\$/);
  const { sections } = numberEvidence(["X:\n a", additionEvidence({ structure: house, costs, listingDisagrees: true })].join("\n"));
  assert.equal(sections[1].label, "Development Potential");
});

test("costs come only from permits for underpinning a home and nothing else", () => {
  const permit = (work_description: string, reported_cost = "45000", permit_type = "PERMIT - RENOVATION/ALTERATION") => ({ work_description, reported_cost, permit_type });
  const only = "STRUCTURAL WORK ONLY FOR FOUNDATION UNDERPINNING OF AN EXISTING TWO (2) STORY SINGLE FAMILY HOME AS PER PLANS.";
  assert.ok(underpinningOnly(permit(only)));
  for (const other of [
    "GUT REHAB OF SINGLE FAMILY HOME WITH UNDERPINNING AND SECOND FLOOR ADDITION",
    "STRUCTURAL WORK ONLY FOR FOUNDATION UNDERPINNING OF AN EXISTING FOUR (4) STORY RESIDENTIAL BUILDING",
    "STRUCTURAL WORK ONLY FOR FOUNDATION UNDERPINNING TO EXISTING RESIDENTIAL BUILDING (OCCUPANCY GROUP R-2)",
    "FOUNDATION REPAIR ONLY. UNDERPINNING OF RESIDENTIAL GARAGE",
    "FOUNDATION ALTERATIONS ONLY, UNDERPINNING AND LOWERING OF BASEMENT SLAB, SINGLE FAMILY",
  ]) assert.ok(!underpinningOnly(permit(other)), other);
  const rows = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110].map((k) => permit(only, String(k * 1000)));
  const found = summarize([...rows, permit(only, "1")], new Date("2026-12-27"))!;
  assert.deepEqual([found.permits, found.low, found.typical, found.high], [11, 35_000, 60_000, 85_000]);
  assert.equal(summarize(rows.slice(0, 9), new Date("2026-12-27")), null);
});
