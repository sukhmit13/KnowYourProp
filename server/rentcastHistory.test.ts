import test from "node:test";
import assert from "node:assert/strict";
import { filterPropertyRentHistory, rentalsOnAndOff } from "./rentcast";

test("filterPropertyRentHistory returns full available history, expands multi-cycle history entries, and excludes neighbors", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  const raw = [
    // Exact unit match with a second historical listing cycle in l.history
    {
      formattedAddress: "522 N Claremont Ave, Unit 1, Chicago, IL 60612",
      addressLine1: "522 N Claremont Ave",
      addressLine2: "Unit 1",
      status: "Inactive",
      price: 2975,
      bedrooms: 2,
      bathrooms: 2,
      squareFootage: 1100,
      listedDate: "2024-09-06T00:00:00.000Z",
      removedDate: "2025-02-08T00:00:00.000Z",
      daysOnMarket: 155,
      history: {
        "2024-09-06": {
          price: 2975,
          listedDate: "2024-09-06T00:00:00.000Z",
          removedDate: "2025-02-08T00:00:00.000Z",
          daysOnMarket: 155,
        },
        "2022-05-01": {
          price: 2750,
          listedDate: "2022-05-01T00:00:00.000Z",
          removedDate: "2022-05-20T00:00:00.000Z",
          daysOnMarket: 19,
        },
      },
    },
    // Older 2020 Apt 1 listing — kept when no lookback cutoff is set
    {
      formattedAddress: "522 N Claremont Ave, Apt 1, Chicago, IL 60612",
      addressLine1: "522 N Claremont Ave",
      addressLine2: "Apt 1",
      status: "Inactive",
      price: 2600,
      removedDate: "2020-02-20T01:42:50.528Z",
    },
    // Building-level listing (no unit)
    {
      formattedAddress: "522 N Claremont Ave, Chicago, IL 60612",
      addressLine1: "522 N Claremont Ave",
      status: "Inactive",
      price: 2000,
      removedDate: "2020-02-20T02:12:38.034Z",
    },
    // Neighboring building — must be excluded
    {
      formattedAddress: "524 N Claremont Ave, Unit 1, Chicago, IL 60612",
      addressLine1: "524 N Claremont Ave",
      addressLine2: "Unit 1",
      status: "Inactive",
      price: 3100,
      listedDate: "2025-01-01T00:00:00.000Z",
    },
  ];

  // Multifamily building-wide search (no unit requested)
  const buildingWide = filterPropertyRentHistory("522 N Claremont Ave, Chicago, IL 60612", raw, now);
  assert.equal(buildingWide.unitRequested, null);
  assert.equal(buildingWide.items.length, 4);
  assert.deepEqual(buildingWide.items.map(i => i.price), [2975, 2750, 2000, 2600]);

  // Unit-specific search puts Unit 1 matches first
  const unitSpecific = filterPropertyRentHistory("522 N Claremont Ave Apt 1, Chicago, IL 60612", raw, now);
  assert.equal(unitSpecific.unitRequested, "1");
  assert.equal(unitSpecific.items.length, 4);
  assert.equal(unitSpecific.items[0].matchScope, "unit");
  assert.equal(unitSpecific.items[1].matchScope, "unit");
  assert.equal(unitSpecific.items[2].matchScope, "unit");
  assert.equal(unitSpecific.items[3].matchScope, "building");
});

test("filterPropertyRentHistory matches sibling street numbers on the same PIN while excluding other parcels", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  const raw = [
    {
      formattedAddress: "2819 W Walnut St, Unit 1, Chicago, IL 60612",
      addressLine1: "2819 W Walnut St",
      addressLine2: "Unit 1",
      status: "Inactive",
      price: 3200,
      bedrooms: 3,
      bathrooms: 2,
      listedDate: "2026-05-01T00:00:00.000Z",
    },
    {
      formattedAddress: "2825 W Walnut St, Unit 1, Chicago, IL 60612",
      addressLine1: "2825 W Walnut St",
      addressLine2: "Unit 1",
      status: "Inactive",
      price: 2800,
      listedDate: "2026-05-01T00:00:00.000Z",
    },
  ];
  const res = filterPropertyRentHistory(
    "2821 W Walnut St, Chicago, IL 60612",
    raw,
    now,
    null,
    ["2819 W WALNUT ST, CHICAGO, IL"],
  );
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].price, 3200);
  assert.equal(res.items[0].unit, "1");
});

test("listings that came down are asked for by name, because RentCast leaves them out otherwise", async () => {
  const asked: string[] = [];
  const ask = async (url: string) => { const status = new URL(url).searchParams.get("status")!; asked.push(status); return new Response(JSON.stringify([{ id: status, status }])); };
  assert.deepEqual((await rentalsOnAndOff(41.9, -87.7, ask as any)).map((row) => row.status), ["Active", "Inactive"]);
  assert.deepEqual(asked.sort(), ["Active", "Inactive"]);
  await assert.rejects(rentalsOnAndOff(41.9, -87.7, (async () => new Response("", { status: 500 })) as any), /status 500/);
});
