/** Asking rents kept apart by the kind of home. A house with its own yard is not a bigger apartment. */
export interface TypedRental { price: number; bedrooms: number | null; squareFeet: number | null; propertyType?: string | null; address?: string; distanceMiles?: number; neighborhood?: string | null; listedDate?: string | null; active?: boolean }
export interface RentRow { bedrooms: number; medianRent: number; medianSqft: number | null; totalListings: number;
  /** House rents only: how far out the search went for this size, and whether it counts homes since rented. */
  radiusMiles?: number; pastYear?: boolean;
  /** Set when every listing counted is in the property's own community area. */
  neighborhood?: string | null;
  /** The property's own area, when some of the listings are outside it. */
  outsideOf?: string | null;
  /** The listings behind the number, nearest first. */
  listings?: TypedRental[] }
export interface RentGroup { kind: "apartments" | "houses"; radiusMiles?: number; byBedroom: RentRow[]; fetchedAt?: number; isStale?: boolean; refreshError?: string }

/** Assessor classes for a detached house with one home in it. Townhouses, two-flats and condos have their own. */
export const isHouseClass = (code: string | null | undefined) => /^(20[2-9]|234|278)$/.test(String(code ?? "").replace(/\D/g, "").slice(0, 3));
/** RentCast's names: a unit in a building of two or more, or a condo. */
const isApartment = (type: string | null | undefined) => /^(apartment|condo|multi-?family)$/i.test(String(type ?? "").trim());

/** The middle value, or halfway between the middle two. */
export function middleRent(values: number[]): number | null {
  const s = values.slice().sort((a, b) => a - b), mid = s.length >> 1;
  return !s.length ? null : Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

/** The middle asking rent for one home size. One listing is an asking price, not a market. */
export function rentRow(rentals: TypedRental[], bedrooms: number): RentRow | null {
  const same = rentals.filter((r) => r.bedrooms === bedrooms);
  if (same.length < 2) return null;
  return { bedrooms, medianRent: middleRent(same.map((r) => r.price))!, medianSqft: middleRent(same.flatMap((r) => r.squareFeet ? [r.squareFeet] : [])), totalListings: same.length,
    listings: same.slice().sort((a, b) => (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0)) };
}

/** Says so when a row counts homes from outside the property's own area. */
export const crossing = (row: RentRow, own: string | null | undefined): RentRow =>
  own && row.listings?.some((r) => r.neighborhood !== own) ? { ...row, outsideOf: own } : row;

/** "in West Town", or how far the search went and whether that left the neighborhood. */
export function rentWhere(row: RentRow, radiusMiles = row.radiusMiles): string {
  if (row.neighborhood) return `in ${row.neighborhood}`;
  return `${radiusMiles ? `within ${radiusMiles} mi` : "nearby"}${row.outsideOf ? `, some outside ${row.outsideOf}` : ""}`;
}

/** Enough in the property's own community area to leave the others out. */
const OWN_AREA = 5;
/** Apartments and condos out of every listing nearby, its own neighborhood's first. Null when the saved answer has no single listings to sort. */
export function apartmentRents(nearby: { listings?: TypedRental[]; radiusMiles?: number; fetchedAt?: number; neighborhood?: string | null } | null | undefined): RentGroup | null {
  if (!Array.isArray(nearby?.listings)) return null;
  const units = nearby!.listings.filter((r) => isApartment(r.propertyType));
  return { kind: "apartments", radiusMiles: nearby!.radiusMiles, fetchedAt: nearby!.fetchedAt, byBedroom: [0, 1, 2, 3, 4, 5].flatMap((b) => {
    const area = nearby!.neighborhood, own = area ? rentRow(units.filter((r) => r.neighborhood === area), b) : null;
    if (own && own.totalListings >= OWN_AREA) return { ...own, neighborhood: area };
    const all = rentRow(units, b);
    return all ? crossing(all, area) : [];
  }) };
}
