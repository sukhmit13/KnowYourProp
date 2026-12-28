/** Asking rents kept apart by the kind of home. A house with its own yard is not a bigger apartment. */
export interface TypedRental { price: number; bedrooms: number | null; squareFeet: number | null; propertyType?: string | null }
export interface RentRow { bedrooms: number; medianRent: number; medianSqft: number | null; totalListings: number;
  /** House rents only: how far out the search went for this size, and whether it counts homes since rented. */
  radiusMiles?: number; pastYear?: boolean }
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
  return { bedrooms, medianRent: middleRent(same.map((r) => r.price))!, medianSqft: middleRent(same.flatMap((r) => r.squareFeet ? [r.squareFeet] : [])), totalListings: same.length };
}

/** Apartments and condos out of every listing nearby. Null when the saved answer has no single listings to sort. */
export function apartmentRents(nearby: { listings?: TypedRental[]; radiusMiles?: number; fetchedAt?: number } | null | undefined): RentGroup | null {
  if (!Array.isArray(nearby?.listings)) return null;
  const units = nearby!.listings.filter((r) => isApartment(r.propertyType));
  return { kind: "apartments", radiusMiles: nearby!.radiusMiles, fetchedAt: nearby!.fetchedAt, byBedroom: [0, 1, 2, 3, 4, 5].flatMap((b) => rentRow(units, b) ?? []) };
}
