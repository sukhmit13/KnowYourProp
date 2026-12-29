import test from "node:test";
import assert from "node:assert/strict";
import { comparedWithBusStops, comparedWithStations } from "../shared/crime";
import { aroundEachStop, busCrime, plainBlock, stationCrime, type Ridership } from "./ctaCrime";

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

test("bus reports within a quarter mile split into stops and buses, compared with every stop", () => {
  const reports = [report("CTA BUS STOP", 41.9, "03"), report("CTA BUS", 41.902), report("CTA BUS", 41.9, "08B"), report("CTA BUS STOP", 41.95), report("CTA PLATFORM", 41.9), report("CTA BUS STOP", 0)];
  const every = aroundEachStop(reports, [{ lat: 41.9, lon: -87.7 }, { lat: 41.95, lon: -87.7 }, { lat: 41.8, lon: -87.7 }, { lat: 41.7, lon: -87.7 }]);
  assert.deepEqual(every, [0, 0, 1, 3]);
  const got = busCrime(41.9, -87.7, reports, every);
  assert.deepEqual([got.atStops, got.onBuses], [{ total: 1, violent: 1, property: 0 }, { total: 2, violent: 0, property: 1 }]);
  assert.deepEqual(got.compared, { stops: 4, morePercent: 0, typical: 0 });
  assert.equal(busCrime(41.95, -87.7, reports, every).compared!.morePercent, 25);
  assert.equal(comparedWithBusStops(busCrime(41.9, -87.7, reports, [])), null);
});

test("a block reads the way people say it", () => {
  assert.deepEqual([plainBlock("005XX N SAMPLE AVE"), plainBlock("000XX W SAMPLE ST"), plainBlock("")], ["500 block of N Sample Ave", "0 block of W Sample St", null]);
});
