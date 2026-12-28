import assert from "node:assert/strict";
import test from "node:test";
import { apartmentRents, isHouseClass } from "../shared/rentByType";
import { countyHouses, getHouseRents, houseRows, housesKey, readHouses } from "./houseRents";
import { pool } from "./db";

const at = (address: string, price: number, over: any = {}) => ({ formattedAddress: address, propertyType: "Single Family", price, bedrooms: 3, squareFootage: 1500, latitude: 41.7, longitude: -87.65, ...over });

test("apartments and condos are kept apart from houses and townhouses", () => {
  const row = (propertyType: string, price: number) => ({ propertyType, price, bedrooms: 2, squareFeet: 900 });
  const group = apartmentRents({ radiusMiles: 0.75, listings: [row("Apartment", 2000), row("Condo", 2400), row("Multi-Family", 2200), row("Single Family", 5000), row("Townhouse", 4000)] })!;
  assert.deepEqual(group.byBedroom, [{ bedrooms: 2, medianRent: 2200, medianSqft: 900, totalListings: 3 }]);
  assert.equal(apartmentRents({ radiusMiles: 0.75 } as any), null);
  assert.deepEqual(["2-05", "203", "234", "211", "295", "299", "5-17", null].map(isHouseClass), [true, true, true, false, false, false, false, false]);
});

test("a listing with a unit number is never a house, and one the County calls a two-flat or a condo is dropped", async () => {
  const houses = readHouses([at("10 N Sample St, Chicago, IL 60601", 3000), at("12 N Sample St, Unit 2, Chicago, IL 60601", 2000), at("14 N Sample St, Chicago, IL 60601", 2100), at("16 N Sample St, Chicago, IL 60601", 2500), at("18 N Sample St, Chicago, IL 60601", 9, {})], true);
  assert.equal(houses.length, 3);
  const ask = async (set: string) => set === "3723-97qp"
    ? [{ pin: "1", prop_address_full: "10 N SAMPLE ST" }, { pin: "2", prop_address_full: "10 N SAMPLE ST" }, { pin: "3", prop_address_full: "14 N SAMPLE ST" }]
    : [{ pin: "1", class: "205" }, { pin: "2", class: "241" }, { pin: "3", class: "211" }];
  assert.deepEqual((await countyHouses(houses, ask as any)).map((h) => h.address.slice(0, 4)), ["10 N"]);
  await assert.rejects(countyHouses(houses, (async () => { throw new Error("down"); }) as any));
});

test("each size uses the nearest search with enough houses, and a house listed twice counts once", () => {
  const house = (n: number, miles: number, active: boolean, price = 3000 + n) => ({ address: `${n} N Sample St`, price, bedrooms: 3, squareFeet: null, lat: 41.7 + miles / 69, lng: -87.65, active });
  const near = [1, 2, 3].map((n) => house(n, 0.5, true)), past = [4, 5, 6].map((n) => house(n, 1, false)), far = [7, 8, 9, 10].map((n) => house(n, 2.5, true));
  const row = (houses: any[], pastYear = true) => houseRows(houses, 41.7, -87.65, pastYear)[0];
  assert.deepEqual([row([...near, ...past, ...far]).radiusMiles, row([...near, ...past, ...far]).pastYear, row([...near, ...past, ...far]).totalListings], [1.5, true, 6]);
  assert.deepEqual([row([...near, ...past, ...far], false).radiusMiles, row([...near, ...far], false).totalListings], [3, 7]);
  assert.equal(row([...near, house(1, 0.5, false, 1000), ...past]).totalListings, 6);
  assert.equal(houseRows([near[0]], 41.7, -87.65, true).length, 0);
});

test("what was paid for is kept when the County is down, and one area is asked for once", async () => {
  const [lat, lng] = [41.7012, -87.6521], key = housesKey(lat, lng), had = process.env.RENTCAST_API_KEY;
  const wipe = () => pool.query("DELETE FROM rentcast_cache WHERE cache_key = ANY($1)", [[key, `retry:${key}`]]).catch(() => {});
  process.env.RENTCAST_API_KEY = "test"; await wipe();
  let paid = 0, down = true;
  const rentals = async (_a: number, _b: number, _c: number, _d: any, _e: any, status?: string) => { paid++; return status === "Inactive" ? [] : [1, 2].map((n) => at(`${n}0 N Sample St, Chicago, IL`, 3000 + n * 100)); };
  const check = async (all: any[]) => { if (down) throw new Error("down"); return all; };
  try {
    await assert.rejects(getHouseRents(lat, lng, rentals as any, check), /could not be checked/);
    down = false;
    const rents = await getHouseRents(lat, lng, rentals as any, check);
    assert.deepEqual([rents.byBedroom[0].medianRent, rents.byBedroom[0].totalListings], [3150, 2]);
    await getHouseRents(lat + 0.001, lng, rentals as any, check);
    assert.equal(paid, 2);
  } finally { await wipe(); if (had === undefined) delete process.env.RENTCAST_API_KEY; else process.env.RENTCAST_API_KEY = had; }
});
