import fs from "node:fs";
import path from "node:path";
import { DEMOGRAPHICS_DIRECTORY, sourceNumber, sumObserved } from "./officialDemographics";
import { readCmapCommunities } from "./cmapCommunities";
import type { VerifiedSeniorData } from "../shared/seniorData";

const FILE = path.join(DEMOGRAPHICS_DIRECTORY, "official/senior-communities.json");
const WEEK = 7 * 86_400_000;
const FIELDS = ["GEOID", "GEOG", "TOT_POP", "A65_74", "A75_84", "OV85"];
interface Snapshot {
  schema: 1; dataYear: number; releaseYear: number; retrievedAt: string;
  sourceUrl: string; rows: VerifiedSeniorData[]; refreshWarning?: string;
}
let current: Snapshot | null = null;
let pending: Promise<Snapshot> | null = null;
let attempt = 0;
const normalize = (name: string) => name.normalize("NFKC").trim().toUpperCase().replace(/[’‘']/g, "");
export function communitySeniorRow(row: Record<string, unknown>, metadata: {
  dataYear: number; retrievedAt: string; sourceUrl: string;
}): VerifiedSeniorData {
  const totalPopulation = sourceNumber(row.TOT_POP);
  const age65to74 = sourceNumber(row.A65_74), age75to84 = sourceNumber(row.A75_84), age85Plus = sourceNumber(row.OV85);
  const population65Plus = sumObserved(age65to74, age75to84, age85Plus);
  if (!totalPopulation || population65Plus == null || population65Plus > totalPopulation ||
      !Number.isInteger(Number(row.GEOID)) || typeof row.GEOG !== "string") {
    throw new Error("CMAP senior row failed validation");
  }
  return {
    communityArea: row.GEOG, communityNumber: Number(row.GEOID), totalPopulation, age65to74, age75to84, age85Plus,
    population65Plus, pct65Plus: Math.round(population65Plus / totalPopulation * 1000) / 10,
    seniorsLivingAlone: null, pctSeniorsLivingAlone: null, livingAloneDenominator: null,
    seniorDemandLevel: null, comparedToCityAvg: null, citywideRank: null, rankDescription: null,
    ...metadata, source: "CMAP Community Data Snapshots — Census ACS 5-Year Estimates", verified: true,
    unavailableReason: "The verified CMAP community-area export does not include age-65+ living-alone counts; no ZIP or generated values are substituted.",
  };
}
export function validateCommunitySeniorRows(rows: VerifiedSeniorData[]) {
  if (rows.length !== 77 || new Set(rows.map(r => r.communityNumber)).size !== 77 ||
      new Set(rows.map(r => normalize(r.communityArea!))).size !== 77 ||
      rows.some(r => !r.verified || r.communityNumber! < 1 || r.communityNumber! > 77 ||
        r.totalPopulation == null || r.population65Plus == null)) {
    throw new Error("CMAP senior export is not a complete verified 77-community table");
  }
}
function read(): Snapshot | null {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (saved.schema !== 1 || !Number.isInteger(saved.dataYear)) return null;
    validateCommunitySeniorRows(saved.rows);
    return saved;
  } catch { return null; }
}
/** Cache-only: report/PDF evidence extraction must never launch live source calls. */
export function cachedSeniorCommunity(name: string | null | undefined): VerifiedSeniorData | null {
  if (!name) return null;
  current ||= read();
  const row = current?.rows.find(r => normalize(r.communityArea!) === normalize(name));
  return row ? { ...row, refreshWarning: current?.refreshWarning } : null;
}
export async function refreshSeniorCommunities(force = false): Promise<Snapshot> {
  current ||= read();
  if (!force && current && Date.now() - Date.parse(current.retrievedAt) < WEEK) return current;
  if (pending) return pending;
  if (!force && Date.now() - attempt < 3_600_000) {
    if (current) return current;
    throw new Error("CMAP senior refresh recently failed; retry scheduled");
  }
  attempt = Date.now();
  pending = (async () => {
    try {
      const { rows: raw, dataYear, releaseYear, sourceUrl } = await readCmapCommunities(FIELDS, FIELDS.slice(2), "B01001");
      if (current && dataYear < current.dataYear) throw new Error("CMAP would roll back a verified period");
      const retrievedAt = new Date().toISOString();
      const rows = raw.map((row) => communitySeniorRow(row, { dataYear, retrievedAt, sourceUrl }));
      validateCommunitySeniorRows(rows);
      const snapshot: Snapshot = { schema: 1, releaseYear, dataYear, retrievedAt, sourceUrl, rows };
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(snapshot));
      fs.renameSync(`${FILE}.tmp`, FILE);
      current = snapshot;
      return snapshot;
    } catch {
      if (current) return current = { ...current, refreshWarning: "Community senior refresh failed; showing the last verified snapshot and its original ACS period." };
      throw new Error("Verified CMAP senior export unavailable; no generated estimates substituted");
    } finally { pending = null; }
  })();
  return pending;
}
export async function getSeniorCommunity(name: string) {
  await refreshSeniorCommunities();
  return cachedSeniorCommunity(name);
}
