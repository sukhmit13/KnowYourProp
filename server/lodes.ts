import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { fetchAgain } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Jobs and working residents by census tract: the Census Bureau's LODES counts for Illinois, Cook County only.
 * Kinds of work, from the Bureau's own column list: CNS07 retail, CNS16 health care and social assistance,
 * CNS17 arts and entertainment, CNS18 hotels and food service.
 */
export const LODES_SOURCE = "https://lehd.ces.census.gov/data/lodes/LODES8/il";
const FILE = "lodes_tract.json";

export interface TractJobs {
  workersInTract: number; residentsWhoWork: number; highEarners: number;
  retailJobs: number; healthcareJobs: number; artsEntertainmentJobs: number; foodServiceJobs: number;
}
export interface LodesFile extends ListFile { dataYear: number; tracts: Record<string, TractJobs> }

const url = (kind: "wac" | "rac", year: number) => `${LODES_SOURCE}/${kind}/il_${kind}_S000_JT00_${year}.csv.gz`;

/** Place names in quotes can hold commas. */
const splitLine = (line: string) => line.includes('"')
  ? Array.from(line.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g), (m) => m[1] ?? m[2])
  : line.split(",");

/** Rows of one of the Bureau's packed tables, as arrays in the order of `columns`. */
export async function readLodes(address: string, columns: string[], each: (row: string[]) => void): Promise<void> {
  const res = await fetchAgain(address, {}, { ms: 120_000 });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(address).host}`);
  const text = gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8");
  let places: number[] | null = null;
  for (const line of text.split("\n")) {
    if (!line) continue;
    const cells = splitLine(line);
    if (!places) {
      places = columns.map((c) => cells.indexOf(c));
      if (places.some((p) => p < 0)) throw new Error("The Census jobs table changed its columns");
    } else each(places.map((p) => cells[p]));
  }
}

/** The newest year that has both jobs by workplace and workers by home. */
export async function newestYear(now = new Date()): Promise<number> {
  for (let year = now.getUTCFullYear(); year > now.getUTCFullYear() - 8; year--) {
    const [wac, rac] = await Promise.all((["wac", "rac"] as const).map((kind) => fetchAgain(url(kind, year), { method: "HEAD" })));
    if (wac.ok && rac.ok) return year;
    if ([wac, rac].some((r) => !r.ok && r.status !== 404)) throw new Error("The Census jobs folder did not answer");
  }
  throw new Error("No recent Census jobs year found");
}

export function sumTracts(jobs: string[][], homes: string[][]): Record<string, TractJobs> {
  const tracts: Record<string, TractJobs> = {};
  const at = (block: string) => (tracts[block.slice(0, 11)] ??= {
    workersInTract: 0, residentsWhoWork: 0, highEarners: 0, retailJobs: 0, healthcareJobs: 0, artsEntertainmentJobs: 0, foodServiceJobs: 0,
  });
  for (const [block, all, high, retail, health, arts, food] of jobs) {
    const t = at(block);
    t.workersInTract += Number(all); t.highEarners += Number(high); t.retailJobs += Number(retail);
    t.healthcareJobs += Number(health); t.artsEntertainmentJobs += Number(arts); t.foodServiceJobs += Number(food);
  }
  for (const [block, all] of homes) at(block).residentsWhoWork += Number(all);
  return tracts;
}

async function build(): Promise<Record<string, LodesFile>> {
  const dataYear = await newestYear();
  const jobs: string[][] = [], homes: string[][] = [];
  const cook = (to: string[][]) => (row: string[]) => { if (row[0].startsWith("17031")) to.push(row); };
  await Promise.all([
    readLodes(url("wac", dataYear), ["w_geocode", "C000", "CE03", "CNS07", "CNS16", "CNS17", "CNS18"], cook(jobs)),
    readLodes(url("rac", dataYear), ["h_geocode", "C000"], cook(homes)),
  ]);
  const tracts = sumTracts(jobs, homes);
  if (Object.keys(tracts).length < 1200) throw new Error(`Only ${Object.keys(tracts).length} Cook County tracts returned`);
  return { [FILE]: { generatedAt: new Date().toISOString(), dataYear, tracts } };
}
export const LODES: KeptList = { key: "lodes-v1", files: [FILE], days: 30, build };

let kept: LodesFile | null = null;
onListChange(FILE, () => { kept = null; });
export function tractJobs(tract: string): (TractJobs & { dataYear: number }) | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); }
  catch (err: any) { console.error("[lodes]", err?.message); }
  const found = kept?.tracts[tract];
  return found ? { ...found, dataYear: kept!.dataYear } : null;
}
