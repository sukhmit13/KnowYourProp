/** One lender's Cook County mortgage records for one or more years. */
export interface LenderTotals {
  rank: number; lei: string; name: string;
  /** Requests for a loan. Loans the lender bought from another lender are not counted. */
  applications: number;
  closed: number; closedPct: number;
  fhaClosed: number; fhaPct: number;
  /** Closed loans against equity: second mortgages, and home equity lines whether or not there is a first mortgage. */
  subordinateClosed: number; subordinatePct: number;
  avgFirstLienRate: number | null; firstLienRateCount: number;
}
export interface LenderRankings {
  /** Newest first. */
  years: number[];
  byClosed: LenderTotals[]; byFhaClosed: LenderTotals[]; bySubordinate: LenderTotals[];
  /** By year, and "combined" for all of them. */
  byLowestRate: Record<string, LenderTotals[]>;
  minRated: { year: number; combined: number };
}

/** Rates on loans closed in one area and year. */
export interface HmdaYearRate {
  avgFirstLienRate: number | null; firstLienRateCount: number;
  /** Median for home equity lines and for home equity loans. Missing from reports saved before they were kept apart. */
  helocRate?: number | null; helocCount?: number;
  equityRate?: number | null; equityCount?: number;
}
export interface HmdaRates {
  avgFirstLienRate: number | null; firstLienRateCount: number;
  /** By year, as y2025. */
  [year: `y${number}`]: HmdaYearRate | null | undefined;
}
