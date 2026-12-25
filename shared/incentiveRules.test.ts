import assert from "node:assert/strict";
import test from "node:test";
import { historicMatch, INCENTIVE_RULES, propertyKind, ruleOut, type IncentiveContext } from "./incentiveRules";
import { BUSINESS_USES } from "./businessUses";

const out = (ctx: IncentiveContext) => Object.keys(INCENTIVE_RULES).filter((k) => ruleOut(k, ctx)?.state === 3);
const investor = { role: "investor", transactionType: "purchasing" };
const use = (projectType: string, extra = {}) => ({
  ...investor, projectType, projectCategory: BUSINESS_USES.find((u) => u.name === projectType)!.category, ...extra,
});

test("an investor buying a six-flat sees no commercial, industrial or owner-occupant programs", () => {
  const gone = out(use("Multi-Unit Residential", { unitCount: 6 }));
  for (const k of ["sbif", "nmtc", "nof", "cdg", "ssa", "class6b", "class7", "cook_class_7c", "cook_class_8", "cook_class_c", "hubzone",
    "industrial_corridor", "ifa_irb", "dceo_micro", "dceo_baps", "r3", "homegrown", "taxsmart_mcc",
    "lihtc", "qct", "dda", "cook_class_9", "ahsap", "aro", "ihda_iahtc"]) assert.ok(gone.includes(k), k);
  for (const k of ["opportunity-zone", "tod", "adu", "mmrp", "cha-opportunity", "ifa_cpace", "solar_for_all", "cook_class_l"]) assert.ok(!gone.includes(k), k);
});

test("a large apartment building keeps the affordable housing programs", () => {
  const gone = out(use("Multi-Unit Residential", { unitCount: 24 }));
  for (const k of ["lihtc", "qct", "dda", "cook_class_9", "ahsap", "aro", "ihda_iahtc", "ifa_cpace"]) assert.ok(!gone.includes(k), k);
  assert.ok(gone.includes("sbif"));
});

test("a storefront keeps business programs and drops housing ones", () => {
  const gone = out(use("Coffee Shop / Cafe", { unitCount: 1 }));
  for (const k of ["sbif", "nof", "cdg", "nmtc", "cook_class_7c", "class7", "ssa", "ifa_cpace"]) assert.ok(!gone.includes(k), k);
  for (const k of ["adu", "homegrown", "taxsmart_mcc", "lihtc", "qct", "mmrp", "class6b", "ifa_irb", "solar_for_all"]) assert.ok(gone.includes(k), k);
});

test("industrial, daycare and civic uses each get their own list", () => {
  const plant = out(use("Manufacturing (Light)"));
  for (const k of ["class6b", "ifa_irb", "industrial_corridor", "sbif"]) assert.ok(!plant.includes(k), k);
  for (const k of ["class7", "cook_class_7c", "nof", "adu"]) assert.ok(plant.includes(k), k);
  assert.ok(!out(use("Day Care Center")).includes("cook_class_7c"));
  assert.ok(!out(use("Community Center / Recreation Building")).includes("r3"));
});

test("the chosen use beats the county class, and the class fills in when no use is chosen", () => {
  assert.equal(propertyKind({ propertyClass: "2-11", projectType: "Coffee Shop / Cafe", projectCategory: "Commercial - Food and Beverage" })?.kind, "commercial");
  assert.equal(propertyKind({ propertyClass: "3-15" })?.kind, "apartments");
  assert.equal(propertyKind({ propertyClass: "2-12" })?.kind, "mixed");
  assert.equal(propertyKind({ propertyClass: "5-93" })?.kind, "industrial");
  assert.equal(propertyKind({ propertyClass: "1-00" }), null);
  assert.ok(out({ ...investor, propertyClass: "3-15" }).includes("sbif"));
  assert.equal(ruleOut("sbif", investor), undefined, "nothing is ruled out before we know the property or use");
});

test("every rule-out says why and every rule names an official page", () => {
  for (const u of BUSINESS_USES) for (const k of Object.keys(INCENTIVE_RULES)) {
    const r = ruleOut(k, use(u.name));
    if (r?.state === 3) assert.match(r.note, /^Not applicable\. \S.{15,}/, `${k} / ${u.name}`);
  }
  for (const [k, r] of Object.entries(INCENTIVE_RULES)) assert.match(r.source.url, /^https:\/\//, k);
});

test("Class L follows City landmarks; the historic credits follow the National Register", () => {
  assert.equal(historicMatch("cook_class_l", {}).status, "not_applicable");
  assert.equal(historicMatch("cook_class_l", { isLandmarkDistrict: true }).status, "manual_check");
  assert.equal(historicMatch("cook_class_l", { isOfficialLandmark: true }).status, "potentially_eligible");
  const reg = (status: "yes" | "no" | "unknown", place?: "building" | "district") =>
    historicMatch("historic_fed", { isOfficialLandmark: true, register: { status, place, name: "Test Hall" } }).status;
  assert.equal(reg("no"), "not_applicable");
  assert.equal(historicMatch("historic_fed", { isLandmarkDistrict: true, register: { status: "no" } }).status, "manual_check");
  assert.equal(reg("yes", "building"), "potentially_eligible");
  assert.equal(reg("yes", "district"), "manual_check");
  assert.equal(reg("unknown"), "manual_check");
  // A list that could not be checked is never reported as "not a landmark".
  assert.equal(historicMatch("cook_class_l", { isOfficialLandmark: null, isLandmarkDistrict: false }).status, "manual_check");
});

test("utility rebates need three homes", () => {
  assert.equal(ruleOut("multifamily_energy", use("Two-Flat"))?.state, 3);
  assert.equal(ruleOut("multifamily_energy", use("Multi-Unit Residential", { unitCount: 6 })), undefined);
});
