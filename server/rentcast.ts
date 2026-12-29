/**
 * RentCast market data integration
 * - /v1/markets endpoint for ZIP-level stats (30 calls/month budget)
 * - /v1/listings/rental/long-term for radius-based listings
 *
 * Cache strategy: PostgreSQL rentcast_cache table (survives server restarts and redeployments)
 * - ZIP market data: 30-day TTL, keyed by ZIP code
 * - Radius listings: 14-day TTL, shared by coordinates, radius, and ZIP
 */

import type { PoolClient } from 'pg';
import { rentalCacheIsFresh, allowRentalProviderAttempt, withRentalCacheLock } from './rentalCache';
import { neighborhoodAt } from "./incentiveFit";
import { readTimesForSale, type TimeForSale } from "../shared/timeForSale";
import { normalizeLocalRentals, type LocalRentalListing } from "./rentalComparables";
import { getAssociatedAddresses } from "./pinResolver";
import { remember } from "./sharedCache";

const API_KEY  = process.env.RENTCAST_API_KEY || '';
const BASE_URL = 'https://api.rentcast.io/v1';


// ---------- Types ----------

export interface BedroomRentData {
  bedrooms: number;
  label: string;
  avgRent: number;
  medianRent: number;
  minRent: number;
  maxRent: number;
  avgPricePerSqft: number | null;
  medianSqft: number | null;
  avgDaysOnMarket: number | null;
  totalListings: number;
}

export interface RentTrend {
  month: string;
  avgRent: number;
  medianRent: number;
  totalListings: number;
}

export interface RentcastMarketData {
  isStale?: boolean;
  refreshError?: string;
  zipCode: string;
  lastUpdated: string;
  overall: {
    avgRent: number;
    medianRent: number;
    minRent: number;
    maxRent: number;
    avgPricePerSqft: number | null;
    avgDaysOnMarket: number | null;
    medianDaysOnMarket: number | null;
    totalListings: number;
  };
  byBedroom: BedroomRentData[];
  /** How long homes for sale in this ZIP have been listed, by kind. Comes with the rents in one paid answer. */
  forSale?: TimeForSale[];
  trend: RentTrend[];
  fetchedAt: number;
}

export interface RadiusRentData {
  /** Preserve actual nearby listings; bedroom aggregates alone cannot establish comparability. */
  listings?: LocalRentalListing[];
  neighborhood?: string | null;
  isStale?: boolean;
  refreshError?: string;
  lat: number;
  lng: number;
  radiusMiles: number;
  totalListings: number;
  overall: {
    avgRent: number;
    medianRent: number;
    minRent: number;
    maxRent: number;
    avgDaysOnMarket: number | null;
    medianDaysOnMarket: number | null;
  };
  byBedroom: BedroomRentData[];
  fetchedAt: number;
}

// ---------- Asking RentCast ----------

/** RentCast did not answer and nothing is saved. Different from RentCast answering "no listings". */
export class RentcastUnavailable extends Error { name = 'RentcastUnavailable'; }
const UNAVAILABLE: unique symbol = Symbol("RentCast did not answer");
type Unavailable = typeof UNAVAILABLE;
/** Thrown after the lock is released, so the note that starts the pause between tries is kept. */
function answered<T>(value: T | Unavailable): T {
  if (value === UNAVAILABLE) throw new RentcastUnavailable("RentCast did not answer");
  return value as T;
}
/** A saved "no listings" answer reads back as null. */
const orNone = <T>(data: T, listings: (data: T) => number): T | null => (listings(data) === 0 ? null : data);

const PASSING = new Set([408, 429, 500, 502, 503, 504]);
/** A dropped call, a rate limit or a server error is tried again; a refusal is not. */
export async function askRentcast(url: string, { totalMs = 22_000, pauseMs = 1_000 } = {}): Promise<Response> {
  const until = Date.now() + totalMs;
  for (let attempt = 1; ; attempt++) {
    const last = attempt === 3;
    let problem: string;
    let wait = pauseMs * attempt;
    try {
      const res = await fetch(url, {
        headers: { 'X-Api-Key': API_KEY, accept: 'application/json' },
        signal: AbortSignal.timeout(Math.max(1, Math.min(12_000, until - Date.now()))),
      });
      if (res.ok || !PASSING.has(res.status) || last) return res;
      problem = `status ${res.status}`;
      wait = Math.max(wait, (Number(res.headers.get('retry-after')) || 0) * 1000);
    } catch (err: any) {
      problem = err.message;
      if (last) throw err;
    }
    if (Date.now() + wait + 1_000 >= until) throw new Error(`gave up after ${attempt} tries: ${problem}`);
    console.warn(`[RENTCAST] Try ${attempt} failed (${problem}); trying again`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

const PAGE = 500;
/** RentCast sends at most 500 listings at a time. Crowded areas have more, so the rest is asked for too.
 * All pages or nothing: a median from half the listings would look complete and not be. */
export async function allActiveRentals(lat: number, lng: number, radiusMiles: number, ask = askRentcast, filter = '', status = 'Active'): Promise<any[]> {
  const found = new Map<string, any>();
  for (let page = 0; page < 6; page++) {
    const res = await ask(`${BASE_URL}/listings/rental/long-term?latitude=${lat}&longitude=${lng}&radius=${radiusMiles}&limit=${PAGE}&offset=${page * PAGE}&status=${status}${filter}`);
    if (!res.ok && res.status !== 404) throw new Error(`status ${res.status}`);
    const rows = res.status === 404 ? [] : await res.json();
    if (!Array.isArray(rows)) throw new Error('unexpected answer');
    // A listing can slide to the next page between two requests; its id keeps it from counting twice.
    rows.forEach((row: any, i: number) => found.set(row.id ?? `${page}:${i}`, row));
    if (rows.length < PAGE) return Array.from(found.values());
  }
  throw new Error('more rentals than can be read');
}

// ---------- DB cache ----------

export async function getCached<T extends { fetchedAt: number }>(
  cacheType: string, key: string, client: PoolClient, allowStale = false
): Promise<T | null> {
  try {
    const result = await client.query(
      'SELECT data, fetched_at FROM rentcast_cache WHERE cache_key = $1 AND cache_type = $2 LIMIT 1',
      [key, cacheType]
    );
    const row = result.rows[0];
    if (!row) return null;
    const fetchedAt = Number(row.fetched_at);
    if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || fetchedAt > Date.now()) return null;
    if (!allowStale && !rentalCacheIsFresh(cacheType, fetchedAt)) return null;
    const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
    return { ...data, fetchedAt } as T;
  } catch (err: any) {
    console.warn('[RENTCAST CACHE] DB read error:', err.message);
    throw err; // Do not spend provider credits when the shared cache cannot be read.
  }
}

export async function setCached<T>(cacheType: string, key: string, value: T & { fetchedAt: number }, client: PoolClient): Promise<void> {
  try {
    const { fetchedAt, ...data } = value as any;
    await client.query(
      `INSERT INTO rentcast_cache (cache_key, cache_type, data, fetched_at)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (cache_key) DO UPDATE
         SET data = EXCLUDED.data, fetched_at = EXCLUDED.fetched_at, cache_type = EXCLUDED.cache_type`,
      [key, cacheType, JSON.stringify(data), fetchedAt]
    );
  } catch (err: any) {
    console.warn('[RENTCAST CACHE] DB write error:', err.message);
    throw err;
  }
}

// ---------- Helpers ----------

const BEDROOM_LABELS: Record<number, string> = {
  0: 'Studio', 1: '1 Bedroom', 2: '2 Bedrooms',
  3: '3 Bedrooms', 4: '4 Bedrooms', 5: '5 Bedrooms',
};

/** The middle value, or halfway between the middle two. */
function middle(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
const known = (values: unknown[]) => values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

export function computeStats(prices: number[], doms: number[]) {
  const mean = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
  const days = middle(doms);
  return {
    avg: mean(prices)!,
    median: Math.round(middle(prices)!),
    min: Math.min(...prices),
    max: Math.max(...prices),
    avgDom: mean(doms),
    medianDom: days == null ? null : Math.round(days),
  };
}

// ---------- ZIP-level market data ----------

export async function getRentcastMarket(zipCode: string): Promise<RentcastMarketData | null> {
  return orNone(answered(await withRentalCacheLock(`market:${zipCode}`, client => getRentcastMarketLocked(zipCode, client))), (data) => data.overall.totalListings);
}

async function getRentcastMarketLocked(zipCode: string, client: PoolClient): Promise<RentcastMarketData | Unavailable> {
  const cached = await getCached<RentcastMarketData>('market', zipCode, client);
  // An answer saved before the for-sale half was kept is asked for once more.
  if (cached?.forSale || (cached && !API_KEY)) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST] DB cache hit for ${zipCode} (${ageDays}d old)`);
    return cached;
  }
  const stale = await getCached<RentcastMarketData>('market', zipCode, client, true);
  const fallback = cached ? cached : stale ? { ...stale, isStale: true, refreshError: 'ZIP rental market refresh is unavailable; showing the last retrieved data.' } : UNAVAILABLE;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, `market:${zipCode}`))) return fallback;

  try {
    console.log(`[RENTCAST] Fetching market data for ZIP ${zipCode}`);
    const res = await askRentcast(`${BASE_URL}/markets?zipCode=${zipCode}`);

    if (res.status === 429) { console.warn('[RENTCAST] Rate limit hit'); return fallback; }
    if (!res.ok && res.status !== 404) { console.warn(`[RENTCAST] Error ${res.status} for ${zipCode}`); return fallback; }

    const answer = res.status === 404 ? null : await res.json();
    const rd = answer?.rentalData, forSale = readTimesForSale(answer?.saleData);
    if (!rd) {
      const none = { zipCode, overall: { totalListings: 0 }, byBedroom: [], trend: [], forSale, fetchedAt: Date.now() } as unknown as RentcastMarketData;
      await setCached('market', zipCode, none, client);
      return none;
    }

    const byBedroom: BedroomRentData[] = (rd.dataByBedrooms ?? [])
      .filter((b: any) => b.bedrooms <= 5 && b.totalListings >= 3)
      .map((b: any) => ({
        bedrooms: b.bedrooms,
        label: BEDROOM_LABELS[b.bedrooms] ?? `${b.bedrooms} Bedrooms`,
        avgRent: Math.round(b.averageRent),
        medianRent: Math.round(b.medianRent),
        minRent: Math.round(b.minRent),
        maxRent: Math.round(b.maxRent),
        avgPricePerSqft: b.averageRentPerSquareFoot ? Math.round(b.averageRentPerSquareFoot * 100) / 100 : null,
        medianSqft: b.medianSquareFootage ?? null,
        avgDaysOnMarket: b.averageDaysOnMarket == null ? null : Math.round(b.averageDaysOnMarket),
        totalListings: b.totalListings,
      }));

    const historyEntries = Object.entries(rd.history ?? {}) as [string, any][];
    const trend: RentTrend[] = historyEntries
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 6)
      .map(([month, d]) => ({
        month,
        avgRent: Math.round(d.averageRent),
        medianRent: Math.round(d.medianRent),
        totalListings: d.totalListings,
      }));

    const result: RentcastMarketData = {
      zipCode,
      lastUpdated: rd.lastUpdatedDate,
      overall: {
        avgRent: Math.round(rd.averageRent),
        medianRent: Math.round(rd.medianRent),
        minRent: Math.round(rd.minRent),
        maxRent: Math.round(rd.maxRent),
        avgPricePerSqft: rd.averageRentPerSquareFoot ? Math.round(rd.averageRentPerSquareFoot * 100) / 100 : null,
        avgDaysOnMarket: rd.averageDaysOnMarket == null ? null : Math.round(rd.averageDaysOnMarket),
        medianDaysOnMarket: rd.medianDaysOnMarket == null ? null : Math.round(rd.medianDaysOnMarket),
        totalListings: rd.totalListings,
      },
      byBedroom,
      forSale,
      trend,
      fetchedAt: Date.now(),
    };

    await setCached('market', zipCode, result, client);
    console.log(`[RENTCAST] Saved to DB cache for ${zipCode}: ${byBedroom.length} bedroom tiers`);
    return result;

  } catch (err: any) {
    console.error('[RENTCAST] Fetch error:', err.message);
    return fallback;
  }
}

// ---------- Radius-based rental listings ----------

/** Match the actual search not a different property's
 * one-kilometre grid cell. Equivalent geocodes still share cached results.
 */
export function radiusCacheKey(lat: number, lng: number, radiusMiles = 0.75, zipCode = ''): string {
  return `radius:v2:${lat.toFixed(4)},${lng.toFixed(4)}:${radiusMiles.toFixed(3)}:${zipCode.trim()}`;
}

export async function getRentcastRadius(
  lat: number,
  lng: number,
  zipCode?: string,
  radiusMiles = 0.75,
): Promise<RadiusRentData | null> {
  const key = radiusCacheKey(lat, lng, radiusMiles, zipCode);
  return orNone(answered(await withRentalCacheLock(key, client => getRentcastRadiusLocked(lat, lng, zipCode, radiusMiles, key, client))), (data) => data.totalListings);
}

async function getRentcastRadiusLocked(
  lat: number, lng: number, zipCode: string | undefined, radiusMiles: number, key: string, client: PoolClient,
): Promise<RadiusRentData | Unavailable> {
  const cached = await getCached<RadiusRentData>('radius', key, client);
  if (cached && (Array.isArray(cached.listings) || !API_KEY)) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST RADIUS] DB cache hit for ${key} (${ageDays}d old)`);
    return cached;
  }
  const stale = await getCached<RadiusRentData>('radius', key, client, true);
  const fallback = stale ? { ...stale, isStale: true, refreshError: 'Nearby rental refresh is unavailable; showing the last retrieved listings.' } : UNAVAILABLE;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, key))) return fallback;

  try {
    console.log(`[RENTCAST RADIUS] Fetching listings within ${radiusMiles}mi of ${lat},${lng} (key: ${key})`);
    const listings = await allActiveRentals(lat, lng, radiusMiles);

    const valid = listings.filter(l =>
      typeof l.price === 'number' && l.price >= 400 && l.price <= 15000
    );
    if (!valid.length) {
      const none = { listings: [], lat, lng, radiusMiles, totalListings: 0, byBedroom: [], fetchedAt: Date.now() } as unknown as RadiusRentData;
      await setCached('radius', key, none, client);
      return none;
    }

    const allPrices = valid.map(l => l.price);
    const allDoms   = known(valid.map(l => l.daysOnMarket));
    const overall   = computeStats(allPrices, allDoms);

    const bedroomGroups = new Map<number, { prices: number[]; doms: number[]; sqfts: number[] }>();
    for (const l of valid) {
      const beds = typeof l.bedrooms === 'number' ? l.bedrooms : -1;
      if (beds < 0 || beds > 5) continue;
      if (!bedroomGroups.has(beds)) bedroomGroups.set(beds, { prices: [], doms: [], sqfts: [] });
      const g = bedroomGroups.get(beds)!;
      g.prices.push(l.price);
      g.doms.push(...known([l.daysOnMarket]));
      if (l.squareFootage) g.sqfts.push(l.squareFootage);
    }

    const byBedroom: BedroomRentData[] = [];
    for (const [beds, g] of [...bedroomGroups.entries()].sort((a, b) => a[0] - b[0])) {
      if (g.prices.length < 2) continue;
      const stats   = computeStats(g.prices, g.doms);
      const sizes = middle(g.sqfts), medSqft = sizes == null ? null : Math.round(sizes);
      const avgPsf   = medSqft && stats.median ? Math.round((stats.median / medSqft) * 100) / 100 : null;

      byBedroom.push({
        bedrooms: beds,
        label: BEDROOM_LABELS[beds] ?? `${beds} Bedrooms`,
        avgRent: stats.avg,
        medianRent: stats.median,
        minRent: stats.min,
        maxRent: stats.max,
        avgPricePerSqft: avgPsf,
        medianSqft: medSqft,
        avgDaysOnMarket: stats.avgDom,
        totalListings: g.prices.length,
      });
    }

    const result: RadiusRentData = {
      listings: normalizeLocalRentals(valid, lat, lng, radiusMiles, neighborhoodAt),
      neighborhood: neighborhoodAt(lat, lng),
      lat, lng, radiusMiles,
      totalListings: valid.length,
      overall: {
        avgRent: overall.avg,
        medianRent: overall.median,
        minRent: overall.min,
        maxRent: overall.max,
        avgDaysOnMarket: overall.avgDom,
        medianDaysOnMarket: overall.medianDom,
      },
      byBedroom,
      fetchedAt: Date.now(),
    };

    await setCached('radius', key, result, client);
    console.log(`[RENTCAST RADIUS] Saved to DB cache for ${key}: ${valid.length} listings, ${byBedroom.length} bedroom groups`);
    return result;

  } catch (err: any) {
    console.error('[RENTCAST RADIUS] Error:', err.message);
    return fallback;
  }
}

// ---------- Subject-Property Rental Listing History (last 5 years) ----------

export interface PropertyRentHistoryItem {
  formattedAddress: string;
  unit: string | null;
  matchScope: 'unit' | 'building';
  status: string;
  price: number;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFootage: number | null;
  listedDate: string | null;
  removedDate: string | null;
  daysOnMarket: number | null;
}

export interface PropertyRentHistoryData {
  address: string;
  unitRequested: string | null;
  lookbackYears: number | null;
  items: PropertyRentHistoryItem[];
  unitMatchCount: number;
  buildingMatchCount: number;
  fetchedAt: number;
  isStale?: boolean;
  refreshError?: string;
}

const STREET_SUFFIX_RE = /\b(STREET|ST|AVENUE|AVE|ROAD|RD|BOULEVARD|BLVD|DRIVE|DR|PLACE|PL|COURT|CT|LANE|LN|WAY|WY|PARKWAY|PKWY|TERRACE|TER)\.?$/i;
const UNIT_EXTRACT_RE = /(?:,?\s+(?:UNIT|APT|APARTMENT|SUITE|STE|FL|FLOOR)\s+|,?\s*#\s*)([A-Z0-9-]+)\b/i;

function normalizeUnitToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .toUpperCase()
    .replace(/^(?:UNIT|APT|APARTMENT|SUITE|STE|FL|FLOOR|#)\s*/i, '')
    .replace(/^#/, '')
    .replace(/[^A-Z0-9-]/g, '')
    .trim();
  return cleaned || null;
}

function parseStreetAndUnit(address: string, addressLine2?: string | null): {
  num: string;
  dir: string;
  street: string;
  unit: string | null;
} | null {
  if (!address) return null;
  // Extract unit from addressLine2 first, otherwise from the street portion before city
  let unit = normalizeUnitToken(addressLine2);
  let streetPart = address.trim();
  // Keep everything before ", Chicago" / ", IL" / state-zip; preserve ", Apt 2" if before city
  const commaParts = streetPart.split(',').map(s => s.trim()).filter(Boolean);
  streetPart = commaParts[0] || streetPart;
  if (!unit && commaParts.length >= 2) {
    const second = commaParts[1];
    if (/^(?:UNIT|APT|APARTMENT|SUITE|STE|#)/i.test(second)) {
      unit = normalizeUnitToken(second);
    }
  }
  const unitInLine1 = streetPart.match(UNIT_EXTRACT_RE);
  if (unitInLine1) {
    if (!unit) unit = normalizeUnitToken(unitInLine1[1]);
    streetPart = streetPart.slice(0, unitInLine1.index).trim();
  }

  const tokens = streetPart
    .toUpperCase()
    .replace(/[.,#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (tokens.length < 2) return null;
  const num = tokens[0];
  if (!/^\d+[A-Z]?$/.test(num)) return null;

  const dirMap: Record<string, string> = { N: 'N', NORTH: 'N', S: 'S', SOUTH: 'S', E: 'E', EAST: 'E', W: 'W', WEST: 'W' };
  let idx = 1;
  let dir = '';
  if (dirMap[tokens[idx]]) {
    dir = dirMap[tokens[idx]];
    idx++;
  }
  const rest = tokens.slice(idx).join(' ').replace(STREET_SUFFIX_RE, '').trim();
  if (!rest) return null;
  return { num, dir, street: rest, unit };
}

export function filterPropertyRentHistory(
  subjectAddress: string,
  rawListings: any[],
  nowMs = Date.now(),
  lookbackYears: number | null = null,
  alternateAddresses: string[] = [],
): { unitRequested: string | null; items: PropertyRentHistoryItem[] } {
  const subject = parseStreetAndUnit(subjectAddress);
  if (!subject) return { unitRequested: null, items: [] };

  const allowedBuildings = [subject, ...alternateAddresses.map(a => parseStreetAndUnit(a)).filter((x): x is NonNullable<typeof x> => Boolean(x))];

  const cutoffMs = lookbackYears != null
    ? nowMs - lookbackYears * 365.25 * 24 * 60 * 60 * 1000
    : null;
  const dedup = new Set<string>();
  const items: PropertyRentHistoryItem[] = [];

  for (const l of rawListings || []) {
    const candidate = parseStreetAndUnit(
      l.addressLine1 || l.formattedAddress || '',
      l.addressLine2,
    );
    if (!candidate) continue;
    const matchesBuilding = allowedBuildings.some(b =>
      candidate.num === b.num &&
      candidate.street === b.street &&
      (!b.dir || !candidate.dir || b.dir === candidate.dir)
    );
    if (!matchesBuilding) continue;

    const isUnitMatch = Boolean(
      subject.unit && candidate.unit && subject.unit === candidate.unit &&
      candidate.num === subject.num && candidate.street === subject.street
    );
    const matchScope: 'unit' | 'building' = isUnitMatch ? 'unit' : 'building';
    const baseFormatted = l.formattedAddress || [l.addressLine1, l.addressLine2].filter(Boolean).join(', ');
    const bedrooms = typeof l.bedrooms === 'number' ? l.bedrooms : null;
    const bathrooms = typeof l.bathrooms === 'number' ? l.bathrooms : null;
    const squareFootage = typeof l.squareFootage === 'number' ? Math.round(l.squareFootage) : null;

    // Collect top-level record plus any historical cycles in l.history
    const entries: Array<{
      price: number;
      status: string;
      listedDate: string | null;
      removedDate: string | null;
      daysOnMarket: number | null;
    }> = [];

    if (typeof l?.price === 'number' && l.price >= 300 && l.price <= 25000) {
      entries.push({
        price: Math.round(l.price),
        status: typeof l.status === 'string' ? l.status : 'Inactive',
        listedDate: typeof l.listedDate === 'string' ? l.listedDate : null,
        removedDate: typeof l.removedDate === 'string' ? l.removedDate : null,
        daysOnMarket: typeof l.daysOnMarket === 'number' ? Math.round(l.daysOnMarket) : null,
      });
    }

    if (l?.history && typeof l.history === 'object') {
      for (const [dateKey, ev] of Object.entries<any>(l.history)) {
        if (!ev || typeof ev.price !== 'number' || ev.price < 300 || ev.price > 25000) continue;
        const evListed = typeof ev.listedDate === 'string' ? ev.listedDate : (/^\d{4}-\d{2}-\d{2}/.test(dateKey) ? dateKey : null);
        const evRemoved = typeof ev.removedDate === 'string' ? ev.removedDate : null;
        entries.push({
          price: Math.round(ev.price),
          status: evRemoved ? 'Inactive' : (typeof l.status === 'string' ? l.status : 'Inactive'),
          listedDate: evListed,
          removedDate: evRemoved,
          daysOnMarket: typeof ev.daysOnMarket === 'number' ? Math.round(ev.daysOnMarket) : null,
        });
      }
    }

    for (const entry of entries) {
      const refDateStr = entry.listedDate || entry.removedDate || (typeof l.lastSeenDate === 'string' ? l.lastSeenDate : null);
      const refMs = refDateStr ? Date.parse(refDateStr) : NaN;
      if (cutoffMs != null && Number.isFinite(refMs) && refMs < cutoffMs) continue;

      const dateTag = (entry.listedDate || entry.removedDate || '').slice(0, 10);
      const dedupKey = `${candidate.num}|${candidate.street}|${candidate.unit || ''}|${dateTag}|${entry.price}`;
      if (dedup.has(dedupKey)) continue;
      dedup.add(dedupKey);

      items.push({
        formattedAddress: baseFormatted,
        unit: candidate.unit,
        matchScope,
        status: entry.status,
        price: entry.price,
        bedrooms,
        bathrooms,
        squareFootage,
        listedDate: entry.listedDate,
        removedDate: entry.removedDate,
        daysOnMarket: entry.daysOnMarket,
      });
    }
  }

  items.sort((a, b) => {
    if (a.matchScope !== b.matchScope) return a.matchScope === 'unit' ? -1 : 1;
    const ta = Date.parse(a.listedDate || a.removedDate || '') || 0;
    const tb = Date.parse(b.listedDate || b.removedDate || '') || 0;
    return tb - ta;
  });

  return { unitRequested: subject.unit, items };
}

/**
 * Listings that are up and ones that came down, close enough to hold this address.
 * RentCast answers with active listings only unless asked for the others, so it is asked twice. Before December 29, 2026 it was asked once, and past rentals were missed.
 */
export async function rentalsOnAndOff(lat: number, lng: number, ask = askRentcast): Promise<any[]> {
  const [up, down] = await Promise.all(['Active', 'Inactive'].map((status) => allActiveRentals(lat, lng, 0.05, ask, '', status)));
  return [...up, ...down];
}

export async function getRentcastPropertyHistory(
  address: string,
  lat: number,
  lng: number,
  pin?: string,
): Promise<PropertyRentHistoryData | null> {
  const subject = parseStreetAndUnit(address);
  if (!subject) return null;
  const cleanPin = pin ? pin.replace(/[^0-9]/g, '') : '';
  const key = `history_v4_${subject.num}_${subject.dir}_${subject.street}_${subject.unit || 'BLDG'}_${cleanPin || 'NOPIN'}`.replace(/\s+/g, '_');
  return answered(await withRentalCacheLock(`property_history:${key}`, client =>
    loadRentcastPropertyHistory(address, lat, lng, key, client, cleanPin || undefined),
  ));
}

async function loadRentcastPropertyHistory(
  address: string,
  lat: number,
  lng: number,
  key: string,
  client: PoolClient,
  pin?: string,
): Promise<PropertyRentHistoryData | Unavailable> {
  const cached = await getCached<PropertyRentHistoryData>('property_history', key, client);
  if (cached) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST HISTORY] DB cache hit for ${key} (${ageDays}d old)`);
    return cached;
  }

  const stale = await getCached<PropertyRentHistoryData>('property_history', key, client, true);
  const fallback = stale
    ? { ...stale, isStale: true, refreshError: 'Rental history refresh is unavailable; showing the last retrieved listings.' }
    : UNAVAILABLE;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, key))) return fallback;

  try {
    // Resolve any sibling street addresses on the same PIN (e.g. 2819 & 2821 W Walnut)
    // before filtering the single 0.03-mile RentCast response — zero extra RentCast calls.
    const alternateAddresses = pin ? (await getAssociatedAddresses(address, [pin])).slice(1) : [];

    console.log(`[RENTCAST HISTORY] Fetching property rental history near ${lat},${lng} for "${address}"${alternateAddresses.length ? ` (+${alternateAddresses.length} sibling PIN addresses)` : ''}`);
    // The page asks before and after the parcel is known. Both read the same listings, so RentCast is paid once.
    const { listings: rawListings, fetchedAt } = await remember('rentcast-near-property-2', [lat.toFixed(5), lng.toFixed(5)], 1,
      async () => ({ listings: await rentalsOnAndOff(lat, lng), fetchedAt: Date.now() }));
    const { unitRequested, items } = filterPropertyRentHistory(
      address,
      Array.isArray(rawListings) ? rawListings : [],
      Date.now(),
      null,
      alternateAddresses,
    );

    const result: PropertyRentHistoryData = {
      address,
      unitRequested,
      lookbackYears: null,
      items,
      unitMatchCount: items.filter(i => i.matchScope === 'unit').length,
      buildingMatchCount: items.filter(i => i.matchScope === 'building').length,
      fetchedAt,
    };

    await setCached('property_history', key, result, client);
    console.log(`[RENTCAST HISTORY] Saved to DB cache for ${key}: ${items.length} matching listings (${result.unitMatchCount} unit, ${result.buildingMatchCount} building)`);
    return result;
  } catch (err: any) {
    console.error('[RENTCAST HISTORY] Error:', err.message);
    return fallback;
  }
}
