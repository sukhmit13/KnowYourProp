import assert from "node:assert/strict";
import test from "node:test";
import { appealAnswer, appealLines, COMPARED_CLASS, groupsAround, middle, nearestFacts, nearestHomes, type Neighbor } from "./appealComps";

const home = (building: number, sqft = 1000, yearBuilt = 1920): Neighbor => ({ pin: String(building), miles: 0.1, sqft, yearBuilt, building, total: building + 5000 });
const many = (building: number, n = 10, sqft = 1000, built = 1920) => Array.from({ length: n }, () => home(building, sqft, built));

test("the middle of a list", () => {
  assert.equal(middle([]), null);
  assert.equal(middle([3, 1, 2]), 2);
  assert.equal(middle([4, 1, 2, 3]), 2.5);
});

test("a case needs to be 10% above homes of its size and also of its age", () => {
  const near = many(10_000);
  assert.equal(appealAnswer(home(11_000), near, near, 0), "case");
  assert.equal(appealAnswer(home(10_900), near, near, 0), "none");
  // High next to older homes but in line with those of its own age.
  assert.equal(appealAnswer(home(12_000), near, many(12_000), 0), "none");
});

test("too few homes, or big recent work, is never called a case", () => {
  const near = many(10_000);
  assert.equal(appealAnswer(home(15_000), near, many(10_000, 7), 0), "few");
  assert.equal(appealAnswer(home(15_000), near, near, 100_000), "work");
  assert.equal(appealAnswer(home(15_000), near, near, 99_999), "case");
  assert.equal(appealAnswer(home(15_000), near, near, null), "case");
});

test("similar means within 15% of the size and 15 years of the age", () => {
  const { similar, sameAge } = groupsAround(home(1, 1000, 1920), [home(1, 850), home(1, 1150), home(1, 1200), home(1, 1000, 1936), home(1, 1000, 1935)]);
  assert.equal(similar.length, 4);
  assert.equal(sameAge.length, 3);
});

test("only houses and two-to-six-unit buildings are compared", () => {
  for (const code of ["202", "205", "211", "212", "278", "295"]) assert.ok(COMPARED_CLASS.test(code), code);
  for (const code of ["200", "299", "315", "517", "201", "241"]) assert.ok(!COMPARED_CLASS.test(code), code);
});

test("without a case, the report is told not to suggest an appeal", () => {
  const base = { skipped: null, taxYear: 2026, stage: "Assessor, after appeals" as const, subject: { sqft: 1000, yearBuilt: 1920, perSqft: 100, marketValue: 150_000 },
    similar: { homes: 10, perSqft: 100, sameAge: 9, sameAgePerSqft: 100, lower: 2 }, permitWork: 0, cutShare: null, comps: [] };
  for (const answer of ["none", "few", "work"] as const) assert.match(appealLines({ ...base, answer })[0], /Do not suggest/);
  assert.match(appealLines({ ...base, answer: null, skipped: "condo", subject: null, similar: null })[0], /Do not suggest/);
});

const own = home(15_000), subject = { sqft: 1000, yearBuilt: 1920, perSqft: 150, marketValue: 200_000 };
const at = (building: number, miles: number, yearBuilt = 1920): Neighbor => ({ ...home(building, 1000, yearBuilt), pin: `p${miles}`, miles });

test("the count keeps every nearby home, higher or lower, and comes from the list", () => {
  const near = [...Array.from({ length: 8 }, (_, i) => at(10_000, 0.02 + i / 100)), at(16_000, 0.01), at(15_000, 0.015), at(9_000, 0.2)];
  const nearest = nearestHomes(own, near), facts = nearestFacts({ nearest, subject })!;
  assert.deepEqual(nearest.slice(0, 3).map((h) => h.lower), [false, false, true]); // Higher stays in; the same figure is not lower.
  assert.equal(facts.headline, "8 of 10 Assessed Lower");
  assert.equal(facts.gap, 50);
  assert.equal(facts.within, "a quarter mile");
});

test("the search widens only when it finds fewer than ten, and never past half a mile", () => {
  const close = many(10_000).map((h, i) => ({ ...h, pin: `c${i}` })), far = [at(9_000, 0.4), at(9_000, 0.6), at(9_000, 0.1, 1950)];
  assert.ok(nearestHomes(own, [...close, ...far]).every((h) => h.yearBuilt === 1920 && h.miles === 0.1));
  const wide = nearestHomes(own, [...close.slice(0, 3), ...far]);
  assert.equal(wide.length, 5);
  assert.equal(nearestFacts({ nearest: wide, subject })!.within, "half a mile");
  assert.equal(nearestFacts({ nearest: wide.slice(0, 2), subject }), null);
});

test("most homes lower without a strong case is the owner's call, and is never called strong", () => {
  const nearest = nearestHomes(own, many(10_000));
  const base = { skipped: null, taxYear: 2026, stage: "Assessor, after appeals" as const, subject, similar: { homes: 10, perSqft: 100, sameAge: 7, sameAgePerSqft: 100, lower: 7 }, permitWork: 0, cutShare: null, comps: [], nearest };
  assert.match(appealLines({ ...base, answer: "few" })[0], /not a strong case.*owner's call/);
  assert.match(appealLines({ ...base, answer: "case" })[0], /support an appeal/);
  assert.match(appealLines({ ...base, answer: "work" })[0], /Do not suggest/);
});
