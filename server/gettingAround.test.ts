import assert from "node:assert/strict";
import test from "node:test";
import { garageOnRecord, gettingAroundLines, parkingText, quickest, runText, travelText } from "../shared/gettingAround";
import { divvyNear, permitParking, streetFacts } from "./gettingAround";
import { ordinaryWeekday, patternsOf, ridesFrom, type RideStop, type Trip } from "./transitRides";

// Made-up streets. One block is about 0.0009 degrees of latitude.
const block = (from: number, to: number, start: number, more: object = {}) => ({
  the_geom: { type: "MultiLineString", coordinates: [[[-87.7, 41.9 + from * 0.0009], [-87.7, 41.9 + to * 0.0009]]] }, pre_dir: "N", street_nam: "SAMPLE", street_typ: "AVE",
  l_f_add: String(start), l_t_add: String(start + 48), r_f_add: String(start + 1), r_t_add: String(start + 49), dir_travel: "B", length: "330", status: "N",
  f_cross: `2400|W|FIRST${from}|ST|`, t_cross: `2400|W|FIRST${to}|ST|`, ...more,
});

test("a one-way street is given a direction only when the map is drawn the same way", () => {
  const north = streetFacts("120 N Sample Ave", [block(0, 1, 100, { dir_travel: "F", oneway_dir: "N" })])!;
  assert.equal(travelText(north), "One-way northbound");
  assert.equal(travelText(streetFacts("120 N Sample Ave", [block(0, 1, 100, { dir_travel: "T", oneway_dir: "S" })])!), "One-way southbound");
  assert.equal(travelText(streetFacts("120 N Sample Ave", [block(0, 1, 100, { dir_travel: "F", oneway_dir: "S" })])!), "One-way");
  assert.equal(travelText(streetFacts("120 N Sample Ave", [block(0, 1, 100)])!), "Two-way");
});

test("a street is followed until it stops, and one block alone is said to be so", () => {
  const long = streetFacts("120 N Sample Ave", [block(0, 1, 100), block(1, 2, 200), block(5, 6, 600)])!;
  assert.equal(long.runFt, 660);
  assert.deepEqual(long.ends, ["W First0 St", "W First2 St"]);
  assert.match(runText(streetFacts("120 N Sample Ave", [block(0, 1, 100)])!)!, /only this one block here, 330 feet, from W First0 St to W First1 St\. It doesn't continue past either end/);
});

test("a boulevard's two roadways are not called one-way or measured twice", () => {
  const side = (lon: number, more: object) => ({ ...block(0, 1, 100, more), the_geom: { coordinates: [[[lon, 41.9], [lon, 41.9009]]] } });
  const s = streetFacts("120 N Sample Ave", [side(-87.7, { dir_travel: "F", oneway_dir: "N" }), side(-87.7002, { dir_travel: "T", oneway_dir: "S", l_f_add: "0", l_t_add: "0", r_f_add: "0", r_t_add: "0" })])!;
  assert.equal(s.divided, true);
  assert.equal(travelText(s), "Divided, with one-way traffic on each side");
  assert.equal(runText(s), null);
});

test("an address the map does not hold, or two streets sharing a name, gives no answer", () => {
  assert.equal(streetFacts("9120 N Sample Ave", [block(0, 1, 100)]), null);
  assert.equal(streetFacts("120 N Sample", [block(0, 1, 100), block(0, 1, 100, { street_typ: "PL" })]), null);
});

test("permit parking keeps the two sides of the block and unsigned streets apart", () => {
  const zone = (zone: string, odd_even: string, more: object = {}) => ({ status: "ACTIVE", zone, odd_even, address_range_low: "100", address_range_high: "199", street_direction: "N", street_name: "SAMPLE", street_type: "AVE", buffer: "N", ...more });
  assert.match(parkingText(permitParking("120 N Sample Ave", [zone("12", "E")])!), /^Permit parking, zone 12\. Guests need a daily permit/);
  assert.match(parkingText(permitParking("120 N Sample Ave", [zone("12", "O")])!), /No permit zone is listed on this side of the block\. The other side is in zone 12/);
  assert.match(parkingText(permitParking("120 N Sample Ave", [zone("12", "E", { buffer: "Y" })])!), /guests shouldn't need a permit\. People at this address can buy permits for zone 12 nearby/);
  assert.match(parkingText(permitParking("120 N Sample Ave", [zone("12", "E", { status: "INACTIVE" }), zone("9", "E", { street_name: "OTHER" })])!), /^No permit zone is listed on this block/);
});

test("only Divvy stations in service are counted", () => {
  const at = (station_name: string, up: number, status = "In Service") => ({ station_name, total_docks: "15", status, latitude: String(41.9 + up / 69), longitude: "-87.7" });
  const d = divvyNear(41.9, -87.7, [at("B", 0.4), at("A", 0.1), at("Closed", 0.05, "Not In Service"), at("Far", 0.6)]);
  assert.deepEqual([d.quarter, d.quarterDocks, d.half, d.nearest.map((s) => s.name)], [1, 15, 2, ["A", "B"]]);
});

test("a holiday is never taken for a normal weekday", () => {
  const week = { service_id: "wk", monday: "1", tuesday: "1", wednesday: "1", thursday: "1", friday: "1", start_date: "20270101", end_date: "20271231" };
  const trips = [1, 2, 3].map((n) => ({ service_id: "wk", trip_id: String(n) })).concat({ service_id: "hol", trip_id: "9" });
  const { day } = ordinaryWeekday([week], [{ service_id: "wk", date: "20270105", exception_type: "2" }, { service_id: "hol", date: "20270105", exception_type: "1" }], trips, new Date("2027-01-03T00:00:00Z"));
  assert.equal(day, "20270106");
});

test("ride times are weekday medians to the first stop in each neighborhood, never the home one", () => {
  const trip = (hour: number, minutes: number[]): Trip => ({ route: "1", dir: "0", stops: ["a", "b", "c", "d"], times: minutes.map((m) => hour * 3600 + m * 60) });
  const trips = [10, 11, 12, 13, 14, 15].map((h) => trip(h, [0, 3, 9, 12])).concat([7, 7.5, 8, 8.5].map((h) => trip(h, [0, 4, 14, 20])));
  const patterns = patternsOf(trips, (s) => "abcd".indexOf(s)).get("1|0")!;
  const stops: RideStop[] = [["Home", 41.9, -87.7, "Homeville"], ["Next", 41.91, -87.7, "Homeville"], ["Mid", 41.93, -87.7, "Midtown"], ["Loop Stop", 41.95, -87.7, "The Loop"]];
  const rides = ridesFrom(41.9, -87.7, { stops, routes: [{ agency: "CTA", kind: "rail", name: "Sample Line", dir: "0", patterns }], serviceDay: "2027-01-06", generatedAt: "2027-01-01" });
  assert.deepEqual(rides.routes[0].to, [{ place: "Midtown", at: "Mid", midday: 9, rush: 14 }, { place: "The Loop", at: "Loop Stop", midday: 12, rush: 20 }]);
  assert.equal(rides.routes[0].everyMidday, 60);
  assert.equal(quickest(rides, "The Loop")!.total, 13);
  assert.equal(ridesFrom(42.2, -87.7, { stops, routes: [{ agency: "CTA", kind: "rail", name: "Sample Line", dir: "0", patterns }], serviceDay: "", generatedAt: "" }).routes.length, 0);
});

test("the garage is read from the County card and a silent card stays silent", () => {
  assert.equal(garageOnRecord({ garageSize: "2 cars" }), "2-car");
  assert.equal(garageOnRecord({ garageSize: "1.5 cars", garageAttached: true }), "1.5-car, attached");
  assert.equal(garageOnRecord({ noGarage: true }), "None listed");
  assert.equal(garageOnRecord({}), null);
});

test("what could not be checked is said, and a street is never called quiet", () => {
  const lines = gettingAroundLines({ rides: null, divvy: null, street: streetFacts("120 N Sample Ave", [block(0, 1, 100)]), parking: null, missed: ["permit parking"] }).join("\n");
  assert.match(lines, /Could not be checked: permit parking/);
  assert.match(lines, /Do not call the street quiet/);
});
