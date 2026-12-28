import type { PropertyTaxResult, TaxYearEntry } from "./schema";
import { hasTaxBillEvidence } from "./countyRecordEvidence";

const billed = (year: TaxYearEntry) => year.installment1 > 0 || year.installment2 > 0;

/** The bill amount is the latest year with both installments, so this is its year. */
export const latestFullBillYear = (years: TaxYearEntry[] | null | undefined): number | null =>
  (years ?? []).filter(year => year.installment2 > 0).reduce<number | null>((latest, year) => Math.max(latest ?? 0, year.year), null);

/**
 * Bills go out about a month before they are due, so a balance on its own does not
 * mean late. On the newest bill, an amount no larger than its last installment that
 * the county does not mark delinquent is a balance due. Anything more, or any
 * balance on an older year, is past due.
 */
export function isPastDue(year: TaxYearEntry, years: TaxYearEntry[]): boolean {
  if (!(year.amountDue > 0) || !billed(year)) return false;
  if (year.markedDelinquent) return true;
  const newest = Math.max(...years.filter(billed).map(entry => entry.year));
  return year.year < newest || year.amountDue > (year.installment2 || year.installment1) + 0.005;
}

export function derivePaymentStatus(
  years: TaxYearEntry[], isSold = false, countyMarksDelinquent = false,
): "current" | "due" | "delinquent" | "sold" | "unknown" {
  if (isSold) return "sold";
  if (countyMarksDelinquent || years.some(year => isPastDue(year, years))) return "delinquent";
  const full = years.filter(year => year.installment2 > 0 && year.billed > 0);
  if (years.some(year => billed(year) && year.amountDue > 0)) return "due";
  return full.length && full.every(year => year.status === "paid" && year.amountDue === 0) ? "current" : "unknown";
}

/** Everything the Treasurer shows as still due, across the years it lists. Null when nothing is due or nothing was read. */
export function amountOwed(data: { taxYears?: TaxYearEntry[] | null } | null | undefined): string | null {
  const cents = (data?.taxYears ?? []).reduce((sum, year) => sum + Math.round(Math.max(0, Number(year.amountDue) || 0) * 100), 0);
  return cents > 0 ? (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }) : null;
}

/** Read the county's affirmative, parcel-specific warning, not sale navigation or eligibility text. */
export function extractSoldTaxYears(bodyText: string): number[] {
  const text = bodyText.replace(/\s+/g, " ");
  const warnings = text.matchAll(
    /\bYOUR\s+(?:DELINQUENT\s+)?TAXES\s+HAVE\s+BEEN\s+SOLD\s+FOR\s+TAX\s+YEAR(?:S|\(\s*S\s*\))?\s*:\s*((?:19|20)\d{2}(?:(?:\s*[,;/&]\s*|\s+AND\s+|\s+)(?:19|20)\d{2})*)/gi,
  );
  const years = new Set<number>();
  for (const warning of Array.from(warnings)) {
    // An explanatory "if your taxes have been sold..." is not a parcel status.
    if (/\b(?:if|whether)\s*$/i.test(text.slice(Math.max(0, warning.index! - 12), warning.index))) continue;
    for (const year of warning[1].match(/\d{4}/g) ?? []) {
      if (Number(year) <= new Date().getFullYear()) years.add(Number(year));
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export interface TaxStatusBadge {
  key: string;
  label: string;
  tone: "delinquent" | "sold" | "current" | "due";
  title: string;
}

export function taxStatusBadges(
  data: Pick<PropertyTaxResult, "paymentStatus" | "taxYears" | "soldTaxYears"> | null | undefined,
): TaxStatusBadge[] {
  if (!data) return [];
  const badges: TaxStatusBadge[] = [];
  const delinquentYears = Array.from(new Set(data.taxYears
    .filter(year => isPastDue(year, data.taxYears))
    .map(year => year.year))).sort((a, b) => b - a);
  for (const year of delinquentYears) {
    badges.push({ key: `delinquent-${year}`, label: `Delinquent · TY${year}`, tone: "delinquent",
      title: `The county reports a balance due for tax year ${year}.` });
  }
  if (!delinquentYears.length && data.paymentStatus === "delinquent") {
    badges.push({ key: "delinquent", label: "Delinquent", tone: "delinquent",
      title: "The county reports delinquency, but its tax year has not been established." });
  }
  const soldYears = Array.from(new Set(data.soldTaxYears ?? [])).sort((a, b) => b - a);
  for (const year of soldYears) {
    badges.push({ key: `sold-${year}`, label: `Sold · TY${year}`, tone: "sold",
      title: `The county reports taxes sold for tax year ${year}. Redemption status has not been verified; this does not establish a transfer of property ownership.` });
  }
  if (!soldYears.length && data.paymentStatus === "sold" && data.soldTaxYears == null) {
    badges.push({ key: "sold-unverified", label: "Tax-sale details unverified", tone: "sold",
      title: "A legacy sale flag needs a new county lookup to establish the tax year." });
  }
  if (!badges.length && data.paymentStatus === "due") {
    badges.push({ key: "due", label: "Balance Due", tone: "due",
      title: "The latest bill has a balance. The county does not mark it delinquent." });
  }
  if (!badges.length && data.paymentStatus === "current" && hasTaxBillEvidence(data)) {
    badges.push({ key: "current", label: "Taxes Current", tone: "current",
      title: "The retrieved bill history has no reported balance due." });
  }
  // Keep a sale immediately after delinquency for the same year, even when
  // several tax years are overdue.
  return badges.sort((a, b) => {
    const aYear = Number(a.key.match(/\d{4}$/)?.[0] ?? 0);
    const bYear = Number(b.key.match(/\d{4}$/)?.[0] ?? 0);
    return bYear - aYear || Number(a.tone === "sold") - Number(b.tone === "sold");
  });
}
