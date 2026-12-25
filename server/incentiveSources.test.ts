import assert from "node:assert/strict";
import test from "node:test";
import { lookupLocationIncentives, lookupMmrp } from "./locationIncentives";
import { lookupChaMobilityArea } from "./chaOpportunity";
import { evaluateSbifEligibility, readSbifDistricts, SBIF_WINDOWS } from "./sbif";
import { cdgFit } from "../shared/cdg";
import { currentNote, NOF_DATES } from "../shared/incentiveDates";
import { incentivePurposeAdjustment } from "../shared/incentivePurpose";
import { screeningFacts, ruleOut } from "../shared/incentiveRules";

const down = async () => { throw new Error("down"); };
const districts = async () => ["Midwest", "95th & Western", "79th/Vincennes"];
const at = (iso: string) => new Date(`${iso}T18:00:00Z`);

test("a map that does not answer is unknown, never no", async () => {
  const li = await lookupLocationIncentives(41.88, -87.69, down);
  for (const area of [li.industrialCorridor, li.enterpriseZone, li.empowermentZone, li.enterpriseCommunity, li.nof]) assert.equal(area.status, "unknown");
  assert.equal((await lookupMmrp(41.88, -87.69, down)).status, "unknown");
  assert.equal((await lookupChaMobilityArea(41.88, -87.69, down)).status, "unknown");
  assert.equal((await lookupMmrp(41.88, -87.69, async () => ({ error: "nope" }))).status, "unknown");
  assert.equal((await evaluateSbifEligibility("Midwest", down)).sbif.status, "unknown");
  assert.equal((await evaluateSbifEligibility("Couldn't check", districts)).sbif.status, "unknown");
});

test("NOF reads the City's two corridor maps and one failed map cannot become a no", async () => {
  const reply = (priority: any, eligible: any) => async (url: string) => {
    const r = url.includes("identify") ? { results: [{ layerId: 73, attributes: { NAME: "4" } }] } : url.includes("Priority") ? priority : eligible;
    if (r === null) throw new Error("down");
    return r;
  };
  const yes = { features: [{ attributes: { FID: 1 } }] }, no = { features: [] };
  const run = async (p: any, e: any) => (await lookupLocationIncentives(41.88, -87.69, reply(p, e))).nof;
  assert.deepEqual([(await run(yes, no)).corridor, (await run(no, yes)).corridor, (await run(no, no)).status], ["priority", "eligible", "no"]);
  assert.equal((await run(no, null)).status, "unknown");
  assert.equal((await run(yes, null)).status, "yes");
  assert.equal((await lookupLocationIncentives(41.88, -87.69, reply(no, no))).enterpriseZone.zoneName, "Enterprise Zone 4");
});

test("SBIF matches whole district names, and application months expire", async () => {
  const run = (name: string | null, day = "2026-12-25") => evaluateSbifEligibility(name, districts, at(day)).then((r) => r.sbif);
  assert.equal((await run("Midwest")).authorized, true);
  assert.equal((await run("Western Avenue North")).authorized, false, "sharing a word is not a match");
  assert.equal((await run("Not in TIF District")).authorized, false);
  assert.equal((await run("95th & Western")).status, "upcoming");
  assert.equal((await run("95th & Western", "2027-02-10")).status, "open");
  const past = await run("95th & Western", "2027-03-03");
  assert.equal(past.status, "not_scheduled");
  assert.doesNotMatch(past.notes!, /2027/);
  await assert.rejects(readSbifDistricts(async () => ({ features: [{ attributes: { NAME: "Midwest" } }] })), /Only 1/);
  assert.equal(new Set(SBIF_WINDOWS.flatMap((w) => w.districts)).size, 15);
});

test("dated lines stop showing after their last day", () => {
  assert.match(currentNote(NOF_DATES, at("2027-02-16"))!, /February 16/);
  assert.doesNotMatch(currentNote(NOF_DATES, at("2027-02-17"))!, /February/);
  assert.equal(currentNote([{ until: "2026-01-01", text: "old" }], at("2026-12-25")), undefined);
});

test("NOF is ruled out for uses the City names, and CDG sizes come from one place", () => {
  const ctx = (projectType: string) => ({ role: "owner_operator", transactionType: "leasing", projectType, projectCategory: "Commercial" }) as any;
  for (const use of ["Day Care Center", "School (Private K-12)", "Emergency Shelter"]) assert.equal(incentivePurposeAdjustment("nof", ctx(use))?.state, 3, use);
  assert.notEqual(ruleOut("nof", ctx("Tavern / Bar"))?.state, 3);
  assert.deepEqual(cdgFit("B3-2", "Commercial", "Day Care Center"), { small: false, mediumLarge: true, use: "social service" });
  assert.deepEqual(cdgFit("B3-2", "Commercial", "Tavern / Bar"), { small: true, mediumLarge: true, use: "commercial or mixed-use" });
  assert.deepEqual(cdgFit("RT-4", "Residential", "Two-Flat"), { small: false, mediumLarge: false, use: "commercial or mixed-use" });
});

test("facts that cannot change an answer do not trigger a second check", () => {
  const base = { projectType: "Tavern / Bar", projectCategory: "Commercial" } as any;
  assert.deepEqual(screeningFacts({ ...base, unitCount: null, propertyClass: null }), screeningFacts({ ...base, unitCount: 1, propertyClass: "5-17" }));
  assert.equal(screeningFacts({ ...base, unitCount: 12 }).unitCount, 12);
  assert.equal(screeningFacts({ unitCount: 2, propertyClass: "2-11" } as any).propertyClass, "2-11");
});

test("CHA's map marks every community area, so the mark decides and not being on the map", async () => {
  const run = async (mark: unknown) => (await lookupChaMobilityArea(41.88, -87.69, async () => ({ features: [{ attributes: { community: "X", Mobility_Area_CURRENT___ORIGINA: mark, Mobility_Area_2025_PROJECTED: "Yes" } }] }))).status;
  assert.deepEqual([await run("Yes"), await run("No"), await run(undefined)], ["yes", "no", "unknown"]);
});
