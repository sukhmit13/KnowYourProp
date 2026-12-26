import assert from "node:assert/strict";
import test from "node:test";
import { expresswayName, railroadName, stadiumName, trailName } from "../shared/whatsNearby";
import { collegePlaces, feetTo, openHospitals, parkPlaces, shopName } from "./placesNearby";
import { buildVacantBuildings, sameAddresses } from "./vacantBuildings";

test("distance runs to the nearest edge, and is zero inside a park but not inside a loop of road", () => {
  const square: [number, number][][] = [[[-87.61, 41.9], [-87.6, 41.9], [-87.6, 41.91], [-87.61, 41.91], [-87.61, 41.9]]];
  assert.equal(feetTo(41.905, -87.605, { at: square, area: true }), 0);
  assert.ok(feetTo(41.905, -87.605, { at: square }) > 1000);
  assert.ok(Math.abs(feetTo(41.899, -87.605, { at: square, area: true }) - 364.6) < 1);
  const hole: [number, number][][] = [...square, [[-87.607, 41.903], [-87.603, 41.903], [-87.603, 41.907], [-87.607, 41.907], [-87.607, 41.903]]];
  assert.ok(feetTo(41.905, -87.605, { at: hole, area: true }) > 0);
});

test("a closed hospital, or one without its own emergency department, is left out", () => {
  const h = (over: object) => ({ PRVDR_NUM: "1", FAC_NAME: "SAINT MARY OF NAZARETH HOSPITAL", ST_ADR: "2233 W DIVISION ST", CITY_NAME: "CHICAGO", ZIP_CD: "60622", FIPS_CNTY_CD: "031", PGM_TRMNTN_CD: "00", PRVDR_CTGRY_SBTYP_CD: "01", DCTD_ER_SRVC_CD: "1", ...over });
  const open = openHospitals([h({}), h({ FAC_NAME: "WEISS", PGM_TRMNTN_CD: "05" }), h({ FAC_NAME: "WEST SUBURBAN", DCTD_ER_SRVC_CD: "0" }), h({ FAC_NAME: "NO ANSWER", DCTD_ER_SRVC_CD: "" }), h({ FAC_NAME: "LURIE", PRVDR_CTGRY_SBTYP_CD: "06" })]);
  assert.deepEqual(open.map((o) => o.name), ["Saint Mary of Nazareth Hospital"]);
});

test("unbuilt park land and trade schools are not offered as the closest", () => {
  const shape = { type: "MultiPolygon", coordinates: [[[[-87.6, 41.9], [-87.59, 41.9], [-87.59, 41.91], [-87.6, 41.9]]]] };
  const parks = parkPlaces([{ the_geom: shape, label: "Smith", acres: "11.2", playground: "1", park_class: "COMMUNITY" }, { the_geom: shape, label: "Lot", park_class: "UNIMPROVED" }, { the_geom: shape, label: "Bloomingdale Trail" }]);
  assert.deepEqual(parks.map((p) => [p.name, p.detail]), [["Smith Park", "11 acres, playground"], ["Bloomingdale Trail", null]]);
  const at = (NAME: string) => ({ attributes: { NAME, STREET: "1 Main", CITY: "Chicago", LAT: 41.9, LON: -87.6 } });
  assert.deepEqual(collegePlaces([at("Loyola University Chicago"), at("City Colleges of Chicago-Malcolm X College"), at("Rosel School of Beauty"), at("Lincoln College of Technology-Melrose Park"), at("City Colleges of Chicago-District Office")]).map((c) => c.name), ["Loyola University Chicago", "Malcolm X College"]);
});

test("an address missing its St or Ave joins the full one only when there is a single match", () => {
  const same = sameAddresses(["852 E 88TH ST", "852 e 88th", "10 N OAK", "10 N OAK ST", "10 N OAK AVE"]);
  assert.equal(same("852 E 88TH"), "852 E 88TH ST");
  assert.equal(same("10 N OAK"), "10 N OAK");
});

test("names are readable and nothing is guessed", () => {
  assert.equal(expresswayName("western to i290 wb"), "I-290 ramp");
  assert.equal(expresswayName("nb i9094 to wb i290"), "I-90/94 to I-290 ramp");
  assert.equal(expresswayName("i55eb to frankln nb"), "I-55 ramp");
  assert.equal(expresswayName("stevenson expwy"), "Stevenson Expressway");
  assert.equal(railroadName("NIRC"), "Metra");
  assert.equal(railroadName("BELT RAILWAY OF CHICAGO"), "Belt Railway of Chicago");
  assert.equal(railroadName("INDIANA HARBOR BELT RR CO"), "Indiana Harbor Belt Railroad");
  assert.equal(railroadName("UNKNOWN"), null);
  assert.equal(trailName("BLOOMINGDALE TRAIL", "606"), "Bloomingdale Trail");
  assert.equal(trailName(undefined, "RED"), null);
  assert.equal(stadiumName("Guaranteed Rate Field"), "Rate Field");
  assert.equal(shopName("Jewel Food Store 3455"), "Jewel-Osco");
  assert.equal(shopName("ALDI 62083 62083"), "ALDI");
});

test("reports, notices and lender fines are merged by address and kept apart by age", () => {
  const spot = { latitude: "41.9", longitude: "-87.6" };
  const v = buildVacantBuildings(41.9, -87.6,
    [{ ...spot, street_address: "1 N Main St", created_date: "2026-05-01T10:00:00", status: "Completed" }, { ...spot, street_address: "1 N MAIN ST", created_date: "2026-08-01T10:00:00", status: "Open" }, { ...spot, street_address: "2 N MAIN ST", created_date: "2019-03-01T10:00:00", status: "Completed" }],
    [{ ...spot, address: "1 N MAIN ST", violation_date: "2026-06-01", violation_status: "OPEN" }, { ...spot, address: "3 N MAIN ST", violation_date: "2020-06-01", violation_status: "COMPLIED" }],
    [{ ...spot, property_address: "4 N MAIN ST ", issued_date: "2014-01-01", entity_or_person_s_: "SOME BANK, ", current_amount_due: "540" }, { ...spot, property_address: "4 N MAIN ST", issued_date: "2013-01-01", entity_or_person_s_: "OLD BANK", current_amount_due: "-5" }],
    "2026-12-26T00:00:00.000Z");
  assert.deepEqual(v.current, [{ address: "1 N MAIN ST", miles: 0, reports: 2, lastReported: "2026-08-01", open: true, cited: { date: "2026-06-01", status: "OPEN" } }]);
  assert.deepEqual(v.earlier.map((a) => a.address), ["3 N MAIN ST"]);
  assert.deepEqual(v.years.map((y) => y.addresses), [1, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(v.lenderFines, [{ address: "4 N MAIN ST", miles: 0, owner: "SOME BANK", violations: 2, last: "2014-01-01", due: 540 }]);
});
