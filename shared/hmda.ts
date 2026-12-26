/** One lender's Cook County mortgage records for one or more years. */
export interface LenderTotals {
  rank: number; lei: string; name: string;
  /** Requests for a loan. Loans the lender bought from another lender are not counted. */
  applications: number;
  closed: number; closedPct: number;
  fhaClosed: number; fhaPct: number;
  /** Closed loans behind a first mortgage: second mortgages and home equity lines. */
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
