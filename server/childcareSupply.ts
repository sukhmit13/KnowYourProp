import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { load } from "cheerio";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { normalizeCommunity } from "./iecamRefresh";
import { childcareProviders, type Providers } from "./childcareProviders";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Children under 5 and licensed childcare slots, by ZIP and by community area.
 *
 * Children: Illinois Action for Children publishes the Census counts for both maps every year on one
 * page. The newest workbooks are found there by name, so a new year needs no upload.
 * Slots: added up from the State's own license list (childcareProviders.ts).
 */
const PAGE = "https://www.actforchildren.org/about/research-data/data/";
const FILE = "childcare_children.json";

export interface SupplyRow {
  childrenUnder5: number;
  centers: number;
  centerSlots: number;
  homes: number;
  homeSlots: number;
  /** Slots in centers licensed only for ages 5 and up. Not part of centerSlots. */
  olderOnlySlots: number;
}
interface Supply { checked: string; childrenYear: number; averageCenterSlots: number; byZip: Record<string, SupplyRow>; byCommunity: Record<string, SupplyRow> }
type Table = "zipChildren" | "communityChildren";

const LINKS: Record<Table, RegExp> = {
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
const CHILDREN = { age0to2: /^Age 0-2$/i, age3to4: /^Age 3-4$/i };
const zipId = (cell: Cell) => (/^60\d{3}$/.test(String(cell ?? "")) ? String(cell) : null);
const areaId = (cell: Cell) => (typeof cell === "string" && cell.length < 30 && !/^(total|chicago$|community)/i.test(cell) ? normalizeCommunity(cell) : null);

export function sortChildren(sheets: Record<Table, Sheet>, generatedAt: string): Record<string, ListFile> {
  const childrenYear = Number(words(sheets.zipChildren).match(/\(ACS\) (20\d\d) 5-year/)?.[1]);
  if (!childrenYear || !words(sheets.communityChildren).includes(`(ACS) ${childrenYear} 5-year`)) throw new Error("the two child-count workbooks do not state the same year");
  const count = (sheet: Sheet, id: typeof zipId) => Object.fromEntries(Array.from(rowsBy(sheet, id, CHILDREN), ([key, k]) => [key, Math.round(k.age0to2 + k.age3to4)]));
  const zips = count(sheets.zipChildren, zipId), byCommunity = count(sheets.communityChildren, areaId);
  const missing = CHICAGO_ZIPS.filter((zip) => zips[zip] == null);
  if (missing.length || Object.keys(byCommunity).length !== 77) throw new Error(`child counts are missing ${missing.join(", ") || "community areas"}`);
  if (Object.values(byCommunity).reduce((a, b) => a + b, 0) < 90_000) throw new Error("child counts are too low");
  return { [FILE]: { generatedAt, childrenYear, byZip: Object.fromEntries(CHICAGO_ZIPS.map((zip) => [zip, zips[zip]])), byCommunity } };
}

export const CHILDCARE_CHILDREN: KeptList = {
  key: "childcare-children-v1", files: [FILE], days: 14,
  build: async () => {
    const page = await fetch(PAGE, { signal: AbortSignal.timeout(60_000) });
    if (!page.ok) throw new Error(`HTTP ${page.status} from Illinois Action for Children`);
    const links = Object.entries(supplyLinks(await page.text()));
    const sheets = await Promise.all(links.map(async ([table, url]) => [table, await readSheet(url)]));
    return sortChildren(Object.fromEntries(sheets), new Date().toISOString());
  },
};

type Children = { childrenYear: number; byZip: Record<string, number>; byCommunity: Record<string, number> };
export function addSlots(children: Children, { checked, centers, homes }: Providers): Supply {
  const start = (counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).map(([key, childrenUnder5]) =>
    [key, { childrenUnder5, centers: 0, centerSlots: 0, homes: 0, homeSlots: 0, olderOnlySlots: 0 } as SupplyRow]));
  const byZip = start(children.byZip), byCommunity = start(children.byCommunity);
  const rows = (p: { zip: string; area: string | null }) => [byZip[p.zip], byCommunity[p.area ?? ""]].filter(Boolean);
  for (const c of centers) for (const row of rows(c)) {
    if (c.olderOnly) row.olderOnlySlots += c.slots; else { row.centers++; row.centerSlots += c.slots; }
  }
  for (const h of homes) for (const row of rows(h)) { row.homes++; row.homeSlots += h.slots; }
  const young = centers.filter((c) => !c.olderOnly);
  return { checked, childrenYear: children.childrenYear, averageCenterSlots: Math.round(young.reduce((n, c) => n + c.slots, 0) / young.length), byZip, byCommunity };
}

let held: { from: Providers; supply: Supply } | null = null;
onListChange(FILE, () => { held = null; });
export function childcareSupply(): Supply {
  const from = childcareProviders();
  if (held?.from !== from) held = { from, supply: addSlots(JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")), from) };
  return held.supply;
}
