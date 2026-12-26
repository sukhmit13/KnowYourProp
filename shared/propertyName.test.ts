import test from "node:test";
import assert from "node:assert/strict";
import { neighborhoodName, propertyName } from "./propertyName";
import type { CountyBuilding } from "./propertyUnits";

const b = (propertyClass: string, squareFeet: number | null, dwellings: number | null = null) =>
  ({ propertyClass, squareFeet, dwellings, commercial: null, yearBuilt: 1879, type: null, bedrooms: null, fullBaths: null, halfBaths: null }) as CountyBuilding;

test("a coach house needs the County's second home and the City's rear building", () => {
  const buildings = [b("202", 819, 1), b("211", 1638, 2)];
  assert.equal(propertyName({ buildings, rearBuilding: true }), "Two-Flat & Coach House");
  assert.equal(propertyName({ buildings, rearBuilding: false }), "Two-Flat & Second Building");
  assert.equal(propertyName({ buildings, rearBuilding: null }), "Two-Flat & Second Building");
  assert.equal(propertyName({ buildings: [b("211", 1638, 2)], rearBuilding: true }), "Two-Flat");
  assert.equal(propertyName({ buildings: [b("211", 900, 2), b("211", 900, 2)], rearBuilding: true }), "Two-Flat & Second Building");
});

test("a flat is only counted when the County states the number of homes", () => {
  assert.equal(propertyName({ buildings: [b("211", 3000, 3)] }), "Three-Flat");
  assert.equal(propertyName({ buildings: [b("211", 3000)] }), "2–6 Unit Building");
});

test("other kinds of property, in the County's classes", () => {
  const named = (propertyClass: string) => propertyName({ propertyClass });
  assert.deepEqual(["212", "2-03", "295", "100", "241", "EX", "517", "523", "530", "591", "593", "663A", "318", "391", "550", "590", "774", ""].map(named), [
    "Mixed-Use Building", "Single-Family Home", "Townhouse", "Vacant Land", "Vacant Land", "Tax-Exempt Property", "Commercial Building", "Gas Station", "Supermarket",
    "Commercial Building", "Industrial Building", "Industrial Building", "Mixed-Use Building", "Apartment Building", "Land", "Commercial Property", "Office Building", null]);
  assert.equal(propertyName({ propertyClass: "299", isCondo: true }), "Condo Unit");
});

test("the City neighborhood comes first and one name shows when both match", () => {
  assert.equal(neighborhoodName("East Village", "West Town"), "East Village, West Town");
  assert.equal(neighborhoodName("West Town", "WEST TOWN"), "West Town");
  assert.equal(neighborhoodName(null, "Chatham"), "Chatham");
  assert.equal(neighborhoodName(null, null), null);
});
