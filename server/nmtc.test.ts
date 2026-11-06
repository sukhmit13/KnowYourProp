import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { createNmtcChecker } from "./nmtc";
import { findNmtcTract, parseNmtcWorkbook, type NmtcTract } from "./nmtcData";
import { nmtcPresentation } from "../shared/nmtcPresentation";

async function workbook(eligible: unknown = "YES", deep = "YES", severe = "YES") {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("2016-2020");
  sheet.addRow([]);
  sheet.addRow([
    "2020 Census Tract Number FIPS", "OMB Metro/Non-metro",
    "Does Census Tract Qualify For NMTC", "Census Tract Poverty Rate",
    "Does Census Tract Qualify on Poverty", "Census Tract Percent of Benchmarked",
    "Does Census Tract Qualify on Median", "Census Tract Unemployment Rate", "", "", "",
    "Census Tract Unemployment to National", "Population for whom poverty",
    "High Migration Rural County", "Severe Distress", "Deep Distress",
  ]);
  sheet.addRow(["17031220500", "Metro", eligible, 11.6,
    { formula: 'IF(D3>=20,"YES","NO")', result: "NO" }, 1.093, "NO", 3,
    "", "", "", 2.6, 2492, "NO", severe, deep]);
  return Readable.from([Buffer.from(await wb.xlsx.writeBuffer())]);
}

test("reads official qualification and distress flags, cached formulas, and income ratio units", async () => {
  const rows = await parseNmtcWorkbook(await workbook());
  const row = rows.get("17031220500")!;
  assert.equal(row.eligible, true);
  assert.equal(row.distressLevel, "deep_distress");
  assert.equal(row.details.pctMedianFamilyIncome, 109.3);
  assert.equal(row.details.povertyRateQualified, false);
  assert.equal(row.details.ratioQualified, true);
});

test("explicit NO stays negative even with high unemployment; missing official flags are not NO", async () => {
  const rows = await parseNmtcWorkbook(await workbook("NO"));
  assert.equal(rows.get("17031220500")?.eligible, false);
  assert.equal(rows.get("17031220500")?.distressLevel, "not_qualified");
});

test("missing official qualification is rejected rather than treated as ineligible", async () => {
  await assert.rejects(async () => parseNmtcWorkbook(await workbook(null)), /no supported tract data/);
});

test("distress follows official flags, including unemployment-only qualification", async () => {
  const rows = await parseNmtcWorkbook(await workbook("YES", "NO", "YES"));
  assert.equal(rows.get("17031220500")?.distressLevel, "severe_distress");
});

test("confirmed negatives cache, failed or missing-tract checks stay unknown and retry", async () => {
  const tracts = await parseNmtcWorkbook(await workbook("NO", "NO", "NO"));
  let calls = 0;
  const checker = createNmtcChecker(async () => "17031220500", async () => {
    calls++;
    if (calls === 1) throw new Error("source down");
    return { tracts, sourceUrl: "https://www.cdfifund.gov/test.xlsx", loadedAt: Date.now() };
  }, new Map());
  const unknown = await checker(41, -87);
  assert.equal(unknown.status, "unknown");
  assert.equal(nmtcPresentation(unknown).state, 1);
  assert.equal((await checker(41, -87)).status, "not_qualified");
  assert.equal((await checker(41, -87)).status, "not_qualified");
  assert.equal(calls, 2);
  const missing = createNmtcChecker(async () => "17031999999", async () => ({
    tracts, sourceUrl: "test", loadedAt: Date.now(),
  }), new Map());
  assert.equal((await missing(41, -87)).status, "unknown");
});

test("qualified tracts stay relevant without zoning/project filters; absent results need confirmation", async () => {
  const tracts = await parseNmtcWorkbook(await workbook());
  const checker = createNmtcChecker(async () => "17031220500", async () => ({
    tracts, sourceUrl: "test", loadedAt: Date.now(),
  }), new Map());
  assert.equal(nmtcPresentation(await checker(41, -87)).state, 0);
  assert.equal(nmtcPresentation(null).state, 1);
  assert.equal(nmtcPresentation(undefined).state, 1);
});

test("Census HTTP errors, ArcGIS errors, absent features, empty or ambiguous matches are unknown, not negatives", async () => {
  const original = globalThis.fetch;
  try {
    for (const payload of [
      { error: { code: 499 } }, {}, { features: [] },
      { features: [{ attributes: { GEOID: "17031220500" } }, { attributes: { GEOID: "17031220600" } }] },
      { features: [{ attributes: { GEOID: "bad" } }] },
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify(payload), { status: 200 });
      await assert.rejects(() => findNmtcTract(41, -87));
    }
    globalThis.fetch = async () => new Response("", { status: 503 });
    await assert.rejects(() => findNmtcTract(41, -87), /HTTP 503/);
  } finally { globalThis.fetch = original; }
});

test("out-of-range coordinates cannot trigger government lookups", async () => {
  const checker = createNmtcChecker(async () => { throw new Error("should not be called"); },
    async () => ({ tracts: new Map<string, NmtcTract>(), sourceUrl: "", loadedAt: 0 }), new Map());
  for (const [lat, lon] of [[91, 0], [0, 181], [NaN, 0], [0, Infinity]]) {
    assert.equal((await checker(lat, lon)).status, "unknown");
  }
});
