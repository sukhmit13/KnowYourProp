import fs from "node:fs";
import path from "node:path";
import { DEMOGRAPHICS_DIRECTORY, latestACSYear, sourceNumber, sumObserved, type RawACS } from "./officialDemographics";
import type { VerifiedSeniorData } from "../shared/seniorData";

const DIRECTORY = path.join(DEMOGRAPHICS_DIRECTORY, "official");
const DAY = 86_400_000;
const SOURCE = "U.S. Census Bureau, ACS 5-Year Estimates";
export const SENIOR_VARIABLES = ["NAME", "B01001_001E",
  ...[20, 21, 22, 23, 24, 25, 44, 45, 46, 47, 48, 49].map(n => `B01001_${String(n).padStart(3, "0")}E`),
  "B09020_001E", "B09020_015E", "B09020_018E"];
interface Snapshot {
  schema: 1; kind: "zip" | "city"; geoid: string; dataYear: number;
  retrievedAt: string; source: string; raw: RawACS; refreshWarning?: string;
}
const pending = new Map<string, Promise<Snapshot>>();
const failedUntil = new Map<string, number>();
const warnings = new Map<string, string>();
function filename(kind: string, geoid: string) { return path.join(DIRECTORY, `senior-${kind}-${geoid}.json`); }
function saved(kind: "zip" | "city", geoid: string): Snapshot | null {
  try {
    const row = JSON.parse(fs.readFileSync(filename(kind, geoid), "utf8"));
    if (row.schema !== 1 || row.kind !== kind || row.geoid !== geoid || row.source !== SOURCE ||
        !Number.isInteger(row.dataYear) || !SENIOR_VARIABLES.every(v => v in row.raw) ||
        sourceNumber(row.raw.B01001_001E) == null) return null;
    return row;
  } catch { return null; }
}
export function seniorFromACS(raw: RawACS): VerifiedSeniorData {
  const sum = (...fields: number[]) => sumObserved(...fields.map(n => raw[`B01001_${String(n).padStart(3, "0")}E`]));
  const age65to74 = sum(20, 21, 22, 44, 45, 46), age75to84 = sum(23, 24, 47, 48), age85Plus = sum(25, 49);
  const totalPopulation = sourceNumber(raw.B01001_001E);
  const population65Plus = sumObserved(age65to74, age75to84, age85Plus);
  const livingAloneDenominator = sourceNumber(raw.B09020_001E);
  const seniorsLivingAlone = sumObserved(raw.B09020_015E, raw.B09020_018E);
  const percentage = (n: number | null, d: number | null) =>
    n != null && d != null && d > 0 && n <= d ? Math.round(n / d * 1000) / 10 : null;
  const pctSeniorsLivingAlone = percentage(seniorsLivingAlone, livingAloneDenominator);
  if (population65Plus != null && totalPopulation != null && population65Plus > totalPopulation ||
      seniorsLivingAlone != null && livingAloneDenominator != null && seniorsLivingAlone > livingAloneDenominator) {
    throw new Error("Census senior counts violate their source universe");
  }
  return {
    totalPopulation, population65Plus, age65to74, age75to84, age85Plus, seniorsLivingAlone, livingAloneDenominator,
    pct65Plus: percentage(population65Plus, totalPopulation), pctSeniorsLivingAlone,
    seniorDemandLevel: pctSeniorsLivingAlone == null ? null : pctSeniorsLivingAlone >= 38 ? "high" : pctSeniorsLivingAlone >= 28 ? "moderate" : "low",
    comparedToCityAvg: null, citywideRank: null, rankDescription: null,
  };
}
async function snapshot(kind: "zip" | "city", geoid: string): Promise<Snapshot> {
  if (!(kind === "zip" ? /^\d{5}$/.test(geoid) : geoid === "1714000")) throw new Error("Invalid senior Census geography");
  const key = `${kind}-${geoid}`;
  if (pending.has(key)) return pending.get(key)!;
  const previous = saved(kind, geoid);
  if ((failedUntil.get(key) || 0) > Date.now()) {
    if (previous) return { ...previous, refreshWarning: warnings.get(key) };
    throw new Error("Census senior refresh recently failed; retry scheduled");
  }
  const work = (async () => {
    try {
      const dataYear = await latestACSYear();
      if (previous && dataYear < previous.dataYear) throw new Error("Census release would roll back verified senior data");
      if (previous?.dataYear === dataYear && Date.now() - Date.parse(previous.retrievedAt) < DAY) return previous;
      if (!process.env.CENSUS_API_KEY) throw new Error("Census key not configured");
      const query = new URLSearchParams({
        get: SENIOR_VARIABLES.join(","), key: process.env.CENSUS_API_KEY,
        for: kind === "zip" ? `zip code tabulation area:${geoid}` : "place:14000",
      });
      if (kind === "city") query.set("in", "state:17");
      const response = await fetch(`https://api.census.gov/data/${dataYear}/acs/acs5?${query}`, { signal: AbortSignal.timeout(25_000) });
      if (!response.ok) throw new Error("Census senior request failed");
      const text = await response.text();
      if (!/^\s*\[/.test(text)) throw new Error("Census senior response was not JSON");
      const table = JSON.parse(text);
      if (!Array.isArray(table) || table.length !== 2 || !Array.isArray(table[0]) ||
          !SENIOR_VARIABLES.every(v => table[0].includes(v))) throw new Error("Census senior schema changed");
      const raw: RawACS = Object.fromEntries(table[0].map((v: string, i: number) => [v, table[1][i]]));
      const actualId = kind === "zip" ? raw["zip code tabulation area"] : `${raw.state}${raw.place}`;
      if (actualId !== geoid || sourceNumber(raw.B01001_001E) == null) throw new Error("Census senior geography mismatch");
      seniorFromACS(raw);
      const next: Snapshot = { schema: 1, kind, geoid, dataYear, raw, source: SOURCE, retrievedAt: new Date().toISOString() };
      fs.mkdirSync(DIRECTORY, { recursive: true });
      fs.writeFileSync(`${filename(kind, geoid)}.tmp`, JSON.stringify(next));
      fs.renameSync(`${filename(kind, geoid)}.tmp`, filename(kind, geoid));
      failedUntil.delete(key); warnings.delete(key);
      return next;
    } catch {
      const warning = "Senior Census refresh failed; showing the last verified snapshot and its original ACS period.";
      failedUntil.set(key, Date.now() + 3_600_000); warnings.set(key, warning);
      if (previous) return { ...previous, refreshWarning: warning };
      throw new Error("Verified senior Census data unavailable; no generated estimates substituted");
    } finally { pending.delete(key); }
  })();
  pending.set(key, work);
  return work;
}
function cohortZIPs(): string[] {
  // Identifiers only; never read any generated senior counts.
  try {
    return Array.from(new Set<string>(JSON.parse(fs.readFileSync(
      path.join(DEMOGRAPHICS_DIRECTORY, "childcare_enhanced_zip.json"), "utf8"))
      .map((r: any) => String(r.zipCode)).filter((id: string) => /^\d{5}$/.test(id))));
  } catch { return []; }
}
export function rankSeniorZIP(zip: string, year: number, rate: number | null) {
  const ids = cohortZIPs(), rows = ids.map(id => saved("zip", id));
  if (rate == null || !ids.includes(zip) || !ids.length ||
      rows.some(row => !row || row.dataYear !== year)) return { citywideRank: null, rankDescription: null };
  const rates = rows.map(row => seniorFromACS(row!.raw).pctSeniorsLivingAlone);
  if (rates.some(value => value == null)) return { citywideRank: null, rankDescription: null };
  const citywideRank = 1 + rates.filter(value => value! > rate).length;
  return { citywideRank, rankDescription: `Living-alone share (#${citywideRank} of ${ids.length} ZIP codes)` };
}
export async function getSeniorZIP(zip: string): Promise<VerifiedSeniorData> {
  const row = await snapshot("zip", zip);
  const data = seniorFromACS(row.raw);
  const city = await snapshot("city", "1714000").catch(() => null);
  const cityRate = city?.dataYear === row.dataYear ? seniorFromACS(city.raw).pctSeniorsLivingAlone : null;
  const delta = data.pctSeniorsLivingAlone != null && cityRate != null
    ? Math.round((data.pctSeniorsLivingAlone - cityRate) * 10) / 10 : null;
  return {
    ...data, zipCode: zip, ...rankSeniorZIP(zip, row.dataYear, data.pctSeniorsLivingAlone),
    comparedToCityAvg: delta == null ? null : `${Math.abs(delta)} percentage points ${delta >= 0 ? "above" : "below"} Chicago's living-alone share`,
    dataYear: row.dataYear, source: row.source,
    sourceUrl: `https://api.census.gov/data/${row.dataYear}/acs/acs5/groups/B09020.html`,
    retrievedAt: row.retrievedAt, verified: true, refreshWarning: row.refreshWarning,
  };
}
let cohortPending: Promise<void> | null = null;
let cohortAttempt = 0;
export async function refreshSeniorZIPs() {
  if (cohortPending) return cohortPending;
  if (Date.now() - cohortAttempt < DAY) return;
  cohortAttempt = Date.now();
  cohortPending = (async () => {
    const ids = cohortZIPs();
    let next = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (next < ids.length) {
        const zip = ids[next++];
        await snapshot("zip", zip).catch(() => console.warn("[seniors-refresh] ZIP refresh failed; unavailable ranks withheld"));
      }
    }));
    await snapshot("city", "1714000").catch(() => console.warn("[seniors-refresh] Chicago comparison unavailable"));
  })().finally(() => { cohortPending = null; });
  return cohortPending;
}
