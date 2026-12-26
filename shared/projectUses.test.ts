import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { BUSINESS_USES } from "./businessUses";
import { officialUse, savedUse, useCategory } from "./projectUses";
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
