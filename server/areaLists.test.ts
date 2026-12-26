import assert from "node:assert/strict";
import { test } from "node:test";
import { placeTracts } from "./areaIndex";
import { byArea, precinctCounter, precinctShares } from "./elections";
import { changeText, INDUSTRIES, industryRows } from "@shared/tractJobs";
import { sumTracts, tractFrom } from "./lodes";

test("jobs and working residents are added up by tract, with every industry and year", () => {
  const industries = (n: number) => INDUSTRIES.map((_, i) => String(i * n));
  const counts = sumTracts([["170310101001000", "190", "4", ...industries(1)], ["170310101001001", "380", "1", ...industries(2)]], [["170310101001000", "7"]]);
  const tract = tractFrom({ dataYear: 2020, years: { "2020": counts, "2019": {} } }, "17031010100")!;
  assert.deepEqual([tract.workersInTract, tract.residentsWhoWork, tract.highEarners], [570, 7, 5]);
  // Columns CNS07, CNS16, CNS17 and CNS18.
  assert.deepEqual([tract.retailJobs, tract.healthcareJobs, tract.artsEntertainmentJobs, tract.foodServiceJobs], [18, 45, 48, 51]);
  assert.deepEqual(tract.years.map((y) => [y.year, y.workersInTract]), [[2019, 0], [2020, 570]]);
  const rows = industryRows(tract.years);
  assert.deepEqual([rows.length, rows[0].label, rows[0].counts], [19, "Government", [0, 57]]);
  assert.equal(tractFrom({ dataYear: 2020, years: { "2020": counts } }, "17031999999"), null);
});

test("changes show a percentage only when the starting count is large enough", () => {
  assert.equal(changeText(2552, 2281), "\u2212271 (\u221211%)");
  assert.equal(changeText(99, 120), "+21");
  assert.equal(changeText(1000, 1002), "+2 (under 1%)");
  assert.equal(changeText(5, 5), "No change");
});

test("a tract belongs to the community area holding most of its blocks", () => {
  const block = (lon: number) => ({ tract: "t", zip: "60622", lat: 0, lon });
  const { byZip, byArea: areas } = placeTracts([block(1), block(1), block(2)], (lon) => String(lon));
  assert.deepEqual([...byZip.get("60622")!], ["t"]);
  assert.deepEqual([...areas.keys()], ["1"]);
});

test("precinct file: ballots, parties, questions, and citywide write-ins without a precinct", () => {
  const counter = precinctCounter();
  const row = (...cells: string[]) => counter.line(cells.map((c) => `"${c}"`).join(","));
  row("CandidateName", "ContestName", "PrecinctName", "Registration", "PartyName", "VoteCount");
  row("", "", "Ward 01 Precinct 09", "200", "", "100");
  row("A", "PRESIDENT AND VICE PRESIDENT", "Ward 01 Precinct 09", "200", "Democratic", "60");
  row("B", "PRESIDENT AND VICE PRESIDENT", "Ward 01 Precinct 09", "200", "Republican", "30");
  row("Under Votes", "PRESIDENT AND VICE PRESIDENT", "Ward 01 Precinct 09", "200", "", "10");
  row("YES", "Question", "Ward 01 Precinct 09", "200", "Nonpartisan", "55");
  row("Write-in", "PRESIDENT AND VICE PRESIDENT", "", "0", "Nonpartisan", "3");
  const precinct = counter.precincts.get("1-9")!;
  assert.equal(precinct.ballots, 100);
  assert.deepEqual(precinct.president, { dem: 60, rep: 30 });
  assert.deepEqual(precinct.questions, { Question: { yes: 55 } });
  assert.throws(() => row("A", "PRESIDENT AND VICE PRESIDENT", "Somewhere", "1", "Democratic", "1"));
});

test("a precinct crossing a line is divided by where its working residents live", () => {
  const shares = precinctShares([{ lat: 0, lon: 1, people: 75 }, { lat: 0, lon: 2, people: 25 }], () => "1-9", (lon) => String(lon));
  const parts = Object.fromEntries(shares.get("1-9")!);
  assert.ok(Math.abs(parts["1"] - 0.75) < 0.001 && Math.abs(parts["2"] - 0.25) < 0.001);
});

test("too few ballots never replaces a good list", () => {
  assert.throws(() => byArea(new Map(), new Map()), /ballots/);
});
