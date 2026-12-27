import fs from "fs";
import path from "path";
import { eachLine } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import type { LocalLoanRates } from "../shared/loanRates";

/**
 * What Cook County buyers really paid, by kind of loan, in the newest year of federal mortgage records.
 * Conventional 30-year first mortgages used to buy a building of one to four homes. The records carry no
 * score or date, so these are a check on today's averages and never the rate the calculator starts from.
 */
const API = "https://ffiec.cfpb.gov/v2/data-browser-api/view/csv?counties=17031&actions_taken=1&loan_purposes=1";
const FILE = "local_loan_rates.json";
/** Fewer loans than this say more about the borrowers than about the loan. */
const FEWEST = 100;
const TERMS: Record<string, "fixed30" | "arm5" | "arm7" | "arm10"> = { NA: "fixed30", "60": "arm5", "84": "arm7", "120": "arm10" };

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

export function rateCounter(year: number) {
  let names: string[] | null = null, rows = 0;
  const rates: Record<string, number[]> = {};
  return {
    line(line: string) {
      const cells = line.split(",");
      if (!names) {
        names = cells.map((cell) => cell.replace(/^\uFEFF/, "").trim());
        for (const needed of ["lien_status", "loan_type", "loan_term", "intro_rate_period", "interest_rate", "occupancy_type", "derived_dwelling_category", "business_or_commercial_purpose", "reverse_mortgage", "open-end_line_of_credit"])
          if (!names.includes(needed)) throw new Error(`The mortgage file has no ${needed} column`);
        return;
      }
      if (cells.length !== names.length) throw new Error("Unreadable mortgage record");
      rows++;
      const get = (name: string) => cells[names!.indexOf(name)].trim();
      if (get("lien_status") !== "1" || get("loan_type") !== "1" || get("loan_term") !== "360" || get("reverse_mortgage") === "1" || get("open-end_line_of_credit") === "1"
        || get("business_or_commercial_purpose") === "1" || get("derived_dwelling_category") !== "Single Family (1-4 Units):Site-Built") return;
      const term = TERMS[get("intro_rate_period")], rate = Number(get("interest_rate"));
      if (!term || !(rate > 1 && rate < 15)) return;
      const key = get("occupancy_type") === "1" ? term : get("occupancy_type") === "3" && term === "fixed30" ? "rental30" : null;
      if (key) (rates[key] ??= []).push(rate);
    },
    result(): LocalLoanRates {
      if (rows < 10_000 || (rates.fixed30?.length ?? 0) < 5_000) throw new Error(`Only ${rows} Cook County purchase loans were received for ${year}`);
      const of = (key: string) => (rates[key]?.length >= FEWEST ? { rate: middle(rates[key]), loans: rates[key].length } : null);
      return { year, fixed30: of("fixed30"), arm5: of("arm5"), arm7: of("arm7"), arm10: of("arm10"), rental30: of("rental30") };
    },
  };
}

async function build(): Promise<Record<string, ListFile>> {
  const now = new Date();
  // A year's records come out the following March.
  const year = now.getUTCFullYear() - (now.getUTCMonth() >= 2 ? 1 : 2);
  const counter = rateCounter(year);
  await eachLine(`${API}&years=${year}`, counter.line);
  return { [FILE]: { generatedAt: now.toISOString(), source: "https://ffiec.cfpb.gov/data-browser/", ...counter.result() } };
}
export const LOCAL_LOAN_RATES: KeptList = { key: "local-loan-rates-v1", files: [FILE], days: 30, build };

let kept: LocalLoanRates | null = null;
onListChange(FILE, () => { kept = null; });
export function localLoanRates(): LocalLoanRates | null {
  try { return kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as LocalLoanRates; } catch { return null; }
}
