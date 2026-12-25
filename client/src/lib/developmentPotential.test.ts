import assert from "node:assert/strict";
import test from "node:test";
import { developmentPotential } from "./developmentPotential";

const zoning = { maxFar: 1.2, lotAreaPerHome: 1000 };

test("floor area and homes come from the recorded sizes", () => {
  const p = developmentPotential({ subject: { landSf: "3,125", buildingSf: 2400, propertyClass: "2-11" }, ...zoning });
  assert.equal(p.maxSf, 3750);
  assert.equal(p.unusedSf, 1350);
  assert.equal(p.homesAllowed, 3);
  assert.equal(p.lotSource, "county");
});

test("a missing building size is never read as an empty lot", () => {
  for (const buildingSf of [undefined, null, 0, ""]) {
    const p = developmentPotential({ subject: { landSf: 3125, buildingSf, propertyClass: "5-17" }, ...zoning });
    assert.equal(p.buildingSf, null);
    assert.equal(p.unusedSf, null);
    assert.equal(p.vacant, false);
    assert.equal(p.maxSf, 3750);
  }
});

test("only a vacant-land class makes the building zero", () => {
  const p = developmentPotential({ subject: { landSf: 3125, propertyClass: "1-00" }, ...zoning });
  assert.equal(p.vacant, true);
  assert.equal(p.unusedSf, 3750);
});

test("the mapped lot fills in only when the county has none, and an entered size wins", () => {
  assert.equal(developmentPotential({ subject: { landSf: 0, mappedLotSf: 2990 }, ...zoning }).lotSource, "map");
  assert.equal(developmentPotential({ subject: { landSf: 3125, mappedLotSf: 2990 }, ...zoning }).lotSf, 3125);
  const entered = developmentPotential({ entered: { landSf: 6000 }, subject: { landSf: 3125 }, companion: {}, ...zoning });
  assert.equal(entered.lotSf, 6000);
  assert.equal(entered.companionLotMissing, false);
});

test("a second parcel adds its lot and building, and an unknown building there leaves the total unknown", () => {
  const subject = { landSf: 3000, buildingSf: 2000, propertyClass: "2-11" };
  const both = developmentPotential({ subject, companion: { landSf: 3000, propertyClass: "2-41" }, ...zoning });
  assert.equal(both.lotSf, 6000);
  assert.equal(both.unusedSf, 5200);
  assert.equal(developmentPotential({ subject, companion: { landSf: 3000, propertyClass: "2-11" }, ...zoning }).unusedSf, null);
  assert.equal(developmentPotential({ subject, companion: {}, ...zoning }).companionLotMissing, true);
});

test("a building over the maximum is negative, and a small lot allows zero standard homes", () => {
  const p = developmentPotential({ subject: { landSf: 900, buildingSf: 2000 }, ...zoning });
  assert.equal(p.unusedSf, -920);
  assert.equal(p.homesAllowed, 0);
  assert.equal(developmentPotential({ subject: { landSf: 3000 } }).homesAllowed, null);
});
