export type ListingClaimField =
  | 'unitCount'
  | 'yearBuilt'
  | 'lotSizeSf'
  | 'annualTaxes'
  | 'renovationYear'
  | 'grossAnnualIncome'
  | 'livingArea';

export interface ListingClaim {
  field: ListingClaimField;
  value: number;
  raw: string;
}

export type CheckResult = 'match' | 'differs' | 'permitted' | 'unavailable';

export interface ListingCheck {
  field: ListingClaimField;
  claimLabel: string;
  recordLabel: string;
  recordSource: string;
  result: CheckResult;
  note: string | null;
}

export interface ListingCheckContext {
  /** Full-year bills, newest first. Listings usually quote an earlier year. */
  taxBills?: Array<{ year: number; billed: number }> | null;
  lotSizeSf?: number | null;
  /** The County's building square feet. */
  livingArea?: number | null;
  /** Homes the county records. */
  assessorApartments?: number | null;
  yearBuilt?: number | null;
  zoningMaxUnits?: number | null;
  /** Leave out when the permit records were not read: "none on file" is only said when they were. */
  permitYears?: number[] | null;
}

const labels: Record<ListingClaimField, string> = {
  unitCount: 'Units',
  yearBuilt: 'Year built',
  lotSizeSf: 'Lot size',
  annualTaxes: 'Annual taxes',
  renovationYear: 'Renovation',
  grossAnnualIncome: 'Gross annual income',
  livingArea: 'Square footage',
};

/** Listings round, so taxes and lot size within 1% are the same figure. */
const CLOSE = 0.01;

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const count = (value: number) => `${Math.round(value).toLocaleString('en-US')} ${Math.round(value) === 1 ? 'unit' : 'units'}`;
const dollars = (value: number) => `$${Math.round(value).toLocaleString('en-US')}/yr`;
const squareFeet = (value: number) => `${Math.round(value).toLocaleString('en-US')} sq ft`;

function resultForExact(
  claim: ListingClaim,
  record: number | null,
  source: string,
  formatter: (value: number) => string,
  slack = 0,
): ListingCheck {
  const claimLabel = formatter(claim.value);
  if (record === null) {
    return { field: claim.field, claimLabel, recordLabel: 'Record unavailable', recordSource: source, result: 'unavailable', note: null };
  }
  const matches = Math.abs(Math.round(claim.value) - Math.round(record)) <= Math.abs(record) * slack;
  return {
    field: claim.field,
    claimLabel,
    recordLabel: formatter(record),
    recordSource: source,
    result: matches ? 'match' : 'differs',
    note: matches ? null : 'The listing and record differ; neither alone settles this question.',
  };
}

/** A house's stated size, read from its listing page. A condo's or a flat's is one home's, and the County's may be the building's. */
export function livingAreaClaim(listing: { sourceUrl?: string | null; propertyType?: string | null; squareFeet?: number | null }): ListingClaim[] {
  return listing.sourceUrl && listing.squareFeet && /single.?family/i.test(listing.propertyType ?? '')
    ? [{ field: 'livingArea', value: listing.squareFeet, raw: '' }] : [];
}

/**
 * Compares only claims the listing actually made. None is called wrong:
 * the county estimates lot sizes and years too, and a tax bill changes every year.
 */
export function buildListingChecks(claims: ListingClaim[] | null | undefined, context: ListingCheckContext): ListingCheck[] {
  const rows: ListingCheck[] = [];
  for (const claim of claims ?? []) {
    if (!Number.isFinite(claim.value)) continue;
    switch (claim.field) {
      case 'annualTaxes':
      {
        const bills = (context.taxBills ?? []).filter((bill) => bill.billed > 0);
        const bill = bills.find((one) => Math.abs(claim.value - one.billed) <= one.billed * CLOSE) ?? bills[0];
        const check = resultForExact(claim, bill?.billed ?? null, bill ? `County tax bill, ${bill.year}` : 'County tax bill', dollars, CLOSE);
        rows.push({ ...check, note: check.result === 'differs' ? `Not the amount of ${bills.length === 1 ? 'the last full-year bill' : `any of the last ${bills.length} full-year bills`}.` : null });
      }
        break;
      case 'lotSizeSf':
        rows.push(resultForExact(claim, finite(context.lotSizeSf), 'Cook County Assessor', squareFeet, CLOSE));
        break;
      case 'livingArea': {
        const check = resultForExact(claim, finite(context.livingArea), 'Cook County Assessor', squareFeet, CLOSE);
        rows.push({ ...check, note: check.result === 'differs' ? 'A listing may count a finished basement or attic that the County leaves out. Ask how it was measured.' : null });
        break;
      }
      case 'yearBuilt':
        rows.push(resultForExact(claim, finite(context.yearBuilt), 'Cook County Assessor', (value) => String(Math.round(value))));
        break;
      case 'unitCount': {
        const units = Math.round(claim.value);
        const zoningCap = finite(context.zoningMaxUnits);
        const recorded = finite(context.assessorApartments);
        // The county's count answers this directly. Zoning only says what could be built today.
        if (recorded !== null) {
          const check = resultForExact(claim, recorded, 'Cook County Assessor', count);
          const over = zoningCap !== null && units > zoningCap ? `Today’s zoning would allow ${count(zoningCap)} on this lot; an older building can legally have more.` : null;
          rows.push({ ...check, note: [check.note, over].filter(Boolean).join(' ') || null });
        } else if (zoningCap !== null) {
          const over = units > zoningCap;
          rows.push({
            field: claim.field, claimLabel: count(units), recordLabel: over ? `Zoning maximum ${count(zoningCap)}` : `Up to ${count(zoningCap)} permitted`,
            recordSource: 'Chicago zoning code', result: over ? 'differs' : 'permitted',
            note: over ? 'The listed count is above what zoning would allow today. Older buildings can legally exceed it; the county has no count to settle it.'
              : 'Zoning permits this claim, but it does not confirm the property’s legal or occupied unit count.',
          });
        } else rows.push(resultForExact(claim, null, 'Cook County Assessor', count));
        break;
      }
      case 'renovationYear': {
        const year = Math.round(claim.value);
        if (!context.permitYears) {
          rows.push({ field: claim.field, claimLabel: `Renovated ${year}`, recordLabel: 'Permit records not available', recordSource: 'Chicago Department of Buildings', result: 'unavailable', note: null });
          break;
        }
        const permitYears = Array.from(new Set(context.permitYears.filter((value) => Number.isFinite(value)))).sort();
        const matched = permitYears.some((permitYear) => Math.abs(permitYear - year) <= 2);
        rows.push({
          field: claim.field,
          claimLabel: `Renovated ${year}`,
          recordLabel: matched
            ? `City permits issued in ${permitYears.filter((permitYear) => Math.abs(permitYear - year) <= 2).join(', ')}`
            : `No City permit on file near ${year}`,
          recordSource: 'Chicago Department of Buildings',
          result: matched ? 'permitted' : 'differs',
          note: matched ? 'A permit near that year does not show which work it covered.' : 'Missing permit records do not prove the work did not occur.',
        });
        break;
      }
      case 'grossAnnualIncome':
        rows.push({
          field: claim.field, claimLabel: dollars(claim.value), recordLabel: 'No public record',
          recordSource: '—', result: 'unavailable',
          note: 'Income is seller-supplied and cannot be verified from a public record.',
        });
        break;
    }
  }
  return rows.sort((a, b) => (a.result === 'unavailable' ? 1 : 0) - (b.result === 'unavailable' ? 1 : 0));
}

export function listingClaimLabel(field: ListingClaimField): string {
  return labels[field];
}