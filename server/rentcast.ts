/**
 * RentCast market data integration
 * - /v1/markets endpoint for ZIP-level stats (30 calls/month budget)
 * - /v1/listings/rental/long-term for radius-based listings
 *
 * Cache strategy: PostgreSQL rentcast_cache table (survives server restarts and redeployments)
 * - ZIP market data: 30-day TTL, keyed by ZIP code
 * - Radius listings: 14-day TTL, shared by coordinates, radius, and ZIP/FMR context
 */

import fs from 'fs';
import path from 'path';
import type { PoolClient } from 'pg';
import { rentalCacheIsFresh, allowRentalProviderAttempt, withRentalCacheLock } from './rentalCache';
import { normalizeLocalRentals, type LocalRentalListing } from "./rentalComparables";
import { getAssociatedAddresses } from "./pinResolver";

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
  avgDaysOnMarket: number;
  totalListings: number;
  fmrComparison?: {
    fmr: number;
    marketVsFmrPct: number;
    tier: 'dated' | 'average' | 'nice' | 'luxury';
  };
}

export interface RentTrend {
  month: string;
  avgRent: number;
  medianRent: number;
  totalListings: number;
}

export interface QualityTier {
  tier: 'dated' | 'average' | 'nice' | 'luxury';
  label: string;
  description: string;
  premiumDesc: string;
  minRent: number;
  maxRent: number | null;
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
    avgDaysOnMarket: number;
    medianDaysOnMarket: number;
    totalListings: number;
  };
  byBedroom: BedroomRentData[];
  trend: RentTrend[];
  qualityTiers: QualityTier[];
  fetchedAt: number;
}

export interface RadiusRentData {
  /** Preserve actual nearby listings; bedroom aggregates alone cannot establish comparability. */
  listings?: LocalRentalListing[];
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
    avgDaysOnMarket: number;
    medianDaysOnMarket: number;
  };
  byBedroom: BedroomRentData[];
  fetchedAt: number;
}

// ---------- DB cache ----------

async function getCached<T extends { fetchedAt: number }>(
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

async function setCached<T>(cacheType: string, key: string, value: T & { fetchedAt: number }, client: PoolClient): Promise<void> {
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

// ---------- FMR loader ----------

let fmrCache: Record<string, any> | null = null;
function getFmrForZip(zipCode: string): Record<string, number> | null {
  if (!fmrCache) {
    try {
      fmrCache = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'server/data/chicago_fmr.json'), 'utf8')
      );
    } catch { fmrCache = {}; }
  }
  return fmrCache?.[zipCode] ?? null;
}

// ---------- Helpers ----------

const BEDROOM_LABELS: Record<number, string> = {
  0: 'Studio', 1: '1 Bedroom', 2: '2 Bedrooms',
  3: '3 Bedrooms', 4: '4 Bedrooms', 5: '5 Bedrooms',
};

function fmrForBedrooms(fmr: Record<string, number>, bedrooms: number): number | null {
  const map: Record<number, string> = {
    0: 'efficiency', 1: 'oneBed', 2: 'twoBed', 3: 'threeBed', 4: 'fourBed',
  };
  const key = map[bedrooms];
  return key ? fmr[key] ?? null : null;
}

function bedroomTier(median: number, fmr: number): 'dated' | 'average' | 'nice' | 'luxury' {
  const r = median / fmr;
  if (r < 0.85) return 'dated';
  if (r <= 1.15) return 'average';
  if (r <= 1.50) return 'nice';
  return 'luxury';
}

function buildQualityTiers(fmr2Bed: number): QualityTier[] {
  return [
    {
      tier: 'dated', label: 'Dated',
      description: 'Older units, basic finishes, may need updates',
      premiumDesc: '-15% to -30% below HUD FMR',
      minRent: Math.round(fmr2Bed * 0.70), maxRent: Math.round(fmr2Bed * 0.85),
    },
    {
      tier: 'average', label: 'Average',
      description: 'Standard finishes, functional condition',
      premiumDesc: '±15% of HUD FMR baseline',
      minRent: Math.round(fmr2Bed * 0.85), maxRent: Math.round(fmr2Bed * 1.15),
    },
    {
      tier: 'nice', label: 'Nice',
      description: 'Updated units, modern finishes, in-unit W/D, central AC',
      premiumDesc: '+15% to +50% above HUD FMR',
      minRent: Math.round(fmr2Bed * 1.15), maxRent: Math.round(fmr2Bed * 1.50),
    },
    {
      tier: 'luxury', label: 'Luxury',
      description: 'New construction, premium finishes, high-end amenities',
      premiumDesc: '+50% or more above HUD FMR',
      minRent: Math.round(fmr2Bed * 1.50), maxRent: null,
    },
  ];
}

function computeStats(prices: number[], doms: number[]) {
  const sorted = [...prices].sort((a, b) => a - b);
  const sortedDom = [...doms].sort((a, b) => a - b);
  return {
    avg: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
    median: sorted[Math.floor(sorted.length / 2)],
    min: sorted[0],
    max: sorted[sorted.length - 1],
    avgDom: Math.round(sortedDom.reduce((a, b) => a + b, 0) / sortedDom.length),
    medianDom: sortedDom[Math.floor(sortedDom.length / 2)],
  };
}

// ---------- ZIP-level market data ----------

export async function getRentcastMarket(zipCode: string): Promise<RentcastMarketData | null> {
  return withRentalCacheLock(`market:${zipCode}`, client => getRentcastMarketLocked(zipCode, client));
}

async function getRentcastMarketLocked(zipCode: string, client: PoolClient): Promise<RentcastMarketData | null> {
  const cached = await getCached<RentcastMarketData>('market', zipCode, client);
  if (cached) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST] DB cache hit for ${zipCode} (${ageDays}d old)`);
    return cached;
  }
  const stale = await getCached<RentcastMarketData>('market', zipCode, client, true);
  const fallback = stale ? { ...stale, isStale: true, refreshError: 'ZIP rental market refresh is unavailable; showing the last retrieved data.' } : null;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, `market:${zipCode}`))) return fallback;

  try {
    console.log(`[RENTCAST] Fetching market data for ZIP ${zipCode}`);
    const res = await fetch(`${BASE_URL}/markets?zipCode=${zipCode}`, {
      headers: { 'X-Api-Key': API_KEY, 'accept': 'application/json' },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 429) { console.warn('[RENTCAST] Rate limit hit'); return fallback; }
    if (!res.ok) { console.warn(`[RENTCAST] Error ${res.status} for ${zipCode}`); return fallback; }

    const raw = await res.json();
    const rd = raw.rentalData;
    if (!rd) return fallback;

    const fmr = getFmrForZip(zipCode);

    const byBedroom: BedroomRentData[] = (rd.dataByBedrooms ?? [])
      .filter((b: any) => b.bedrooms <= 5 && b.totalListings >= 3)
      .map((b: any) => {
        const fmrRent = fmr ? fmrForBedrooms(fmr, b.bedrooms) : null;
        return {
          bedrooms: b.bedrooms,
          label: BEDROOM_LABELS[b.bedrooms] ?? `${b.bedrooms} Bedrooms`,
          avgRent: Math.round(b.averageRent),
          medianRent: Math.round(b.medianRent),
          minRent: Math.round(b.minRent),
          maxRent: Math.round(b.maxRent),
          avgPricePerSqft: b.averageRentPerSquareFoot ? Math.round(b.averageRentPerSquareFoot * 100) / 100 : null,
          medianSqft: b.medianSquareFootage ?? null,
          avgDaysOnMarket: Math.round(b.averageDaysOnMarket),
          totalListings: b.totalListings,
          fmrComparison: fmrRent ? {
            fmr: fmrRent,
            marketVsFmrPct: Math.round(((b.medianRent - fmrRent) / fmrRent) * 100),
            tier: bedroomTier(b.medianRent, fmrRent),
          } : undefined,
        };
      });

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

    const fmr2Bed = fmr?.twoBed ?? rd.medianRent;

    const result: RentcastMarketData = {
      zipCode,
      lastUpdated: rd.lastUpdatedDate,
      overall: {
        avgRent: Math.round(rd.averageRent),
        medianRent: Math.round(rd.medianRent),
        minRent: Math.round(rd.minRent),
        maxRent: Math.round(rd.maxRent),
        avgPricePerSqft: rd.averageRentPerSquareFoot ? Math.round(rd.averageRentPerSquareFoot * 100) / 100 : null,
        avgDaysOnMarket: Math.round(rd.averageDaysOnMarket),
        medianDaysOnMarket: Math.round(rd.medianDaysOnMarket),
        totalListings: rd.totalListings,
      },
      byBedroom,
      trend,
      qualityTiers: buildQualityTiers(fmr2Bed),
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

/** Match the actual search and its FMR context, not a different property's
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
  return withRentalCacheLock(key, client => getRentcastRadiusLocked(lat, lng, zipCode, radiusMiles, key, client));
}

async function getRentcastRadiusLocked(
  lat: number, lng: number, zipCode: string | undefined, radiusMiles: number, key: string, client: PoolClient,
): Promise<RadiusRentData | null> {
  const cached = await getCached<RadiusRentData>('radius', key, client);
  if (cached && (Array.isArray(cached.listings) || !API_KEY)) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST RADIUS] DB cache hit for ${key} (${ageDays}d old)`);
    return cached;
  }
  const stale = await getCached<RadiusRentData>('radius', key, client, true);
  const fallback = stale ? { ...stale, isStale: true, refreshError: 'Nearby rental refresh is unavailable; showing the last retrieved listings.' } : null;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, key))) return fallback;

  try {
    console.log(`[RENTCAST RADIUS] Fetching listings within ${radiusMiles}mi of ${lat},${lng} (key: ${key})`);
    const url = `${BASE_URL}/listings/rental/long-term?latitude=${lat}&longitude=${lng}&radius=${radiusMiles}&limit=500&status=Active`;
    const res = await fetch(url, {
      headers: { 'X-Api-Key': API_KEY, 'accept': 'application/json' },
      signal: AbortSignal.timeout(20000),
    });

    if (res.status === 429) { console.warn('[RENTCAST RADIUS] Rate limit'); return fallback; }
    if (!res.ok) { console.warn(`[RENTCAST RADIUS] Error ${res.status}`); return fallback; }

    const listings: any[] = await res.json();
    if (!Array.isArray(listings) || !listings.length) return fallback;

    const valid = listings.filter(l =>
      typeof l.price === 'number' && l.price >= 400 && l.price <= 15000
    );
    if (!valid.length) return fallback;

    const fmr = zipCode ? getFmrForZip(zipCode) : null;

    const allPrices = valid.map(l => l.price);
    const allDoms   = valid.map(l => l.daysOnMarket ?? 30);
    const overall   = computeStats(allPrices, allDoms);

    const bedroomGroups = new Map<number, { prices: number[]; doms: number[]; sqfts: number[] }>();
    for (const l of valid) {
      const beds = typeof l.bedrooms === 'number' ? l.bedrooms : -1;
      if (beds < 0 || beds > 5) continue;
      if (!bedroomGroups.has(beds)) bedroomGroups.set(beds, { prices: [], doms: [], sqfts: [] });
      const g = bedroomGroups.get(beds)!;
      g.prices.push(l.price);
      g.doms.push(l.daysOnMarket ?? 30);
      if (l.squareFootage) g.sqfts.push(l.squareFootage);
    }

    const byBedroom: BedroomRentData[] = [];
    for (const [beds, g] of [...bedroomGroups.entries()].sort((a, b) => a[0] - b[0])) {
      if (g.prices.length < 2) continue;
      const stats   = computeStats(g.prices, g.doms);
      const medSqft = g.sqfts.length > 0
        ? [...g.sqfts].sort((a, b) => a - b)[Math.floor(g.sqfts.length / 2)]
        : null;
      const avgPsf   = medSqft && stats.median ? Math.round((stats.median / medSqft) * 100) / 100 : null;
      const fmrRent  = fmr ? fmrForBedrooms(fmr, beds) : null;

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
        fmrComparison: fmrRent ? {
          fmr: fmrRent,
          marketVsFmrPct: Math.round(((stats.median - fmrRent) / fmrRent) * 100),
          tier: bedroomTier(stats.median, fmrRent),
        } : undefined,
      });
    }

    const result: RadiusRentData = {
      listings: normalizeLocalRentals(valid, lat, lng, radiusMiles),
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

export async function getRentcastPropertyHistory(
  address: string,
  lat: number,
  lng: number,
  pin?: string,
): Promise<PropertyRentHistoryData | null> {
  const subject = parseStreetAndUnit(address);
  if (!subject) return null;
  const cleanPin = pin ? pin.replace(/[^0-9]/g, '') : '';
  const key = `history_v3_${subject.num}_${subject.dir}_${subject.street}_${subject.unit || 'BLDG'}_${cleanPin || 'NOPIN'}`.replace(/\s+/g, '_');
  return withRentalCacheLock(`property_history:${key}`, client =>
    loadRentcastPropertyHistory(address, lat, lng, key, client, cleanPin || undefined),
  );
}

async function loadRentcastPropertyHistory(
  address: string,
  lat: number,
  lng: number,
  key: string,
  client: PoolClient,
  pin?: string,
): Promise<PropertyRentHistoryData | null> {
  const cached = await getCached<PropertyRentHistoryData>('property_history', key, client);
  if (cached) {
    const ageDays = Math.round((Date.now() - cached.fetchedAt) / 86400000);
    console.log(`[RENTCAST HISTORY] DB cache hit for ${key} (${ageDays}d old)`);
    return cached;
  }

  const stale = await getCached<PropertyRentHistoryData>('property_history', key, client, true);
  const fallback = stale
    ? { ...stale, isStale: true, refreshError: 'Rental history refresh is unavailable; showing the last retrieved listings.' }
    : null;
  if (!API_KEY) return fallback;
  if (!(await allowRentalProviderAttempt(client, key))) return fallback;

  try {
    // Resolve any sibling street addresses on the same PIN (e.g. 2819 & 2821 W Walnut)
    // before filtering the single 0.03-mile RentCast response — zero extra RentCast calls.
    const alternateAddresses = pin ? (await getAssociatedAddresses(address, [pin])).slice(1) : [];

    // Omit status filter so RentCast returns both Active and Inactive historical rental listings
    const url = `${BASE_URL}/listings/rental/long-term?latitude=${lat}&longitude=${lng}&radius=0.03&limit=100`;
    console.log(`[RENTCAST HISTORY] Fetching property rental history near ${lat},${lng} for "${address}"${alternateAddresses.length ? ` (+${alternateAddresses.length} sibling PIN addresses)` : ''}`);
    const res = await fetch(url, {
      headers: { 'X-Api-Key': API_KEY, accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });

    if (res.status === 429) { console.warn('[RENTCAST HISTORY] Rate limit'); return fallback; }
    if (!res.ok && res.status !== 404) { console.warn(`[RENTCAST HISTORY] Error ${res.status}`); return fallback; }

    const rawListings: any[] = res.status === 404 ? [] : await res.json();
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
      fetchedAt: Date.now(),
    };

    await setCached('property_history', key, result, client);
    console.log(`[RENTCAST HISTORY] Saved to DB cache for ${key}: ${items.length} matching listings (${result.unitMatchCount} unit, ${result.buildingMatchCount} building)`);
    return result;
  } catch (err: any) {
    console.error('[RENTCAST HISTORY] Error:', err.message);
    return fallback;
  }
}
