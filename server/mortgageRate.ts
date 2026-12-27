import type { OtherLoanRates, RateOnDate } from "../shared/loanRates";

const series = (id: string) => `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
const SOURCE = series("MORTGAGE30US");
/** Freddie Mac began this file in December 2026: a date, then the five-year and seven-year averages. */
const FREDDIE_ARMS = "https://www.freddiemac.com/research/indices/docs/ePMMS_history_ARM.csv";
interface Kept { rows: RateOnDate[]; fetchedAt: number }
const kept = new Map<string, Kept>();
const inFlight = new Map<string, Promise<Kept>>();

/** One column of a dated file. Weeks marked "N/A" or "." are skipped. Dates may be written 12/24/2026. */
export function datedRates(text: string, column = 1): RateOnDate[] {
  return text.trim().split("\n").slice(1).flatMap(line => {
    const cells = line.trim().split(",");
    const date = cells[0].replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, (_, m, d, y) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
    const rate = Number(cells[column]);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && rate > 0 && rate < 25 ? [{ date, rate }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

async function loadSeries(url: string, column = 1): Promise<Kept> {
  const key = `${url}#${column}`, saved = kept.get(key);
  if (saved && Date.now() - saved.fetchedAt < 24 * 60 * 60 * 1000) return saved;
  if (!inFlight.has(key)) inFlight.set(key, (async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Mortgage rates HTTP ${response.status}`);
    const rows = datedRates(await response.text(), column);
    if (!rows.length) throw new Error("The mortgage rate file has no usable rates");
    const fresh = { rows, fetchedAt: Date.now() };
    kept.set(key, fresh);
    return fresh;
  })().finally(() => { inFlight.delete(key); }));
  return inFlight.get(key)!;
}
const load = () => loadSeries(SOURCE);

const failedAt = new Map<string, number>();
/** The newest rate, or null when the source did not answer or its last figure is over three weeks old. */
async function recent(url: string, column = 1): Promise<RateOnDate | null> {
  const key = `${url}#${column}`;
  // A source that just failed is left alone for ten minutes, so it does not slow every report down.
  const resting = Date.now() - (failedAt.get(key) ?? 0) < 600_000;
  const found = resting ? kept.get(key) : await loadSeries(url, column).catch(() => { failedAt.set(key, Date.now()); return kept.get(key); });
  const latest = found?.rows.at(-1);
  return latest && Date.now() - Date.parse(latest.date) <= 21 * 86_400_000 ? latest : null;
}
/** Averages for the other loans the calculator offers. */
export async function otherMortgageRates(): Promise<OtherLoanRates> {
  const [fifteen, fha, arm5, arm7, bankArm5] = await Promise.all([
    recent(series("MORTGAGE15US")), recent(series("OBMMIFHA30YF")), recent(FREDDIE_ARMS), recent(FREDDIE_ARMS, 2), recent(series("BRMARM01")),
  ]);
  return { fifteen, fha, arm5, arm7, bankArm5 };
}

export async function getMortgageRateCached() {
  const { rows, fetchedAt } = await load();
  return { ...rows.at(-1)!, fetchedAt };
}

export function lastMortgageRate() {
  const saved = kept.get(`${SOURCE}#1`);
  return saved ? { ...saved.rows.at(-1)!, fetchedAt: saved.fetchedAt } : null;
}

export async function mortgagePurchaseBenchmarks(priorSaleDate?: string) {
  const { rows } = await load();
  const current = rows.at(-1)!;
  const saleTime = priorSaleDate ? Date.parse(priorSaleDate) : NaN;
  const prior = Number.isFinite(saleTime)
    ? rows.filter(row => Date.parse(row.date) <= saleTime).at(-1) ?? null : null;
  return {
    source: "Freddie Mac PMMS 30-year fixed benchmark via FRED", sourceUrl: SOURCE,
    current: Date.now() - Date.parse(current.date) <= 14 * 86400000 ? current : null,
    nearPriorSale: prior && saleTime - Date.parse(prior.date) <= 14 * 86400000 ? prior : null,
    qualification: "Market benchmarks, not the seller's actual mortgage, a condo/investment loan quote, or borrower qualification.",
  };
}
