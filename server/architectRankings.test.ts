import assert from "node:assert/strict";
import test from "node:test";
import { person, rankPermitPeople } from "./architectRankings";

const permit = (contacts: Array<[number, string, string]>, more: Record<string, string> = {}) => ({
  permit_type: "PERMIT - NEW CONSTRUCTION", work_description: "NEW 2 STORY SINGLE FAMILY RESIDENCE", reported_cost: "100", issue_date: "2026-01-02T00:00:00.000", ...more,
  ...Object.fromEntries(contacts.flatMap(([i, type, name]) => [[`contact_${i}_type`, type], [`contact_${i}_name`, name]])),
});
const rank = (permits: Array<Record<string, string>>) => rankPermitPeople(permits, "2026-12-28T00:00:00Z");

test("a name counts from any place on the permit, under old and new labels, once per permit", () => {
  const { architects, contractors, expediters } = rank([
    permit([[2, "ARCHITECT", "SAMPLE, PAT Q"], [4, "CONTRACTOR-GENERAL CONTRACTOR", "Acme Build, Inc."], [3, "EXPEDITOR", "FAST PERMITS"]]),
    permit([[1, "SELF CERT ARCHITECT", "SAMPLE, PAT Q"], [2, "ARCHITECT", "SAMPLE, PAT Q"], [5, "GENERAL CONTRACTOR", "ACME BUILD INC"]]),
    permit([[3, "REGISTERED DESIGN PROFESSIONAL", "Pat Q Sample"], [6, "GENERAL CONTRACTOR", "ACME BUILD LLC"], [4, "EXPEDITER", "Fast Permits"]], { permit_type: "PERMIT - RENOVATION/ALTERATION", work_description: "RETAIL OFFICE" }),
  ]);
  assert.equal(architects.length, 1);
  assert.deepEqual([architects[0].name, architects[0].totalProjects, architects[0].selfCertCount, architects[0].newHouseCount, architects[0].renovationCount], ["SAMPLE, PAT Q", 3, 1, 2, 1]);
  assert.deepEqual([contractors[0].totalProjects, contractors[0].totalValue, contractors[0].mixedUseCommercialCount], [3, 300, 1]);
  assert.equal(expediters[0].totalProjects, 2);
});

test("two middle initials are two people, and an engineer or an owner is not listed", () => {
  const { architects, contractors } = rank([1, 2, 3].flatMap(() => [
    permit([[1, "ARCHITECT", "SAMPLE, PAT Q"], [2, "OWNER AS GENERAL CONTRACTOR", "Some Homeowner"]]),
    permit([[1, "ARCHITECT", "SAMPLE, PAT R"], [2, "STRUCTURAL ENGINEER", "TEST, KIT"]]),
    permit([[3, "REGISTERED DESIGN PROFESSIONAL", "Kit Test"], [4, "REGISTERED DESIGN PROFESSIONAL", "Unknown Person"]]),
  ]));
  assert.deepEqual(architects.map((a) => [a.name, a.totalProjects]), [["SAMPLE, PAT Q", 3], ["SAMPLE, PAT R", 3]]);
  assert.equal(contractors.length, 0);
});

test("the report's lookup finds an architect in either order of names", () => {
  assert.deepEqual(person("SAMPLE, PAT Q"), person("Pat Q. Sample"));
  assert.notDeepEqual(person("SAMPLE, PAT Q"), person("Pat R Sample"));
});
