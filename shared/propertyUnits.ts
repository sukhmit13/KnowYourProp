import { classCode } from './assessorClasses';
import { permitUnits, type PermitUnits } from './permitUnits';

/** One building on a parcel, as the Assessor records it. */
export interface CountyBuilding {
  propertyClass: string | null;
  dwellings: number | null;
  commercial: number | null;
  squareFeet: number | null;
  yearBuilt: number | null;
  type: string | null;
  bedrooms: number | null;
  fullBaths: number | null;
  halfBaths: number | null;
}

/** How many homes the county records, never estimated from the property class. */
export interface CountyUnits {
  /** Homes across every building on the parcel; null when the county does not say. */
  dwellings: number | null;
  /** Stores or offices recorded separately from the homes. */
  commercial: number | null;
  /** Hotel rooms or nursing-home beds: not homes. */
  rooms?: number;
  /** What the class allows when the county left the count blank. */
  range?: [number, number];
  year: number | null;
  from: 'residential' | 'commercial' | 'condo';
  /** An earlier year that recorded a different number. */
  previous?: { dwellings: number; year: number };
}

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const count = (value: unknown): number | null => {
  const n = Number(value);
  return value != null && value !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * One Assessor building card. The county writes the count as a word and has no code for one apartment.
 * Class 212's count includes its stores ("apartments and commercial area totaling 6 units or less"),
 * so the stores come off. City building records agree: a 212 listed as "Two" with one store has one home.
 */
export function cardUnits(card: { class?: string; char_apts?: string; char_use?: string; char_ncu?: string }): Pick<CountyBuilding, 'dwellings' | 'commercial'> {
  const cls = classCode(card.class);
  const recorded = WORDS[String(card.char_apts ?? '').trim().toLowerCase()] ?? null;
  const stores = count(card.char_ncu) || null;
  if (cls === '212') {
    const homes = recorded == null || stores == null ? null : recorded - stores;
    return { dwellings: homes != null && homes > 0 ? homes : null, commercial: stores };
  }
  if (recorded != null) return { dwellings: recorded, commercial: stores };
  // "No apartments" on a single-family card is one home; on a flat it is a blank.
  return { dwellings: cls !== '211' && card.char_use === 'Single-Family' ? 1 : null, commercial: stores };
}

/** Adds the homes in every building. One blank building makes the total unknown. */
export function residentialUnits(buildings: CountyBuilding[], year: number | null): CountyUnits {
  const known = buildings.every(b => b.dwellings != null);
  const flats = buildings.length === 1 && buildings[0].propertyClass === '211';
  return {
    dwellings: known && buildings.length ? buildings.reduce((sum, b) => sum + b.dwellings!, 0) : null,
    commercial: buildings.reduce((sum, b) => sum + (b.commercial ?? 0), 0) || null,
    ...(!known && flats ? { range: [2, 6] as [number, number] } : {}),
    year, from: 'residential',
  };
}

/** The commercial file's total can include stores, hotel rooms and nursing-home beds. */
export function commercialUnits(record: Record<string, any>, use: string | null, year: number | null): CountyUnits | null {
  const mix = ['studiounits', '_1brunits', '_2brunits', '_3brunits', '_4brunits'].reduce((sum, key) => sum + (count(record[key]) ?? 0), 0);
  const total = count(record.tot_units) ?? 0;
  const apartments = count(record.apt) || mix || (/multi-?family|apartment/i.test(use ?? '') ? total : 0);
  if (apartments) return { dwellings: apartments, commercial: total > apartments ? total - apartments : null, year, from: 'commercial' };
  return total && /hotel|motel|nursing|529/i.test(`${use ?? ''} ${record.sheet ?? ''}`)
    ? { dwellings: null, commercial: null, rooms: total, year, from: 'commercial' } : null;
}

/** Reports saved before `units` existed carry only the county's word for the primary building. */
export function countyUnits(tax: any, lookup?: any): CountyUnits | null {
  const units = tax?.units ?? lookup?.units;
  if (units) return units;
  const cls = classCode(tax?.propertyClass);
  const text = String(tax?.apartments ?? '').trim().toLowerCase();
  const year = count(tax?.taxYearMostRecent);
  if (text && !/primary bldg/.test(text) && cls !== '212') {
    const dwellings = WORDS[text] ?? (/^\d+$/.test(text) ? Number(text) : text === 'none' && /single/i.test(tax?.buildingUse ?? '') ? 1 : null);
    if (dwellings) return { dwellings, commercial: null, year, from: 'residential' };
  }
  const c = lookup?.commercialData;
  return c ? commercialUnits({ tot_units: c.totalUnits, studiounits: c.studioUnits, _1brunits: c.oneBrUnits, _2brunits: c.twoBrUnits, _3brunits: c.threeBrUnits, _4brunits: c.fourBrUnits, sheet: c.sheet },
    c.propertyTypeUse ?? null, count(c.assessmentYear)) : null;
}

export type UnitSource = 'chosen' | 'county' | 'sale' | 'listing' | 'board' | 'permit';
export interface UnitClaim { source: UnitSource; count: number; label: string; date?: string | null; url?: string | null }

const LABELS: Record<UnitSource, string> = {
  chosen: 'your number', county: 'Cook County Assessor', sale: 'state sale filing', listing: 'listing', board: 'Zoning Board order', permit: 'building permit',
};

/**
 * The newest sale filing, when it calls the property a "residence" and gives no unit count. That box covers a house, condo, townhome or
 * duplex, and about half of Chicago's class 211 buildings sold in 2026 were filed under it, so it never settles the number of units.
 */
export interface FiledResidence { date: string; url: string | null; earlier: { count: number; date: string } | null }
export function filedResidence(sales: { saleDate?: string | null; filedUnits?: number | null; filedResidence?: boolean; parcelsInSale?: number; multiParcelSale?: boolean; recordUrl?: string }[] | null | undefined): FiledResidence | null {
  const filed = (sales ?? []).filter(s => (s.filedResidence || count(s.filedUnits)) && !((s.parcelsInSale ?? 1) > 1) && !s.multiParcelSale)
    .sort((a, b) => String(b.saleDate ?? '').localeCompare(String(a.saleDate ?? '')));
  if (!filed[0]?.filedResidence) return null;
  const older = filed.find(s => count(s.filedUnits));
  return { date: String(filed[0].saleDate ?? '').slice(0, 10), url: filed[0].recordUrl ?? null, earlier: older ? { count: older.filedUnits!, date: String(older.saleDate ?? '').slice(0, 10) } : null };
}

export interface FiledUnits { count: number; date: string; url: string | null; earlier: { count: number; date: string }[] }
/**
 * The homes a buyer and seller put on the state's transfer form, newest sale first. It is their statement on that day,
 * not a City finding that every unit is legal. A price for several parcels may count homes on all of them, so it is skipped.
 */
export function filedUnits(sales: { saleDate?: string | null; filedUnits?: number | null; filedResidence?: boolean; parcelsInSale?: number; multiParcelSale?: boolean; recordUrl?: string }[] | null | undefined): FiledUnits | null {
  const told = (sales ?? []).filter(s => count(s.filedUnits) && !((s.parcelsInSale ?? 1) > 1) && !s.multiParcelSale)
    .map(s => ({ count: s.filedUnits!, date: String(s.saleDate ?? '').slice(0, 10), url: s.recordUrl ?? null })).sort((a, b) => b.date.localeCompare(a.date));
  // An older count is not the latest word once a newer sale was filed without one.
  if (!told.length || filedResidence(sales)) return null;
  return { ...told[0], earlier: told.slice(1).filter((t, i) => t.count !== told[i].count).map(({ count, date }) => ({ count, date })) };
}

/**
 * The number of homes the report uses everywhere. Your own number wins, then the county's, then a sale filing's, then the listing's.
 * The county can trail finished work by years: of the City permits since 2015 that state a change and are
 * closed as complete, about one in five still shows the old count at the county. So a finished permit that
 * starts from the county's own number replaces it. Unfinished permits and Zoning Board orders are only shown.
 */
export function propertyUnits(input: {
  chosen?: unknown; county?: CountyUnits | null; sale?: FiledUnits | null; listing?: unknown; listingDate?: string | null;
  board?: { count: unknown; date?: string | null } | null; permits?: any[] | null;
}): {
  permit: PermitUnits | null; sale: FiledUnits | null; count: number | null; source: UnitSource | null; label: string; claims: UnitClaim[]; disagree: boolean } {
  const claims: UnitClaim[] = [];
  const add = (source: UnitSource, value: unknown, date?: string | null, url?: string | null) => {
    const n = count(value);
    if (n && Number.isInteger(n)) claims.push({ source, count: n, label: LABELS[source], date, ...(url ? { url } : {}) });
  };
  add('county', input.county?.dwellings, input.county?.year ? String(input.county.year) : null);
  // A condo's filing describes one unit, and the form has no count for it.
  const sale = input.county?.from === 'condo' ? null : input.sale ?? null;
  add('sale', sale?.count, sale?.date, sale?.url);
  add('listing', input.listing, input.listingDate);
  add('board', input.board?.count, input.board?.date);
  const permit = permitUnits(input.permits);
  add('permit', permit?.count, permit?.issued);
  const countyCount = input.county?.dwellings ?? null;
  const built = permit?.complete && (countyCount === null || permit.from === countyCount) ? claims.find(claim => claim.source === 'permit') : undefined;
  const chosen = count(input.chosen);
  const used = chosen ? { source: 'chosen' as const, count: chosen, label: LABELS.chosen }
    : built ?? claims.find(claim => claim.source === 'county') ?? claims.find(claim => claim.source === 'sale') ?? claims.find(claim => claim.source === 'listing');
  return {
    count: used?.count ?? null, source: used?.source ?? null, label: used?.label ?? 'not recorded',
    claims, permit, sale, disagree: new Set(claims.map(claim => claim.count)).size > 1,
  };
}

/** The listing's own count: what it states, else its rent roll, else the older scrape. */
export function listingUnits(snapshot: any, listingData?: any): number | null {
  const roll = Array.isArray(snapshot?.rentRoll) && snapshot.rentRoll.length > 1 ? snapshot.rentRoll.length : null;
  return (count(snapshot?.unitCount) || roll || count(listingData?.unitCount)) || null;
}
