import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { DATA_DIR, onListChange, type KeptList } from "./keptLists";
import { STATE_LABELS, type StateRating } from "../shared/schoolRating";

/**
 * The State's yearly rating of every Chicago public school ("Profile of Performance").
 *
 * The Illinois State Board of Education posts one spreadsheet a year, each fall, and corrects it for
 * a few weeks after. The newest is found on its data page by the year in the file's name. The file is
 * 45 MB, so it is downloaded again only when the State has changed it.
 *
 * The State and CPS number schools differently and spell their names differently. school_rating_ids.json
 * pairs the two numbers. Each pair was checked on December 28, 2026 by name, grades and enrollment.
 * A school with no pair is shown as not matched, never matched by a guess.
 */
const STATE = "https://www.isbe.net";
const FILE = "school_ratings.json", PAIRS = "school_rating_ids.json";
const AGENT = { "User-Agent": "property-report-site/1.0" };
const CHICAGO = "15-016-2990-25-";

/** The newest yearly file on the State's page: "2026-RC-Public-Data-Set.xlsx", "2025-Report-Card-Public-Data-Set.xlsx". */
export function newestReportCard(page: string): { year: number; path: string } | null {
  return Array.from(page.matchAll(/SourceUrl=(\/Documents\/(20\d\d)-(?:RC|Report-Card)-Pub(?:lic)?-Data-Set\.xlsx)/gi))
    .map((m) => ({ year: Number(m[2]), path: m[1] })).sort((a, b) => b.year - a.year)[0] ?? null;
}

const PART = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
/** Reads the first columns of each Chicago school's row. The sheet has 899 columns, so the rest is never decoded. */
export function readRatings(sheet: Buffer, strings: string[]): Record<string, StateRating | null> {
  const cells = (from: number, to: number) => {
    const row: Record<string, string> = {};
    for (const [, col, attrs, body] of Array.from(sheet.toString("utf8", from, to).matchAll(PART))) {
      const v = body?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      row[col] = v == null ? "" : /t="s"/.test(attrs) ? strings[Number(v)] ?? "" : v;
    }
    return row;
  };
  const out: Record<string, StateRating | null> = {};
  let at = sheet.indexOf("<row "), columns: { id: string; rating: string } | null = null;
  while (at >= 0) {
    const end = sheet.indexOf("</row>", at);
    if (end < 0) break;
    const row = cells(at, Math.min(end, at + 4_000));
    if (!columns) {
      const find = (name: string) => Object.keys(row).find((c) => row[c].trim() === name);
      const id = find("RCDTS"), rating = find("Summative Designation");
      if (!id || !rating) throw new Error("the State's school file has changed its columns");
      columns = { id, rating };
    } else if (row[columns.id]?.startsWith(CHICAGO)) out[row[columns.id]] = STATE_LABELS[row[columns.rating]?.trim()] ?? null;
    at = sheet.indexOf("<row ", end);
  }
  return out;
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function readBook(file: Buffer): Record<string, StateRating | null> {
  const zip = new AdmZip(file), read = (name: string) => {
    const entry = zip.getEntry(name);
    if (!entry) throw new Error(`the State's school file has no ${name}`);
    return entry.getData();
  };
  const strings = Array.from(read("xl/sharedStrings.xml").toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g))
    .map((m) => unescape(Array.from(m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((t) => t[1]).join("")));
  const id = read("xl/workbook.xml").toString("utf8").match(/<sheet name="General"[^>]*r:id="([^"]+)"/)?.[1];
  const target = id && read("xl/_rels/workbook.xml.rels").toString("utf8").match(new RegExp(`<Relationship (?=[^>]*Id="${id}")[^>]*Target="([^"]+)"`))?.[1];
  if (!target) throw new Error("the State's school file has no General sheet");
  return readRatings(read(`xl/${target.replace(/^\/?(xl\/)?/, "")}`), strings);
}

interface Saved { generatedAt: string; year: number; version: string; ratings: Record<string, StateRating | null>; [key: string]: unknown }
const saved = (): Saved | null => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); } catch { return null; } };

export const SCHOOL_RATINGS: KeptList = {
  key: "school-ratings-v1", files: [FILE], days: 14,
  build: async () => {
    const ask = async (url: string, method = "GET", ms = 60_000) => {
      const res = await fetch(url, { method, headers: AGENT, signal: AbortSignal.timeout(ms) });
      if (!res.ok) throw new Error(`HTTP ${res.status} from the State Board of Education`);
      return res;
    };
    const newest = newestReportCard(await (await ask(`${STATE}/ilreportcarddata`)).text());
    if (!newest) throw new Error("no yearly school file on the State's page");
    const url = `${STATE}${newest.path}`, head = await ask(url, "HEAD");
    const version = `${newest.path} ${head.headers.get("etag") ?? head.headers.get("last-modified") ?? ""}`;
    const generatedAt = new Date().toISOString(), old = saved();
    if (old?.version === version) return { [FILE]: { ...old, generatedAt } };
    const ratings = readBook(Buffer.from(await (await ask(url, "GET", 240_000)).arrayBuffer()));
    const rated = Object.values(ratings).filter(Boolean).length;
    if (rated < 500) throw new Error(`only ${rated} Chicago schools with a State rating`);
    return { [FILE]: { generatedAt, year: newest.year, version, ratings } };
  },
};

let held: { year: number; byCps: Map<string, StateRating | null> } | null = null;
onListChange(FILE, () => { held = null; });
/** Ratings by CPS school number. A school that is missing here was not matched to the State's list. */
export function stateRatings(): { year: number; byCps: Map<string, StateRating | null> } | null {
  if (held) return held;
  const list = saved();
  if (!list) return null;
  const pairs: Record<string, string> = JSON.parse(fs.readFileSync(path.join(DATA_DIR, PAIRS), "utf8")).pairs;
  return held = { year: list.year, byCps: new Map(Object.entries(pairs).filter(([id]) => id in list.ratings).map(([id, cps]) => [cps, list.ratings[id]])) };
}
