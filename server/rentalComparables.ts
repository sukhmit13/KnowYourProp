import { askedThisYear } from "../shared/rentByType";

export interface LocalRentalListing {
  address: string;
  price: number;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
  propertyType: string | null;
  distanceMiles: number;
  sourceUrl: string | null;
  listedDate: string | null;
  neighborhood?: string | null;
}

export function distanceMiles(lat: number, lng: number, otherLat: number, otherLng: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const a = Math.sin(radians(otherLat - lat) / 2) ** 2
    + Math.cos(radians(lat)) * Math.cos(radians(otherLat)) * Math.sin(radians(otherLng - lng) / 2) ** 2;
  return 3958.7613 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function normalizeLocalRentals(rows: any[], lat: number, lng: number, radiusMiles = 0.75, areaOf?: (lat: number, lng: number) => string | null): LocalRentalListing[] {
  const seen = new Set<string>();
  return rows.flatMap(row => {
    if (typeof row.price !== "number" || !(row.price >= 400 && row.price <= 15000)
      || typeof row.latitude !== "number" || typeof row.longitude !== "number"
      || !Number.isFinite(row.latitude) || !Number.isFinite(row.longitude)) return [];
    const distance = distanceMiles(lat, lng, row.latitude, row.longitude);
    if (distance > Math.min(radiusMiles, 0.75)) return [];
    const address = String(row.formattedAddress ?? row.addressLine1 ?? "").trim();
    if (!address) return [];
    const key = address.toUpperCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      address, price: row.price,
      bedrooms: typeof row.bedrooms === "number" ? row.bedrooms : null,
      bathrooms: typeof row.bathrooms === "number" ? row.bathrooms : null,
      squareFeet: typeof row.squareFootage === "number" && row.squareFootage > 0 ? row.squareFootage : null,
      propertyType: typeof row.propertyType === "string" ? row.propertyType : null,
      distanceMiles: Math.round(distance * 1000) / 1000,
      sourceUrl: typeof row.url === "string" && /^https?:\/\//.test(row.url) ? row.url : null,
      listedDate: row.listedDate ?? null,
      ...(areaOf ? { neighborhood: areaOf(row.latitude, row.longitude) } : {}),
    }];
  }).sort((a, b) => a.distanceMiles - b.distanceMiles);
}

/** Radius is an outer bound, not proof that every listing inside it is comparable. */
export function selectLocalRentalComps(listings: LocalRentalListing[], subject: {
  bedrooms?: number | null; bathrooms?: number | null; squareFeet?: number | null; propertyType?: string | null;
}) {
  const kind = (type: string | null | undefined) => String(type ?? "").replace(/[^a-z]/gi, "").toLowerCase();
  const propertyType = kind(subject.propertyType);
  if (subject.bedrooms == null || !propertyType) return { listings: [], basis: "Subject bedroom count/property type unavailable; no subject rent estimate supported." };
  const matches = listings.filter(row => row.distanceMiles <= 0.75 && askedThisYear(row)
    && row.bedrooms === subject.bedrooms && kind(row.propertyType) === propertyType
    && (subject.bathrooms == null || row.bathrooms === subject.bathrooms)
    && (subject.squareFeet == null || row.squareFeet != null && Math.abs(row.squareFeet / subject.squareFeet - 1) <= 0.2));
  return {
    listings: matches,
    basis: "Same property type and exact bedrooms/bathrooms when supplied; size within 20% when supplied. These planning filters do not establish matching condition, amenities, or micro-location.",
  };
}

/** Compare like statistics and bedrooms. ZIP is a cross-check, never a replacement
 * for local comps; its property/size mix can differ from the matched sample. */
export function compareRentalBenchmarks(listings: LocalRentalListing[], bedrooms: number | null | undefined, market: any) {
  if (!listings.length || bedrooms == null) return null;
  const group = market?.byBedroom?.find((row: any) => row.bedrooms === bedrooms);
  if (!(group?.avgRent > 0) || !Number.isFinite(group.avgRent)) return null;
  const localAverage = listings.reduce((sum, row) => sum + row.price, 0) / listings.length;
  const differencePercent = (localAverage / group.avgRent - 1) * 100;
  return {
    statistic: "average advertised monthly rent", bedrooms,
    localAverage, localCount: listings.length, limitedLocalSample: listings.length < 5,
    zipAverage: group.avgRent, zipCount: group.totalListings ?? null,
    zipCode: market.zipCode, zipFetchedAt: market.fetchedAt, zipStale: market.isStale ?? false,
    differencePercent, direction: Math.abs(differencePercent) <= 10 ? "in_line" : differencePercent > 0 ? "above" : "below",
    inLineThresholdPercent: 10,
    interpretation: "Within 10% is an application planning convention, not a statistical test. Compare the same-bedroom averages; the ZIP has a broader property/size mix. Four nearby matches remain a limited sample. In-line results support typical area asking-rent language, not a guaranteed achieved rent.",
  };
}
