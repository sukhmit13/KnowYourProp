import assert from "node:assert/strict";
import test from "node:test";
import { countyStreet, countyStreetFilter, sameCountyStreet } from "./countyStreet";
import { addressUnit } from "../shared/addressUnit";

const compare = (typed: string, recorded: string) => sameCountyStreet(recorded, countyStreet(typed)!);

test("the whole street name counts, not its first word", () => {
  assert.equal(compare("4355 S St Lawrence Ave, Chicago, IL 60653", "4355 S SAINT LAWRENCE AVE"), "same");
  assert.equal(compare("4355 S St Lawrence Ave, Chicago, IL 60653", "4355 S ST LOUIS AVE"), null);
  assert.equal(compare("3600 S Central Ave", "3600 S CENTRAL PARK AVE"), null);
  assert.equal(compare("100 W Lake St", "100 W LAKESIDE AVE"), null);
  assert.equal(compare("100 N Lake Shore Dr", "100 N LAKE ST"), null);
});

test("63rd Place is not 63rd Street", () => {
  assert.equal(compare("2700 W 63rd St, Chicago, IL", "2700 W 63RD ST"), "same");
  assert.equal(compare("2700 W 63rd St, Chicago, IL", "2700 W 63RD PL"), "suffix");
});

test("the county's different spellings are one street", () => {
  for (const recorded of ["4500 S KING DR", "4500 S MARTIN LUTHER KING DR", "4500 S DR MARTIN LUTHER KING DR", "4500 S MARTIN LUTHER KING JR CHICAGO"])
    assert.equal(compare("4500 S Dr Martin Luther King Jr Dr, Chicago, IL", recorded), "same", recorded);
  assert.equal(compare("200 N LaSalle St", "200 N LA SALLE ST"), "same");
  assert.equal(compare("3200 N DuSable Lake Shore Dr", "3200 N LAKE SHORE DR"), "same");
  assert.equal(compare("3900 N Broadway, Chicago, IL", "3900 N BROADWAY ST"), "same");
  assert.equal(compare("8225 W Irving Park Rd", "8225 W IRVING PARK CHICAGO"), "same");
  assert.equal(compare("100 W Garfield Pkwy", "100 W GARFIELD PKY"), "same");
});

test("streets named for a direction, a letter or Chicago still parse", () => {
  assert.deepEqual(countyStreet("1200 W North Ave, Chicago, IL"), { houseNumber: "1200", direction: "W", name: "NORTH", suffix: "AVE" });
  assert.deepEqual(countyStreet("1200 North Ave"), { houseNumber: "1200", direction: "", name: "NORTH", suffix: "AVE" });
  assert.equal(countyStreet("800 W Chicago Ave Chicago IL 60642")!.name, "CHICAGO");
  assert.equal(compare("10400 S Avenue L, Chicago, IL", "10400 S AVENUE L"), "same");
  assert.equal(addressUnit("10400 S Avenue L, Chicago, IL"), null);
  assert.equal(addressUnit("1200 N Dearborn Ave 4B"), "4B");
  assert.equal(countyStreet("5500 N East Circle Ave, Chicago, IL")!.name, "EAST CIRCLE");
  assert.equal(countyStreet("Chicago, IL"), null);
});

test("one request asks for every spelling", () => {
  assert.equal(countyStreetFilter("property_address", countyStreet("4355 S St Lawrence Ave")!),
    "(property_address like '4355 S ST LAWRENCE%' OR property_address like '4355 S SAINT LAWRENCE%')");
});
