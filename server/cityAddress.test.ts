import assert from "node:assert/strict";
import test from "node:test";
import { chicagoStreet, findCityAddress, houseAndDirection, sameHouse, suggestCityAddresses } from "./cityAddress";

const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
const candidate = (address: string, score = 99, type = "StreetAddress", y = 41.9, x = -87.68) =>
  ({ address, score, location: { x, y }, attributes: { Addr_type: type } });

test("the direction is read from the address, not from a street named North", () => {
  assert.equal(houseAndDirection("1600 N Western Ave, Chicago, IL").direction, "N");
  assert.equal(houseAndDirection("1600 North Ave").direction, null);
  assert.equal(houseAndDirection("1600 W North Ave").direction, "W");
  assert.equal(houseAndDirection("2418 North Milwaukee").direction, "N");
  assert.equal(houseAndDirection("10600 S Avenue N").direction, "S");
});

test("the other side of town is never the same address", () => {
  assert.equal(sameHouse("1600 N Western Ave", "1600 S WESTERN AVE, CHICAGO, IL, 60608"), false);
  assert.equal(sameHouse("1600 Western Ave", "1600 S WESTERN AVE, 60608"), true);
  assert.equal(sameHouse("1602 S Western Ave", "1600 S WESTERN AVE"), false);
});

test("another city is never searched in Chicago", () => {
  assert.equal(chicagoStreet("1600 Sherman Ave, Evanston, IL 60201"), null);
  assert.equal(chicagoStreet("300 State St Chicago"), "300 State St");
  assert.equal(chicagoStreet("2418 N Milwaukee Ave Unit 2, Chicago, IL 60647"), "2418 N Milwaukee Ave");
});

test("an address on both sides of town asks, and N, S or a ZIP settles it", async () => {
  const both = reply({ candidates: [candidate("1600 S WESTERN AVE, 60608"), candidate("1600 N WESTERN AVE, 60647"), candidate("1600 N WESTERN AVE, 60647")] });
  const open = await findCityAddress("1600 Western Ave", both);
  assert.equal(open.kind === "choose" && open.options.length, 2);
  const north = await findCityAddress("1600 N Western Ave, Chicago, IL", both);
  assert.equal(north.kind === "one" && north.match.street, "1600 N WESTERN AVE");
  const zip = await findCityAddress("1600 Western Ave, Chicago, IL 60608", both);
  assert.equal(zip.kind === "one" && zip.match.street, "1600 S WESTERN AVE");
});

test("street position wins over a misplaced building point", async () => {
  const answer = await findCityAddress("4600 Broadway", reply({ candidates: [
    candidate("4600 N BROADWAY, 60613", 99, "PointAddress", 41.9581), candidate("4600 N BROADWAY, 60640", 99, "StreetAddress", 41.9654)] }));
  assert.deepEqual(answer.kind === "one" && [answer.match.zip, answer.match.lat], ["60640", 41.9654]);
});

test("an outage is an error, not a missing address", async () => {
  await assert.rejects(findCityAddress("1600 N Western Ave", reply({ error: { code: 500 } })));
});

test("the dropdown carries the direction and drops corners, ramps and other sides", async () => {
  const s = (text: string) => ({ text });
  const list = await suggestCityAddresses("1600 n western", reply({ suggestions: [
    s("1600 N WESTERN AVE, 60647"), s("1600 S WESTERN AVE, 60608"), s("N WESTERN AVE & W ERIE ST, 60612"), s("1600 N WESTERN AV ER, 60647")] }));
  assert.deepEqual(list, ["1600 N WESTERN AVE, CHICAGO, IL, 60647"]);
  const ordered = await suggestCityAddresses("35 w 35th", reply({ suggestions: [s("35 W 77TH PL, 60620"), s("35 W 35TH ST, 60616")] }));
  assert.match(ordered[0], /35TH ST/);
  const twoZips = await suggestCityAddresses("4600 n broadw", reply({ suggestions: [s("4600 N BROADWAY, 60613"), s("4600 N BROADWAY, 60640")] }));
  assert.deepEqual(twoZips, ["4600 N BROADWAY, CHICAGO, IL"]);
});

test("the building point is kept for zoning only when it sits by its own street address", async () => {
  const near = await findCityAddress("522 N Claremont Ave", reply({ candidates: [
    candidate("522 N CLAREMONT AVE, 60612", 99, "StreetAddress", 41.891412, -87.685575), candidate("522 N CLAREMONT AVE, 60612", 99, "PointAddress", 41.891436, -87.68574)] }));
  assert.deepEqual(near.kind === "one" && near.match.lot, { lat: 41.891436, lon: -87.68574 });
  const far = await findCityAddress("4600 N Broadway", reply({ candidates: [
    candidate("4600 N BROADWAY, 60640", 99, "StreetAddress", 41.9654), candidate("4600 N BROADWAY, 60640", 99, "PointAddress", 41.9581)] }));
  assert.equal(far.kind === "one" && far.match.lot, undefined);
});
