const series = (id: string) => `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
const SOURCE = series("MORTGAGE30US");
export interface RateOnDate { date: string; rate: number }
interface Kept { rows: RateOnDate[]; fetchedAt: number }
const kept = new Map<string, Kept>();
const inFlight = new Map<string, Promise<Kept>>();

async function loadSeries(url: string): Promise<Kept> {
  const saved = kept.get(url);
  if (saved && Date.now() - saved.fetchedAt < 24 * 60 * 60 * 1000) return saved;
  if (!inFlight.has(url)) inFlight.set(url, (async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`FRED mortgage benchmark HTTP ${response.status}`);
    const rows = (await response.text()).trim().split("\n").slice(1).flatMap(line => {
      const [date, raw] = line.trim().split(",");
      const rate = Number(raw);
      return /^\d{4}-\d{2}-\d{2}$/.test(date) && rate > 0 && Number.isFinite(rate) ? [{ date, rate }] : [];
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) throw new Error("FRED mortgage benchmark returned no valid observations");
    const fresh = { rows, fetchedAt: Date.now() };
    kept.set(url, fresh);
    return fresh;
  })().finally(() => { inFlight.delete(url); }));
  return inFlight.get(url)!;
}
const load = () => loadSeries(SOURCE);

/** The newest rate, or null when the source did not answer or its last figure is over three weeks old. */
async function recent(id: string): Promise<RateOnDate | null> {
  const latest = (await loadSeries(series(id)).catch(() => kept.get(series(id))))?.rows.at(-1);
  return latest && Date.now() - Date.parse(latest.date) <= 21 * 86_400_000 ? latest : null;
}
/** Averages for the other loans the calculator offers: a 15-year loan (Freddie Mac) and a 30-year FHA loan (Optimal Blue). */
export async function otherMortgageRates() {
  const [fifteen, fha] = await Promise.all([recent("MORTGAGE15US"), recent("OBMMIFHA30YF")]);
  return { fifteen, fha };
}

export async function getMortgageRateCached() {
  const { rows, fetchedAt } = await load();
  return { ...rows.at(-1)!, fetchedAt };
}

export function lastMortgageRate() {
  const saved = kept.get(SOURCE);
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
