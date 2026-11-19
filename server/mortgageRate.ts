const SOURCE = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=MORTGAGE30US";
let cache: { rows: Array<{ date: string; rate: number }>; fetchedAt: number } | null = null;
let inFlight: Promise<void> | null = null;

async function load() {
  if (cache && Date.now() - cache.fetchedAt < 24 * 60 * 60 * 1000) return;
  if (!inFlight) inFlight = (async () => {
    const response = await fetch(SOURCE, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`FRED mortgage benchmark HTTP ${response.status}`);
    const rows = (await response.text()).trim().split("\n").slice(1).flatMap(line => {
      const [date, raw] = line.trim().split(",");
      const rate = Number(raw);
      return /^\d{4}-\d{2}-\d{2}$/.test(date) && rate > 0 && Number.isFinite(rate) ? [{ date, rate }] : [];
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) throw new Error("FRED mortgage benchmark returned no valid observations");
    cache = { rows, fetchedAt: Date.now() };
  })().finally(() => { inFlight = null; });
  await inFlight;
}

export async function getMortgageRateCached() {
  await load();
  const latest = cache!.rows.at(-1)!;
  return { ...latest, fetchedAt: cache!.fetchedAt };
}

export function lastMortgageRate() {
  return cache ? { ...cache.rows.at(-1)!, fetchedAt: cache.fetchedAt } : null;
}

export async function mortgagePurchaseBenchmarks(priorSaleDate?: string) {
  await load();
  const current = cache!.rows.at(-1)!;
  const saleTime = priorSaleDate ? Date.parse(priorSaleDate) : NaN;
  const prior = Number.isFinite(saleTime)
    ? cache!.rows.filter(row => Date.parse(row.date) <= saleTime).at(-1) ?? null : null;
  return {
    source: "Freddie Mac PMMS 30-year fixed benchmark via FRED", sourceUrl: SOURCE,
    current: Date.now() - Date.parse(current.date) <= 14 * 86400000 ? current : null,
    nearPriorSale: prior && saleTime - Date.parse(prior.date) <= 14 * 86400000 ? prior : null,
    qualification: "Market benchmarks, not the seller's actual mortgage, a condo/investment loan quote, or borrower qualification.",
  };
}
