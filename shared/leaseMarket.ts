export interface Span { low: number; high: number }
export interface LeaseSpace { name: string | null; size: Span | null; rent: number | null; term: string | null; use: string | null; available: string | null }
export interface LeaseListing {
  id: string; address: string; zip: string | null; url: string | null; use: string | null;
  /** Dollars per square foot per year; null when LoopNet gives no price or states it another way. */
  rent: Span | null; rentText: string | null;
  size: Span | null; spaces: LeaseSpace[];
  /** LoopNet's date on market, YYYY-MM-DD. */
  onMarket: string | null;
  distanceMiles: number; sameStreet: boolean; here: boolean;
}
export interface LeaseMarket {
  version: 2; listings: LeaseListing[]; radiusMiles: number;
  /** Listings LoopNet gives no map point for, so their distance is unknown. */
  unplaced: number;
  zips: string[]; pendingZips: string[]; missingZips: string[];
  /** How many more LoopNet says it has in these ZIPs than came through. */
  notReturned: number;
  fetchedAt: string | null; isStale: boolean; status: "pending" | "complete";
}

export function middleOf(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
/** The middle asking rent of the listings that state one. A range counts once, at its midpoint. */
export const medianRent = (listings: LeaseListing[]) => middleOf(listings.flatMap((l) => (l.rent ? [(l.rent.low + l.rent.high) / 2] : [])));
export const priced = (listings: LeaseListing[]) => listings.filter((l) => l.rent).length;
export const spanText = (s: Span, show: (n: number) => string) => (s.high > s.low ? `${show(s.low)} to ${show(s.high)}` : show(s.low));

/** This property's own listings on LoopNet, as of the day LoopNet was read. */
export interface OwnListing {
  id: string; kind: "sale" | "lease"; url: string | null; address: string;
  /** How it was tied to this property: the county parcel number, or the street address. */
  matchedBy: "pin" | "address";
  /** A condo in the building, not the building. */
  condo: boolean;
  price: number | null; rent: Span | null; rentText: string | null; size: Span | null; use: string | null; onMarket: string | null;
}
export interface OwnListings {
  listings: OwnListing[]; zip: string;
  sale: { checkedAt: string | null; pending: boolean };
  /** Null when leases do not apply: the property has no commercial space. */
  lease: { checkedAt: string | null; pending: boolean } | null;
  status: "pending" | "complete";
}
/** Whole days from LoopNet's date on market to the day it was checked. */
export function daysListed(onMarket: string | null, checked: string | null): number | null {
  if (!onMarket || !checked) return null;
  const days = Math.round((Date.parse(checked.slice(0, 10)) - Date.parse(onMarket)) / 86_400_000);
  return days >= 0 ? days : null;
}
