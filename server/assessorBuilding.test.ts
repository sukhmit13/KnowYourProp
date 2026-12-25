import assert from "node:assert/strict";
import test from "node:test";
import { buildingFrom, commercialRecord } from "./assessorBuilding";

const card = (year: string, n: string, extra = {}) => ({ year, card: n, class: "211", char_apts: "Two", char_use: "Multi-Family", char_bldg_sf: "1000.0", char_yrblt: "1895.0", ...extra });

test("a coach house adds its homes and floor area", () => {
  const b = buildingFrom({ cards: [card("2026.0", "2.0", { char_apts: "None", char_use: "Single-Family", class: "207" }), card("2026.0", "1.0"), card("2025.0", "1.0")], condo: [], commercial: [], assessed: [{ year: "2026", class: "211" }] });
  assert.equal(b.buildings.length, 2);
  assert.equal(b.units!.dwellings, 3);
  assert.equal(b.characteristics!.buildingSf, 2000);
  assert.deepEqual(b.units!.previous, { dwellings: 2, year: 2025 });
});

test("a former house's old record does not describe today's property", () => {
  const b = buildingFrom({ cards: [card("2015", "1")], condo: [], commercial: [], assessed: [{ year: "2026", class: "517" }] });
  assert.equal(b.buildings.length, 0);
  assert.equal(b.units, null);
  assert.equal(b.propertyClass, "517");
});

test("a condo is one home in a building that excludes parking parcels", () => {
  const b = buildingFrom({ cards: [], condo: [{ year: "2026", class: "299", char_building_pins: "10", char_building_non_units: "4" }], commercial: [], assessed: [] });
  assert.equal(b.units!.dwellings, 1);
  assert.equal(b.characteristics!.buildingUnits, 6);
});

test("the newest valuation leads, with the unit count from the newest year that has one", () => {
  const c = commercialRecord([{ year: "2025", noi: "5" }, { year: "2024", noi: "4", tot_units: "8", _3brunits: "8", property_type_use: "Multifamily" }])!;
  assert.equal(c.noi, 5);
  assert.equal(c.totalUnits, 8);
  assert.equal(c.unitsYear, 2024);
  assert.equal(commercialRecord([]), null);
});
