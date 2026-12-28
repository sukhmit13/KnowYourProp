import assert from "node:assert/strict";
import fs from "fs";
import test from "node:test";
import { readTargetAreas, targetArea, taxSmartArea } from "./taxSmartAreas";
import { checkIncentives, initIncentivesChecker } from "./incentivesChecker";

const list = JSON.parse(fs.readFileSync(new URL("./data/taxsmart_target_areas.json", import.meta.url), "utf8"));

test("the City's list is read whole, and anything else stops the refresh", () => {
  const page = `TARGETED AREAS/CENSUS TRACTS\n${list.tracts.join("  ")}\nSection 1-14`;
  assert.equal(readTargetAreas(page).length, 193);
  assert.throws(() => readTargetAreas("Access denied"));
  assert.throws(() => readTargetAreas("TARGETED AREAS/CENSUS TRACTS 105 205"));
  assert.throws(() => readTargetAreas(`${page} 8338`), /8338/);
});

test("a 2020 tract is matched to the 2010 tracts it came from", () => {
  const old = { tracts: ["105", "2705", "8339"], published: "2019-06-10" };
  const parts = { "270600": ["270500"], "270700": ["270500", "270800"] };
  assert.deepEqual(["270500", "270600", "270700", "010502", "220602"].map((t) => targetArea(t, old, parts)), ["yes", "yes", "unsure", "likely", "no"]);
  // A newer list could follow either census, so a tract the two disagree on is not settled.
  assert.deepEqual(["270500", "270600"].map((t) => targetArea(t, { ...old, published: "2027-01-01" }, parts)), ["yes", "unsure"]);
});

test("the answer names the tract, and an unknown tract gets none", () => {
  assert.match(taxSmartArea("17031270500")!.statement, /is in one of the City's target areas \(census tract 2705\)/);
  assert.equal(taxSmartArea("17031220602")!.area, "no");
  assert.equal(taxSmartArea("17031010502")!.area, "likely");
  assert.equal(taxSmartArea(null), null);
});

test("the TaxSmart card shows only the limits for this address once the area is settled", async () => {
  await initIncentivesChecker();
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const card = async (tractGeoid: string | null) => (await checkIncentives({ lat: 41.7, lon: -87.65, tractGeoid, role: "owner_primary", projectType: "Single Family Home", projectCategory: "Residential" } as any)).find((r) => r.key === "taxsmart_mcc")!;
    const [yes, no, part, none] = await Promise.all(["17031270500", "17031220602", "17031010502", null].map(card));
    assert.match(yes.statement, /is in one of the City's target areas.*Apply before closing/);
    assert.deepEqual([yes, no, part, none].map((r) => r.detailColumns?.map((c) => /target/.test(c.head))), [[true], [false], [false, true], [false, true]]);
    for (const r of [yes, no, part, none]) assert.doesNotMatch(r.statement, /[{}]/);
  } finally { globalThis.fetch = original; }
});
