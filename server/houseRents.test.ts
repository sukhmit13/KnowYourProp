import assert from "node:assert/strict";
import test from "node:test";
import { apartmentRents, askedThisYear, bathLabel, byBath, isHouseClass, rentRow, rentWhere, sameBaths, usualBaths } from "../shared/rentByType";
import { countyHouses, getHouseRents, houseRows, housesKey, readHouses } from "./houseRents";
import { pool } from "./db";

const at = (address: string, price: number, over: any = {}) => ({ formattedAddress: address, propertyType: "Single Family", price, bedrooms: 3, squareFootage: 1500, latitude: 41.7, longitude: -87.65, ...over });

test("apartments and condos are kept apart from houses and townhouses", () => {
  const row = (propertyType: string, price: number) => ({ propertyType, price, bedrooms: 2, squareFeet: 900 });
  const group = apartmentRents({ radiusMiles: 0.75, listings: [row("Apartment", 2000), row("Condo", 2400), row("Multi-Family", 2200), row("Single Family", 5000), row("Townhouse", 4000)] })!;
  assert.deepEqual(group.byBedroom.map(({ listings, ...rest }) => ({ ...rest, listed: listings!.length })), [{ bedrooms: 2, medianRent: 2200, medianSqft: 900, totalListings: 3, listed: 3 }]);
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
  const row = (houses: any[], pastYear = true) => houseRows(houses, 41.7, -87.65, pastYear, () => null).byBedroom[0];
  assert.deepEqual([row([...near, ...past, ...far]).radiusMiles, row([...near, ...past, ...far]).pastYear, row([...near, ...past, ...far]).totalListings], [1.5, true, 6]);
  assert.deepEqual([row([...near, ...past, ...far], false).radiusMiles, row([...near, ...far], false).totalListings], [3, 7]);
  assert.equal(row([...near, house(1, 0.5, false, 1000), ...past]).totalListings, 6);
  const two = houseRows(near.slice(1), 41.7, -87.65, true);
  assert.deepEqual([two.byBedroom.length, two.tooFew.map((f) => [f.bedrooms, f.listings.length])], [0, [[3, 2]]]);
});

test("what was paid for is kept when the County is down, and one area is asked for once", async () => {
  const [lat, lng] = [41.7012, -87.6521], key = housesKey(lat, lng), had = process.env.RENTCAST_API_KEY;
  const wipe = () => pool.query("DELETE FROM rentcast_cache WHERE cache_key = ANY($1)", [[key, `retry:${key}`]]).catch(() => {});
  process.env.RENTCAST_API_KEY = "test"; await wipe();
  let paid = 0, down = true;
  const rentals = async (_a: number, _b: number, _c: number, _d: any, _e: any, status?: string) => { paid++; return status === "Inactive" ? [] : [1, 2, 3].map((n) => at(`${n}0 N Sample St, Chicago, IL`, 3000 + n * 100)); };
  const check = async (all: any[]) => { if (down) throw new Error("down"); return all; };
  try {
    await assert.rejects(getHouseRents(lat, lng, rentals as any, check), /could not be checked/);
    down = false;
    const rents = await getHouseRents(lat, lng, rentals as any, check);
    assert.deepEqual([rents.byBedroom[0].medianRent, rents.byBedroom[0].totalListings], [3200, 3]);
    await getHouseRents(lat + 0.001, lng, rentals as any, check);
    assert.equal(paid, 2);
  } finally { await wipe(); if (had === undefined) delete process.env.RENTCAST_API_KEY; else process.env.RENTCAST_API_KEY = had; }
});

test("a house in the same neighborhood counts before a closer one across the line", () => {
  // East of the line is "Here", west of it "There".
  const area = (_: number, lng: number) => lng > -87.66 ? "Here" : "There";
  const house = (n: number, lng: number, price: number, active = true) => ({ address: `${n} N Sample St`, price, bedrooms: 3, squareFeet: null, lat: 41.7, lng, active });
  const there = [1, 2, 3, 4, 5, 6].map((n) => house(n, -87.662, 2500)), here = [7, 8, 9].map((n) => house(n, -87.635, 5000));
  const row = (houses: any[]) => houseRows(houses, 41.7, -87.659, true, area).byBedroom[0];
  const own = row([...there, ...here]);
  assert.deepEqual([own.medianRent, own.totalListings, own.neighborhood, rentWhere(own)], [5000, 3, "Here", "in Here"]);
  const both = row([...there, ...here.slice(1)]);
  assert.equal(both.neighborhood, undefined);
  assert.equal(rentWhere(both), "within 0.75 mi, some outside Here");
  assert.equal(rentWhere(row([...there.slice(3), ...here.slice(1)])), "within 1.5 mi, some outside Here");
  assert.deepEqual(Object.keys(own.listings![0]).sort(), ["active", "address", "bathrooms", "bedrooms", "distanceMiles", "listedDate", "neighborhood", "price", "squareFeet"]);
});

test("apartments in the same neighborhood are used alone once there are five", () => {
  const row = (price: number, neighborhood: string) => ({ propertyType: "Apartment", price, bedrooms: 2, squareFeet: null, neighborhood });
  const at = (n: number) => apartmentRents({ neighborhood: "Here", listings: [...Array(n).fill(row(3000, "Here")), ...Array(9).fill(row(1500, "There"))] })!.byBedroom[0];
  assert.deepEqual([at(5).medianRent, at(5).neighborhood, at(4).medianRent, at(4).neighborhood, at(4).outsideOf], [3000, "Here", 1500, undefined, "Here"]);
});

test("one size is split by bath count, and a home is matched to its own", () => {
  const at = (bathrooms: number | null, price: number) => ({ price, bedrooms: 3, bathrooms, squareFeet: 1000 });
  const row = rentRow([at(1, 2500), at(1.5, 2600), at(1, 2700), at(2, 4000), at(2.5, 4100), at(2, 4200), at(3, 6000), at(null, 100)], 3)!;
  assert.deepEqual(byBath(row).map((b) => [bathLabel(b.baths!), b.medianRent, b.totalListings]), [["1 or 1.5 baths", 2600, 3], ["2 or 2.5 baths", 4100, 3]]);
  assert.deepEqual([sameBaths(row, 1).medianRent, sameBaths(row, 1).baths], [2600, 1]);
  // Too few three-bath homes, so the whole size stands and does not claim to match.
  assert.deepEqual([sameBaths(row, 3).medianRent, sameBaths(row, 3).baths, sameBaths(row, null).baths], [row.medianRent, undefined, undefined]);
  assert.deepEqual(byBath(rentRow([at(1, 1), at(1, 2), at(1, 3)], 3)!), []);
  assert.equal(usualBaths(row), 2);
});

test("a house listed as 10-12 and again as 10 counts once, at its newest rent", () => {
  const at = (address: string, price: number, listedDate: string) => ({ address, price, bedrooms: 3, squareFeet: 1500, lat: 41.7, lng: -87.65, active: false, listedDate });
  const rows = houseRows([at("10-12 W Sample Pl, Chicago, IL 60601", 3300, "2026-03-02"), at("10 W Sample Pl, Chicago, IL 60601", 3000, "2026-03-20"), at("20 W Sample Pl, Chicago, IL 60601", 4000, "2026-05-01"), at("30 W Sample Pl, Chicago, IL 60601", 5000, "2026-05-01")], 41.7, -87.65, true, () => null);
  assert.deepEqual(rows.byBedroom[0].listings!.map((r) => r.price).sort(), [3000, 4000, 5000]);
});

test("an ad from years ago and a second ad for the same unit are not counted", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const ad = (address: string, price: number, days: number) => ({ address, price, bedrooms: 3, bathrooms: 1, squareFeet: 1500, propertyType: "Apartment", listedDate: ago(days), distanceMiles: 0.1 });
  const rows = apartmentRents({ listings: [ad("10 N Sample St, Unit 2, Chicago, IL 60601", 2500, 60), ad("10 N Sample St, Chicago, IL 60601", 2500, 5), ad("10 N Sample St, Unit 3, Chicago, IL 60601", 2500, 9),
    ad("12 N Sample St, Chicago, IL 60601", 2900, 30), ad("14 N Sample St, Unit 1, Chicago, IL 60601", 1500, 1600)] })!;
  assert.deepEqual(rows.byBedroom[0].listings!.map((r) => r.price), [2500, 2500, 2900]);
  // The same unit at two rents is one home at its newest rent. With no unit named, a different rent may be another home.
  const units = apartmentRents({ listings: [ad("10 N Sample St, Apt 2, Chicago, IL 60601", 2400, 200), ad("10 N Sample St, Unit 2, Chicago, IL 60601", 2500, 10), ad("10 N Sample St, Chicago, IL 60601", 2700, 10), ad("12 N Sample St, Apt 2, Chicago, IL 60601", 2900, 10)] })!;
  assert.deepEqual(units.byBedroom[0].listings!.map((r) => r.price), [2500, 2700, 2900]);
  assert.deepEqual([askedThisYear({ listedDate: ago(364) }), askedThisYear({ listedDate: ago(367) }), askedThisYear({ listedDate: null })], [true, false, true]);
  const house = (n: number, days: number) => ({ address: `${n} N Sample St`, price: 3000 + n, bedrooms: 3, squareFeet: null, lat: 41.7, lng: -87.65, active: true, listedDate: ago(days) });
  assert.equal(houseRows([house(1, 5), house(2, 5), house(3, 5), house(4, 900)], 41.7, -87.65, true, () => null).byBedroom[0].totalListings, 3);
});
