import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { fetchAgain } from "./bigDownloads";
import { INDUSTRIES, type TractJobs } from "@shared/tractJobs";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Jobs and working residents by census tract: the Census Bureau's LODES counts for Illinois, Cook County only.
 * The kinds of work and their order are the Bureau's own column list; see INDUSTRIES.
 */
export const LODES_SOURCE = "https://lehd.ces.census.gov/data/lodes/LODES8/il";
const FILE = "lodes_tract.json";

/** The first year kept: the last count before the pandemic. */
const FIRST_YEAR = 2019;
/** For each year and tract: jobs, working residents, jobs paying over $3,333 a month, then each of INDUSTRIES. */
export type YearCounts = Record<string, number[]>;
export interface LodesFile extends ListFile { dataYear: number; years: Record<string, YearCounts> }
const INDUSTRY_COLUMNS = INDUSTRIES.map((_, i) => `CNS${String(i + 1).padStart(2, "0")}`);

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

/** `jobs` rows are block, all jobs, jobs over $3,333, then each industry; `homes` rows are block and working residents. */
export function sumTracts(jobs: string[][], homes: string[][]): YearCounts {
  const tracts: YearCounts = {};
  const at = (block: string) => (tracts[block.slice(0, 11)] ??= Array(3 + INDUSTRIES.length).fill(0));
  for (const [block, all, high, ...industries] of jobs) {
    const t = at(block);
    t[0] += Number(all); t[2] += Number(high);
    industries.forEach((n, i) => { t[3 + i] += Number(n); });
  }
  for (const [block, all] of homes) at(block)[1] += Number(all);
  return tracts;
}

async function readYear(year: number): Promise<YearCounts> {
  const jobs: string[][] = [], homes: string[][] = [];
  const cook = (to: string[][]) => (row: string[]) => { if (row[0].startsWith("17031")) to.push(row); };
  await Promise.all([
    readLodes(url("wac", year), ["w_geocode", "C000", "CE03", ...INDUSTRY_COLUMNS], cook(jobs)),
    readLodes(url("rac", year), ["h_geocode", "C000"], cook(homes)),
  ]);
  const tracts = sumTracts(jobs, homes);
  if (Object.keys(tracts).length < 1200) throw new Error(`Only ${Object.keys(tracts).length} Cook County tracts returned for ${year}`);
  // The twenty industries are every job, so a gap would mean the columns had moved.
  if (Object.values(tracts).some(([all, , , ...kinds]) => kinds.reduce((a, n) => a + n, 0) !== all)) throw new Error(`The ${year} industries do not add up to all jobs`);
  return tracts;
}

/** Every year is read again each time, because the Bureau restates past years when it adds a new one. */
async function build(): Promise<Record<string, LodesFile>> {
  const dataYear = await newestYear();
  const list = Array.from({ length: dataYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const read = await Promise.all(list.map(readYear));
  return { [FILE]: { generatedAt: new Date().toISOString(), dataYear, years: Object.fromEntries(list.map((year, i) => [year, read[i]])) } };
}
export const LODES: KeptList = { key: "lodes-v2", files: [FILE], days: 30, build };

/** A tract missing from a year's tables had no jobs and no working residents counted in it. */
export function tractFrom(file: Pick<LodesFile, "dataYear" | "years">, tract: string): TractJobs | null {
  const latest = file.years[file.dataYear][tract];
  if (!latest) return null;
  const industry = (label: (typeof INDUSTRIES)[number]) => latest[3 + INDUSTRIES.indexOf(label)];
  return {
    workersInTract: latest[0], residentsWhoWork: latest[1], highEarners: latest[2],
    retailJobs: industry("Retail trade"), healthcareJobs: industry("Healthcare & social assistance"),
    artsEntertainmentJobs: industry("Arts, entertainment & recreation"), foodServiceJobs: industry("Hotels & food service"),
    dataYear: file.dataYear,
    years: Object.keys(file.years).sort().map((year) => {
      const [all, homes, , ...industries] = file.years[year][tract] ?? Array(3 + INDUSTRIES.length).fill(0);
      return { year: Number(year), workersInTract: all, residentsWhoWork: homes, industries };
    }),
  };
}

let kept: LodesFile | null = null;
onListChange(FILE, () => { kept = null; });
export function tractJobs(tract: string): TractJobs | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); }
  catch (err: any) { console.error("[lodes]", err?.message); }
  return kept ? tractFrom(kept, tract) : null;
}
