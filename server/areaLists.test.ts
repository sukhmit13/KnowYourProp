import assert from "node:assert/strict";
import { test } from "node:test";
import { placeTracts } from "./areaIndex";
import { byArea, precinctCounter, precinctShares } from "./elections";
import { sumTracts } from "./lodes";

test("jobs and working residents are added up by tract", () => {
  const tracts = sumTracts([["170310101001000", "10", "4", "1", "2", "3", "4"], ["170310101001001", "5", "1", "0", "0", "0", "5"]], [["170310101001000", "7"]]);
  assert.deepEqual(tracts["17031010100"], { workersInTract: 15, residentsWhoWork: 7, highEarners: 5, retailJobs: 1, healthcareJobs: 2, artsEntertainmentJobs: 3, foodServiceJobs: 9 });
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
