import assert from "node:assert/strict";
import test from "node:test";
import { buildEnvironmentHistory, isAt, isRemoval, readLetter, readListedTank, readTankPermit, readTicket, tankSite, useOf, type EnvironmentRows } from "./environmentHistory";
import { cityAddress } from "./permits";
import { environmentFinding, environmentLines, tankStatus } from "../shared/environmentHistory";

const old = (comment: string, year = "1955") => ({ comment, installation_date: `${year}-05-02T00:00:00.000`, data_source: "HISTORIC DEPT. OF BUILDINGS" });
const spot = (n: string, extra = {}) => ({ address: `${n} W SAMPLE ST`, street_number: n, street_number_to: n, street_number_from: n, direction: "W", street_direction: "W", street_name: "SAMPLE", street_type: "ST", latitude: "41.9", longitude: "-87.7", tank_type: "UNDERGROUND STORAGE TANK", ...extra });
const none: EnvironmentRows = { tanks: [], holds: [], inspections: [], permits: [], tickets: [] };
const build = (rows: Partial<EnvironmentRows>) => buildEnvironmentHistory(41.9, -87.7, ["100 W Sample St"], { ...none, ...rows }, "2026-12-28T00:00:00Z");

test("old permit notes are read for what was done, how many and what was in them", () => {
  assert.deepEqual(readTankPermit(old("WORK BY: SAMPLE CO; INSTALL 1-1K F.O.")), { put: 1, removed: 0, filled: 0, year: 1955, products: ["heating oil"] });
  assert.deepEqual(readTankPermit(old("WORK BY: SAMPLE CO; REMOVE 1-3.5K F.O. TANK & 1-6K GAS TANK", "1991")), { put: 0, removed: 2, filled: 0, year: 1991, products: ["heating oil", "gasoline"] });
  assert.equal(readTankPermit(old("SANDFILL 2-8K FUEL OIL TANKS   FINAL 3/25/83"))!.filled, 2);
  assert.deepEqual([readTankPermit(old("REPLACE 1-550 GAL W.O."))!.put, readTankPermit(old("REPLACE 1-550 GAL W.O."))!.removed], [1, 1]);
  assert.equal(readTankPermit(old("SEE 200 W OTHER ST")), null);
  assert.equal(readTankPermit(old("INSTALL 1-1K F.O.", "2960"))!.year, null);
});
test("a listed tank keeps its own outcome", () => {
  assert.equal(readListedTank({ comment: "REMOVED 7/11/02,  Historic data from former Dept.", tank_product: "GASOLINE" })!.removed, 1);
  assert.equal(readListedTank({ comment: "ABANDONED 02/14/97" })!.filled, 1);
  assert.equal(readListedTank({ comment: "TO BE REMOVED" })!.removed, 0);
  assert.equal(readListedTank({ comment: "IN COMPLIANCE, Historic data" })!.inUse, true);
  assert.equal(readListedTank({ comment: "NOT IN COMPLIANCE" })!.inUse, false);
  assert.equal(readListedTank({ comment: "TANK NOT FOUND" }), null);
});
test("the two lists describe the same tanks, so they are never added together", () => {
  const put = readTankPermit(old("INSTALL 2-1K F.O."))!, gone = readListedTank({ comment: "REMOVED" })!;
  const site = tankSite("x", 0, [put], [gone, gone], [])!;
  assert.deepEqual([site.put, site.gone, site.state], [2, 2, "gone"]);
  assert.equal(tankSite("x", 0, [put], [], [])!.state, "open");
  assert.equal(tankSite("x", 0, [put], [], [2015])!.state, "some");
  assert.equal(tankSite("x", 0, [], [], [2015])!.state, "removal");
  assert.match(tankStatus(tankSite("x", 0, [readTankPermit(old("SANDFILL 1-1K F.O."))!], [], [])!), /filled in place, so still in the ground/);
});
test("a range covers its own side of the street, and St and Pl are different streets", () => {
  const at = [cityAddress("106 W Sample St")!], range = { ...spot("100"), street_number_to: "110" };
  assert.equal(isAt("ug5u-hxnx", range, at), true);
  assert.equal(isAt("ug5u-hxnx", range, [cityAddress("107 W Sample St")!]), false);
  assert.equal(isAt("ug5u-hxnx", { ...range, street_type: "PL" }, at), false);
  assert.equal(isAt("ug5u-hxnx", range, [cityAddress("106 E Sample St")!]), false);
});
test("a cleanup letter keeps its allowed uses and drops the company's name", () => {
  const letter = readLetter({ comment: "Sample Fuel Co.:, IEMA #: 20050001, INDUSTRIAL/COMMERCIAL: Y, RESIDENTIAL: N, COMPREHENSIVE: Y, LUST: Y, COMMENTS:", date: "2010-09-24T00:00:00.000" }, "100 W Sample St", 0);
  assert.deepEqual([letter.homes, letter.business, letter.voided, letter.incident], [false, true, false, "20050001"]);
  assert.doesNotMatch(JSON.stringify(letter), /Fuel Co/);
  assert.equal(readLetter({ comment: "x:, RESIDENTIAL: Y, COMMENTS: NFR voided." }, "x", 0).voided, true);
  assert.equal(readLetter({ comment: "x:, RESIDENTIAL: Y, COMMENTS: voided. NFR letter reissued" }, "x", 0).voided, false);
});
test("complaints are not past uses, and one-letter outcomes are not guessed at", () => {
  assert.equal(useOf("COMPLAINT RESPONSE", "Illegal Dumping Work Order"), null);
  assert.equal(useOf("DOE Air Quality", "Dry Cleaning Facility Inspection renewal"), "dry");
  assert.equal(useOf("TANK INSPECTIONS", "STAGE II"), "gas");
  assert.equal(useOf("DEMOLITION/ASBESTOS", ""), null);
  assert.equal(isRemoval("TANK INSPECTIONS UST REMOVAL"), true);
  assert.equal(readTicket({ code_violation: "11/4/2190", disposition: "N" }).outcome, null);
  assert.equal(readTicket({ code_violation: "7-28-440 Full Description: x", disposition: "NONSUIT" }).outcome, "Dropped by the City");
});
test("no names or notes leave the server, and next door is kept apart from here", () => {
  const h = build({ tanks: [spot("100", old("WORK BY: JANE SAMPLE; INSTALL 1-1K F.O.")), spot("104", { ...old("INSTALL 1-2K GAS"), latitude: "41.9002" }), spot("900", { ...old("INSTALL 1-2K GAS"), latitude: "41.95" })] });
  assert.deepEqual(h.tanks.map((t) => [t.feet === 0, t.products[0]]), [[true, "heating oil"], [false, "gasoline"]]);
  assert.doesNotMatch(JSON.stringify(h), /JANE|INSTALL/i);
});
test("a list that failed is named, never read as none found", () => {
  const h = build({ tanks: null });
  assert.deepEqual(h.missed, ["underground tanks"]);
  assert.match(environmentLines(h).join("\n"), /Could not be checked: underground tanks/);
  assert.match(environmentLines(h).join("\n"), /Never say or imply the site is clean/);
});
test("the insight uses only this property, strongest record first", () => {
  const tank = spot("100", old("INSTALL 1-1K F.O.")), letter = spot("100", { moratorium_type: "NFR Registry", comment: "x:, INDUSTRIAL/COMMERCIAL: Y, RESIDENTIAL: N", date: "2010-09-24" });
  assert.equal(environmentFinding(build({}), { home: true }), null);
  assert.equal(environmentFinding(build({ tanks: [spot("104", old("INSTALL 1-1K F.O."))] }), { home: true }), null);
  const home = environmentFinding(build({ tanks: [tank] }), { home: true })!, site = environmentFinding(build({ tanks: [tank] }), { home: false })!;
  assert.match(home.title, /May Still Be Buried/); assert.match(home.body, /tank sweep/); assert.match(site.body, /Phase I/);
  assert.match(environmentFinding(build({ tanks: [tank], holds: [letter] }), { home: false })!.title, /Business Use, Not Homes/);
  const working = { ...spot("100"), comment: "IN COMPLIANCE", data_source: "DEPT. OF PUBLIC HEALTH", tank_product: "GASOLINE" };
  assert.match(environmentFinding(build({ tanks: [working] }), { home: false })!.title, /Has Underground Fuel Tanks/);
  assert.equal(environmentFinding(build({ tanks: [spot("100", old("REMOVE 1-1K F.O."))] }), { home: true }), null);
  for (const f of [home, site]) assert.doesNotMatch(f.body, /\$|clean site|contaminated/);
});
