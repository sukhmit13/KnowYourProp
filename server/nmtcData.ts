import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { load } from "cheerio";
import type { NmtcDistressDetails, NmtcDistressLevel } from "@shared/schema";

export const NMTC_REPORTS_URL = "https://www.cdfifund.gov/documents/geographic-reports";
export const NMTC_VIEWER_URL = "https://www.cdfifund.gov/cims";
export const NMTC_TRACTS_URL = "https://tigerweb.geo.census.gov/arcgis/rest/services/Census2020/tigerWMS_Census2020/MapServer/6/query";

export interface NmtcTract {
  eligible: boolean;
  distressLevel: NmtcDistressLevel;
  distressLabel: string;
  details: NmtcDistressDetails;
}
interface Dataset {
  tracts: Map<string, NmtcTract>;
  sourceUrl: string;
  loadedAt: number;
}
let dataset: Dataset | undefined;
let loading: Promise<Dataset> | undefined;
const DATASET_TTL = 24 * 60 * 60 * 1000;

function scalar(value: unknown): unknown {
  if (value && typeof value === "object" && "result" in value) return value.result;
  return value;
}
function number(value: unknown): number | null {
  const v = scalar(value);
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}
function yesNo(value: unknown): boolean | null {
  const v = String(scalar(value) ?? "").trim().toUpperCase();
  return v === "YES" ? true : v === "NO" ? false : null;
}

// Read cached formula results, never recalculate program eligibility from newer ACS data.
export async function parseNmtcWorkbook(input: Readable): Promise<Map<string, NmtcTract>> {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(input, {
    worksheets: "emit", sharedStrings: "cache", hyperlinks: "ignore", styles: "ignore",
  });
  const tracts = new Map<string, NmtcTract>();
  let foundSheet = false;
  for await (const sheet of reader) {
    // ExcelJS supplies worksheet names at runtime but omits them from its reader typings.
    if ((sheet as typeof sheet & { name?: string }).name !== "2016-2020") continue;
    foundSheet = true;
    let headersValid = false;
    for await (const row of sheet) {
      if (row.number === 2) {
        const required = [
          [1, "2020 Census Tract Number FIPS"], [2, "OMB Metro/Non-metro"],
          [3, "Does Census Tract Qualify For NMTC"], [4, "Census Tract Poverty Rate"],
          [5, "Does Census Tract Qualify on Poverty"], [6, "Census Tract Percent of Benchmarked"],
          [7, "Does Census Tract Qualify on Median"], [8, "Census Tract Unemployment Rate"],
          [12, "Census Tract Unemployment to National"], [13, "Population for whom poverty"],
          [14, "High Migration Rural County"], [15, "Severe Distress"], [16, "Deep Distress"],
        ] as const;
        headersValid = required.every(([col, prefix]) => row.getCell(col).text.startsWith(prefix));
        if (!headersValid) throw new Error("NMTC workbook columns changed");
      }
      if (row.number <= 2 || !headersValid) continue;
      const fips = row.getCell(1).text.trim();
      if (!/^\d{11}$/.test(fips)) continue;
      const eligible = yesNo(row.getCell(3).value);
      const severe = yesNo(row.getCell(15).value);
      const deep = yesNo(row.getCell(16).value);
      const highMigration = yesNo(row.getCell(14).value);
      // Missing official flags must not turn into a negative determination.
      if (eligible === null || severe === null || deep === null || highMigration === null) continue;
      if (tracts.has(fips)) throw new Error("Duplicate tract in NMTC workbook");
      const incomeRatio = number(row.getCell(6).value);
      const unemploymentRatio = number(row.getCell(12).value);
      const level: NmtcDistressLevel = !eligible ? "not_qualified" : deep ? "deep_distress"
        : severe ? "severe_distress" : highMigration ? "high_migration" : "eligible";
      const labels = {
        not_qualified: "Not in Qualified Census Tract", deep_distress: "Deep Distress",
        severe_distress: "Severe Distress", high_migration: "High Migration Rural County",
        eligible: "Qualified Tract", unknown: "Unknown",
      };
      tracts.set(fips, {
        eligible, distressLevel: level, distressLabel: labels[level],
        details: {
          povertyRate: number(row.getCell(4).value),
          pctMedianFamilyIncome: incomeRatio === null ? null : Math.round(incomeRatio * 1000) / 10,
          unemploymentRate: number(row.getCell(8).value),
          unemploymentRateRatio: unemploymentRatio,
          povertyPopulation: number(row.getCell(13).value),
          metroDesignation: row.getCell(2).text.trim() || null,
          highMigration, censusTractFips: fips,
          povertyRateQualified: yesNo(row.getCell(5).value) === true,
          medianIncomeQualified: yesNo(row.getCell(7).value) === true,
          ratioQualified: unemploymentRatio !== null && unemploymentRatio >= 1.5,
        },
      });
    }
  }
  if (!foundSheet || !tracts.size) throw new Error("NMTC workbook has no supported tract data");
  return tracts;
}

export async function getNmtcDataset(): Promise<Dataset> {
  if (dataset && Date.now() - dataset.loadedAt < DATASET_TTL) return dataset;
  if (loading) return loading;
  loading = (async () => {
    const page = await fetch(NMTC_REPORTS_URL, { signal: AbortSignal.timeout(20_000) });
    if (!page.ok) throw new Error(`CDFI geographic reports HTTP ${page.status}`);
    const $ = load(await page.text());
    const link = $("a").toArray().find(a =>
      /New Markets Tax Credit 2016.2020.*Low.Income Communities and Distress/i.test($(a).text()));
    const href = link && $(link).attr("href");
    if (!href) throw new Error("Official NMTC qualification download not found");
    const url = new URL(href, NMTC_REPORTS_URL);
    if (url.origin !== "https://www.cdfifund.gov" || !/\.xlsx$/i.test(url.href)) {
      throw new Error("Unsupported NMTC qualification download");
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`CDFI NMTC workbook HTTP ${response.status}`);
    if (!response.body) throw new Error("CDFI NMTC workbook body missing");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 25 * 1024 * 1024) {
        throw new Error("CDFI NMTC workbook exceeds size limit");
      }
      chunks.push(chunk);
    }
    const tracts = await parseNmtcWorkbook(Readable.from([Buffer.concat(chunks)]));
    if (tracts.size < 80_000) throw new Error("CDFI NMTC workbook coverage is unexpectedly incomplete");
    dataset = { tracts, sourceUrl: url.href, loadedAt: Date.now() };
    return dataset;
  })().finally(() => { loading = undefined; });
  return loading;
}

export async function findNmtcTract(lat: number, lon: number): Promise<string> {
  const params = new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint",
    spatialRel: "esriSpatialRelIntersects", inSR: "4326", outFields: "GEOID",
    returnGeometry: "false", f: "json",
  });
  const response = await fetch(`${NMTC_TRACTS_URL}?${params}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Census tract lookup HTTP ${response.status}`);
  const data = await response.json();
  if (data.error || !Array.isArray(data.features) || data.features.length !== 1 || data.exceededTransferLimit) {
    throw new Error("Census tract lookup failed or returned ambiguous geography");
  }
  const fips = data.features[0]?.attributes?.GEOID;
  if (typeof fips !== "string" || !/^\d{11}$/.test(fips)) throw new Error("Invalid Census 2020 tract");
  return fips;
}
