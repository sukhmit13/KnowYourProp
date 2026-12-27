import assert from "node:assert/strict";
import test from "node:test";
import { buildNearbyProjects, homesChanged, outlineArea, permitStatus } from "./nearbyProjects";
import { mainStreetAt, mainStreetBlocks } from "./mainStreets";
import { categorizePermit, permitState } from "./chicagoPermits";
import { buildingByYear, projectCounts } from "../shared/nearbyProjects";

const now = new Date("2026-12-26T12:00:00Z");
const permit = (over: object) => ({ work: "new", permitNumber: "1", address: "100 N MAIN ST", category: "multifamily", workDescription: "ERECT 3 STORY 3 DWELLING UNIT BUILDING", issueDate: "2026-05-01",
  status: "ACTIVE", milestone: "INSPECTIONS", state: "active", homesChange: 3, units: 3, reportedCost: 400000, communityArea: "", latitude: 41.89, longitude: -87.68, ...over }) as any;
const rezoning = (over: object) => ({ record: "O2026-1", kind: "rezoning", outcome: "pending", address: "100 N Main St", filed: "2026-10-01", decided: null, lat: 41.89, lon: -87.68, fromZone: "RS-3", toZone: "RT-4",
  statement: { proposedUse: "Three-story building with six dwelling units" }, nameStatus: "named", url: null, year: 2026, ...over }) as any;
const run = (permits: any[] | null, cases: any[] | null = [], more: object = {}) =>
  buildNearbyProjects(41.89, -87.68, 1, { permits, cases, board: null, plan: null, councilCheckedAt: null, ...more }, now);

test("several permits for one building are one project, and its homes count once", () => {
  const { projects } = run([permit({}), permit({ permitNumber: "2", issueDate: "2026-07-01", workDescription: "REVISION, 3 DWELLING UNITS" }), permit({ permitNumber: "3", work: "demolition", issueDate: "2026-02-01", workDescription: "WRECK", homesChange: null, units: undefined })]);
  assert.equal(projects.length, 1);
  assert.equal(projects[0].units, 3);
  assert.equal(projects[0].teardown, "2026-02-01");
  assert.equal(projects[0].records.length, 3);
});
test("a rezoning joins the permit that followed it, never one that came before", () => {
  const after = run([permit({ issueDate: "2026-11-01" })], [rezoning({ outcome: "passed", filed: "2026-01-01", decided: "2026-03-01" })]).projects;
  assert.equal(after.length, 1);
  assert.equal(after[0].stage, "permit");
  assert.equal(after[0].zoning, "RS-3 to RT-4");
  const before = run([permit({ issueDate: "2024-05-01", state: "complete" })], [rezoning({})]).projects;
  assert.deepEqual(before.map((p) => p.stage).sort(), ["permit", "requested"]);
  assert.equal(before.find((p) => p.stage === "requested")?.units, 6);
});
test("old requests never voted on, an alderperson's map changes and refusals are not counted as proposals", () => {
  const { projects } = run([], [rezoning({ filed: "2022-01-01", year: 2022 }), rezoning({ record: "a", address: "200 N Main St", nameStatus: "alderman" }), rezoning({ record: "b", address: "300 N Main St", outcome: "withdrawn" })]);
  assert.equal(projects.length, 2);
  assert.equal(projectCounts(projects).proposed, 0);
});
test("a block-long rezoning does not swallow the buildings along it", () => {
  assert.equal(run([permit({ issueDate: "2026-12-01" }), permit({ permitNumber: "9", address: "340 N MAIN ST", issueDate: "2026-12-01" })], [rezoning({ address: "100-398 N Main St" })]).projects.length, 3);
});
test("a failed source is reported, not shown as none", () => {
  const answer = run(null, null);
  assert.deepEqual(answer.sources, { permits: "failed", council: "failed", plan: "failed", board: "failed" });
});
test("home changes use the wording only when it agrees with the City", () => {
  const change = (homesChange: number | null, workDescription: string) => homesChanged({ work: "renovation", homesChange, workDescription });
  assert.deepEqual(change(1, "CONVERT 2 D.U. TO 3 D.U."), { before: 2, after: 3, change: 1 });
  assert.deepEqual(change(2, "CONVERT 2 D.U. TO 3 D.U."), { before: null, after: null, change: 2 });
  assert.deepEqual(change(null, "CONVERT 2 D.U. TO 3 D.U."), { before: 2, after: 3, change: 1 });
  assert.deepEqual(change(-1, "CONVERT MULTI-DWELLING BUILDING TO SINGLE FAMILY RESIDENCE"), { before: 2, after: 1, change: -1 });
  assert.equal(change(0, "CONVERT ATTIC TO STORAGE"), null);
});
test("yearly totals count a building in the year of its first permit", () => {
  const { projects } = run([permit({ issueDate: "2025-12-01" }), permit({ permitNumber: "2", issueDate: "2026-07-01" }),
    permit({ permitNumber: "4", address: "500 N MAIN ST", work: "renovation", homesChange: -1, units: undefined, workDescription: "CONVERT TWO FLAT TO SINGLE FAMILY" })]);
  const [y2025, y2026] = buildingByYear(projects, 2026).slice(2);
  assert.deepEqual([y2025.small, y2026.small, y2026.toSingle, y2026.removed], [1, 0, 1, 1]);
});
test("the City's own status decides, and building types are read right", () => {
  assert.equal(permitState("PHASED PERMITTING"), "active");
  assert.equal(permitState("EXPIRED"), "stalled");
  assert.equal(permitStatus({ state: "complete", milestone: "CERTIFICATE OF OCCUPANCY ISSUED", work: "new" }), "Finished, occupancy certificate issued");
  assert.equal(categorizePermit("NEW 6-UNIT RESIDENTIAL BUILDING"), "multifamily");
  assert.equal(categorizePermit("PROPOSED THREE UNIT MASONRY BUILDING"), "multifamily");
});
test("main streets come from the City's street classes, block by block", () => {
  const streets = mainStreetBlocks([{ pre_dir: "N", street_nam: "DAMEN", street_typ: "AVE", l_f_add: "0", l_t_add: "98", r_f_add: "1", r_t_add: "99" }, { pre_dir: "N", street_nam: "DAMEN", street_typ: "AVE", l_f_add: "100", l_t_add: "198", r_f_add: "101", r_t_add: "199" }]);
  assert.equal(mainStreetAt("150 N Damen Ave", null, null, streets), "Damen Ave");
  assert.equal(mainStreetAt("7400 N Damen Ave", null, null, streets), null);
  assert.equal(mainStreetAt("150 S Damen Ave", null, null, streets), null);
});

/** A drawn outline around a point, `feet` on each side. */
const lot = (feet: number, lat = 41.89, lon = -87.68) => { const y = feet / 2 / 364_000, x = y / 0.7445; return [[[lon - x, lat - y], [lon + x, lat - y], [lon + x, lat + y], [lon - x, lat + y]]]; };
const units = (projects: any[]) => projectCounts(projects);
test("a zoning case joins the building's later permit on the same lot, whatever number the permit has", () => {
  assert.ok(Math.abs(outlineArea(lot(100)) - 10_000) < 200);
  const passed = { outcome: "passed", filed: "2025-01-01", decided: "2025-03-01", address: "526 N Western Ave", shape: lot(100), statement: { proposedUse: "New building with nine dwelling units" } };
  const { projects } = run([permit({ address: "536 N WESTERN AVE", units: 9, homesChange: 9 })], [rezoning(passed)]);
  assert.equal(projects.length, 1);
  assert.deepEqual([projects[0].address, projects[0].alsoAt, units(projects).homesUnderWay, units(projects).homesProposed], ["536 N Western Ave", ["526 N Western Ave"], 9, 0]);
  // Next door, outside the outline: two buildings.
  assert.equal(run([permit({ address: "536 N WESTERN AVE", latitude: 41.8905 })], [rezoning(passed)]).projects.length, 2);
});
test("a large plan keeps only the homes that have no permit yet", () => {
  const plan = rezoning({ outcome: "passed", filed: "2025-01-15", decided: "2025-03-01", address: "2517-2549 W Fillmore St", shape: lot(400), statement: { proposedUse: "Construct eleven (11) new dwelling units" } });
  const built = (n: number) => Array.from({ length: n }, (_, i) => permit({ permitNumber: `p${i}`, address: `${2517 + i * 2} W FILLMORE ST`, units: 1, homesChange: 1, workDescription: "ERECT SINGLE FAMILY RESIDENCE" }));
  const some = run(built(4), [plan]).projects;
  assert.deepEqual([units(some).homesUnderWay, units(some).homesProposed], [4, 7]);
  const all = run(built(11), [plan]).projects;
  assert.deepEqual([units(all).homesUnderWay, units(all).homesProposed], [11, 0]);
});
test("homes a building already has are not proposed homes", () => {
  const { projects } = run([], [rezoning({ statement: { proposedUse: "The existing building with ten (10) dwelling units will remain, with no change to the building." } })]);
  assert.deepEqual([projects[0].units, projects[0].standingHomes, units(projects).homesProposed], [null, 10, 0]);
});
test("a later revision that states a new total replaces the first permit's count", () => {
  const { projects } = run([permit({ units: 12, homesChange: 12, issueDate: "2025-03-07", workDescription: "FULL BUILDING PERMIT FOR 4 STORY 12 UNIT BUILDING" }),
    permit({ permitNumber: "2", work: "renovation", units: 11, homesChange: -1, issueDate: "2025-10-24", workDescription: "REVISION TO #1, CONVERT 2 4TH FLOOR UNITS TO 1 UNIT FOR A TOTAL OF 11 UNITS" })]);
  assert.deepEqual([projects.length, projects[0].units], [1, 11]);
});
test("one large building renumbered next door is one building; small twins side by side are two", () => {
  const pair = (n: number) => run([permit({ address: "917 W BELMONT AVE", units: n, homesChange: n }), permit({ permitNumber: "2", address: "919 W BELMONT AVE", units: n, homesChange: n, issueDate: "2025-08-05", latitude: 41.89001 })]).projects;
  assert.equal(units(pair(46)).homesUnderWay, 46);
  assert.equal(units(pair(8)).homesUnderWay, 16);
});

test("one permit for fewer homes on a large site is the same project after it shrank; a small first building is only the start", () => {
  const plan = (n: string) => rezoning({ outcome: "passed", filed: "2025-01-15", decided: "2025-03-01", address: "2517-2549 W Fillmore St", shape: lot(400), statement: { proposedUse: `Construct a new building with ${n} dwelling units` } });
  const one = permit({ address: "2521 W FILLMORE ST", units: 24, homesChange: 24, workDescription: "ERECT 24 DWELLING UNIT BUILDING" });
  const shrank = run([one], [plan("50")]).projects, started = run([one], [plan("300")]).projects;
  assert.deepEqual([units(shrank).homesUnderWay, units(shrank).homesProposed], [24, 0]);
  assert.deepEqual([units(started).homesUnderWay, units(started).homesProposed], [24, 276]);
});
