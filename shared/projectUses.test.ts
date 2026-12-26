import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { BUSINESS_USES, checkZoningCompatibility } from "./businessUses";
import { hasUsePanel, officialUse, savedUse, useCategory, useScanDecision, USE_PANELS, type UsePanel } from "./projectUses";
import { propertyKind } from "./incentiveRules";

const modal = fs.readFileSync(new URL("../client/src/components/FunnelModal.tsx", import.meta.url), "utf8");
const offered = Array.from(modal.slice(modal.indexOf("const USE_TYPES"), modal.indexOf("];", modal.indexOf("const USE_TYPES"))).matchAll(/"([^"]+)"/g), (m) => m[1]);

test("every use the intake offers has a real answer", () => {
  assert.ok(offered.length > 70);
  const names = new Set(BUSINESS_USES.map((u) => u.name));
  for (const name of offered) {
    if (["Not Applicable / Unknown", "Something Else"].includes(name)) { assert.equal(officialUse(name), null); continue; }
    const use = officialUse(name);
    assert.ok(names.has(use!) || useCategory(name), `${name} leads nowhere`);
    assert.ok(propertyKind({ projectType: use, projectCategory: useCategory(name) }), `${name} has no kind of property`);
  }
});

test("a use is never guessed from shared words", () => {
  assert.equal(officialUse("Law Office"), "Office (Professional / Business)");
  assert.equal(officialUse("Multifamily / Apartment Building"), "Multi-Unit Residential");
  assert.equal(officialUse("Escape Room / Entertainment"), "Escape Room / Entertainment");
  assert.equal(officialUse("rocket office"), "rocket office");
  assert.equal(useCategory("rocket office"), null);
  assert.equal(officialUse("Coffee Shop / Café"), "Coffee Shop / Cafe");
});

test("the picked name survives as the concept when the City's name is broader", () => {
  assert.deepEqual(savedUse("Yoga / Pilates Studio", null), { projectType: "Health Club / Gym", freeformDescription: "Yoga / Pilates Studio" });
  assert.deepEqual(savedUse("Law Office", "immigration law"), { projectType: "Office (Professional / Business)", freeformDescription: "immigration law" });
  assert.deepEqual(savedUse("Grocery Store", null), { projectType: "Grocery Store / Supermarket", freeformDescription: null });
});

test("every nearby-business panel can be opened by a use someone can pick", () => {
  const cityUses = new Set(BUSINESS_USES.map((use) => use.name));
  for (const [panel, uses] of Object.entries(USE_PANELS)) {
    for (const use of uses) {
      assert.ok(cityUses.has(use) || offered.includes(use), `${panel}: nobody can pick "${use}"`);
      assert.ok(hasUsePanel(use, panel as UsePanel), `${panel}: "${use}" does not open it`);
    }
  }
});

test("the intake's everyday names open the same panels as the City's names", () => {
  for (const [name, panel] of [["Grocery Store", "grocery"], ["Bar / Tavern", "bar"], ["Auto Repair / Body Shop", "autoRepair"], ["Hotel / Motel", "hotel"], ["Private School / Tutoring Center", "childcare"], ["Veterinary Clinic", "vet"]] as const) {
    assert.ok(hasUsePanel(name, panel), name);
  }
  assert.equal(hasUsePanel("Law Office", "grocery", "bar", "hotel"), false);
  assert.equal(hasUsePanel(null, "grocery"), false);
});

test("competitors are looked up only for a business the zoning could allow", () => {
  const at = (use: string, zoning: string) => useScanDecision(use, checkZoningCompatibility(use, zoning));
  assert.equal(at("Shelter (Animal)", "RS-3"), "not_allowed");
  assert.equal(at("Coffee Shop / Cafe", "B3-2"), "run");
  for (const permission of ["special_use", "conditional", "permitted"]) assert.equal(useScanDecision("Coffee Shop / Cafe", { permission }), "run");
  assert.equal(useScanDecision("Shelter (Animal)", null), "run", "unknown zoning is not a no");
  assert.equal(at("Detached House", "RS-3"), "home");
  assert.equal(at("Single-Family Residential", "RS-3"), "home");
  assert.equal(useScanDecision("Elderly Housing", null), "run");
  assert.equal(useScanDecision(null, null), "none");
});

test("every lookup tied to the use asks the zoning rule first", () => {
  const page = fs.readFileSync(new URL("../client/src/pages/RunDetail.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /const (is|has)[A-Za-z]+ = hasUsePanel\(selectedProjectType/);
  assert.match(page, /const googlePlacesSearchTerm = scanUse &&/);
  assert.match(page, /const isDaycare = scanUse ===/);
});
