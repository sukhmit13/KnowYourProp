import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { alsoPassed, flagRules, readerFlags, sectionsNamed, SITE_RULES, touches, type CodeChange } from "./ruleBook";
import { approvalRules, aroUnits, ORDINANCES } from "./lotRules";
import { applySpecialDistricts, todStreet, zoningAnswer } from "./specialDistricts";

const change = (title: string, passed: string | null = "2027-02-01", introduced = "2027-01-05"): CodeChange => ({ record: "O2027-1", matterId: "X", title, passed, introduced });
const TODAY = "2027-02-10";
const flagged = (title: string) => flagRules([change(title)], TODAY).filter((f) => f.newer.length).map((f) => f.rule.id);

test("a title's sections are read the way the Clerk writes them", () => {
  assert.deepEqual(sectionsNamed("Amendment of Municipal Code Sections 17-3-0207 and 17-9-0109A regarding gas stations"), ["17-3-0207", "17-9-0109-A"]);
  assert.deepEqual(sectionsNamed("Amendment of Municipal Code Titles 1, 2, 4 and 14A by modifying fees"), ["1", "2", "4", "14A"]);
  assert.deepEqual(sectionsNamed("Amendment of Municipal Code Title 17 by adding new Section 17-3-0600"), ["17-3-0600"]);
  assert.deepEqual(sectionsNamed("Amendment of Municipal Code Title 17 by adding Section 17-3-0600 and modifying various sections"), ["17-3-0600", "17"]);
  assert.deepEqual(sectionsNamed("Zoning Reclassification Map No. 11-H"), []);
});

test("sections match by whole numbers and by heading", () => {
  assert.ok(touches("17-3-0200", "17-3-0207"));
  assert.ok(touches("17", "17-3-0207"));
  assert.ok(touches("17-10-0102-B", "17-10-0102"));
  assert.ok(!touches("17-1", "17-10-0102"));
  assert.ok(!touches("17-3-0300", "17-3-0207"));
  assert.ok(!touches("7", "17-3-0207"));
});

test("a passed change flags the rules it names, and only after the last check", () => {
  assert.ok(flagged("Amendment of Municipal Code Section 17-2-0207 regarding use table").includes("uses-r"));
  assert.ok(!flagged("Amendment of Municipal Code Section 17-2-0207 regarding use table").includes("uses-bc"));
  assert.deepEqual(flagged("Amendment of Municipal Code Section 9-64-100 regarding parking meters"), []);
  assert.equal(flagRules([change("Section 17-2-0207", "2026-05-01")], TODAY).filter((f) => f.newer.length).length, 0);
});

test("readers hear about an exact section, not a whole-title cleanup", () => {
  assert.equal(readerFlags(flagRules([change("Amendment of Municipal Code Title 17 by technical corrections")], TODAY)).length, 0);
  assert.ok(readerFlags(flagRules([change("Amendment of Municipal Code Section 2-44-085")], TODAY)).some((f) => f.rule === "aro"));
});

test("proposals, overdue dates and unmatched zoning changes are kept apart", () => {
  const aro = (c: CodeChange) => flagRules([c], TODAY).find((f) => f.rule.id === "aro")!;
  assert.equal(aro(change("Section 2-44-085", null)).pending.length, 1);
  assert.equal(aro(change("Section 2-44-085", null, "2023-01-05")).pending.length, 0);
  assert.ok(flagRules([], "2030-01-01").filter((f) => f.rule.recheckBy).every((f) => f.overdue));
  assert.equal(alsoPassed([change("Section 17-12-1000 regarding signs"), change("Section 17-2-0207"), change("Section 4-60-010")]).length, 1);
});

test("every ordinance the site cites is behind a rule that is watched", () => {
  const watched = SITE_RULES.map((r) => r.source).join(" ");
  // These changed or added to an ordinance already watched under the same sections.
  const partOf = new Set<string>(["adu", "adu2020", "changes2024", "demolition2021", "todLawrence"]);
  for (const [key, source] of Object.entries(ORDINANCES)) {
    const id = source.url.split("matterId=")[1];
    if (id && !partOf.has(key)) assert.ok(watched.includes(id), `${key} (${source.label}) has no rule in the rule book`);
  }
  assert.equal(new Set(SITE_RULES.map((r) => r.id)).size, SITE_RULES.length);
  for (const r of SITE_RULES) assert.ok(r.sections.length || r.recheckBy, `${r.id} would never be rechecked`);
});

test("every zoning section named in the site's rule files is watched", () => {
  const files = ["shared/lotRules.ts", "shared/specialDistricts.ts", "shared/zoningLimits.ts", "shared/zoningUses.ts", "shared/officialAreas.ts", "shared/zoningData.ts"];
  const all = SITE_RULES.flatMap((r) => r.sections);
  const missing = files.flatMap((file) => Array.from(new Set(fs.readFileSync(path.resolve(file), "utf8").match(/\b(?:17|2)-\d{1,2}-\d{3,4}\b/g) ?? []))
    .filter((ref) => !all.some((s) => touches(ref, s))).map((ref) => `${file}: ${ref}`));
  assert.deepEqual(missing, []);
});

test("extra units near transit are offered only as a Council vote, from 10 units", () => {
  const at = (lotSf: number, over: object = {}) => approvalRules({ zoning: "B3-3", lot: { aro: "inclusionary" }, transitServed: true, lotSf, homesAllowed: Math.floor(lotSf / 400), ...over });
  assert.deepEqual(at(5000).map((r) => [r.key, r.answer]), [["transit-units", "Up to 16"], ["aro", "20% of rentals"]]);
  assert.match(at(5000)[0].why, /As-of-right the lot size allows 12/);
  assert.match(at(5000)[0].why, /14 units and 3\.5 times/);
  assert.match(at(5000)[1].why, /On 16 rental units that is 3,/);
  assert.deepEqual(at(2900), []);
  assert.deepEqual(at(5000, { transitServed: false }).map((r) => r.key), ["aro"]);
  assert.deepEqual(at(5000, { zoning: "B3-2", homesAllowed: 5 }), []);
  assert.deepEqual(at(5000, { lot: {} }).map((r) => r.key), ["transit-units"]);
  assert.match(at(5000, { zoning: "DX-3", lot: { aro: "low-moderate" } })[1].why, /is downtown/);
  assert.deepEqual([aroUnits(12, "low-moderate"), aroUnits(15, "low-moderate"), aroUnits(14, "low-moderate")], [1, 2, 1]);
});

test("a TOD street is found by street number, in business and commercial zoning only", () => {
  assert.match(todStreet("1600 W Lawrence Ave, Chicago, IL", "B3-2")!.name, /^TOD Street: W Lawrence/);
  assert.equal(todStreet("2500 W Lawrence Ave", "B3-2"), null);
  assert.equal(todStreet("1600 W Lawrence Ave", "RT-4"), null);
  assert.equal(todStreet("1600 E Lawrence Ave", "B3-2"), null);
  const answer = (address: string, use: string) => {
    const lot = { specialDistricts: [todStreet(address, "C1-2")!] } as any;
    return applySpecialDistricts(use, zoningAnswer(use, "C1-2"), lot).permission;
  };
  assert.equal(answer("1600 W Lawrence Ave", "Car Wash"), "not_allowed");
  assert.equal(answer("4000 N Western Ave", "Auto Repair (Minor)"), "conditional");
  assert.equal(answer("4000 N Western Ave", "Gas Station"), "not_allowed");
  assert.notEqual(answer("1600 W Lawrence Ave", "Restaurant"), "not_allowed");
});

test("a change to the whole rental chapter reaches readers, but a title-wide budget ordinance does not", () => {
  const rent = (title: string) => readerFlags(flagRules([{ ...change(title), passed: "2027-01-20" }], "2027-01-21")).filter((f) => f.rule === "rent-city").length;
  assert.equal(rent("Amendment of Municipal Code Chapter 5-12 regarding Residential Landlord and Tenant Ordinance"), 1);
  assert.equal(rent("Amendment of Municipal Code Section 5-12-130"), 1);
  assert.equal(rent("Amendment of Municipal Code Titles 1, 2, 3, 4, 5, 9 and 10 (Revenue Ordinance)"), 0);
});
