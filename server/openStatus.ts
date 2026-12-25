import { matchOpenStatus, type LicensedBusiness, type MapsListing, type OpenStatus } from "../shared/openStatus";
import { fetchGooglePlacesData } from "./google-places";

/** Each lookup is a paid Google search, so answers are kept a week and the daily total is capped. */
export const MAX_BUSINESSES = 10;
const DAILY_LOOKUPS = 2_000;
const KEEP_MS = 7 * 24 * 60 * 60_000;
const cache = new Map<string, { status: OpenStatus; until: number }>();
let day = "", used = 0;

export type ListingSearch = (business: LicensedBusiness, lat: number, lon: number) => Promise<MapsListing[]>;

const searchGoogle: ListingSearch = async (business, lat, lon) => {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("Google Maps search is not configured");
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.businessStatus",
    },
    body: JSON.stringify({
      textQuery: `${business.name}, ${business.address}, Chicago, IL`, pageSize: 5,
      locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius: 5000 } },
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Google Maps replied ${data.error?.status ?? res.status}`);
  return (data.places ?? []).map((p: any) => ({ name: p.displayName?.text ?? "", address: p.formattedAddress ?? null, businessStatus: p.businessStatus ?? null }));
};

/** Listings already fetched for the report answer first, at no cost. A failed lookup is "unknown", never closed. */
export async function lookupOpenStatuses(
  businesses: readonly LicensedBusiness[], lat: number, lon: number, known: readonly MapsListing[] = [], search: ListingSearch = searchGoogle,
): Promise<OpenStatus[]> {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  if (cache.size > 20_000) cache.clear();
  return Promise.all(businesses.slice(0, MAX_BUSINESSES).map(async (business): Promise<OpenStatus> => {
    const free = matchOpenStatus(business, known);
    if (free) return free;
    const key = `${business.name}|${business.address}`.toLowerCase();
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.status;
    if (used >= DAILY_LOOKUPS) return "unknown";
    used++;
    try {
      const status = matchOpenStatus(business, await search(business, lat, lon)) ?? "not_found";
      cache.set(key, { status, until: Date.now() + KEEP_MS });
      return status;
    } catch (err) {
      console.warn("[openStatus] Lookup failed:", (err as Error).message);
      return "unknown";
    }
  }));
}

/** The nearby search the report already paid for; empty if it is unavailable. */
export async function knownListings(lat: number, lon: number, searchTerm: string): Promise<MapsListing[]> {
  const terms = searchTerm.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5);
  const settled = await Promise.allSettled(terms.map((t) => fetchGooglePlacesData(lat, lon, t)));
  return settled.flatMap((s) => (s.status === "fulfilled" ? [...s.value.places, ...s.value.closed] : []));
}
