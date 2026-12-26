import fs from "fs";
import path from "path";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import type { AreaLanguages } from "../shared/communityProfile";
import { place, share } from "./communityProfile";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { latestACSYear, sourceNumber } from "./officialDemographics";

/** Languages spoken at home in each Chicago ZIP: Census table C16001, five-year figures. */
const FILE = "zip_languages.json";
/** Each language's total. The two lines after it split that total by how well people speak English. */
const GROUPS: [number, string][] = [
  [3, "Spanish"], [6, "French, Haitian or Cajun"], [9, "German or other West Germanic"], [12, "Russian, Polish or other Slavic"],
  [15, "Other Indo-European languages"], [18, "Korean"], [21, "Chinese"], [24, "Vietnamese"], [27, "Tagalog"],
  [30, "Other Asian and Pacific Island languages"], [33, "Arabic"], [36, "Other languages"],
];
const line = (n: number) => `C16001_${String(n).padStart(3, "0")}E`;
const LINES = [line(1), line(2), ...GROUPS.flatMap(([n]) => [line(n), line(n + 2)])];
interface ZipLanguagesFile extends ListFile { dataYear: number; zips: Record<string, AreaLanguages> }

export function sortZipLanguages(rows: string[][], dataYear: number, generatedAt: string): ZipLanguagesFile {
  const [head, ...body] = rows;
  const zipAt = head.indexOf("zip code tabulation area");
  const at = LINES.map((l) => head.indexOf(l));
  if (zipAt < 0 || at.some((i) => i < 0)) throw new Error("The Census language table changed its layout");
  const read = body.map((row) => {
    const n = Object.fromEntries(LINES.map((l, i) => [l, sourceNumber(row[at[i]])]));
    const total = n[line(1)], english = n[line(2)];
    if (total == null || english == null || GROUPS.some(([g]) => n[line(g)] == null || n[line(g + 2)] == null)) return null;
    const languages = [{ language: "English only", count: english }, ...GROUPS.map(([g, language]) => ({ language, count: n[line(g)]! }))];
    if (languages.reduce((sum, l) => sum + l.count, 0) !== total) throw new Error(`Census languages do not add up for ${row[zipAt]}`);
    return { zip: row[zipAt], total, languages, less: GROUPS.reduce((sum, [g]) => sum + n[line(g + 2)]!, 0) };
  }).filter((z): z is NonNullable<typeof z> => !!z && z.total > 0);
  if (read.length < CHICAGO_ZIPS.length - 3) throw new Error(`Only ${read.length} Chicago ZIPs returned`);
  const shares = read.map((z) => share(z.total - z.languages[0].count, z.total));
  return {
    generatedAt, dataYear,
    zips: Object.fromEntries(read.map((z, i) => [z.zip, {
      dataYear, population5Plus: z.total, nonEnglishPct: shares[i],
      topLanguages: z.languages.filter((l) => l.count > 0).map((l) => ({ ...l, pct: share(l.count, z.total) })).sort((a, b) => b.count - a.count),
      limitedEnglish: { count: z.less, pct: share(z.less, z.total) },
      rank: place(shares[i], shares), outOf: read.length,
    }])),
  };
}

export const ZIP_LANGUAGES: KeptList = {
  key: "zip-languages-v1", files: [FILE], days: 30,
  build: async () => {
    const key = process.env.CENSUS_API_KEY;
    if (!key) throw new Error("CENSUS_API_KEY is not set");
    const year = await latestACSYear();
    const query = new URLSearchParams({ get: LINES.join(","), for: `zip code tabulation area:${CHICAGO_ZIPS.join(",")}`, key });
    // The address holds the key, so errors never repeat it.
    const res = await fetch(`https://api.census.gov/data/${year}/acs/acs5?${query}`, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    const text = res?.ok ? await res.text() : "";
    if (!text.startsWith("[")) throw new Error(`Census language table did not answer (${res?.status ?? "no reply"})`);
    return { [FILE]: sortZipLanguages(JSON.parse(text), year, new Date().toISOString()) };
  },
};

let kept: ZipLanguagesFile | null = null;
onListChange(FILE, () => { kept = null; });
const load = () => {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); } catch { /* not collected yet */ }
  return kept;
};
export const zipLanguagesReady = () => load() != null;
export function zipLanguages(zip: string): AreaLanguages | null {
  return load()?.zips[zip] ?? null;
}
