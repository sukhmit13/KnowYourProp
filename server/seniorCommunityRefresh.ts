import fs from "node:fs";
import path from "node:path";
import { DEMOGRAPHICS_DIRECTORY, sourceNumber, sumObserved } from "./officialDemographics";
import type { VerifiedSeniorData } from "../shared/seniorData";

const FILE = path.join(DEMOGRAPHICS_DIRECTORY, "official/senior-communities.json");
const OWNER = "gispublisher_CMAPGIS";
const ORG = "LcMXE3TFhi1BSaCY";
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
async function json(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("CMAP source request failed");
  const data = await response.json();
  if (data.error) throw new Error("CMAP source returned an error");
  return data;
}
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
      const query = new URLSearchParams({ f: "json", q: `owner:${OWNER} AND type:"Feature Service" AND title:"Community Data Snapshots"`, num: "100" });
      const catalog = await json(`https://www.arcgis.com/sharing/rest/search?${query}`);
      const releases = (catalog.results || []).filter((r: any) =>
        r.owner === OWNER && r.orgId === ORG && /^Community Data Snapshots \(\d{4}\)$/.test(r.title))
        .sort((a: any, b: any) => Number(b.title.match(/\d{4}/)[0]) - Number(a.title.match(/\d{4}/)[0]));
      const item = releases[0];
      if (!item || !item.url?.startsWith(`https://services5.arcgis.com/${ORG}/arcgis/rest/services/`)) {
        throw new Error("No verified CMAP community release found");
      }
      const releaseYear = Number(item.title.match(/\d{4}/)[0]);
      if (releaseYear > new Date().getFullYear()) throw new Error("CMAP release is future-dated");
      const service = await json(`${item.url}?f=json`);
      const table = service.tables?.find((t: any) => t.name === `CCA_${releaseYear}`);
      if (!table) throw new Error("CMAP community table missing");
      const sourceUrl = `${item.url}/${table.id}`;
      const metadata = await json(`${sourceUrl}?f=json`);
      if (!FIELDS.every(field => metadata.fields?.some((f: any) => f.name === field))) throw new Error("CMAP senior schema changed");
      // Verify the ACS period from the publisher's field crosswalk, never infer it from release year.
      const crosswalk = await json(`https://services5.arcgis.com/${ORG}/arcgis/rest/services/CDS_Field_Descriptions_Crosswalk/FeatureServer/0/query?` +
        new URLSearchParams({ f: "json", where: `table_name='CCA_${releaseYear}'`, outFields: "field_name,data_source", returnGeometry: "false" }));
      if (crosswalk.exceededTransferLimit) throw new Error("CMAP crosswalk incomplete");
      const periods = FIELDS.slice(2).map(field => {
        const row = crosswalk.features?.find((f: any) => f.attributes.field_name === field);
        const match = row?.attributes.data_source?.match(/(\d{4})[–-](\d{4}) American Community Survey: Table B01001/);
        if (!match || Number(match[2]) - Number(match[1]) !== 4) throw new Error("CMAP ACS period could not be verified");
        return Number(match[2]);
      });
      if (new Set(periods).size !== 1) throw new Error("CMAP mixed ACS periods");
      const dataYear = periods[0];
      if (current && dataYear < current.dataYear) throw new Error("CMAP would roll back a verified period");
      const data = await json(`${sourceUrl}/query?` + new URLSearchParams({
        f: "json", where: "1=1", outFields: FIELDS.join(","), returnGeometry: "false", resultRecordCount: "100",
      }));
      if (data.exceededTransferLimit) throw new Error("CMAP export truncated");
      const retrievedAt = new Date().toISOString();
      const rows = (data.features || []).map((f: any) => communitySeniorRow(f.attributes, { dataYear, retrievedAt, sourceUrl }));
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
