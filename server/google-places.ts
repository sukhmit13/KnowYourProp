/**
 * Competitive landscape via Google Places API (classic Text Search)
 *
 * Direct synchronous API call — results in ~200ms instead of 60-90s.
 * Google does not allow its names, ratings or statuses to be stored, so results are only
 * held in memory for a few minutes, long enough for one report to reuse its own search.
 * Requires: GOOGLE_PLACES_API_KEY environment variable
 * Endpoint: https://maps.googleapis.com/maps/api/place/textsearch/json
 */

import axios from 'axios';

const HOLD_MS = 10 * 60_000;
const held = new Map<string, { until: number; result: Promise<GooglePlacesResult> }>();
const MAX_RADIUS_MILES = 1.0;
const MAX_RADIUS_METERS = Math.round(MAX_RADIUS_MILES * 1609.34);

const PLACES_TEXT_SEARCH_URL =
  'https://maps.googleapis.com/maps/api/place/textsearch/json';

export interface GooglePlace {
  name: string;
  address: string | null;
  rating: number | null;
  reviewsCount: number | null;
  distanceMiles: number | null;
  url: string | null;
  phone: string | null;
  /** Google's own flag: OPERATIONAL, CLOSED_TEMPORARILY or CLOSED_PERMANENTLY. */
  businessStatus: string | null;
}

export interface GooglePlacesResult {
  places: GooglePlace[];
  /** Listings Google marks permanently closed. Never counted as competitors. */
  closed: GooglePlace[];
  /** Google returned a full page, so there are probably more places than listed. */
  capped: boolean;
  count: number;
  searchTerm: string;
  avgRating: number | null;
  fetchedAt: string;
  status: 'pending' | 'complete';
}

function cacheKey(lat: number, lon: number, searchTerm: string): string {
  const slug = searchTerm.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 50);
  return `${lat.toFixed(3)}_${lon.toFixed(3)}_${slug}`;
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Google sends at most this many places per search. */
const PAGE_SIZE = 20;

export function buildResult(
  items: any[],
  lat: number,
  lon: number,
  searchTerm: string,
): GooglePlacesResult {
  const seen = new Set<string>();
  const all: GooglePlace[] = items
    .filter(item => !!item.name)
    .map(item => {
      const placeLat = item.geometry?.location?.lat ?? null;
      const placeLon = item.geometry?.location?.lng ?? null;
      const dist =
        placeLat != null && placeLon != null
          ? parseFloat(haversineMiles(lat, lon, placeLat, placeLon).toFixed(2))
          : null;
      const placeId = item.place_id ?? null;
      return {
        name: item.name,
        address: item.formatted_address ?? null,
        rating: item.rating ?? null,
        reviewsCount: item.user_ratings_total ?? null,
        distanceMiles: dist,
        url: placeId ? `https://www.google.com/maps/place/?q=place_id:${placeId}` : null,
        phone: null,
        businessStatus: item.business_status ?? null,
      };
    })
    .filter(p => p.distanceMiles === null || p.distanceMiles <= MAX_RADIUS_MILES)
    .sort((a, b) => (a.distanceMiles ?? 99) - (b.distanceMiles ?? 99))
    .filter(p => {
      const key = `${(p.name || '').trim().toUpperCase()}|${(p.address || '').trim().toUpperCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const isClosed = (p: GooglePlace) => p.businessStatus === 'CLOSED_PERMANENTLY';
  const places = all.filter(p => !isClosed(p));

  const ratings = places.map(p => p.rating).filter((r): r is number => r !== null);
  const avgRating =
    ratings.length > 0
      ? parseFloat((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1))
      : null;

  return {
    places,
    closed: all.filter(isClosed),
    capped: items.length >= PAGE_SIZE,
    count: places.length,
    searchTerm,
    avgRating,
    fetchedAt: new Date().toISOString(),
    status: 'complete',
  };
}

export async function fetchGooglePlacesData(
  lat: number,
  lon: number,
  searchTerm: string,
): Promise<GooglePlacesResult> {
  const fetchedAt = new Date().toISOString();
  const empty = (): GooglePlacesResult => ({
    places: [], closed: [], capped: false, count: 0, searchTerm, avgRating: null, fetchedAt, status: 'complete',
  });

  if (!searchTerm.trim()) return empty();

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    // A search that never ran must not look like a search that found nothing.
    throw new Error('Google Maps search is not configured');
  }

  // One paid search serves every part of the report that asks for it within a few minutes.
  const now = Date.now();
  held.forEach((v, k) => { if (v.until <= now) held.delete(k); });
  const key = cacheKey(lat, lon, searchTerm);
  const recent = held.get(key);
  if (recent) return recent.result;
  const result = searchGoogle(lat, lon, searchTerm, apiKey);
  held.set(key, { until: now + HOLD_MS, result });
  result.catch(() => held.delete(key));
  return result;
}

async function searchGoogle(lat: number, lon: number, searchTerm: string, apiKey: string): Promise<GooglePlacesResult> {
  try {
    console.log(`[GPLACES] Fetching "${searchTerm}" near ${lat.toFixed(4)},${lon.toFixed(4)}`);
    const resp = await axios.get(PLACES_TEXT_SEARCH_URL, {
      params: {
        query: searchTerm,
        location: `${lat},${lon}`,
        radius: MAX_RADIUS_METERS,
        key: apiKey,
      },
      timeout: 10000,
    });

    const { status, results } = resp.data;
    if (status !== 'OK' && status !== 'ZERO_RESULTS') {
      throw new Error(`Google Maps replied ${status}`);
    }

    const items = results ?? [];
    console.log(`[GPLACES] Got ${items.length} results for "${searchTerm}"`);
    return buildResult(items, lat, lon, searchTerm);
  } catch (err: any) {
    const msg = err.response?.data?.error_message ?? err.message;
    console.error(`[GPLACES] API error: ${msg}`);
    throw new Error('Google Maps search failed');
  }
}
