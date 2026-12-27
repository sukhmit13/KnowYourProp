import assert from "node:assert/strict";
import { test } from "node:test";
import { BUSINESS_USES, checkZoningCompatibility } from "./businessUses";
import { isSettledHome, usesForHome, lendingFits } from "./homeUse";

const house = { zoning: "RS-3", propertyClass: "203", units: 1, hasBusinessSpace: false, nearby: { feet: 100, districts: [] as string[], mainStreet: null as string | null } };

test("only a settled home skips the use question", () => {
  assert.ok(isSettledHome(house));
  assert.ok(isSettledHome({ ...house, propertyClass: "211", units: 3 }));
  assert.ok(isSettledHome({ ...house, propertyClass: "299", isCondo: true }));
  assert.ok(isSettledHome({ ...house, nearby: { feet: 100, districts: ["B3-2"], mainStreet: null } }), "a side street behind a corridor");
  assert.ok(isSettledHome({ ...house, nearby: { feet: 100, districts: [], mainStreet: "Foster Ave" } }), "a main street of homes");
  assert.ok(!isSettledHome({ ...house, nearby: { feet: 100, districts: ["B3-2"], mainStreet: "Damen Ave" } }));
  assert.ok(!isSettledHome({ ...house, nearby: undefined }), "a failed check still asks");
  assert.ok(!isSettledHome({ ...house, hasBusinessSpace: true }));
  assert.ok(!isSettledHome({ ...house, zoning: "B3-2" }));
  for (const cls of ["100", "EX", null]) assert.ok(!isSettledHome({ ...house, propertyClass: cls }), String(cls));
});

test("the short list drops uses the district rules out and keeps every home use", () => {
  const names = usesForHome(BUSINESS_USES, (use) => checkZoningCompatibility(use, "RS-3").permission === "not_allowed").map((u) => u.name);
  assert.ok(!names.includes("Shelter (Animal)") && !names.includes("Hotel / Motel"));
  assert.ok(names.includes("Detached House") && names.includes("Multi-Unit Residential"));
  console.log(`# RS-3 offers ${names.length} of ${BUSINESS_USES.length}`);
});

test("small business lending is for business space or a chosen business use, never a plain home", () => {
  const fits = (propertyClass: string, x = {}) => lendingFits({ businessUse: false, known: true, hasBusinessSpace: false, propertyClass, ...x });
  for (const cls of ["203", "211", "299", "315", "100"]) assert.equal(fits(cls), false, cls);
  for (const cls of ["517", "592", "593", "212"]) assert.equal(fits(cls), true, cls);
  assert.ok(fits("211", { businessUse: true }) && fits("211", { hasBusinessSpace: true }));
  assert.equal(fits("517", { known: false }), false);
});
