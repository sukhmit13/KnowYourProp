import fs from "fs";
import path from "path";
import { load } from "cheerio";
import type { ChildcarePrices } from "../shared/childcarePrices";
import { AGE_GROUPS } from "../shared/childcarePrices";
import { normalizeCommunity } from "./iecamRefresh";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Average weekly daycare prices by age, for the three parts of Chicago.
 *
 * Illinois Action for Children asks licensed providers each year what they charge and prints the averages
 * in its "Report on Child Care in Cook County". The newest report is found by name, so a new year needs no
 * upload. No official source publishes prices for a smaller area than these three, or for each daycare.
 */
const PAGES = ["https://www.actforchildren.org/about/research-data/", "https://www.actforchildren.org/about/research-data/reports/"];
const FILE = "childcare_prices.json";

/** The publisher's own regions, from the appendix of its 2025 report (the 2026 report points back to it). */
export const REGIONS: Record<string, string[]> = {
  "North & Northwest Chicago": ["Albany Park", "Avondale", "Belmont Cragin", "Dunning", "Edgewater", "Edison Park", "Forest Glen", "Hermosa", "Irving Park",
    "Jefferson Park", "Lake View", "Lincoln Park", "Lincoln Square", "Logan Square", "Montclare", "North Center", "North Park", "Norwood Park", "O'Hare",
    "Portage Park", "Rogers Park", "Uptown", "West Ridge"],
  "Central & West Chicago": ["Austin", "East Garfield Park", "Humboldt Park", "Loop", "Lower West Side", "Near North Side", "Near South Side", "Near West Side",
    "North Lawndale", "South Lawndale", "West Garfield Park", "West Town"],
  "South & Southwest Chicago": ["Archer Heights", "Armour Square", "Ashburn", "Auburn Gresham", "Avalon Park", "Beverly", "Bridgeport", "Brighton Park", "Burnside",
    "Calumet Heights", "Chatham", "Chicago Lawn", "Clearing", "Douglas", "East Side", "Englewood", "Fuller Park", "Gage Park", "Garfield Ridge", "Grand Boulevard",
    "Greater Grand Crossing", "Hegewisch", "Hyde Park", "Kenwood", "McKinley Park", "Morgan Park", "Mount Greenwood", "New City", "Oakland", "Pullman", "Riverdale",
    "Roseland", "South Chicago", "South Deering", "South Shore", "Washington Heights", "Washington Park", "West Elsdon", "West Englewood", "West Lawn", "West Pullman", "Woodlawn"],
};
const regionOf = new Map(Object.entries(REGIONS).flatMap(([region, areas]) => areas.map((area) => [normalizeCommunity(area), region] as const)));

/** The newest yearly report linked from the publisher's pages. File names differ every year. */
export function reportLink(html: string): { url: string; year: number } {
  const $ = load(html);
  const found = $("a[href]").toArray().flatMap((a) => {
    let url: URL;
    try { url = new URL($(a).attr("href")!, PAGES[0]); } catch { return []; }
    const name = url.pathname.split("/").pop()!.toLowerCase();
    const year = Number(name.match(/20\d\d/)?.[0]);
    return url.host === new URL(PAGES[0]).host && /\.pdf$/.test(name) && /reportonchildcare(in)?cook/.test(name.replace(/[^a-z]/g, "")) && year
      ? [{ url: url.origin + url.pathname, year }] : [];
  }).sort((a, b) => b.year - a.year)[0];
  if (!found) throw new Error("no childcare price report on the IAFC pages");
  return found;
}

type Rates = Record<string, { center: number[]; home: number[] }>;

/** Reads both price tables out of the report's text. Anything unexpected throws, so the last good prices stay. */
export function readPrices(raw: string): { asOf: string; regions: Rates } {
  const text = raw.replace(/\s+/g, " ");
  const asOf = text.match(/child age as of ([A-Z][a-z]+ 20\d\d)/)?.[1];
  if (!asOf) throw new Error("the price report does not state its month");
  const center = text.search(/AVERAGE WEEKLY RATES: FULL-TIME CHILD CARE IN A LICENSED CENTER/i);
  const home = text.search(/AVERAGE WEEKLY RATES: FULL-TIME CHILD CARE IN A LICENSED HOME/i);
  if (center < 0 || home < center) throw new Error("the price tables are not where they were");
  // Prices are read by position, so the seven age columns must be the ones we label them with.
  const headings = text.slice(center).match(/Infant \(6 weeks to 14 months\) Toddler \(15 to 23 months\) 2-year- old 3- to 4- year-old 5-year- ?old to kindergarten Before and After School School Age, Summer/gi);
  if (headings?.length !== 2) throw new Error("the price tables have different age columns");
  const regions = Object.fromEntries(Object.keys(REGIONS).map((region) => {
    const rows = Array.from(text.slice(center).matchAll(new RegExp(`${region}((?: \\$\\d{2,4}(?:\\.\\d\\d)?){${AGE_GROUPS.length}})(?! \\$)`, "g")),
      (m) => m[1].trim().split(" ").map((price) => Number(price.slice(1))));
    if (rows.length !== 2) throw new Error(`read ${rows.length} of 2 price rows for ${region}`);
    if (rows.some((row) => row.some((price) => price < 50 || price > 2000) || row[0] < row[3])) throw new Error(`prices for ${region} are out of range`);
    return [region, { center: rows[0], home: rows[1] }];
  }));
  return { asOf, regions };
}

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from Illinois Action for Children`);
  return res;
}

export const CHILDCARE_PRICES: KeptList = {
  key: "childcare-prices-v1", files: [FILE], days: 14,
  build: async (): Promise<Record<string, ListFile>> => {
    const pages = await Promise.all(PAGES.map(async (page) => (await get(page)).text()));
    const report = reportLink(pages.join("\n"));
    const { PDFParse } = await import("pdf-parse") as any;
    const parser = new PDFParse({ data: Buffer.from(await (await get(report.url)).arrayBuffer()) });
    try {
      const doc = await parser.load();
      const text: string[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const { items } = await (await doc.getPage(n)).getTextContent();
        text.push(...items.map((i: any) => i.str ?? ""));
      }
      return { [FILE]: { generatedAt: new Date().toISOString(), reportYear: report.year, url: report.url, ...readPrices(text.join(" ")) } };
    } finally { await parser.destroy?.(); }
  },
};

let held: { asOf: string; url: string; reportYear: number; regions: Rates } | null = null;
onListChange(FILE, () => { held = null; });

/** Average prices for the part of the city that holds this community area, or null when unknown. */
export function childcarePrices(communityArea: string): ChildcarePrices | null {
  const region = regionOf.get(normalizeCommunity(communityArea));
  if (!region) return null;
  try { held ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); } catch { return null; }
  const rates = held!.regions[region];
  return {
    region, asOf: held!.asOf, url: held!.url, source: `Illinois Action for Children, ${held!.reportYear} Report on Child Care in Cook County`,
    ages: AGE_GROUPS.map((age, i) => ({ age, center: rates.center[i], home: rates.home[i] })),
  };
}
