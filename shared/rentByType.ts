import { addressUnit, withoutAddressUnit } from "./addressUnit";

/** Said wherever listed rents are shown. */
export const RENT_LIMIT = "These are asking rents. Listings show when a home goes on and off the market, not what the lease was signed for, and some homes rent without an ad. No public or official record gives signed rents, so the real rent may be different.";

/** Asking rents kept apart by the kind of home. A house with its own yard is not a bigger apartment. */
export interface TypedRental { price: number; bedrooms: number | null; bathrooms?: number | null; squareFeet: number | null; propertyType?: string | null; address?: string; distanceMiles?: number; neighborhood?: string | null; listedDate?: string | null; active?: boolean }
export interface RentRow { bedrooms: number; medianRent: number; medianSqft: number | null; totalListings: number;
  /** House rents only: how far out the search went for this size, and whether it counts homes since rented. */
  radiusMiles?: number; pastYear?: boolean;
  /** Set when every listing counted is in the property's own community area. */
  neighborhood?: string | null;
  /** The property's own area, when some of the listings are outside it. */
  outsideOf?: string | null;
  /** Full baths, when the row counts only homes with that many. */
  baths?: number;
  /** The listings behind the number, nearest first. */
  listings?: TypedRental[] }
export interface TooFew { bedrooms: number; listings: TypedRental[] }
export interface RentGroup { kind: "apartments" | "houses"; radiusMiles?: number; byBedroom: RentRow[];
  /** Sizes with one or two listings: shown, but never as a rent. */
  tooFew?: TooFew[]; fetchedAt?: number; isStale?: boolean; refreshError?: string }

/** Assessor classes for a detached house with one home in it. Townhouses, two-flats and condos have their own. */
export const isHouseClass = (code: string | null | undefined) => /^(20[2-9]|234|278)$/.test(String(code ?? "").replace(/\D/g, "").slice(0, 3));
/** RentCast's names: a unit in a building of two or more, or a condo. */
const isApartment = (type: string | null | undefined) => /^(apartment|condo|multi-?family)$/i.test(String(type ?? "").trim());

/** The middle value, or halfway between the middle two. */
export function middleRent(values: number[]): number | null {
  const s = values.slice().sort((a, b) => a - b), mid = s.length >> 1;
  return !s.length ? null : Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

/** One or two listings are asking prices, not a market. */
export const FEWEST = 3;
/** The middle asking rent for one home size. */
export function rentRow(rentals: TypedRental[], bedrooms: number): RentRow | null {
  const same = rentals.filter((r) => r.bedrooms === bedrooms);
  if (same.length < FEWEST) return null;
  return { bedrooms, medianRent: middleRent(same.map((r) => r.price))!, medianSqft: middleRent(same.flatMap((r) => r.squareFeet ? [r.squareFeet] : [])), totalListings: same.length,
    listings: same.slice().sort((a, b) => (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0)) };
}

const fullBaths = (r: TypedRental) => r.bathrooms != null && r.bathrooms >= 1 ? Math.min(3, Math.floor(r.bathrooms)) : null;
/** Half baths are kept with the full baths below them. */
export const bathLabel = (baths: number) => baths >= 3 ? "3 or more baths" : `${baths} or ${baths}.5 baths`;
/** One size's rents by bath count, for each count with enough listings. Empty when the listings all have the same count. */
export function byBath(row: RentRow): RentRow[] {
  const groups = [1, 2, 3].map((baths) => ({ baths, same: (row.listings ?? []).filter((r) => fullBaths(r) === baths) })).filter((g) => g.same.length);
  if (groups.length < 2) return [];
  return groups.flatMap(({ baths, same }) => { const own = rentRow(same, row.bedrooms); return own ? [{ ...row, ...own, baths }] : []; });
}
/** The row for homes with as many full baths as this one, or the whole size when too few of them do. */
export function sameBaths(row: RentRow, baths: number | null | undefined): RentRow {
  if (!baths || baths < 1) return row;
  const count = Math.min(3, Math.floor(baths)), own = rentRow((row.listings ?? []).filter((r) => fullBaths(r) === count), row.bedrooms);
  return own ? { ...row, ...own, baths: count } : row;
}
/** The middle bath count among a row's listings, for comparing with this home. */
export function usualBaths(row: RentRow): number | null {
  const s = (row.listings ?? []).flatMap((r) => r.bathrooms ? [r.bathrooms] : []).sort((a, b) => a - b);
  return s.length < FEWEST ? null : s[s.length >> 1];
}

/** Names the difference when a rent comes from homes with more or fewer full baths than this one. */
export function bathGap(row: RentRow, baths: number | null | undefined): string | null {
  const usual = usualBaths(row);
  if (row.baths || !baths || baths < 1 || !usual || Math.floor(usual) === Math.floor(baths)) return null;
  return `They usually have ${usual} baths. This one has ${baths} full bath${baths === 1 ? "" : "s"} on record.`;
}

/** Says so when a row counts homes from outside the property's own area. */
export const crossing = (row: RentRow, own: string | null | undefined): RentRow =>
  own && row.listings?.some((r) => r.neighborhood !== own) ? { ...row, outsideOf: own } : row;

/** "in West Town", or how far the search went and whether that left the neighborhood. */
export function rentWhere(row: RentRow, radiusMiles = row.radiusMiles): string {
  if (row.neighborhood) return `in ${row.neighborhood}`;
  return `${radiusMiles ? `within ${radiusMiles} mi` : "nearby"}${row.outsideOf ? `, some outside ${row.outsideOf}` : ""}`;
}

/** Some ads stay up for years at the rent they opened with. A rent asked more than a year ago is not today's. */
export const askedThisYear = (r: { listedDate?: string | null }, now = Date.now()) => !r.listedDate || !(now - Date.parse(r.listedDate) > 365 * 86_400_000);
/**
 * One ad per home. "Apt 2" and "Unit 2" in one building are the same home, at its newest rent. An ad naming no unit is
 * dropped when a numbered one there has the same rent, beds, baths and size; at another rent it could be another home.
 */
export function oneAdPerHome<T extends TypedRental>(rows: T[]): T[] {
  const building = (r: T) => withoutAddressUnit(r.address!).toUpperCase(), listed = (r: T) => Date.parse(r.listedDate ?? "") || 0;
  const newest = new Map<string, T>();
  for (const r of rows) {
    const unit = r.address && addressUnit(r.address), key = `${unit && building(r)}|${unit}`, seen = newest.get(key);
    if (unit && (!seen || listed(r) > listed(seen))) newest.set(key, r);
  }
  const named = Array.from(newest.values());
  const same = (r: T) => [building(r), r.price, r.bedrooms, r.bathrooms, r.squareFeet].join("|"), taken = new Set(named.map(same));
  return rows.filter((r) => !r.address || (addressUnit(r.address) ? named.includes(r) : !taken.has(same(r))));
}

/** Enough in the property's own community area to leave the others out. */
const OWN_AREA = 5;
/** Apartments and condos out of every listing nearby, its own neighborhood's first. Null when the saved answer has no single listings to sort. */
export function apartmentRents(nearby: { listings?: TypedRental[]; radiusMiles?: number; fetchedAt?: number; neighborhood?: string | null } | null | undefined): RentGroup | null {
  if (!Array.isArray(nearby?.listings)) return null;
  const units = oneAdPerHome(nearby!.listings.filter((r) => isApartment(r.propertyType) && askedThisYear(r)));
  const tooFew = [0, 1, 2, 3, 4, 5].map((bedrooms) => ({ bedrooms, listings: units.filter((r) => r.bedrooms === bedrooms) })).filter((g) => g.listings.length && g.listings.length < FEWEST);
  return { kind: "apartments", radiusMiles: nearby!.radiusMiles, fetchedAt: nearby!.fetchedAt, tooFew, byBedroom: [0, 1, 2, 3, 4, 5].flatMap((b) => {
    const area = nearby!.neighborhood, own = area ? rentRow(units.filter((r) => r.neighborhood === area), b) : null;
    if (own && own.totalListings >= OWN_AREA) return { ...own, neighborhood: area };
    const all = rentRow(units, b);
    return all ? crossing(all, area) : [];
  }) };
}
