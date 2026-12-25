import { EXEMPTION_TYPES, type ExemptionField } from "./exemptions";
import type { AssessorBills, TaxYearEntry } from "./schema";

export const EXEMPT_PARCELS_SOURCE = "https://datacatalog.cookcountyil.gov/Property-Taxation/Assessor-Tax-Exempt-Parcels/vgzx-68gb";

export interface ParcelExemptionRecord {
  year: number;
  ownerName: string | null;
  /** "EX" is fully exempt. The register also lists a few hundred parcels that keep another class. */
  classCode: string;
}

export interface ParcelExemptionLookup {
  /** "not_needed": exemptions already on the bill account for every $0 year. */
  status: "matched" | "not_found" | "unavailable" | "not_needed";
  checkedAt: string;
  records: ParcelExemptionRecord[];
}

type BilledExemptions = Array<{ year: string; amounts: Partial<Record<ExemptionField, number>> }> | null | undefined;

export interface ZeroTaxReview extends ParcelExemptionLookup {
  pin: string;
  zeroAmountYears: number[];
  matchedZeroAmountYears: number[];
  /** $0 years whose bill carried owner exemptions such as homeowner or senior freeze. */
  coveredYears?: Array<{ year: number; types: string[]; amount: number }>;
  assessmentYear: number | null;
  assessmentClass: string | null;
  sourceUrl: string;
}

interface TaxEvidence {
  pin: string;
  totalAnnualTaxAmount: number | null;
  taxYearMostRecent: number | null;
  propertyClass: string | null;
  taxYears: Array<Pick<TaxYearEntry, "year" | "billed">>;
  assessorBills?: Pick<AssessorBills, "years"> | null;
}

/** Years one office shows at $0 and the other does not show with a real amount. */
function zeroYears(tax: TaxEvidence): number[] {
  const assessor = tax.assessorBills?.years ?? [];
  const billed = new Set([...tax.taxYears, ...assessor].filter(row => row.billed > 0).map(row => row.year));
  return Array.from(new Set([...tax.taxYears, ...assessor].filter(row => row.billed === 0 && !billed.has(row.year)).map(row => row.year)))
    .sort((a, b) => b - a);
}

export function needsZeroTaxReview(tax: TaxEvidence): boolean {
  return tax.totalAnnualTaxAmount === 0 || zeroYears(tax).length > 0 || tax.propertyClass?.trim().toUpperCase() === "EX";
}

function coveredYears(tax: TaxEvidence, exemptions: BilledExemptions) {
  // Only the Assessor's own $0 bill goes with the Assessor's exemption amounts.
  const verified = new Set((tax.assessorBills?.years ?? []).filter(row => row.billed === 0).map(row => row.year));
  return zeroYears(tax).filter(year => verified.has(year)).flatMap(year => {
    const amounts = exemptions?.find(row => Number(row.year) === year)?.amounts ?? {};
    const found = EXEMPTION_TYPES.filter(([field]) => (amounts[field] ?? 0) > 0);
    return found.length ? [{ year, types: found.map(([, label]) => label),
      amount: Math.round(found.reduce((sum, [field]) => sum + amounts[field]! * 100, 0)) / 100 }] : [];
  });
}

/** The register lists tax-exempt owners. It has nothing to add when owner exemptions explain every $0 year. */
export function needsExemptRegister(tax: TaxEvidence, exemptions: BilledExemptions): boolean {
  const years = zeroYears(tax);
  return !years.length || tax.propertyClass?.trim().toUpperCase() === "EX" || coveredYears(tax, exemptions).length < years.length;
}

export function buildZeroTaxReview(tax: TaxEvidence, lookup: ParcelExemptionLookup, exemptions?: BilledExemptions): ZeroTaxReview {
  // An unparsed $0 placeholder is only a trigger to investigate, not a verified bill.
  const zeroAmountYears = zeroYears(tax);
  return {
    ...lookup, pin: tax.pin, zeroAmountYears,
    matchedZeroAmountYears: zeroAmountYears.filter(year => lookup.records.some(record => record.year === year && record.classCode === "EX")),
    coveredYears: coveredYears(tax, exemptions),
    assessmentYear: tax.taxYearMostRecent, assessmentClass: tax.propertyClass,
    sourceUrl: EXEMPT_PARCELS_SOURCE,
  };
}
