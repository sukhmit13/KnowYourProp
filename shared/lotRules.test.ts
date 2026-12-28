import assert from "node:assert/strict";
import test from "node:test";
import { aduRules, conversionUnits, needsSideCount, newHomeRule, shareOver, specialDistrictRules, twoFlatRule, type BlockFacts, type BlockLots } from "./lotRules";
import { settleByBlock, zoningAnswer } from "./specialDistricts";

const block606 = { specialDistricts: [{ name: "Predominance of the Block (606) District" }] };
const pilsen = { specialDistricts: [{ name: "Pilsen Multi-Unit Preservation District" }] };
const side = (counts: Partial<BlockLots>): BlockLots => {
  const all = { oneHome: 0, twoHomes: 0, threePlus: 0, severalHomes: 0, vacant: 0, noHomes: 0, unclear: 0, ...counts };
  return { ...all, lots: Object.values(all).reduce<number>((sum, v) => sum + Number(v), 0), year: "2026" };
};
const block = (counts: Partial<BlockLots> | null, adu: BlockFacts["adu"] = { year: 2026, approved: 0, waiting: 0 }): BlockFacts =>
  ({ street: "N Example St", from: 1, to: 59, crossStreets: ["W First St", "W Second St"], side: counts && side(counts), adu });
const rule = (key: string, input: Partial<Parameters<typeof specialDistrictRules>[0]>) =>
  specialDistrictRules({ zoning: "RS-3", lot: block606, lotSf: 4000, homes: 1, today: "2026-12-27", ...input }).find((r) => r.key === key);

test("a share must survive one lot being recorded wrongly", () => {
  assert.equal(shareOver(20, 12, 0, 0.5), "yes");
  assert.equal(shareOver(20, 11, 0, 0.5), "close");
  assert.equal(shareOver(20, 9, 0, 0.5), "no");
  assert.equal(shareOver(20, 9, 3, 0.5), "close");
  assert.equal(shareOver(20, 13, 0, 0.6, true), "yes");
  assert.equal(shareOver(20, 11, 0, 0.6, true), "close");
  assert.equal(shareOver(4, 4, 0, 0.5), "close");
});

test("a new house in the 606 district depends on this side of the block", () => {
  assert.equal(rule("new-house", { block: block({ oneHome: 5, twoHomes: 12, threePlus: 3 }) })!.answer, "Not allowed");
  assert.equal(rule("new-house", { block: block({ oneHome: 15, twoHomes: 5 }) })!.answer, "Allowed");
  assert.equal(rule("new-house", { block: block({ oneHome: 10, twoHomes: 10 }) })!.answer, "Too close to call");
  assert.equal(rule("new-house", { block: null })!.answer, "Could not be counted");
  // The limit is 40% in RT-3.5, and a lot too small for a two-flat may still have a house.
  assert.equal(rule("new-house", { zoning: "RT-3.5", block: block({ oneHome: 11, twoHomes: 10 }) })!.answer, "Not allowed");
  assert.equal(rule("new-house", { lotSf: 2500, block: block({ oneHome: 2, twoHomes: 18 }) })!.answer, "Allowed: a two-flat does not fit");
});

test("a two-flat needs 3,000 square feet in the 606 district", () => {
  assert.equal(rule("two-flat", { lotSf: 3000 })!.answer, "The lot is big enough");
  assert.equal(rule("two-flat", { lotSf: 2999 })!.answer, "The lot is too small");
  assert.equal(twoFlatRule("RS-3", block606)!.applies, "yes");
  assert.equal(twoFlatRule("RS-2", block606), null);
  assert.equal(twoFlatRule("RS-3", null, block({ oneHome: 4, twoHomes: 16 }))!.applies, "yes");
  assert.equal(twoFlatRule("RS-3", null, block({ oneHome: 16, twoHomes: 4 }))!.applies, "no");
  assert.equal(twoFlatRule("RS-3", null, null)!.applies, "unknown");
});

test("the demolition fee follows the homes, and both pilots end after 2029", () => {
  assert.equal(rule("demolition", { homes: 2 })!.answer, "$60,000 fee");
  assert.equal(rule("demolition", { homes: 4 })!.answer, "$80,000 fee");
  assert.equal(rule("demolition", { homes: 0 })!.answer, "No fee without a home");
  assert.match(rule("demolition", {})!.why, /60% of the area's median income.*court ordered.*Rebuilding your own house still pays/);
  assert.equal(rule("demolition", { today: "2030-01-01" }), undefined);
  assert.equal(rule("tenants", { today: "2030-01-01" }), undefined);
  assert.match(rule("tenants", { homes: 2 })!.why, /30 days' notice.*15 days/);
  assert.match(rule("tenants", { homes: 6 })!.why, /60 days' notice.*90 days/);
  assert.equal(rule("tenants", { lot: pilsen, zoning: "RT-4" }), undefined);
});

test("Pilsen turns the test around: a house needs a block of houses and two-flats", () => {
  const answer = (counts: Partial<BlockLots>) => rule("new-house", { lot: pilsen, zoning: "RT-4", block: block(counts) })!.answer;
  assert.equal(answer({ oneHome: 4, twoHomes: 12, threePlus: 4 }), "Allowed");
  assert.equal(answer({ oneHome: 1, twoHomes: 3, threePlus: 16 }), "Not allowed");
  assert.equal(answer({ oneHome: 1, twoHomes: 8, threePlus: 5, vacant: 6 }), "Too close to call");
});

test("no district, no rows, and every row has an official link", () => {
  assert.deepEqual(specialDistrictRules({ zoning: "RS-3", lot: { specialDistricts: [] }, lotSf: 4000, homes: 1 }), []);
  const rows = [...specialDistrictRules({ zoning: "RS-3", lot: block606, lotSf: 4000, homes: 1, block: block({ oneHome: 20 }) }),
    ...aduRules({ zoning: "RS-2", aduZone: "Zone 8", limitations: "Annual Limits, Owner Occupancy Limits, Administrative Adjustment", mapAnswered: true, homes: 1, yearBuilt: 1920, block: block(null) }).rows];
  assert.ok(rows.length > 10);
  for (const r of rows) assert.match(r.source.url, /^https:\/\/(chicityclerkelms\.chicago\.gov|data\.cityofchicago\.org)\//, r.key);
  assert.equal(needsSideCount("RS-3", null), true);
  assert.equal(needsSideCount("RT-4", block606), false);
});

test("added homes follow the ordinance's 33% and its rounding", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 20].map(conversionUnits), [1, 1, 1, 1, 2, 2, 2, 3, 7]);
});

const adu = (input: Partial<Parameters<typeof aduRules>[0]> = {}) =>
  aduRules({ zoning: "RS-3", aduZone: "Zone 4", limitations: "Annual Limits, Owner Occupancy Limits", mapAnswered: true, homes: 1, yearBuilt: 1920, block: block(null), year: 2026, ...input });
const aduRow = (key: string, input: Partial<Parameters<typeof aduRules>[0]> = {}) => adu(input).rows.find((r) => r.key === key);

test("the block limit counts what the City already approved, only where a limit applies", () => {
  assert.equal(aduRow("cap", { block: block(null, { year: 2026, approved: 1, waiting: 0 }) })!.answer, "2 of 3 left in 2026");
  assert.equal(aduRow("cap", { block: block(null, { year: 2026, approved: 3, waiting: 0 }) })!.answer, "Full for 2026");
  assert.equal(aduRow("cap", { zoning: "RS-1", block: null })!.answer, "1 a year");
  assert.equal(aduRow("cap", { limitations: "No Limitations" })!.answer, "No limit");
  assert.equal(aduRow("cap", { zoning: "RT-4", aduZone: "Zoning-Eligible", limitations: "No Limitations" })!.answer, "No limit");
});

test("living there is asked only of a single-family house, and only in some areas", () => {
  assert.equal(aduRow("owner")!.answer, "Yes");
  assert.equal(aduRow("owner", { homes: 2 }), undefined);
  assert.equal(aduRow("owner", { limitations: "No Limitations" }), undefined);
});

test("where and when a home can be added", () => {
  assert.equal(adu({ aduZone: null }).answer, "No");
  assert.equal(adu({ aduZone: null, mapAnswered: false }).answer, "Could not be checked");
  assert.equal(adu({ zoning: "C3-2", aduZone: null }).answer, "No");
  assert.equal(aduRow("inside", { yearBuilt: 2015 })!.answer, "Not yet");
  assert.equal(aduRow("inside", { yearBuilt: null })!.answer, "1 more, if built 20+ years ago");
  assert.equal(adu({ zoning: "B3-2", limitations: null }).allowed, "conditional");
  assert.equal(adu({ zoning: "B2-3", limitations: null }).allowed, "yes");
  assert.equal(aduRow("far")!.answer, "Coach house: no");
  assert.equal(aduRow("labor")!.answer, "Coach house only");
  // One added inside plus a coach house makes two, so the rent rule is always worth stating.
  assert.ok(aduRow("affordable"));
});

test("near transit in a Community Preservation Area, a new house is stopped only when something larger fits", () => {
  const rule = (zoning: string, lotSf: number | null, over: { aro?: any; near?: boolean | null } = {}) =>
    newHomeRule(zoning, { aro: "aro" in over ? over.aro : "preservation" }, "near" in over ? over.near : true, lotSf);
  const stops = (...a: Parameters<typeof rule>) => { const r = rule(...a); return r && r !== "unknown" ? r.stops : r; };
  assert.deepEqual(stops("RT-4", 3125), ["Detached House"]);
  assert.deepEqual(stops("RT-4A", 3125), ["Detached House"]);
  assert.deepEqual(stops("RT-4", 1900), []);
  assert.deepEqual(stops("RM-5", 3125), ["Detached House", "Two-Flat"]);
  assert.deepEqual(stops("B2-1", 5000), ["Detached House"]);
  assert.equal(stops("RS-3", 3125), null, "the rule does not reach RS districts");
  assert.deepEqual(stops("RT-4", 3125, { aro: "inclusionary" }), []);
  assert.deepEqual(stops("RT-4", 3125, { near: false }), []);
  assert.equal(stops("RT-4", 3125, { near: null }), "unknown");
  assert.equal(stops("RT-4", null), "unknown");
  assert.equal(stops("RT-4", 3125, { aro: undefined }), "unknown");
});
test("the new-house answer is worked out, and a house already there can stay", () => {
  const lot = { status: "yes" as const, specialDistricts: [], aro: "preservation" as const };
  const settle = (name: string, near: ReturnType<typeof newHomeRule>) => settleByBlock("Detached House", zoningAnswer("Detached House", "RT-4", lot), { name, homes: 1 }, [], near);
  const near = newHomeRule("RT-4", lot, true, 3125), away = newHomeRule("RT-4", lot, false, 3125);
  assert.equal(settle("Two-Flat", near).permission, "not_allowed");
  assert.equal(settle("Two-Flat", near).nearTransit, true);
  assert.equal(settle("Two-Flat", away).permission, "permitted");
  assert.equal(settle("Two-Flat", "unknown").permission, "conditional");
  const home = settle("Single-Family Home", near);
  assert.ok(home.standing && /can stay one/.test(home.message) && /answer is no/.test(home.message));
  assert.equal(specialDistrictRules({ zoning: "RT-4", lot, lotSf: 3125, homes: 1, transitServed: true })[0].key, "new-house-transit");
});
