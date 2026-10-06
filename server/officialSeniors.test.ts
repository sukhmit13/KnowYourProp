import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { SENIOR_VARIABLES, seniorFromACS } from "./officialSeniors";
import { communitySeniorRow, validateCommunitySeniorRows } from "./seniorCommunityRefresh";
import type { RawACS } from "./officialDemographics";

const raw: RawACS = Object.fromEntries(SENIOR_VARIABLES.map(field => [field, field === "NAME" ? "Test ZCTA" : "10"]));
raw.B01001_001E = "1000";
raw.B09020_001E = "120";
raw.B09020_015E = "20";
raw.B09020_018E = "25";
test("uses each of the twelve Census sex/age cells exactly once", () => {
  const row = seniorFromACS(raw);
  assert.equal(row.age65to74, 60);
  assert.equal(row.age75to84, 40);
  assert.equal(row.age85Plus, 20);
  assert.equal(row.population65Plus, 120);
  assert.equal(row.pct65Plus, 12);
  assert.equal(SENIOR_VARIABLES.length, new Set(SENIOR_VARIABLES).size);
  assert.ok(SENIOR_VARIABLES.length < 50);
});
test("living-alone share uses the B09020 universe, not households or total population", () => {
  const row = seniorFromACS(raw);
  assert.equal(row.seniorsLivingAlone, 45);
  assert.equal(row.pctSeniorsLivingAlone, 37.5);
  assert.equal(row.livingAloneDenominator, 120);
  assert.equal(row.seniorDemandLevel, "moderate");
});
test("suppressed age cells stay unknown instead of creating partial totals", () => {
  const row = seniorFromACS({ ...raw, B01001_020E: "-666666666" });
  assert.equal(row.age65to74, null);
  assert.equal(row.population65Plus, null);
  assert.equal(row.pct65Plus, null);
  assert.equal(row.age85Plus, 20);
});
test("suppressed living-alone cells withhold the share and classification", () => {
  const row = seniorFromACS({ ...raw, B09020_015E: null });
  assert.equal(row.seniorsLivingAlone, null);
  assert.equal(row.pctSeniorsLivingAlone, null);
  assert.equal(row.seniorDemandLevel, null);
});
test("zero seniors is zero, but its percentage is undefined", () => {
  const zero = Object.fromEntries(SENIOR_VARIABLES.map(field => [field, field === "NAME" ? "Empty ZCTA" : "0"]));
  const row = seniorFromACS(zero);
  assert.equal(row.population65Plus, 0);
  assert.equal(row.seniorsLivingAlone, 0);
  assert.equal(row.pctSeniorsLivingAlone, null);
  assert.equal(row.seniorDemandLevel, null);
});
test("impossible source numerators fail explicitly", () => {
  assert.throws(() => seniorFromACS({ ...raw, B09020_015E: "130" }), /universe/);
  assert.throws(() => seniorFromACS({ ...raw, B01001_001E: "100" }), /universe/);
});
const metadata = { dataYear: 2024, retrievedAt: "2026-10-06T00:00:00Z", sourceUrl: "https://cmap.illinois.gov" };
const area = { GEOID: "16", GEOG: "Irving Park", TOT_POP: 53332, A65_74: 3619, A75_84: 1868, OV85: 832 };
test("CMAP uses published age counts without inventing living-alone data or ranks", () => {
  const row = communitySeniorRow(area, metadata);
  assert.equal(row.population65Plus, 6319);
  assert.equal(row.pct65Plus, 11.8);
  assert.equal(row.seniorsLivingAlone, null);
  assert.equal(row.pctSeniorsLivingAlone, null);
  assert.equal(row.citywideRank, null);
  assert.equal(row.rankDescription, null);
  assert.equal(row.seniorDemandLevel, null);
  assert.equal(row.verified, true);
});
test("CMAP incomplete, duplicate, suppressed and impossible exports fail validation", () => {
  const rows = Array.from({ length: 77 }, (_, i) => communitySeniorRow({ ...area, GEOID: String(i + 1), GEOG: `Area ${i + 1}` }, metadata));
  validateCommunitySeniorRows(rows);
  assert.throws(() => validateCommunitySeniorRows(rows.slice(1)), /77-community/);
  assert.throws(() => validateCommunitySeniorRows([...rows.slice(1), rows[1]]), /77-community/);
  assert.throws(() => communitySeniorRow({ ...area, A75_84: null }, metadata), /validation/);
  assert.throws(() => communitySeniorRow({ ...area, TOT_POP: 1 }, metadata), /validation/);
});

test("failed live refreshes retain verified files, dates and counts without falling back to generated data", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "verified-seniors-"));
  const directory = path.join(temporary, "server/data/demographics/official");
  fs.mkdirSync(directory, { recursive: true });
  const rows = Array.from({ length: 77 }, (_, i) => communitySeniorRow({
    ...area, GEOID: String(i + 1), GEOG: `Area ${i + 1}`,
  }, metadata));
  const community = { schema: 1, dataYear: 2024, releaseYear: 2026, retrievedAt: "2000-01-01T00:00:00Z", rows };
  const zip = {
    schema: 1, kind: "zip", geoid: "60618", dataYear: 2024, retrievedAt: "2000-01-01T00:00:00Z",
    source: "U.S. Census Bureau, ACS 5-Year Estimates", raw: { ...raw, "zip code tabulation area": "60618" },
  };
  fs.writeFileSync(path.join(directory, "release.json"), JSON.stringify({ year: 2024, checkedAt: Date.now() }));
  fs.writeFileSync(path.join(directory, "senior-communities.json"), JSON.stringify(community));
  fs.writeFileSync(path.join(directory, "senior-zip-60618.json"), JSON.stringify(zip));
  const before = fs.readFileSync(path.join(directory, "senior-communities.json"), "utf8");
  const zipBefore = fs.readFileSync(path.join(directory, "senior-zip-60618.json"), "utf8");
  try {
    const script = `
      import assert from "node:assert/strict";
      globalThis.fetch = async () => { throw new Error("Source offline"); };
      const { refreshSeniorCommunities, cachedSeniorCommunity } = await import(${JSON.stringify(new URL("./seniorCommunityRefresh.ts", import.meta.url).href)});
      const { getSeniorZIP } = await import(${JSON.stringify(new URL("./officialSeniors.ts", import.meta.url).href)});
      await refreshSeniorCommunities(true);
      const area = cachedSeniorCommunity("area 16");
      assert.equal(area.population65Plus, 6319);
      assert.equal(area.seniorsLivingAlone, null);
      assert.equal(area.dataYear, 2024);
      assert.match(area.refreshWarning, /last verified snapshot/);
      const zip = await getSeniorZIP("60618");
      assert.equal(zip.population65Plus, 120);
      assert.equal(zip.seniorsLivingAlone, 45);
      assert.equal(zip.retrievedAt, "2000-01-01T00:00:00Z");
      assert.match(zip.refreshWarning, /last verified snapshot/);
      assert.equal(zip.citywideRank, null);
    `;
    execFileSync(process.execPath, ["--import", createRequire(import.meta.url).resolve("tsx"), "--input-type=module", "-e", script],
      { cwd: temporary, timeout: 20_000, stdio: "pipe" });
    assert.equal(fs.readFileSync(path.join(directory, "senior-communities.json"), "utf8"), before);
    assert.equal(fs.readFileSync(path.join(directory, "senior-zip-60618.json"), "utf8"), zipBefore);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
