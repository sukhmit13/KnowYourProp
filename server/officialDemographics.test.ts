import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const originalCwd = process.cwd();
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "official-demographics-"));
process.chdir(temporary);
const { raceGroups, rentedHomes, sourceNumber, sumObserved, childcareFromACS, getOfficialACS, ACS_VARIABLES, acsPeriods } =
  await import("./officialDemographics");
const { parseSourceCount } = await import("./ccapRefresh");
const { selectIECAMYear, childcareFromIECAM } = await import("./iecamRefresh");
process.chdir(originalCwd);

test("suppressed, blank and Census sentinel values never become zero", () => {
  for (const v of [null, undefined, "", " ", "***", "-", -666666666, -999999999, NaN]) {
    assert.equal(sourceNumber(v), null);
    assert.equal(parseSourceCount(v), null);
  }
  assert.equal(sourceNumber(0), 0);
  assert.equal(parseSourceCount("1,234"), 1234);
  assert.equal(sumObserved(0, 0), 0);
  assert.equal(sumObserved(12, null), null);
});

const snapshot = {
  schema: 1 as const, kind: "zip" as const, geoid: "00000", name: "Test ZCTA",
  dataYear: 2024, priorYear: 2019, prior: null, source: "U.S. Census Bureau, ACS 5-Year Estimates",
  retrievedAt: new Date().toISOString(),
  current: {
    B09001_003E: 10, B09001_004E: 20,
    B23008_002E: 100, B23008_004E: 30, B23008_010E: 10, B23008_013E: 20,
    B23008_015E: 200, B23008_017E: 70, B23008_023E: 10, B23008_026E: 10,
  },
};
test("workforce counts use actual under-six components, not under-five multiplication", () => {
  const result = childcareFromACS(snapshot);
  assert.equal(result.childrenUnder5, 30);
  assert.equal(result.parentsInLaborForce0to5, 60);
  assert.equal(result.parentsInLaborForcePct0to5, 60);
  assert.equal(result.parentsInLaborForcePct6to17, 45);
  assert.equal(result.laborForceDelta, -15);
  assert.equal(result.marketInsight, null);
  assert.equal(result.daycareOpportunityScore, null);
});
test("missing denominators do not produce a zero rate", () => {
  const result = childcareFromACS({ ...snapshot, current: { ...snapshot.current, B23008_002E: 0 } });
  assert.equal(result.parentsInLaborForcePct0to5, null);
  assert.equal(result.laborForceDelta, null);
});
test("ACS comparisons use five-year periods, not year-over-year labels", () => {
  assert.equal(acsPeriods(2024, 2019), "2015–2019 vs 2020–2024");
});
test("IECAM selects the latest complete data year, not the latest partially filled year", () => {
  const rows = Array.from({ length: 77 }, (_, i) => ({ ReportYear: 2024, area_name: `Area ${i}`, amount: i }));
  const future = rows.map(r => ({ ...r, ReportYear: 2025, amount: null }));
  assert.equal(selectIECAMYear([...rows, ...future], ["amount"]).year, 2024);
  assert.throws(() => selectIECAMYear(rows.slice(1), ["amount"]));
  assert.throws(() => selectIECAMYear([...rows.slice(1), rows[1]], ["amount"]));
});
test("community-area workforce is source-derived and unsupported older cohort stays unknown", () => {
  const result = childcareFromIECAM({
    area_name: "Irving Park", pop0_2: 2512, pop3_4: 1591,
    workfam_0_5: 4324, workfam_0_5_2parwork: 2676, workfam_1parwork: 918,
  }, { schema: 1, source: "IECAM", retrievedAt: snapshot.retrievedAt,
    demographicYear: 2024, capacityYear: 2025, demographics: [], capacity: [] });
  assert.equal(result.childrenUnder5, 4103);
  assert.equal(result.parentsInLaborForcePct0to5, 83.1);
  assert.equal(result.parentsInLaborForcePct6to17, null);
  assert.equal(result.laborForceDelta, null);
});
test("renters are split by the kind of building they live in", () => {
  const counts: Record<number, number> = { 3: 80, 4: 10, 13: 100, 14: 6, 15: 4, 16: 20, 17: 25, 18: 15, 19: 10, 20: 10, 21: 9 };
  const raw = Object.fromEntries(Object.entries(counts).map(([i, n]) => [`B25032_${i.padStart(3, "0")}E`, n]));
  assert.deepEqual(rentedHomes(raw).map((r) => Math.round(r.pct)), [10, 45, 25, 19, 10]);
  assert.deepEqual(rentedHomes({}), [], "missing counts are left out, not shown as zero");
});
test("race groups count everyone once and give the Census Diversity Index", () => {
  const counts: Record<number, number> = { 1: 200, 3: 100, 4: 30, 5: 0, 6: 10, 7: 0, 8: 0, 9: 0, 12: 60 };
  const raw = Object.fromEntries(Object.entries(counts).map(([i, n]) => [`B03002_${i.padStart(3, "0")}E`, n]));
  const got = raceGroups(raw);
  assert.equal(got.slice(0, -1).reduce((sum, g) => sum + g.pct, 0), 100);
  assert.deepEqual([got[1].pct, Math.round(got[6].pct * 10) / 10], [30, 63.5]);
  assert.deepEqual(raceGroups({ ...raw, B03002_009E: null }), [], "a missing count is never shown as zero");
});
test("the citywide figures are asked for by place", async () => {
  const originalFetch = globalThis.fetch, originalKey = process.env.CENSUS_API_KEY, asked: string[] = [];
  process.env.CENSUS_API_KEY = "test";
  try {
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      if (url.pathname === "/data.json") return new Response(JSON.stringify({ dataset: [{ c_dataset: ["acs", "acs5"], c_vintage: 2024 }] }));
      asked.push(`${url.searchParams.get("for")} in ${url.searchParams.get("in")}`);
      const fields = url.searchParams.get("get")!.split(",");
      return new Response(JSON.stringify([[...fields, "state", "place"], [...fields.map(() => "100"), "17", "14000"]]));
    }) as typeof fetch;
    assert.equal((await getOfficialACS("city", "1714000")).kind, "city");
    assert.deepEqual(Array.from(new Set(asked)), ["place:14000 in state:17"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey == null) delete process.env.CENSUS_API_KEY; else process.env.CENSUS_API_KEY = originalKey;
  }
});
test("official snapshots survive a failed update without changing their original date or geography", async () => {
  const originalFetch = globalThis.fetch, originalKey = process.env.CENSUS_API_KEY;
  process.env.CENSUS_API_KEY = "test"; // Nothing leaves the test: every request below is answered here.
  try {
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      if (url.pathname === "/data.json") return new Response(JSON.stringify({
        dataset: [{ c_dataset: ["acs", "acs5"], c_vintage: 2024 }],
      }));
      const fields = [...url.searchParams.get("get")!.split(","), "zip code tabulation area"];
      assert.ok(fields.length <= 51, "the Census answers at most 50 fields at a time");
      const values = fields.map(f => f === "NAME" ? "Test ZCTA" : f === "zip code tabulation area" ? "00000" : "100");
      return new Response(JSON.stringify([fields, values]));
    }) as typeof fetch;
    const result = await getOfficialACS("zip", "00000");
    assert.equal(result.dataYear, 2024);
    assert.equal(result.priorYear, 2019);
    const file = path.join(temporary, "server/data/demographics/official/zip-00000.json");
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    saved.retrievedAt = "2000-01-01T00:00:00.000Z";
    fs.writeFileSync(file, JSON.stringify(saved));
    globalThis.fetch = (async () => new Response("<html>Missing key</html>")) as typeof fetch;
    const retained = await getOfficialACS("zip", "00000");
    assert.equal(retained.retrievedAt, saved.retrievedAt);
    assert.equal(retained.dataYear, 2024);
    assert.match(retained.refreshWarning!, /last verified/);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).retrievedAt, saved.retrievedAt);
    await assert.rejects(() => getOfficialACS("zip", "00001"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey == null) delete process.env.CENSUS_API_KEY; else process.env.CENSUS_API_KEY = originalKey;
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
