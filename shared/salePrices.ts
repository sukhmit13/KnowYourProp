/** Median sale prices by year for a ZIP, and how much they moved lately. */
export const SALE_TYPES = [
  { key: "singleFamily", label: "Single Family" },
  { key: "unit2to6", label: "2–6 Unit" },
  { key: "condo", label: "Condo" },
  { key: "apartments", label: "Apartments, 7+" },
  { key: "commercial", label: "Commercial" },
] as const;
export type SaleType = (typeof SALE_TYPES)[number]["key"];
export type SaleYear = { year: number; medianPrice?: Partial<Record<SaleType, number | null>> } & Partial<Record<SaleType, number>>;

/** With fewer sales than this in either year, the change says more about which buildings sold than about prices. */
export const FEWEST_FOR_CHANGE = 20;

export const priceText = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1000)}K`;

/** Percent change in the median from an earlier year to the newest one. Null when either year is missing or thin. */
export function priceChange(years: SaleYear[], type: SaleType, yearsBack: number): { from: number; pct: number } | null {
  const now = years[years.length - 1];
  const then = years.find((y) => y.year === now?.year - yearsBack);
  const a = then?.medianPrice?.[type], b = now?.medianPrice?.[type];
  if (!then || !a || !b || (then[type] ?? 0) < FEWEST_FOR_CHANGE || (now[type] ?? 0) < FEWEST_FOR_CHANGE) return null;
  return { from: then.year, pct: ((b - a) / a) * 100 };
}

export const changeText = (pct: number) => Math.abs(pct) < 0.05 ? "No change" : `${pct > 0 ? "Up" : "Down"} ${Math.abs(pct).toFixed(1)}%`;

/** The same table for the page and the PDF: the change over one and two years, then every year, newest first. */
export function salePriceTable(years: SaleYear[]): { label: string; cells: string[]; change?: boolean }[] {
  if (!years.some((y) => SALE_TYPES.some((t) => y.medianPrice?.[t.key]))) return [];
  const newest = years[years.length - 1].year;
  return [
    ...[1, 2].filter((back) => years.some((y) => y.year === newest - back)).map((back) => ({
      label: `Change since ${newest - back}`, change: true,
      cells: SALE_TYPES.map((t) => { const c = priceChange(years, t.key, back); return c ? changeText(c.pct) : "Too few sales"; }),
    })),
    ...[...years].reverse().map((y) => ({
      label: String(y.year),
      cells: SALE_TYPES.map((t) => { const m = y.medianPrice?.[t.key]; return m ? priceText(m) : "Too few sales"; }),
    })),
  ];
}
