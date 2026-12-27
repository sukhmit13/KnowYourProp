import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * The largest FHA and conventional (Fannie Mae and Freddie Mac) loan in Cook County, for one to four homes.
 * HUD publishes both for every county once a year, usually in December for the year ahead.
 */
const HOST = "https://apps.hud.gov/pub/chums";
const FILE = "loan_limits.json";
export interface LoanLimits { year: number; fha: number[]; conventional: number[] }

/** Cook County's row: state and county code IL031 after a median price and four limits of seven digits each. */
export function cookLimits(text: string, program: "203B" | "GSE", year: number): number[] {
  const row = text.split("\n").find((line) => line.includes("IL031") && line.includes(program));
  const m = row?.match(/\s[A-Z]\d{7}(\d{7})(\d{7})(\d{7})(\d{7})IL031.*?(\d{4})0101/);
  const limits = m?.slice(1, 5).map(Number) ?? [];
  if (!m || Number(m[5]) !== year) throw new Error(`loan limits: no ${program} row for Cook County in ${year}`);
  if (limits[0] < 300_000 || limits.some((n, i) => i > 0 && n <= limits[i - 1])) throw new Error(`loan limits: ${program} ${year} is unreadable`);
  return limits;
}

const read = async (year: number, kind: "forward" | "gse"): Promise<string | null> => {
  const res = await fetch(`${HOST}/cy${year}-${kind}-limits.txt`, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`loan limits: HTTP ${res.status}`);
  return res.text();
};
async function yearOf(year: number): Promise<LoanLimits | null> {
  const [fha, gse] = await Promise.all([read(year, "forward"), read(year, "gse")]);
  // Before HUD publishes a year, its address can also answer with an ordinary web page.
  if (!fha?.includes("IL031") || !gse?.includes("IL031")) return null;
  return { year, fha: cookLimits(fha, "203B", year), conventional: cookLimits(gse, "GSE", year) };
}

export const chicagoYear = (now = new Date()) => Number(now.toLocaleDateString("en-US", { timeZone: "America/Chicago", year: "numeric" }));

export const LOAN_LIMITS: KeptList = {
  key: "loan-limits-v1", files: [FILE], days: 14,
  build: async () => {
    const year = chicagoYear();
    const [current, next] = await Promise.all([yearOf(year), yearOf(year + 1).catch(() => null)]);
    if (!current) throw new Error(`loan limits: ${year} is not published`);
    const body: ListFile = { generatedAt: new Date().toISOString(), source: `${HOST}/file_layouts.html`, years: next ? [current, next] : [current] };
    return { [FILE]: body };
  },
};

let kept: LoanLimits[] | null = null;
onListChange(FILE, () => { kept = null; });
/** The limits for loans made this year. Null, never last year's, when this year's are not on file. */
export function loanLimits(year = chicagoYear()): LoanLimits | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")).years as LoanLimits[]; } catch { return null; }
  return kept.find((row) => row.year === year) ?? null;
}
