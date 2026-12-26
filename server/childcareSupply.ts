import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { load } from "cheerio";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { normalizeCommunity } from "./iecamRefresh";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Licensed childcare slots and children under 5, by ZIP and by community area.
 *
 * Illinois Action for Children (IAFC) runs Cook County's childcare referral program and publishes
 * four workbooks a year on one page: slots by ZIP, slots by community area, and the Census counts
 * of children for the same two maps. The newest ones are found on that page by name, so a new
 * year is picked up without anyone uploading it.
 */
const PAGE = "https://www.actforchildren.org/about/research-data/data/";
const FILE = "childcare_supply.json";

export interface SupplyRow {
  childrenUnder5: number;
  centers: number;
  /** Slots in full-time centers, less the before- and after-school ones. */
  centerSlots: number;
  homeSlots: number;
  schoolAgeSlots: number;
  centersReportingAges: number;
}
interface Supply { slotsDate: string; childrenYear: number; averageCenterSlots: number; byZip: Record<string, SupplyRow>; byCommunity: Record<string, SupplyRow> }
type Table = "zipSlots" | "communitySlots" | "zipChildren" | "communityChildren";

const LINKS: Record<Table, RegExp> = {
  zipSlots: /\/Child-Care-Data-by-[^/]*Zip[^/]*?(20\d\d)[^/]*\.xlsx$/i,
  communitySlots: /\/Child-Care-Data-by-(?:CCA|[^/]*Community-Area)[^/]*?(20\d\d)[^/]*\.xlsx$/i,
  zipChildren: /\/Census-Data-by-[^/]*Zip[^/]*?(20\d\d)[^/]*\.xlsx$/i,
  communityChildren: /\/Census-Data-by-[^/]*(?:CCA|Community-Area)[^/]*?(20\d\d)[^/]*\.xlsx$/i,
};

/** The newest workbook of each kind linked from the page. */
export function supplyLinks(html: string): Record<Table, string> {
  const $ = load(html);
  const hrefs = $("a[href]").toArray().map((a) => new URL($(a).attr("href")!, PAGE)).filter((u) => u.host === new URL(PAGE).host).map(String);
  return Object.fromEntries((Object.keys(LINKS) as Table[]).map((table) => {
    const newest = hrefs.flatMap((href) => { const year = href.match(LINKS[table])?.[1]; return year ? [{ href, year }] : []; })
      .sort((a, b) => b.year.localeCompare(a.year))[0];
    if (!newest) throw new Error(`no ${table} workbook on the IAFC data page`);
    return [table, newest.href];
  })) as Record<Table, string>;
}

type Cell = string | number | null;
export type Sheet = Cell[][];
async function readSheet(url: string): Promise<Sheet> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from Illinois Action for Children`);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await res.arrayBuffer() as any);
  const rows: Sheet = [];
  book.worksheets[0].eachRow((row) => {
    const cells: Cell[] = [];
    row.eachCell({ includeEmpty: true }, (cell, i) => {
      const value: any = cell.isMerged && cell.master !== cell ? null : cell.value;
      const plain = value?.richText ? value.richText.map((r: any) => r.text).join("") : value?.result ?? value;
      cells[i - 1] = typeof plain === "number" ? plain : plain == null || typeof plain === "object" ? null : String(plain).replace(/\s+/g, " ").trim();
    });
    rows.push(cells);
  });
  return rows;
}

/** The column under a heading. Headings are matched, not positions, so an added column cannot shift the numbers. */
function column(sheet: Sheet, heading: RegExp): number {
  for (const row of sheet.slice(0, 8)) {
    const i = row.findIndex((cell) => typeof cell === "string" && heading.test(cell));
    if (i >= 0) return i;
  }
  throw new Error(`the childcare workbook has no "${heading.source}" column`);
}
const words = (sheet: Sheet) => sheet.flat().filter((c): c is string => typeof c === "string").join(" ");

function rowsBy(sheet: Sheet, id: (cell: Cell) => string | null, columns: Record<string, RegExp>): Map<string, Record<string, number>> {
  const at = Object.entries(columns).map(([key, heading]) => [key, column(sheet, heading)] as const);
  return new Map(sheet.flatMap((row) => {
    const key = id(row[0]);
    const values = at.map(([name, i]) => [name, row[i]] as const);
    return key && values.every(([, v]) => typeof v === "number" && v >= 0) ? [[key, Object.fromEntries(values) as Record<string, number>] as const] : [];
  }));
}
const SLOTS = { centers: /^Number of Full-Time Licensed Centers/i, total: /^Total Slots in these Centers/i, reporting: /^Number of Centers Reporting Slots by Age/i, schoolAge: /^School Age/i, homes: /^Daytime Slots/i };
const CHILDREN = { age0to2: /^Age 0-2$/i, age3to4: /^Age 3-4$/i };
const zipId = (cell: Cell) => (/^60\d{3}$/.test(String(cell ?? "")) ? String(cell) : null);
const areaId = (cell: Cell) => (typeof cell === "string" && cell.length < 30 && !/^(total|chicago$|community)/i.test(cell) ? normalizeCommunity(cell) : null);

export function sortSupply(sheets: Record<Table, Sheet>, generatedAt: string): Record<string, ListFile> {
  const slotsDate = words(sheets.zipSlots).match(/Data are from ([A-Z][a-z]+ 20\d\d)/)?.[1];
  const childrenYear = Number(words(sheets.zipChildren).match(/\(ACS\) (20\d\d) 5-year/)?.[1]);
  if (!slotsDate || !words(sheets.communitySlots).includes(`Data are from ${slotsDate}`)) throw new Error("the two slot workbooks do not state the same date");
  if (!childrenYear || !words(sheets.communityChildren).includes(`(ACS) ${childrenYear} 5-year`)) throw new Error("the two child-count workbooks do not state the same year");

  const join = (slots: Sheet, children: Sheet, id: typeof zipId) => {
    const kids = rowsBy(children, id, CHILDREN);
    return Object.fromEntries(Array.from(rowsBy(slots, id, SLOTS)).flatMap(([key, s]) => {
      const k = kids.get(key);
      if (!k || s.schoolAge > s.total) return [];
      const row: SupplyRow = {
        childrenUnder5: Math.round(k.age0to2 + k.age3to4), centers: s.centers, centerSlots: s.total - s.schoolAge,
        homeSlots: s.homes, schoolAgeSlots: s.schoolAge, centersReportingAges: s.reporting,
      };
      return [[key, row]];
    }));
  };
  const zips = join(sheets.zipSlots, sheets.zipChildren, zipId), byCommunity = join(sheets.communitySlots, sheets.communityChildren, areaId);
  const byZip = Object.fromEntries(CHICAGO_ZIPS.filter((zip) => zips[zip]).map((zip) => [zip, zips[zip]]));
  const missing = CHICAGO_ZIPS.filter((zip) => !byZip[zip]);
  if (missing.length || Object.keys(byCommunity).length !== 77) throw new Error(`childcare supply is missing ${missing.join(", ") || "community areas"}`);
  const areas = Object.values(byCommunity), sum = (of: (row: SupplyRow) => number) => areas.reduce((n, row) => n + of(row), 0);
  if (sum((r) => r.centerSlots) < 30_000 || sum((r) => r.childrenUnder5) < 90_000) throw new Error("childcare supply totals are too low");
  const averageCenterSlots = Math.round(sum((r) => r.centerSlots + r.schoolAgeSlots) / sum((r) => r.centers));
  return { [FILE]: { generatedAt, slotsDate, childrenYear, averageCenterSlots, byZip, byCommunity } };
}

export const CHILDCARE_SUPPLY: KeptList = {
  key: "childcare-supply-v1", files: [FILE], days: 14,
  build: async () => {
    const page = await fetch(PAGE, { signal: AbortSignal.timeout(60_000) });
    if (!page.ok) throw new Error(`HTTP ${page.status} from Illinois Action for Children`);
    const links = Object.entries(supplyLinks(await page.text()));
    const sheets = await Promise.all(links.map(async ([table, url]) => [table, await readSheet(url)]));
    return sortSupply(Object.fromEntries(sheets), new Date().toISOString());
  },
};

let held: Supply | null = null;
onListChange(FILE, () => { held = null; });
export function childcareSupply(): Supply {
  return held ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as Supply;
}
