import { matchOpenStatus, type LicensedBusiness, type MapsListing, type OpenStatus } from "../shared/openStatus";
import { fetchGooglePlacesData } from "./google-places";
import { getShared, putShared } from "./sharedCache";

/** Each lookup is paid, so the daily total is capped. */
export const MAX_BUSINESSES = 10;
const DAILY_LOOKUPS = 500;
const HOLD_MS = 10 * 60_000;
let day = "", used = 0;

export type FoundListing = MapsListing & { id?: string };
export interface GoogleLookup {
  search(business: LicensedBusiness, lat: number, lon: number): Promise<FoundListing[]>;
  /** The live listing behind a saved place ID, or null if Google retired the ID. */
  byId(id: string): Promise<FoundListing | null>;
}

/**
 * Google allows only its place IDs to be stored, not names, ratings or statuses. The saved ID
 * turns the next check into a direct lookup of the right listing instead of another search.
 */
export interface SavedPlaceIds { get(key: string): Promise<string | undefined>; put(key: string, id: string): Promise<void> }
const database: SavedPlaceIds = {
  get: async (key) => (await getShared<string>("google-place-id", key, 60))?.body,
  put: (key, id) => putShared("google-place-id", key, id),
};

const apiKey = () => {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("Google Maps search is not configured");
  return key;
};
const listing = (p: any): FoundListing =>
  ({ id: p.id, name: p.displayName?.text ?? "", address: p.formattedAddress ?? null, businessStatus: p.businessStatus ?? null });

const byId: GoogleLookup["byId"] = async (id) => {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
    headers: { "X-Goog-Api-Key": apiKey(), "X-Goog-FieldMask": "id,displayName,formattedAddress,businessStatus" },
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 404 || res.status === 400) return null;
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Google Maps replied ${data.error?.status ?? res.status}`);
  return listing(data);
};

const search: GoogleLookup["search"] = async (business, lat, lon) => {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "X-Goog-Api-Key": apiKey(),
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.businessStatus",
    },
    body: JSON.stringify({
      textQuery: `${business.name}, ${business.address}, Chicago, IL`, pageSize: 5,
      locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius: 5000 } },
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Google Maps replied ${data.error?.status ?? res.status}`);
  return (data.places ?? []).map(listing);
};

const recent = new Map<string, { until: number; status: OpenStatus }>();

/** Listings already fetched for the report answer first, at no cost. A failed lookup is "unknown", never closed. */
export async function lookupOpenStatuses(
  businesses: readonly LicensedBusiness[], lat: number, lon: number, known: readonly MapsListing[] = [], google: GoogleLookup = { search, byId },
  saved: SavedPlaceIds = database,
): Promise<OpenStatus[]> {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  return Promise.all(businesses.slice(0, MAX_BUSINESSES).map(async (business): Promise<OpenStatus> => {
    const free = matchOpenStatus(business, known);
    if (free) return free;
    const key = `${business.name}|${business.address}`.toLowerCase();
    const hit = recent.get(key);
    if (hit && hit.until > Date.now()) return hit.status;
    if (used >= DAILY_LOOKUPS) return "unknown";
    try {
      const id = await saved.get(key);
      let status: OpenStatus | null = null;
      if (id) {
        used++;
        const place = await google.byId(id);
        status = place && matchOpenStatus(business, [place]);
        // A closed listing may have been replaced by a new one, so a closure is always searched again.
        if (status === "closed") status = null;
      }
      if (!status) {
        used++;
        const found = await google.search(business, lat, lon);
        status = matchOpenStatus(business, found) ?? "not_found";
        const match = found.find((l) => l.id && matchOpenStatus(business, [l]) === status);
        if (match?.id && match.id !== id) await saved.put(key, match.id);
      }
      if (recent.size > 5_000) recent.clear();
      recent.set(key, { until: Date.now() + HOLD_MS, status });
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
