import assert from "node:assert/strict";
import test from "node:test";
import { cityAddress } from "./permits";
import { readFacility, readResults, readTankPage, stateAddressIs } from "./stateTanks";
import { withState } from "./environmentHistory";
import { environmentFinding, stateStatus, tankWords, type EnvironmentHistory, type StateTank } from "../shared/environmentHistory";

const at = [cityAddress("5606 S Sample Ave")!];
test("hand-typed State addresses are matched by number, side and range", () => {
  for (const yes of ["5606 S. Sample Avenue", "5606 South Sample", "5600-16 S. Sample Ave.", "Corner lot5600-5610 S SAMPLE AVE"]) assert.equal(stateAddressIs(yes, at), "yes", yes);
  for (const no of ["5607 S. Sample Ave", "5601-15 S Sample", "5606 N. Sample Ave", "5606 S Samples Ave", "Sample & Main"]) assert.equal(stateAddressIs(no, at), "no", no);
  assert.equal(stateAddressIs("5606 Sample Ave", at), "maybe");
});
const tankRow = (id: number, product: string, status: string, gone = "") => `<tr><th><a href="Tank.aspx?ID=${id}">1</a></th><td>4000</td><td>${product}</td><td>${status}</td><td>Federal</td><td></td><td>$0.00</td><td>${gone}</td></tr>`;
const site = `<body><p>Facility Number: 1 Status: Active Facility Name: Sample Fuel Address: 5606 S. Sample Ave Chicago, IL 60600 County: Cook Property Parcel: 20-07-100-029 Facility Type: None Green Tag Expire Date: 12/31/2028 MFD Type: x</p>
<div><h2>Notice of Violations (Current)</h2><p>No Notice of Violations Found</p></div>
<table><thead><tr><th>Tank Number</th></tr></thead><tbody>${tankRow(9, "Diesel", "Not Installed")}${tankRow(10, "Gasoline", "Currently in use")}${tankRow(11, "Heating Oil", "Removed", "09/01/1988 - REM")}</tbody></table></body>`;
test("a site page gives each tank, and a planned tank never put in is left out", () => {
  const f = readFacility(site, "1");
  assert.deepEqual([f.parcel, f.pages, f.record.violations, f.record.tagExpires], ["2007100029", ["10", "11"], false, "2028-12-31"]);
  assert.equal(stateStatus(f.record), "2 tanks on record: 1 in use and 1 removed (1988).");
  assert.throws(() => readFacility("<body>Error</body>", "1"));
  assert.deepEqual(readResults(site, "https://x/Facility.aspx?ID=1"), [{ id: "1", address: "5606 S. Sample Ave Chicago, IL 60600" }]);
  assert.throws(() => readResults("<body>Down for maintenance</body>", "https://x/"));
});
test("a tank page gives its age, walls and tests", () => {
  const row = (...c: string[]) => `<tr>${c.map((x) => `<td>${x}</td>`).join("")}</tr>`;
  const t = (rows: string) => readTankPage(`<body>Install Date: 4/16/1977 Last Used Date: <table><thead><tr><th>Last Passing Test Date</th></tr></thead><tbody>${rows}</tbody></table></body>`);
  assert.deepEqual(t(row("Tank", "Steel Single Wall", "", "2/16/2026", "", "") + row("Piping", "Double Wall Piping", "", "1/2/2025", "", "3/1/2024")), { installed: "1977-04-16", walls: "single", tested: "2026-02-16", failed: false });
  assert.equal(t(row("Leak Detect", "x", "", "1/2/2025", "", "3/1/2026")).failed, true);
});
const h: EnvironmentHistory = { checkedAt: "2026-12-28T00:00:00Z", feet: 330, missed: [], tanks: [], letters: [], notices: [], uses: [], tickets: [] };
const tank = (over: Partial<StateTank>): StateTank => ({ gallons: 4000, product: "Gasoline", status: "use", gone: null, installed: null, walls: null, tested: null, failed: false, ...over });
const found = (...tanks: StateTank[]) => environmentFinding({ ...h, state: [{ id: "1", tagExpires: null, violations: false, tanks }] }, { home: false });
test("buried tanks, old working tanks and removed tanks each say something different", () => {
  assert.match(found(tank({ status: "filled" }))!.title, /Still in the Ground/);
  assert.match(found(tank({ installed: "1977-04-16", walls: "single" }))!.title, /Went In in 1977/);
  assert.match(found(tank({ installed: "2015-04-16" }))!.title, /Working Fuel Tank$/);
  assert.equal(found(tank({ failed: true }))!.status, "red");
  assert.equal(found(tank({ status: "removed", gone: "1998-01-01" })), null);
  assert.match(tankWords(tank({ status: "filled" })), /filled in place, no install date/);
});
test("the State's list replaces the City's for this property unless the City counts more tanks, and a failed look is said", () => {
  const city = (put: number, feet = 0) => ({ address: "x", feet, put, gone: 0, filled: 0, state: "open" as const, inUse: false, newest: null, products: [], first: null, last: null, removalOnFile: null });
  const state = [{ id: "1", tagExpires: null, violations: false, tanks: [tank({}), tank({})] }];
  assert.equal(withState({ ...h, tanks: [city(2), city(1, 90)] }, state).tanks.length, 1);
  assert.equal(withState({ ...h, tanks: [city(5)] }, state).tanks.length, 1);
  assert.deepEqual(withState(h, null).missed, ["the State's tank list"]);
});
