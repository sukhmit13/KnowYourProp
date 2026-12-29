import assert from "node:assert/strict";
import test from "node:test";
import { rentSuggestions } from "./rentSuggestions";

const now = Date.parse("2026-12-27");
const nearby = { radiusMiles: 0.75, byBedroom: [{ bedrooms: 0, medianRent: 1500, totalListings: 9 }, { bedrooms: 2, medianRent: 2400, totalListings: 14 }] };
const hud = { rents: { twoBed: 2100 } };

test("no two units share a name", () => {
  const names = rentSuggestions({ homes: 3, isCondo: false, history: [{ unit: "2", price: 2300, bedrooms: 2, listedDate: "2026-03-01", matchScope: "building" }] as any }).map((row) => row.name);
  assert.deepEqual(names, ["Unit 2", "Unit 1", "Unit 3"]);
});
test("a rent being paid leads, then this address, then nearby, then HUD", () => {
  const history = [{ unit: "2", matchScope: "building" as const, price: 2300, bedrooms: 2, listedDate: "2026-03-01" }];
  const [a, b, c] = rentSuggestions({ homes: 3, isCondo: false, roll: [{ unit: "1", beds: 2, baths: 1, monthlyRent: 2000, basis: "current" }], history, nearby, hud, totalBeds: 6, now });
  assert.deepEqual([a.start?.kind, a.start?.monthly], ["roll", 2000]); assert.deepEqual([b.name, b.start?.kind, b.start?.monthly], ["Unit 2", "past", 2300]);
  assert.deepEqual([c.beds, c.start?.kind, c.start?.monthly], [2, "nearby", 2400]); assert.deepEqual(c.suggestions.map((s) => s.kind), ["nearby", "hud"]);
});
test("a projected rent is offered but not filled in ahead of real ones", () => {
  const [a] = rentSuggestions({ homes: 1, isCondo: false, roll: [{ unit: null, beds: 2, baths: 1, monthlyRent: 3500, basis: "projected" }], nearby, now });
  assert.equal(a.start?.monthly, 2400); assert.match(a.suggestions[0].text, /projected/);
});
test("with no bedroom count nothing is guessed", () => {
  const rows = rentSuggestions({ homes: 2, isCondo: false, nearby, hud, totalBeds: 5, now });
  assert.ok(rows.every((row) => row.beds === null && row.start === null));
  assert.equal(rentSuggestions({ homes: 2, isCondo: false, nearby, totalBeds: 5, bedsChosen: { 0: 2 }, now })[0].start?.monthly, 2400);
});
test("an old listing is shown, not used", () => {
  const [a] = rentSuggestions({ homes: 1, isCondo: false, history: [{ unit: null, price: 1700, bedrooms: 2, listedDate: "2021-05-01" }], nearby, now });
  assert.equal(a.start?.kind, "nearby"); assert.equal(a.suggestions[0].monthly, 1700);
});
test("this address's own rent is used for a year, then only shown", () => {
  const start = (listedDate: string) => rentSuggestions({ homes: 1, isCondo: false, history: [{ unit: null, price: 1700, bedrooms: 2, listedDate }], nearby, now })[0].start?.kind;
  assert.equal(start("2026-02-01"), "past"); assert.equal(start("2025-10-01"), "nearby");
});
test("another unit's rent never stands for this condo", () => {
  assert.equal(rentSuggestions({ homes: 1, isCondo: true, history: [{ unit: "9", matchScope: "building", price: 1700, bedrooms: 2, listedDate: "2026-05-01" }], now })[0].suggestions.length, 0);
});
test("a building listing without a unit is not pinned to one home", () => {
  const rows = rentSuggestions({ homes: 2, isCondo: false, history: [{ unit: null, matchScope: "building", price: 1700, bedrooms: 2, listedDate: "2026-05-01" }], now });
  assert.ok(rows.every((row) => row.start === null && row.suggestions.length === 1 && /unit not named/.test(row.suggestions[0].text)));
});
test("a house is offered house rents, with how far and how long back they reach", () => {
  const houses = { kind: "houses" as const, byBedroom: [{ bedrooms: 3, medianRent: 3900, totalListings: 6, radiusMiles: 1.5, pastYear: true }] };
  assert.equal(rentSuggestions({ homes: 1, isCondo: false, totalBeds: 3, nearby: houses, now })[0].start?.text, "middle of 6 houses with 3 bedrooms for rent in the past year within 1.5 mi");
});
