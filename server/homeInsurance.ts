import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { fetchAgain } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import type { HomeInsurance } from "../shared/homeInsurance";

/**
 * What home insurance costs, for a starting figure in the home calculator.
 *
 *  - Houses and two to four units: the average policy in the ZIP, from more than 330 insurers' own records,
 *    collected once by state regulators and the U.S. Treasury for 2018 to 2022 (home_insurance_2022.json).
 *  - Condos, which that collection leaves out: what Chicago condo owners told the Census, newest survey year.
 *    Owners' answers run well under insurers' records, so they are not used where records exist.
 *  - Both are raised by the federal price index for homeowner's insurance, which is national and monthly.
 */
const FILE = "home_insurance_prices.json";
const RECORDS = "home_insurance_2022.json";
const INDEX = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=PCU9241269241262";
/** Chicago's survey areas in the 2020 Census, each of about 100,000 people. */
const CHICAGO_AREAS = Array.from({ length: 18 }, (_, i) => String(3151 + i));
const FEWEST = 300;

export interface PriceIndex { byYear: Record<string, number>; latest: number; month: string }
export function insuranceIndex(csv: string): PriceIndex {
  const rows = csv.trim().split("\n").slice(1).map((line) => line.trim().split(","))
    .filter(([date, value]) => /^\d{4}-\d{2}-01$/.test(date) && Number(value) > 100).map(([date, value]) => ({ date, value: Number(value) }));
  const last = rows.at(-1);
  if (!last || rows.length < 200) throw new Error("The insurance price index has no usable months");
  const byYear: Record<string, number> = {};
  for (const year of Array.from(new Set(rows.map((row) => row.date.slice(0, 4)))).filter((y) => Number(y) >= 2022)) {
    const months = rows.filter((row) => row.date.startsWith(year));
    byYear[year] = months.reduce((sum, row) => sum + row.value, 0) / months.length;
  }
  return { byYear, latest: last.value, month: last.date.slice(0, 7) };
}

/** The middle yearly premium among Chicago condo owners who pay one. */
export function condoPremium(csv: string): { typical: number; answers: number } {
  const lines = csv.split("\n"), names = lines[0].trim().split(",");
  const at = (name: string) => { const i = names.indexOf(name); if (i < 0) throw new Error(`The Census file has no ${name} column`); return i; };
  const [area, owner, building, dues, premium, weight] = ["PUMA", "TEN", "BLD", "CONP", "INSP", "WGTP"].map(at);
  const paid: Array<[number, number]> = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    // An apartment building's owner-occupied unit that pays a monthly fee is a condo.
    if (cells.length !== names.length || !CHICAGO_AREAS.includes(String(Number(cells[area]))) || !["1", "2"].includes(cells[owner])) continue;
    if (Number(cells[building]) >= 4 && Number(cells[building]) <= 9 && Number(cells[dues]) > 0 && Number(cells[premium]) > 0) paid.push([Number(cells[premium]), Number(cells[weight])]);
  }
  if (paid.length < FEWEST) throw new Error(`Only ${paid.length} Chicago condo owners were found in the Census file`);
  paid.sort((a, b) => a[0] - b[0]);
  const half = paid.reduce((sum, [, w]) => sum + w, 0) / 2;
  let passed = 0;
  return { typical: paid.find(([, w]) => (passed += w) >= half)![0], answers: paid.length };
}

async function condoSurvey(now: Date) {
  // A year's answers come out late the next year, so look for last year's and settle for the one before.
  for (const year of [now.getUTCFullYear() - 1, now.getUTCFullYear() - 2]) {
    const url = `https://www2.census.gov/programs-surveys/acs/data/pums/${year}/1-Year/csv_hil.zip`;
    const res = await fetchAgain(url);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Census housing file HTTP ${res.status}`);
    const entry = new AdmZip(Buffer.from(await res.arrayBuffer())).getEntries().find((item) => /\.csv$/i.test(item.entryName));
    if (!entry) throw new Error("The Census housing file holds no table");
    return { year, ...condoPremium(entry.getData().toString("utf8")), source: url };
  }
  throw new Error("No recent Census housing file was found");
}

async function build(): Promise<Record<string, ListFile>> {
  const now = new Date();
  const [prices, condo] = await Promise.all([
    fetchAgain(INDEX).then(async (res) => { if (!res.ok) throw new Error(`Insurance price index HTTP ${res.status}`); return insuranceIndex(await res.text()); }),
    condoSurvey(now),
  ]);
  return { [FILE]: { generatedAt: now.toISOString(), source: INDEX, prices, condo } };
}
export const HOME_INSURANCE: KeptList = { key: "home-insurance-v1", files: [FILE], days: 30, build };

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));
let kept: { prices: PriceIndex; condo: { year: number; typical: number }; records: { year: number; zips: Record<string, number> } } | null = null;
onListChange(FILE, () => { kept = null; });

export function homeInsurance(zip: string | null | undefined): HomeInsurance | null {
  if (!zip || !/^\d{5}$/.test(zip)) return null;
  try { kept ??= { ...read(FILE), records: read(RECORDS) }; } catch { return null; }
  const { prices, condo, records } = kept!;
  const figure = (recorded: number | undefined, year: number) => recorded && prices.byYear[year]
    ? { recorded, year, now: Math.round(recorded * prices.latest / prices.byYear[year] / 10) * 10 } : null;
  return { zip, building: figure(records.zips[zip], records.year), condo: figure(condo.typical, condo.year), pricesAsOf: prices.month };
}
