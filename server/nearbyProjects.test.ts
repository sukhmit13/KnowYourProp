import assert from "node:assert/strict";
import test from "node:test";
import { buildNearbyProjects, homesChanged, permitStatus } from "./nearbyProjects";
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
