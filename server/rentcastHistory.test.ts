import test from "node:test";
import assert from "node:assert/strict";
import { filterPropertyRentHistory } from "./rentcast";

test("filterPropertyRentHistory matches exact building, separates unit vs building, and enforces 5-year window", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  const raw = [
    // Exact unit match via Apt alias
    {
      formattedAddress: "3551 N Paulina St, Apt 2, Chicago, IL 60657",
      addressLine1: "3551 N Paulina St",
      addressLine2: "Apt 2",
      status: "Inactive",
      price: 2500,
      bedrooms: 2,
      bathrooms: 1,
      squareFootage: 1050,
      listedDate: "2024-06-01T00:00:00.000Z",
      removedDate: "2024-06-15T00:00:00.000Z",
      daysOnMarket: 14,
    },
    // Same building, different unit
    {
      formattedAddress: "3551 N Paulina St, Unit 3B, Chicago, IL 60657",
      addressLine1: "3551 N Paulina St",
      addressLine2: "Unit 3B",
      status: "Active",
      price: 2900,
      bedrooms: 2,
      bathrooms: 2,
      listedDate: "2026-11-10T00:00:00.000Z",
      daysOnMarket: 33,
    },
    // Different building nearby — must be excluded
    {
      formattedAddress: "1657 W Addison St, Apt 2, Chicago, IL 60613",
      addressLine1: "1657 W Addison St",
      addressLine2: "Apt 2",
      status: "Inactive",
      price: 3000,
      listedDate: "2026-08-20T00:00:00.000Z",
    },
    // Same unit, older than 5 years — must be excluded
    {
      formattedAddress: "3551 N Paulina St, Unit 2, Chicago, IL 60657",
      addressLine1: "3551 N Paulina St",
      addressLine2: "Unit 2",
      status: "Inactive",
      price: 1950,
      listedDate: "2019-05-01T00:00:00.000Z",
    },
  ];

  const { unitRequested, items } = filterPropertyRentHistory(
    "3551 N Paulina St Unit 2, Chicago, IL 60657",
    raw,
    now,
    5,
  );

  assert.equal(unitRequested, "2");
  assert.equal(items.length, 2);
  assert.equal(items[0].matchScope, "unit");
  assert.equal(items[0].unit, "2");
  assert.equal(items[0].price, 2500);
  assert.equal(items[1].matchScope, "building");
  assert.equal(items[1].unit, "3B");
  assert.equal(items[1].price, 2900);
});
