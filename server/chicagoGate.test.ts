import assert from "node:assert/strict";
import test from "node:test";
import { isOutsideChicago, townOf } from "./chicagoGate";

const at = (communityArea: string | null, address: string) => ({ communityArea, address, lat: 41.9, lon: -87.7 });
const never = async () => { throw new Error("should not ask the county"); };
let asked = 0;
const town = (name: string | null) => async () => { asked++; return name; };
const row = (add_number: string, st_name: string, inc_muni: string, lat = "41.9", lst_predir = "S") => ({ add_number, st_name, inc_muni, lat, long: "-87.7", lst_predir });

test("the map and the name agreeing settles it without a county request", async () => {
  assert.equal(await isOutsideChicago(at("Logan Square", "2418 N MILWAUKEE AVE, CHICAGO, IL, 60647"), never), false);
  assert.equal(await isOutsideChicago(at("Logan Square", "2418 n milwaukee ave"), never), false);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", "800 MAIN ST, EVANSTON, IL, 60202"), never), true);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", "1400 CHICAGO RD, CHICAGO HEIGHTS, IL, 60411"), never), true);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", "800 MAIN ST, WEST CHICAGO, IL, 60185"), never), true);
  assert.equal(await isOutsideChicago(at(null, "1400 Market St, Philadelphia, PA 19102"), never), true);
});

test("a suburb mailed as Chicago is turned away, a street along the limits is kept", async () => {
  assert.equal(await isOutsideChicago(at("Unknown Community Area", `${++asked} S TORRENCE AVE, CHICAGO, IL, 60633`), town("Burnham")), true);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", `${++asked} N WESTERN AVE, CHICAGO, IL, 60645`), town("Chicago")), false);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", `${++asked} n western ave`), town("Chicago")), false);
  assert.equal(await isOutsideChicago(at("Austin", `${++asked} N AUSTIN BLVD, OAK PARK, IL`), town("Oak Park")), true);
  assert.equal(await isOutsideChicago(at("Unknown Community Area", `${++asked} N NOWHERE AVE, CHICAGO, IL`), town(null)), true);
});

test("a county that does not answer is an error, not a yes or a no", async () => {
  await assert.rejects(isOutsideChicago(at("Unknown Community Area", "99999 S TORRENCE AVE, CHICAGO, IL"), never));
});

test("the town comes from the address itself, then its side of the street, never across it", () => {
  const place = at("Unknown Community Area", "9500 S WESTERN AVE, CHICAGO, IL");
  assert.equal(townOf([row("9501", "WESTERN", "Chicago"), row("9500", "WESTERN", "Evergreen Park", "41.901")], place), "Evergreen Park");
  assert.equal(townOf([row("9501", "WESTERN", "Chicago"), row("9510", "WESTERN", "Evergreen Park", "41.901")], place), "Evergreen Park");
  assert.equal(townOf([row("9501", "WESTERN", "Chicago"), row("2400", "95TH", "Chicago", "41.9", "W")], place), null);
  assert.equal(townOf([], place), null);
});
