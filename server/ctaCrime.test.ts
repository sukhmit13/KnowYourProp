import test from "node:test";
import assert from "node:assert/strict";
import { comparedWithStations } from "../shared/crime";
import { stationCrime, type Ridership } from "./ctaCrime";

const station = (id: string, lat: number) => ({ id, name: `Sample ${id}`, lines: ["Blue Line"], points: [{ lat, lon: -87.7 }] });
const stations = [station("a", 41.9), station("b", 41.91), station("far", 42.0)];
const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
const riders = (n: number, some = months) => ({ months: Object.fromEntries(some.map((m) => [m, { total: n }])) });
const ridership: Ridership = { a: riders(100_000), b: riders(50_000), far: riders(50_000) };
const report = (place: string, lat: number, code = "06") => ({ fbi_cd: code, _location_description: place, latitude: String(lat), longitude: "-87.7" });

test("each report goes to its closest station, and the rate is per million riders", () => {
  const got = stationCrime(41.901, -87.7, [
    report("CTA PLATFORM", 41.9), report("CTA TRAIN", 41.901, "03"), report("CTA STATION", 41.9, "08B"),
    report("CTA BUS", 41.9), report("STREET", 41.9), report("CTA PLATFORM", 41.905), report("CTA TRAIN", 41.91),
  ], stations, ridership);
  assert.deepEqual(got.stations.map((s) => [s.name, s.total, s.onTrains, s.violent, s.property, s.perMillion]), [["Sample a", 3, 1, 1, 1, 2.5], ["Sample b", 1, 1, 0, 1, 1.7]]);
  assert.deepEqual([got.city, got.ridersTo], [{ perMillion: 1.7, stations: 3 }, "2026-12"]);
});

test("a station without a full year of riders keeps its count and gets no rate", () => {
  const got = stationCrime(41.9, -87.7, [report("CTA STATION", 41.9)], stations, { ...ridership, a: riders(100_000, months.slice(3)) });
  assert.deepEqual([got.stations[0].total, got.stations[0].perMillion, got.city!.stations], [1, null, 2]);
});

test("a home with no station within a mile gets an empty list", () => {
  assert.deepEqual(stationCrime(41.8, -87.7, [], stations, ridership).stations, []);
});

test("a station is compared with the other stations by its rate, not its count", () => {
  const got = stationCrime(41.901, -87.7, [report("CTA PLATFORM", 41.9), report("CTA STATION", 41.91), report("CTA STATION", 42.0), report("CTA STATION", 42.0)], stations, ridership);
  assert.deepEqual(got.stations.map((s) => s.lowerThanPercent), [100, 50]);
  assert.deepEqual(got.stations.map(comparedWithStations), ["lowest of all stations", "lower than 50% of stations"]);
  assert.equal(comparedWithStations({ lowerThanPercent: 0 }), "highest of all stations");
  assert.equal(comparedWithStations({}), null, "reports saved before the comparison existed");
});
