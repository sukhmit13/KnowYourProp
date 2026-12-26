import test from "node:test";
import assert from "node:assert/strict";
import { areaCrime, blockName, countByArea, crimePeriods, onBlock, tallyCrime } from "./crime";
import { isFinished } from "./reportRecord";

test("aggravated and simple assault and battery are told apart, and no type is left out", () => {
  const row = (fbi_cd: string, type: string) => ({ fbi_cd, _primary_decsription: type });
  const tally = tallyCrime([row("08B", "BATTERY"), row("08B", "BATTERY"), row("04B", "BATTERY"), row("08A", "ASSAULT"), row("04A", "ASSAULT"),
    row("01A", "HOMICIDE"), row("01B", "HOMICIDE"), row("03", "ROBBERY"), row("02", "OFFENSE INVOLVING CHILDREN"), row("06", "BURGLARY"), row("05", "BURGLARY"), row("18", "NARCOTICS")]);
  assert.deepEqual([tally.total, tally.violent, tally.property, tally.other], [12, 5, 2, 5]);
  assert.equal(tally.types.reduce((sum, t) => sum + t.count, 0), 12);
  assert.deepEqual(tally.types.filter((t) => /batter|homicide/i.test(t.type)).map((t) => [t.type, t.group, t.count]),
    [["Simple battery", "other", 2], ["Aggravated battery", "violent", 1], ["Homicide", "violent", 1], ["Involuntary or reckless homicide", "other", 1]]);
});

test("the block is matched the way the City writes it", () => {
  assert.equal(onBlock("051XX S DR MARTIN LUTHER KING JR DR", "5110 S King Dr, Chicago, IL 60615"), true);
  assert.equal(onBlock("028XX W WALNUT ST", "2825 W Walnut St"), true);
  assert.equal(onBlock("087XX S Dauphin Ave", "8746 S DAUPHIN AVE"), true, "the City mixes capitals");
  assert.equal(onBlock("029XX W WALNUT ST", "2825 W Walnut St"), false);
  assert.equal(onBlock("028XX W LAKE ST", "2825 W Walnut St"), false);
  assert.equal(onBlock("004XX W 51ST PL", "420 W 51st St"), false);
  assert.equal(onBlock("0000X E 8TH ST", "7 E 8th St"), true);
  assert.equal(onBlock("024XX W MC LEAN AVE", "2425 W McLean Ave"), true);
  assert.equal(onBlock("011XX N LAKE SHORE DR NB", "1130 N Lake Shore Dr"), true);
  assert.equal(blockName("2825 W Walnut St, Chicago, IL"), "2800 block of W Walnut St");
});

test("every period is twelve full months the City has finished", () => {
  const all = crimePeriods("2026-12-17T00:00:00.000");
  assert.equal(all.length, 8);
  assert.deepEqual(all[0], { from: "2018-12-01", to: "2019-11-30", before: "2019-12-01" });
  assert.deepEqual(all[7], { from: "2025-12-01", to: "2026-11-30", before: "2026-12-01" });
  assert.deepEqual(crimePeriods("2026-12-31").at(-1), { from: "2026-01-01", to: "2026-12-31", before: "2027-01-01" });
  assert.deepEqual(crimePeriods("2027-01-05").map((p) => p.to).slice(-1), ["2026-12-31"]);
  assert.equal(crimePeriods("2027-01-05")[0].to, "2019-12-31");
});

test("a short answer from the City never becomes a ranking, and rates use residents", () => {
  assert.throws(() => countByArea([{ community_area: "1", fbi_code: "03", count: "4" }]), /1 of 77/);
  const rows = (n: number) => Array.from({ length: 77 }, (_, i) => ({ community_area: String(i + 1), fbi_code: "03", count: String((i + 1) * n) }));
  const list = { generatedAt: "2026-12-26", periods: [{ from: "", to: "2019-11-30", areas: countByArea(rows(2)) }, { from: "", to: "2026-11-30", areas: countByArea(rows(1)) }] };
  const people = { dataYear: 2024, areas: Array.from({ length: 77 }, (_, i) => ({ communityNumber: i + 1, population: 1000 })) };
  const ohare = areaCrime("OHARE", list, people)!;
  assert.deepEqual([ohare.communityArea, ohare.violent.per1000, ohare.violent.lowerThanPercent, ohare.violent.since2019], ["O'Hare", 76, 1, -50]);
  assert.equal(areaCrime("Edgewater", list, people)!.violent.lowerThanPercent, 0);
  assert.equal(areaCrime("Nowhere", list, people), null);
});

test("reports saved with the shortened crime list are looked up again", () => {
  assert.equal(isFinished({ nearby: { totalCrimes: 3 }, quarterMile: { totalCrimes: 252, crimesByType: {} } }), false);
  assert.equal(isFinished({ cityMedianCount: 1 }), false);
  assert.equal(isFinished({ from: "", to: "", quarterMile: tallyCrime([]), block: null }), true);
});
