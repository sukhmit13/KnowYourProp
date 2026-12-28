import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * The City's TaxSmart target areas. The City publishes them as one PDF of census tract numbers, last changed in June 2019,
 * so the numbers are from the 2010 census map. Reports use the 2020 map, so each tract is matched back to 2010 with the
 * Census Bureau's own table (census_tracts_2010.json).
 */
export const TAXSMART_PDF = "https://www.chicago.gov/content/dam/city/depts/doh/taxsmart/taxsmart-target-areas.pdf";
const FILE = "taxsmart_target_areas.json", MAP = "census_tracts_2010.json";

export interface TargetList extends ListFile { source: string; published: string | null; tracts: string[] }
interface CensusMap { tracts2010: string[]; parts: Record<string, string[]> }

let map: CensusMap | undefined;
const census = () => (map ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, MAP), "utf8")) as CensusMap);

/** The numbers as printed: "105" for tract 105, or "105.02". Throws when this is not the City's list. */
export function readTargetAreas(text: string, known = census().tracts2010): string[] {
  if (!/TARGETED AREAS\s*\/\s*CENSUS TRACTS/i.test(text)) throw new Error("TaxSmart: this is not the City's target area list");
  // The footer, "Section 1-14", has no tract in it.
  const tracts = Array.from(new Set(text.replace(/Section\s+[\d-]+/gi, " ").match(/(?<![\d.])\d{3,4}(?:\.\d{2})?(?![\d.])/g) ?? []));
  const real = new Set(known.flatMap((t) => [printed(t), String(Number(t.slice(0, 4)))]));
  const odd = tracts.filter((t) => !real.has(t));
  if (tracts.length < 100 || odd.length) throw new Error(`TaxSmart: the target area list is unreadable (${tracts.length} tracts; not on the 2010 map: ${odd.slice(0, 5).join(", ") || "none"})`);
  return tracts;
}

/** "010502" as people write it: 105.02. */
const printed = (code: string) => `${Number(code.slice(0, 4))}${code.slice(4) === "00" ? "" : `.${code.slice(4)}`}`;

export const TAXSMART_AREAS: KeptList = {
  key: "taxsmart-areas-v1", files: [FILE], days: 30,
  build: async () => {
    const res = await fetch(TAXSMART_PDF, { headers: { "User-Agent": "property-report-site/1.0" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`TaxSmart: the City's list answered HTTP ${res.status}`);
    const { PDFParse } = await import("pdf-parse") as any, parser = new PDFParse({ data: Buffer.from(await res.arrayBuffer()) });
    try {
      const { text } = await parser.getText(), info = await parser.getInfo();
      const day = String(info?.info?.ModDate ?? info?.info?.CreationDate ?? "").match(/(\d{4})(\d\d)(\d\d)/);
      return { [FILE]: { generatedAt: new Date().toISOString(), source: TAXSMART_PDF, published: day ? day.slice(1).join("-") : null, tracts: readTargetAreas(text) } };
    } finally { await parser.destroy?.(); }
  },
};

let list: TargetList | undefined;
onListChange(FILE, () => { list = undefined; });

export type TargetArea = "yes" | "no" | "likely" | "unsure";
/**
 * "likely": the City names the whole tract, and this is one numbered part of it.
 * "unsure": the 2020 tract is only partly inside, or a newer list may be using the 2020 numbers.
 */
export function targetArea(code: string, target: Pick<TargetList, "tracts" | "published">, parts: Record<string, string[]>): TargetArea {
  const listed = new Set(target.tracts);
  const on = (tracts: string[]): TargetArea => {
    const each = tracts.map((t) => listed.has(printed(t)) ? "yes" : t.slice(4) !== "00" && listed.has(String(Number(t.slice(0, 4)))) ? "likely" : "no");
    return each.every((a) => a === "yes") ? "yes" : each.every((a) => a === "no") ? "no" : each.includes("no") ? "unsure" : "likely";
  };
  const by2010 = on(parts[code] ?? [code]);
  // Nothing on the page says which census it follows. A list from before the 2020 tracts came out can only mean 2010.
  if (target.published && target.published < "2021-01-01") return by2010;
  return on([code]) === by2010 ? by2010 : "unsure";
}

/** Whether this 2020 tract is a target area, and the words for the card. Null when it can't be told. */
export function taxSmartArea(tractGeoid: string | null | undefined): { area: TargetArea; statement: string } | null {
  const code = tractGeoid?.match(/^17031(\d{6})$/)?.[1];
  if (!code) return null;
  let area: TargetArea;
  try {
    list ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as TargetList;
    area = targetArea(code, list, census().parts);
  } catch { return null; }
  const here = `census tract ${printed(code)}`, better = "the income and price limits are higher and buyers do not have to be first-time buyers";
  const statement = area === "yes" ? `This address is in one of the City's target areas (${here}), so ${better}.`
    : area === "no" ? `This address is not in one of the City's target areas (${here}), so the standard limits apply and it is for first-time buyers.`
    : area === "likely" ? `This address should be in one of the City's target areas, where ${better}. The City lists tract ${Number(code.slice(0, 4))} without its parts, and this is ${printed(code)}, so confirm with your lender. Not every lender offers TaxSmart, so ask if yours does.`
    : `This address may be in one of the City's target areas, where ${better}. The City's list and today's census map do not line up here (${here}), so confirm with your lender. Not every lender offers TaxSmart, so ask if yours does.`;
  return { area, statement };
}
