import type { PropertyTaxResult, TaxYearEntry } from "./schema";

/** Chicago is reassessed every three years, so three years covers a full cycle. */
export const TAX_YEARS_SHOWN = 3;

export type TaxBillRow = TaxYearEntry & {
  complete: boolean;
  /** Percent change from the last full-year bill before this one. */
  change: number | null;
  /** The amount is the Assessor's; the Treasurer has not confirmed payment. */
  fromAssessor?: true;
  /** The Assessor's amount for the same year, when it is not the Treasurer's. */
  assessorBilled?: number;
};
type Bills = Pick<PropertyTaxResult, "taxYears" | "assessorBills"> | null | undefined;

const isComplete = (year: TaxYearEntry) => year.installment1 > 0 && year.installment2 > 0 && year.billed > 0;

/** Every year either office has, newest first. The Treasurer's own bill always wins. */
function allYears(tax: Bills): TaxBillRow[] {
  const other = new Map((tax?.assessorBills?.years ?? []).map(year => [year.year, year.billed]));
  // A Treasurer year with no amount at all is a gap in what was read, not a $0 bill.
  const treasurer = (tax?.taxYears ?? []).filter(year => year.billed > 0 || year.amountDue > 0 || !other.has(year.year)).map(year => {
    const assessor = other.get(year.year);
    return { ...year, complete: isComplete(year), change: null,
      ...(isComplete(year) && assessor !== undefined && Math.abs(assessor - year.billed) >= 0.01 ? { assessorBilled: assessor } : {}) };
  });
  const seen = new Set(treasurer.map(year => year.year));
  const assessor = (tax?.assessorBills?.years ?? []).filter(year => !seen.has(year.year)).map(year => ({
    ...year, installment1: 0, installment2: 0, amountDue: 0, status: "unknown" as const,
    complete: true, change: null, fromAssessor: true as const,
  }));
  return [...treasurer, ...assessor].sort((a, b) => b.year - a.year);
}

/**
 * The last three full tax years, any newer year still being billed, and any older
 * year that still has money owed: an old debt is never hidden by the three-year limit.
 */
export function taxBillRows(tax: Bills): TaxBillRow[] {
  const all = allYears(tax);
  let shown = 0;
  return all.filter(year => {
    if (!year.complete) return shown < TAX_YEARS_SHOWN;
    return ++shown <= TAX_YEARS_SHOWN || year.amountDue > 0;
  }).concat(all.filter((year, i) => !year.complete && year.amountDue > 0
    && all.slice(0, i).filter(newer => newer.complete).length >= TAX_YEARS_SHOWN))
    .sort((a, b) => b.year - a.year)
    .map(year => {
      const prior = all.find(other => other.year < year.year && other.complete);
      return { ...year, change: year.complete && prior && prior.billed > 0 ? (year.billed - prior.billed) / prior.billed * 100 : null };
    });
}

/** The newest full-year bill either office has. It can be $0 when the Assessor's database says so. */
export const lastFullBill = (tax: Bills): TaxBillRow | null => allYears(tax).find(year => year.complete) ?? null;

/**
 * Chicago's reassessment years are 2024, 2027, 2030 and so on. New values first reach
 * owners on that year's second-installment bill, so the next year is named only once a
 * full bill for the current one exists.
 */
export function nextChicagoReassessment(tax: Bills, today = new Date()): number {
  // Two years on, every bill for a tax year is long out, whatever this property's record shows.
  const billed = Math.max(lastFullBill(tax)?.year ?? 0, today.getFullYear() - 2);
  return 2024 + 3 * (Math.floor((billed - 2024) / 3) + 1);
}
