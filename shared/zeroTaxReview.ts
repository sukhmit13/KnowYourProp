export const EXEMPT_PARCELS_SOURCE = "https://datacatalog.cookcountyil.gov/Property-Taxation/Assessor-Tax-Exempt-Parcels/vgzx-68gb";

export interface ParcelExemptionRecord {
  year: number;
  ownerName: string | null;
  classCode: "EX";
}

export interface ParcelExemptionLookup {
  status: "matched" | "not_found" | "unavailable";
  checkedAt: string;
  records: ParcelExemptionRecord[];
}

export interface ZeroTaxReview extends ParcelExemptionLookup {
  pin: string;
  zeroAmountYears: number[];
  matchedZeroAmountYears: number[];
  assessmentYear: number | null;
  assessmentClass: string | null;
  sourceUrl: string;
}

interface TaxEvidence {
  pin: string;
  totalAnnualTaxAmount: number | null;
  taxYearMostRecent: number | null;
  propertyClass: string | null;
  taxYears: { year: number; billed: number }[];
}

export function needsZeroTaxReview(tax: TaxEvidence): boolean {
  return tax.totalAnnualTaxAmount === 0 || tax.taxYears.some(row => row.billed === 0)
    || tax.propertyClass?.trim().toUpperCase() === "EX";
}

export function buildZeroTaxReview(tax: TaxEvidence, lookup: ParcelExemptionLookup): ZeroTaxReview {
  // An unparsed $0 placeholder is only a trigger to investigate, not a verified bill.
  const zeroAmountYears = Array.from(new Set(tax.taxYears.filter(row => row.billed === 0).map(row => row.year)));
  return {
    ...lookup, pin: tax.pin, zeroAmountYears,
    matchedZeroAmountYears: zeroAmountYears.filter(year => lookup.records.some(record => record.year === year)),
    assessmentYear: tax.taxYearMostRecent, assessmentClass: tax.propertyClass,
    sourceUrl: EXEMPT_PARCELS_SOURCE,
  };
}
