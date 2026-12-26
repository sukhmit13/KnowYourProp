import test from "node:test";
import assert from "node:assert/strict";
import { hasCommercialSpace, loopNetSaleCheck } from "./commercialSpace";

const has = (propertyClass: string | null, over: any = {}) => hasCommercialSpace({ tax: { propertyClass, buildings: [] }, residentialZoning: false, ...over });

test("homes have no commercial space, whatever the street is zoned", () => {
  for (const cls of ["2-03", "2-11", "2-10", "2-99", "3-13", "3-91", "9-14", "225", "496"]) assert.equal(has(cls), false, cls);
});

test("a storefront counts, even on a residential street", () => {
  for (const cls of ["2-12", "3-18", "5-92", "5-17", "6-63", "9-18", "418"]) assert.equal(has(cls, { residentialZoning: true }), true, cls);
  assert.equal(hasCommercialSpace({ residentialZoning: true, tax: { propertyClass: "211", units: { dwellings: 3, commercial: 1 } } }), true, "a store the county counts in a flat");
  assert.equal(hasCommercialSpace({ residentialZoning: true, tax: { propertyClass: "391" }, lookup: { commercialData: { commercialSf: 4200, propertyTypeUse: "Multi-Family" } } }), true);
  assert.equal(hasCommercialSpace({ residentialZoning: true, tax: { propertyClass: "203", buildings: [{ propertyClass: "203" }, { propertyClass: "212" }] } }), true, "a second building");
});

test("the companion lot can add commercial space but never rule it out", () => {
  assert.equal(has("203", { companion: { tax: { propertyClass: "517" } } }), true);
  assert.equal(has("EX", { companion: { tax: { propertyClass: "203" } } }), true);
});

test("zoning decides where the class cannot, and a chosen commercial use always counts", () => {
  for (const cls of ["100", "EX", null]) {
    assert.equal(has(cls), true);
    assert.equal(has(cls, { residentialZoning: true }), false);
  }
  assert.equal(has("203", { residentialZoning: true, commercialUse: true }), true);
  assert.equal(hasCommercialSpace({ residentialZoning: true, lookup: { commercialData: { propertyTypeUse: "Retail-Freestanding" } } }), true);
});

test("whether it is for sale is looked up for any building but a single house or a condo unit", () => {
  const check = (propertyClass: string | null, over: any = {}) => loopNetSaleCheck({ tax: { propertyClass, ...over }, residentialZoning: true });
  for (const cls of ["2-11", "2-12", "3-13", "3-91", "9-14", "5-17", "1-00", "2-41", "EX"]) assert.equal(check(cls), "look", cls);
  for (const cls of ["2-03", "2-78", "2-10", "2-95", null]) assert.equal(check(cls), "saved", String(cls));
  assert.equal(check("2-05", { units: { dwellings: 2, commercial: null } }), "look", "a house and a coach house");
  assert.equal(check("2-99"), "none");
  assert.equal(loopNetSaleCheck({ tax: { propertyClass: "203" }, residentialZoning: true, commercialUse: true }), "saved");
});
