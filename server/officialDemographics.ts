import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import fs from "node:fs";
import path from "node:path";

export const DEMOGRAPHICS_DIRECTORY = path.join(process.cwd(),
  process.env.NODE_ENV === "production" ? "dist/data/demographics" : "server/data/demographics");
const DIRECTORY = path.join(DEMOGRAPHICS_DIRECTORY, "official");
const DAY = 86_400_000;
const SOURCE = "U.S. Census Bureau, ACS 5-Year Estimates";
export const ACS_VARIABLES = [
  "NAME", "B01003_001E", "B01002_001E", "B19013_001E", "B19301_001E",
  "B17001_002E", "B17001_001E", "B23025_005E", "B23025_003E", "B15003_001E",
  ...Array.from({ length: 9 }, (_, i) => `B15003_${String(i + 17).padStart(3, "0")}E`),
  ...[1, 3, 4, 5, 6, 7, 8, 9, 12].map((i) => `B03002_${String(i).padStart(3, "0")}E`),
  "B25003_001E", "B25003_002E", "B25003_003E", "B25002_001E", "B25002_003E",
  "B25077_001E", "B25064_001E", "B08301_001E", "B08301_010E", "B08301_021E",
  "B09001_003E", "B09001_004E", "B23008_002E", "B23008_004E",
  "B23008_010E", "B23008_013E", "B23008_015E", "B23008_017E",
  "B23008_023E", "B23008_026E",
];
/** Median pay (B20002), and who rents what: B25032, households by owner or renter and by units in the building. Asked for apart, since the Census answers at most 50 fields at a time. */
export const RENTED_HOME_VARIABLES = ["B20002_001E", "B25032_001E", "B25032_003E", "B25032_004E", ...Array.from({ length: 9 }, (_, i) => `B25032_${String(i + 13).padStart(3, "0")}E`)];
export type AcsPlace = "zip" | "tract" | "city";
export const CHICAGO_PLACE = "1714000";
export type RawACS = Record<string, string | number | null>;
export interface OfficialACS {
  schema: 1;
  geoid: string;
  kind: AcsPlace;
  name: string;
  dataYear: number;
  priorYear: number;
  current: RawACS;
  prior: RawACS | null;
  source: string;
  retrievedAt: string;
  refreshWarning?: string;
}
let release: { year: number; checkedAt: number } | null = null;
let releasePending: Promise<number> | null = null;
const pending = new Map<string, Promise<OfficialACS>>();
const failedUntil = new Map<string, number>();
let releaseAttempt = 0;
let releaseWarning: string | undefined;

export function sourceNumber(value: unknown): number | null {
  if (value == null || String(value).trim() === "" || typeof value === "boolean") return null;
  const n = Number(value);
  // Census annotation/suppression sentinels are negative; these inputs cannot be.
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function sumObserved(...values: unknown[]): number | null {
  const numbers = values.map(sourceNumber);
  return numbers.every(n => n != null) ? (numbers as number[]).reduce((a, b) => a + b, 0) : null;
}
function readJSON<T>(name: string): T | null {
  try { return JSON.parse(fs.readFileSync(path.join(DIRECTORY, name), "utf8")); }
  catch { return null; }
}
function saveJSON(name: string, data: unknown) {
  fs.mkdirSync(DIRECTORY, { recursive: true });
  const file = path.join(DIRECTORY, name);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
  fs.renameSync(`${file}.tmp`, file);
}
async function publicJSON(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error("Official demographic source request failed");
  // Never put a requested URL (which may contain a key) into logs or errors.
  const text = await response.text();
  if (!/^\s*[\[{]/.test(text)) throw new Error("Census returned non-JSON; check API key configuration");
  return JSON.parse(text);
}
export async function latestACSYear(): Promise<number> {
  if (!release) release = readJSON("release.json");
  if (release && Date.now() - release.checkedAt < 7 * DAY) return release.year;
  if (releasePending) return releasePending;
  if (release && Date.now() - releaseAttempt < 3_600_000) return release.year;
  releaseAttempt = Date.now();
  releasePending = (async () => {
    try {
      const catalog = await publicJSON("https://api.census.gov/data.json");
      const years = catalog.dataset
        .filter((d: any) => d.c_dataset?.join("/") === "acs/acs5")
        .map((d: any) => Number(d.c_vintage))
        .filter((year: number) => Number.isInteger(year) && year >= 2023 && year <= new Date().getFullYear());
      if (!years.length) throw new Error("No published ACS five-year release found");
      const year = Math.max(...years);
      release = { year, checkedAt: Date.now() };
      releaseWarning = undefined;
      saveJSON("release.json", release);
      return year;
    } catch {
      if (release) {
        releaseWarning = "Latest release check failed; using the last verified Census release.";
        return release.year;
      }
      throw new Error("Unable to verify the latest published ACS release");
    } finally { releasePending = null; }
  })();
  return releasePending;
}
async function fetchFields(kind: AcsPlace, geoid: string, year: number, fields: string[]): Promise<RawACS> {
  if (!process.env.CENSUS_API_KEY) throw new Error("CENSUS_API_KEY is not configured");
  const query = new URLSearchParams({
    get: fields.join(","), key: process.env.CENSUS_API_KEY,
    for: kind === "zip" ? `zip code tabulation area:${geoid}` : kind === "city" ? `place:${geoid.slice(2)}` : `tract:${geoid.slice(5)}`,
  });
  if (kind === "tract") query.set("in", `state:${geoid.slice(0, 2)} county:${geoid.slice(2, 5)}`);
  if (kind === "city") query.set("in", `state:${geoid.slice(0, 2)}`);
  // The pre-2020 ZCTA geography hierarchy requires state qualification.
  if (kind === "zip" && year < 2020 && /^60/.test(geoid)) query.set("in", "state:17");
  const rows = await publicJSON(`https://api.census.gov/data/${year}/acs/acs5?${query}`);
  if (!Array.isArray(rows) || rows.length !== 2 || !Array.isArray(rows[0]) ||
      !fields.every(v => rows[0].includes(v))) throw new Error("Unexpected Census geography or schema");
  const raw: RawACS = {};
  rows[0].forEach((key: string, i: number) => { raw[key] = rows[1][i]; });
  const actualId = kind === "zip" ? raw["zip code tabulation area"] : kind === "city" ? `${raw.state}${raw.place}` : `${raw.state}${raw.county}${raw.tract}`;
  if (actualId !== geoid) throw new Error("Census geography validation failed");
  return raw;
}
async function fetchRow(kind: AcsPlace, geoid: string, year: number): Promise<RawACS> {
  const [raw, rented] = await Promise.all([
    fetchFields(kind, geoid, year, ACS_VARIABLES),
    fetchFields(kind, geoid, year, RENTED_HOME_VARIABLES).catch(() => ({} as RawACS)),
  ]);
  if (sourceNumber(raw.B01003_001E) == null) throw new Error("Census geography validation failed");
  return { ...rented, ...raw };
}
/**
 * Race and ethnicity in groups that add up to everyone once, and the Census Bureau's Diversity Index:
 * the chance that two people picked at random are from different groups.
 * "White alone" (B02001) is not used. It counts Hispanic residents too, and the 2020 change to the race
 * question cut it sharply everywhere, which read as a change in who lives in a place.
 */
export function raceGroups(raw: RawACS): { label: string; pct: number }[] {
  const n = (i: number) => raw[`B03002_${String(i).padStart(3, "0")}E`];
  const everyone = sourceNumber(n(1));
  const parts: [string, number | null][] = [
    ["% White, Not Hispanic", sumObserved(n(3))], ["% Hispanic/Latino, Any Race", sumObserved(n(12))],
    ["% Black/African American", sumObserved(n(4))], ["% Asian", sumObserved(n(6))],
    ["% Two or More Races", sumObserved(n(9))], ["% Another Race", sumObserved(n(5), n(7), n(8))],
  ];
  if (!everyone || parts.some(([, count]) => count == null)) return [];
  const eight = [3, 4, 5, 6, 7, 8, 9, 12].map((i) => sourceNumber(n(i))! / everyone);
  return [...parts.map(([label, count]) => ({ label, pct: (count! / everyone) * 100 })),
    { label: "Diversity Index", pct: (1 - eight.reduce((sum, share) => sum + share * share, 0)) * 100 }];
}
/** Shares of renting households by the kind of building they live in, and how many of the area's houses are rented. */
export function rentedHomes(raw: RawACS): { label: string; pct: number }[] {
  const sum = (...n: number[]) => sumObserved(...n.map((i) => raw[`B25032_${String(i).padStart(3, "0")}E`]));
  const renters = sum(13), houses = sum(14, 15), allHouses = sum(3, 4, 14, 15);
  const parts: [string, number | null][] = [["% of Renters in a House", houses], ["% of Renters in 2 to 4 Units", sum(16, 17)], ["% of Renters in 5 to 19 Units", sum(18, 19)], ["% of Renters in 20 or More Units", sum(20, 21)]];
  if (!renters || !allHouses || parts.some(([, n]) => n == null)) return [];
  return [...parts.map(([label, n]) => ({ label, pct: (n! / renters) * 100 })), { label: "% of Houses That Are Rented", pct: (houses! / allHouses) * 100 }];
}
export async function getOfficialACS(kind: AcsPlace, geoid: string): Promise<OfficialACS> {
  if (!(kind === "zip" ? /^\d{5}$/ : kind === "city" ? /^\d{7}$/ : /^\d{11}$/).test(geoid)) throw new Error("Invalid Census geography");
  const key = `${kind}-${geoid}`;
  if (pending.has(key)) return pending.get(key)!;
  const work = (async () => {
    const saved = readJSON<OfficialACS>(`${key}.json`);
    const validSaved = saved?.schema === 1 && saved.geoid === geoid && saved.kind === kind &&
      saved.source === SOURCE && sourceNumber(saved.current?.B01003_001E) != null;
    if ((failedUntil.get(key) ?? 0) > Date.now()) {
      if (validSaved) return { ...saved, refreshWarning: "Refresh failed; showing the last verified snapshot and its original data period." };
      throw new Error("Official Census refresh recently failed; retry scheduled");
    }
    try {
      const year = await latestACSYear();
      if (validSaved && saved.dataYear === year && ACS_VARIABLES.every((v) => v in saved.current) &&
          Date.now() - Date.parse(saved.retrievedAt) < DAY) {
        return releaseWarning ? { ...saved, refreshWarning: releaseWarning } : saved;
      }
      const [current, prior] = await Promise.all([
        fetchRow(kind, geoid, year),
        fetchRow(kind, geoid, year - 5).catch(() => null),
      ]);
      // Do not erase a verified historical comparison after a temporary prior-year failure.
      const snapshot: OfficialACS = {
        schema: 1, kind, geoid, name: String(current.NAME), current,
        prior: prior ?? (validSaved && saved.dataYear === year ? saved.prior : null),
        dataYear: year, priorYear: year - 5, source: SOURCE, retrievedAt: new Date().toISOString(),
      };
      if (!snapshot.prior) snapshot.refreshWarning = "Earlier comparison period unavailable; no trend inferred.";
      snapshot.refreshWarning ||= releaseWarning;
      saveJSON(`${key}.json`, snapshot);
      failedUntil.delete(key);
      return snapshot;
    } catch (error) {
      failedUntil.set(key, Date.now() + 3_600_000);
      if (validSaved) return { ...saved, refreshWarning: "Refresh failed; showing the last verified snapshot and its original data period." };
      throw error;
    }
  })().finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
export function childcareFromACS(snapshot: OfficialACS) {
  const raw = snapshot.current;
  const younger = sumObserved(raw.B23008_004E, raw.B23008_010E, raw.B23008_013E);
  const older = sumObserved(raw.B23008_017E, raw.B23008_023E, raw.B23008_026E);
  const denominator = sourceNumber(raw.B23008_002E);
  const olderDenominator = sourceNumber(raw.B23008_015E);
  const rate = (n: number | null, d: number | null) =>
    n != null && d != null && d > 0 && n <= d ? Math.round(n / d * 1000) / 10 : null;
  const youngPct = rate(younger, denominator), oldPct = rate(older, olderDenominator);
  const children0to2 = sourceNumber(raw.B09001_003E), children3to4 = sourceNumber(raw.B09001_004E);
  const childrenUnder5 = sumObserved(children0to2, children3to4);
  return {
    zipCode: snapshot.kind === "zip" ? snapshot.geoid : undefined,
    childrenUnder5, children0to2, children3to4,
    pct0to2: rate(children0to2, childrenUnder5), pct3to4: rate(children3to4, childrenUnder5),
    parentsInLaborForce0to5: younger, parentsInLaborForce6to17: older,
    parentsInLaborForcePct0to5: youngPct, parentsInLaborForcePct6to17: oldPct,
    laborForceDelta: youngPct != null && oldPct != null ? Math.round((oldPct - youngPct) * 10) / 10 : null,
    workforceVerified: true, demographicVerified: true, dataYear: snapshot.dataYear,
    retrievedAt: snapshot.retrievedAt, source: snapshot.source, refreshWarning: snapshot.refreshWarning,
    comparisonTotal: null, ranks: {},
    marketInsight: null, daycareOpportunityScore: null, deltaInterpretation: null,
  };
}

export function acsPeriods(year: number, priorYear: number) {
  return `${priorYear - 4}–${priorYear} vs ${year - 4}–${year}`;
}

export function verifiedZIPCohort(year: number) {
  const ids = CHICAGO_ZIPS;
  const rows = ids.map(id => readJSON<OfficialACS>(`zip-${id}.json`));
  if (!ids.length || rows.some(r => !r || r.schema !== 1 || r.dataYear !== year || r.source !== SOURCE)) return [];
  return rows.map(r => childcareFromACS(r!));
}
let cohortPending: Promise<void> | null = null;
let cohortAttempt = 0;
export async function warmOfficialZIPs() {
  if (cohortPending) return cohortPending;
  if (Date.now() - cohortAttempt < DAY) return;
  cohortAttempt = Date.now();
  cohortPending = (async () => {
    const ids = CHICAGO_ZIPS;
    let next = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        await getOfficialACS("zip", id).catch(() => {
          console.warn("[demographics] ZIP cohort refresh incomplete; missing ranks will be withheld");
        });
      }
    }));
  })().finally(() => { cohortPending = null; });
  return cohortPending;
}
