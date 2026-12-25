import { mergeExemptions } from '@shared/exemptions';
import { billedExemptions } from './taxBillHistory';
import { ASSESSOR_APPEALS_SINCE, readAssessorAppeals, type AssessorAppeal } from '@shared/assessorAppeals';
import { db } from './db';
import { pinLookupCache, type PinLookupResult } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { filedCondoAddress, matchAddress } from './addressMatcher';
import { parseExemptionHistory } from './exemptionHistory';
import { watched, withBackup } from './sharedCache';
import { askCounty } from './askCounty';
import { countyStreet, countyStreetFilter, sameCountyStreet, type CountyStreet } from './countyStreet';
import type { ExemptionRecord } from '../shared/exemptions';
import { resolveCondoUnitIdentity } from "./condoUnitIdentity";
import { assessorBuilding } from './assessorBuilding';
import { addressUnit, withoutAddressUnit } from "../shared/addressUnit";

const CACHE_DURATION_DAYS = 30;
const ASSESSOR_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/c49d-89sn.json';
const COMMERCIAL_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/csik-bsws.json';
const SALE_HISTORY_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/wvhk-k5uv.json';
const SALE_HISTORY_ARCHIVED_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/93st-4bxh.json';
const ASSESSOR_APPEALS_API = 'https://datacatalog.cookcountyil.gov/resource/y282-6ig3.json';
const APPEAL_HISTORY_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json';
const ASSESSED_VALUES_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/uzyt-m557.json';
const PROXIMITY_API_BASE = 'https://datacatalog.cookcountyil.gov/resource/ydue-e5u3.json';

function createCacheKey(address: string): string {
  const normalized = "whole_street_v3_" + address.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized;
}

async function lookupPinFromAssessor(
  street: CountyStreet,
  lat?: number,
  lon?: number,
  unitNumber?: string
): Promise<{ pin: string | null; confidence: 'high' | 'medium' | 'low' }> {
  const none = { pin: null, confidence: 'low' as const };
  try {
    const params = new URLSearchParams({
      $where: `${countyStreetFilter('property_address', street)} AND property_city = 'CHICAGO'`, $limit: '1000',
    });
    const response = await askCounty(`${ASSESSOR_API_BASE}?${params}`);
    if (!response.ok) return none;
    const rows = await response.json();
    if (!Array.isArray(rows)) return none;
    const pinOf = (row: any): string | null => row.pin || row.pin14 || null;
    const matches = rows.map(row => ({ row, match: sameCountyStreet(String(row.property_address ?? ''), street) }));
    const same = matches.filter(item => item.match === 'same').map(item => item.row);

    if (unitNumber && same.length > 1) {
      const unit = unitNumber.toUpperCase().replace(/^(UNIT|APT|STE|SUITE|#)\s*/i, '').trim();
      const row = same.find((r: any) => (r.property_apt_no || '').trim().toUpperCase() === unit);
      return row ? { pin: pinOf(row), confidence: 'high' } : none;
    }
    if (same.length === 1) return { pin: pinOf(same[0]), confidence: 'high' };

    const nearest = (candidates: any[]) => {
      if (lat === undefined || lon === undefined) return null;
      let best: { row: any; distance: number } | null = null;
      for (const row of candidates) {
        const distance = Math.hypot(parseFloat(row.latitude) - lat, parseFloat(row.longitude) - lon);
        if (Number.isFinite(distance) && (!best || distance < best.distance)) best = { row, distance };
      }
      return best;
    };
    if (same.length) {
      const closest = nearest(same);
      return closest ? { pin: pinOf(closest.row), confidence: closest.distance < 0.001 ? 'high' : 'medium' }
        : { pin: pinOf(same[0]), confidence: 'medium' };
    }
    // 63rd Place is not 63rd Street. A different ending counts only where the map confirms the spot.
    const closest = nearest(matches.filter(item => item.match === 'suffix').map(item => item.row));
    return closest && closest.distance < 0.001 ? { pin: pinOf(closest.row), confidence: 'medium' } : none;
  } catch (err) {
    console.error('Error looking up PIN from assessor:', err);
    return none;
  }
}

// Exempt parcels API (non-profits, government, religious, etc.)
const EXEMPT_PARCELS_API = 'https://datacatalog.cookcountyil.gov/resource/vgzx-68gb.json';

// Geo-based fallback: find nearest parcel by lat/lon
const PARCEL_UNIVERSE_API = 'https://datacatalog.cookcountyil.gov/resource/c49d-89sn.json';

interface ExemptParcelResult {
  pin: string | null;
  ownerName: string | null;
  propertyClass: string | null;
  confidence: 'high' | 'medium' | 'low';
}

async function lookupExemptParcel(street: CountyStreet): Promise<ExemptParcelResult> {
  try {
    // First try address-based lookup
    const addressQuery = `${countyStreetFilter('property_address', street)} AND property_city = 'CHICAGO'`;
    
    const params = new URLSearchParams();
    params.set('$limit', '100');
    params.set('$order', 'year DESC');
    params.set('$where', addressQuery);
    
    const url = `${EXEMPT_PARCELS_API}?${params.toString()}`;
    console.log(`[EXEMPT API] Querying by address: ${addressQuery}`);
    
    const response = await askCounty(url);
    
    if (response.ok) {
      const rows = await response.json();
      const data = Array.isArray(rows) ? rows.filter((row: any) => sameCountyStreet(String(row.property_address ?? ''), street) === 'same') : [];
      if (data.length > 0) {
        // Found by address
        const record = data[0];
        console.log(`[EXEMPT API] Found exempt property: ${record.owner_name}`);
        return {
          pin: record.pin,
          ownerName: record.owner_name,
          propertyClass: record.class,
          // The register has one row per parcel per year, so count parcels, not rows.
          confidence: new Set(data.map((row: any) => row.pin)).size === 1 ? 'high' : 'medium',
        };
      }
    }
    
    return { pin: null, ownerName: null, propertyClass: null, confidence: 'low' };
  } catch (error) {
    console.error('[EXEMPT API] Error:', error);
    return { pin: null, ownerName: null, propertyClass: null, confidence: 'low' };
  }
}

async function lookupPinByLocation(
  lat: number,
  lon: number
): Promise<{ pin: string | null; nearestAddress: string | null }> {
  try {
    // Search within ~200 meters using lat/lon bounding box
    const latDelta = 0.002; // ~220 meters
    const lonDelta = 0.002;
    
    const params = new URLSearchParams();
    params.set('$limit', '10');
    params.set('$select', 'pin,property_address,latitude,longitude');
    params.set('$where', `latitude between ${lat - latDelta} and ${lat + latDelta} AND longitude between ${lon - lonDelta} and ${lon + lonDelta}`);
    
    const url = `${PARCEL_UNIVERSE_API}?${params.toString()}`;
    console.log(`[GEO FALLBACK] Querying parcels near ${lat}, ${lon}`);
    
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`[GEO FALLBACK] API error: ${response.status}`);
      return { pin: null, nearestAddress: null };
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log('[GEO FALLBACK] No parcels found in area');
      return { pin: null, nearestAddress: null };
    }
    
    // Find the closest parcel by distance
    let closestPin: string | null = null;
    let closestAddress: string | null = null;
    let closestDist = Infinity;
    
    for (const record of data) {
      const recLat = parseFloat(record.latitude);
      const recLon = parseFloat(record.longitude);
      if (isNaN(recLat) || isNaN(recLon)) continue;
      
      const dist = Math.sqrt(Math.pow(recLat - lat, 2) + Math.pow(recLon - lon, 2));
      if (dist < closestDist) {
        closestDist = dist;
        closestPin = record.pin;
        closestAddress = record.property_address;
      }
    }
    
    if (closestPin) {
      console.log(`[GEO FALLBACK] Found nearest parcel: ${closestAddress} (PIN: ${closestPin})`);
      return { pin: closestPin, nearestAddress: closestAddress };
    }
    
    return { pin: null, nearestAddress: null };
  } catch (error) {
    console.error('[GEO FALLBACK] Error:', error);
    return { pin: null, nearestAddress: null };
  }
}

/** Finds a parcel only through its commercial valuation. The building's facts are read by parcel number afterwards. */
async function lookupPinFromCommercial(street: CountyStreet): Promise<{ pin: string | null; confidence: 'high' | 'medium' | 'low' }> {
  const response = await askCounty(`${COMMERCIAL_API_BASE}?${new URLSearchParams({ $where: countyStreetFilter('address', street), $order: 'year DESC', $limit: '100' })}`);
  const data = response.ok ? await response.json() : [];
  const pins = Array.isArray(data) ? Array.from(new Set(data.filter(row => sameCountyStreet(String(row.address ?? ''), street) === 'same')
    .map(row => String(row.keypin ?? row.pins?.split(',')[0] ?? '').replace(/\D/g, '')).filter(pin => pin.length === 14))) : [];
  // These records leave off the ending, so "63rd" could be the Street or the Place.
  const certain = pins.length === 1 && !/^\d/.test(street.name);
  return pins.length ? { pin: pins[0], confidence: certain ? 'high' : 'medium' } : { pin: null, confidence: 'low' };
}

export interface SaleRecord {
  saleDate: string;
  salePrice: number;
  sellerName: string;
  buyerName: string;
  deedType: string;
  docNo: string;
  year: string;
  /** False when the county only knows the month (its older dates are cut to the 1st). */
  dateIsExact?: boolean;
  /** County count of parcels sold together under this one price. */
  parcelsInSale?: number;
  /** County flag: sold together with other parcels, even when it gives no count. */
  multiParcelSale?: boolean;
  /** County flag: quit claim, executor, beneficiary or missing deed type. */
  nonMarketDeed?: boolean;
  /** County flag: same price recorded again within a year. */
  repeatOfSale?: boolean;
}

/** The county's sale date is used exactly as published. Document numbers do not
 * carry a usable year: a December closing is recorded in January, and 2002
 * documents are numbered 20xxxxxx. */
export function saleRecordFromCounty(record: any): SaleRecord {
  const parcels = parseInt(record.num_parcels_sale, 10);
  return {
    saleDate: record.sale_date || '',
    salePrice: record.sale_price ? parseFloat(record.sale_price) : 0,
    sellerName: record.seller_name || '',
    buyerName: record.buyer_name || '',
    deedType: record.mydec_deed_type || record.deed_type || '',
    docNo: record.doc_no || '',
    year: record.year || '',
    ...(typeof record.is_mydec_date === 'boolean' ? { dateIsExact: record.is_mydec_date } : {}),
    ...(parcels > 0 ? { parcelsInSale: parcels } : {}),
    ...(record.is_multisale === true || parcels > 1 ? { multiParcelSale: true } : {}),
    ...(record.sale_filter_deed_type === true ? { nonMarketDeed: true } : {}),
    ...(record.sale_filter_same_sale_within_365 === true ? { repeatOfSale: true } : {}),
  };
}

export async function fetchSaleHistory(pin: string): Promise<SaleRecord[] | null> {
  try {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    
    const url = `${SALE_HISTORY_API_BASE}?pin=${cleanPin}&$order=sale_date DESC&$limit=10`;
    console.log(`[SALE HISTORY API] Querying: ${url}`);
    
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`Sale History API error: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log('[SALE HISTORY API] No sales found in primary dataset for PIN:', cleanPin);
      
      // Try archived sales dataset as fallback
      try {
        const archivedUrl = `${SALE_HISTORY_ARCHIVED_API_BASE}?pin=${cleanPin}&$order=sale_date DESC&$limit=10`;
        console.log(`[SALE HISTORY API] Trying archived dataset: ${archivedUrl}`);
        const archivedResponse = await askCounty(archivedUrl);
        if (archivedResponse.ok) {
          const archivedData = await archivedResponse.json();
          if (Array.isArray(archivedData) && archivedData.length > 0) {
            console.log(`[SALE HISTORY API] Found ${archivedData.length} records in archived dataset`);
            // Process archived data with same field mapping
            const archivedSales: SaleRecord[] = archivedData.map(saleRecordFromCounty).filter((sale: SaleRecord) => sale.salePrice > 0);
            
            if (archivedSales.length > 0) {
              return archivedSales;
            }
          }
        }
      } catch (archivedErr) {
        console.log('[SALE HISTORY API] Archived dataset lookup failed (may not exist):', archivedErr);
      }
      
      return null;
    }
    
    console.log(`[SALE HISTORY API] Found ${data.length} sale records`);
    
    const currentYear = new Date().getFullYear();
    const sales: SaleRecord[] = data.map(saleRecordFromCounty).filter((sale: SaleRecord) => {
      if (!sale.salePrice) return false;
      // Exclude sales with future dates — these are data errors in the source API
      if (sale.saleDate) {
        const saleYear = new Date(sale.saleDate).getFullYear();
        if (saleYear > currentYear) return false;
      }
      return true;
    });
    
    return sales.length > 0 ? sales : null;
    
  } catch (err) {
    console.error('Error fetching sale history:', err);
    return null;
  }
}

interface AssessedValueRecord {
  year: string;
  propertyClass: string;
  mailedLand: number;
  mailedBuilding: number;
  mailedTotal: number;
  certifiedLand: number;
  certifiedBuilding: number;
  certifiedTotal: number;
  boardLand?: number;
  boardBuilding?: number;
  boardTotal?: number;
}

async function fetchAssessedValues(pin: string): Promise<AssessedValueRecord[] | null> {
  try {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    
    const url = `${ASSESSED_VALUES_API_BASE}?pin=${cleanPin}`;
    console.log(`[ASSESSED VALUES API] Querying: ${url}`);
    
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`Assessed Values API error: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log('[ASSESSED VALUES API] No results found for PIN:', cleanPin);
      return null;
    }
    
    console.log(`[ASSESSED VALUES API] Found ${data.length} assessment records`);
    
    // Cook County assessments lag by 1 year — cap at currentYear-1 (e.g. max 2025 when running in 2026)
    const maxAssessYear = new Date().getFullYear() - 1;
    const values: AssessedValueRecord[] = data
      .filter((record: any) => {
        const yr = parseInt(record.year);
        return yr <= maxAssessYear && ((parseFloat(record.certified_tot) > 0) || (parseFloat(record.mailed_tot) > 0));
      })
      .map((record: any) => ({
        year: String(parseInt(record.year) || 0),
        propertyClass: record.class || '',
        mailedLand: parseFloat(record.mailed_land) || 0,
        mailedBuilding: parseFloat(record.mailed_bldg) || 0,
        mailedTotal: parseFloat(record.mailed_tot) || 0,
        certifiedLand: parseFloat(record.certified_land) || 0,
        certifiedBuilding: parseFloat(record.certified_bldg) || 0,
        certifiedTotal: parseFloat(record.certified_tot) || 0,
        boardLand: record.board_land ? parseFloat(record.board_land) : undefined,
        boardBuilding: record.board_bldg ? parseFloat(record.board_bldg) : undefined,
        boardTotal: record.board_tot ? parseFloat(record.board_tot) : undefined,
      }))
      .sort((a: AssessedValueRecord, b: AssessedValueRecord) => parseInt(b.year) - parseInt(a.year));
    
    return values.length > 0 ? values : null;
    
  } catch (err) {
    console.error('Error fetching assessed values:', err);
    return null;
  }
}

interface AppealRecord {
  taxYear: string;
  appealType: string;
  appealReason: string;
  assessorLandValue: number;
  assessorImprovementValue: number;
  assessorTotalValue: number;
  borLandValue: number;
  borImprovementValue: number;
  borTotalValue: number;
  result: string;
  changeReason: string;
  attorneyFirstName?: string;
  attorneyLastName?: string;
  attorneyFirmName?: string;
  appellant: string;
}

/** Appeals at the Assessor's office, before the Board of Review. Null when the county did not answer. */
export async function fetchAssessorAppeals(pin: string): Promise<AssessorAppeal[] | null> {
  try {
    const query = new URLSearchParams({ pin: pin.replace(/[^0-9]/g, ''), $where: `year >= ${ASSESSOR_APPEALS_SINCE}`, $limit: '1000' });
    const response = await askCounty(`${ASSESSOR_APPEALS_API}?${query}`);
    const rows = response.ok ? await response.json() : null;
    if (Array.isArray(rows)) return readAssessorAppeals(rows);
    console.error(`Assessor appeals API error: ${response.status}`);
  } catch (err) {
    console.error('Error fetching Assessor appeals:', err);
  }
  return null;
}

export async function fetchAppealHistory(pin: string): Promise<AppealRecord[] | null> {
  try {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    
    const url = `${APPEAL_HISTORY_API_BASE}?pin=${cleanPin}&$order=tax_year DESC&$limit=1000`; // The whole history: 2010 on.
    console.log(`[APPEAL HISTORY API] Querying: ${url}`);
    
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`Appeal History API error: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log('[APPEAL HISTORY API] No results found for PIN:', cleanPin);
      return Array.isArray(data) ? [] : null;
    }
    
    console.log(`[APPEAL HISTORY API] Found ${data.length} appeal records`);
    
    const appeals: AppealRecord[] = data.map((record: any) => {
      return {
        taxYear: record.tax_year || '',
        appealType: record.appealtype || '',
        appealReason: record.appealtypedescription || '',
        assessorLandValue: parseFloat(record.assessor_landvalue) || 0,
        assessorImprovementValue: parseFloat(record.assessor_improvementvalue) || 0,
        assessorTotalValue: parseFloat(record.assessor_totalvalue) || 0,
        borLandValue: parseFloat(record.bor_landvalue) || 0,
        borImprovementValue: parseFloat(record.bor_improvementvalue) || 0,
        borTotalValue: parseFloat(record.bor_totalvalue) || 0,
        result: record.result || '',
        changeReason: record.changereasondescription || record.nochangereasondescription || '',
        attorneyFirstName: record.attorney_firstname || undefined,
        attorneyLastName: record.attorney_lastname || undefined,
        attorneyFirmName: record.attorney_firmname || undefined,
        appellant: record.appellant || '',
      };
    });
    
    return appeals.length > 0 ? appeals : null;
    
  } catch (err) {
    console.error('Error fetching appeal history:', err);
    return null;
  }
}

/** Exemptions by tax year: the Assessor's page for the parcel, with the amounts on its bills. Null when neither is available. */
export async function fetchExemptionHistory(pin: string): Promise<ExemptionRecord[] | null> {
  const cleanPin = pin.replace(/[^0-9]/g, '');
  const [page, bills] = await Promise.all([fetchExemptionPage(cleanPin), billedExemptions(cleanPin)]);
  return mergeExemptions(page, bills);
}

async function fetchExemptionPage(pin: string): Promise<ExemptionRecord[] | null> {
  try {
    const response = await fetch(`https://www.cookcountyassessor.com/pin/${pin}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error(`[EXEMPTION SCRAPER] HTTP error: ${response.status}`);
      return null;
    }
    const records = parseExemptionHistory(await response.text());
    console.log(`[EXEMPTION SCRAPER] Parsed ${records.length} exemption year records for PIN ${pin}`);
    return records.length > 0 ? records : null;
  } catch (err) {
    console.error('[EXEMPTION SCRAPER] Error:', err);
    return null;
  }
}

interface CacheResult {
  pin: string | null;
  confidence: 'high' | 'medium' | 'low' | 'none';
  source: string | null;
  propertyType: string | null;
  commercialData: any | null;
  isNegativeCache: boolean;
  filedAs: string | null;
}

async function getCachedPin(cacheKey: string): Promise<CacheResult | null> {
  const cached = await db.select()
    .from(pinLookupCache)
    .where(eq(pinLookupCache.addressHash, cacheKey))
    .limit(1);
  
  if (cached.length === 0) {
    return null;
  }
  
  const record = cached[0];
  const now = new Date();
  const cacheExpiry = new Date(now.getTime() - CACHE_DURATION_DAYS * 24 * 60 * 60 * 1000);
  
  if (record.cachedAt && record.cachedAt < cacheExpiry) {
    return null;
  }
  
  return {
    pin: record.pin,
    confidence: (record.confidence as 'high' | 'medium' | 'low' | 'none') || 'none',
    source: record.source || null,
    propertyType: record.propertyType || null,
    commercialData: record.commercialData || null,
    filedAs: record.filedAs || null,
    isNegativeCache: !record.pin,
  };
}

interface CachePinOptions {
  pin: string | null;
  confidence: string;
  source: string;
  propertyType?: string | null;
  commercialData?: any | null;
  nearestAddress?: string | null;
}

async function cachePin(cacheKey: string, address: string, options: CachePinOptions): Promise<void> {
  const existing = await db.select()
    .from(pinLookupCache)
    .where(eq(pinLookupCache.addressHash, cacheKey))
    .limit(1);
  
  if (existing.length > 0) {
    await db.update(pinLookupCache)
      .set({
        pin: options.pin,
        confidence: options.confidence,
        source: options.source,
        propertyType: options.propertyType,
        commercialData: options.commercialData,
        filedAs: options.nearestAddress ?? null,
        cachedAt: new Date(),
      })
      .where(eq(pinLookupCache.addressHash, cacheKey));
  } else {
    await db.insert(pinLookupCache).values({
      addressHash: cacheKey,
      normalizedAddress: address.toUpperCase(),
      pin: options.pin,
      confidence: options.confidence,
      source: options.source,
      propertyType: options.propertyType,
      commercialData: options.commercialData,
      filedAs: options.nearestAddress ?? null,
    });
  }
}

// Look up address from a PIN using the assessor API
export async function lookupAddressFromPin(pin: string): Promise<string | null> {
  try {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    const url = `${ASSESSOR_API_BASE}?pin=${cleanPin}&$limit=1`;
    
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`Assessor API error looking up address for PIN ${cleanPin}: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log(`[PIN->ADDRESS] No address found for PIN: ${cleanPin}`);
      return null;
    }
    
    const address = data[0].property_address;
    const city = data[0].property_city || 'CHICAGO';
    const zip = data[0].property_zip || '';
    
    if (address) {
      const fullAddress = `${address}, ${city}, IL${zip ? ' ' + zip : ''}`;
      console.log(`[PIN->ADDRESS] Found address for PIN ${cleanPin}: ${fullAddress}`);
      return fullAddress;
    }
    
    return null;
  } catch (err) {
    console.error('Error looking up address from PIN:', err);
    return null;
  }
}

// Look up ALL street addresses registered to a PIN via Cook County Address Points (78yw-iddh)
async function lookupAddressPointsForPin(pin: string): Promise<string[]> {
  try {
    const cleanPin = pin.replace(/[^0-9]/g, '');
    if (cleanPin.length !== 14) return [];
    const url = `https://datacatalog.cookcountyil.gov/resource/78yw-iddh.json?pin=${cleanPin}&$select=cmpaddabrv&$limit=20`;
    const response = await askCounty(url);
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    const out: string[] = [];
    for (const row of data) {
      const addr = typeof row?.cmpaddabrv === 'string' ? row.cmpaddabrv.trim() : '';
      if (addr) out.push(`${addr}, CHICAGO, IL`);
    }
    return out;
  } catch {
    return [];
  }
}

function normalizeStreetKey(addr: string): string {
  return addr
    .split(',')[0]
    .toUpperCase()
    .replace(/\s+(?:UNIT|APT|APARTMENT|SUITE|STE|FL|FLOOR)\b.*$/i, '')
    .replace(/\s*#.*$/, '')
    .replace(/[^A-Z0-9]/g, '');
}

// Get all unique addresses for a property's associated PINs (including alternate street numbers on the same PIN)
export async function getAssociatedAddresses(primaryAddress: string, associatedPins: string[]): Promise<string[]> {
  const seenKeys = new Set<string>();
  const addresses: string[] = [];

  const addIfNew = (addr: string | null | undefined) => {
    if (!addr) return;
    const key = normalizeStreetKey(addr);
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    addresses.push(addr);
  };

  addIfNew(primaryAddress);

  const uniquePins = Array.from(new Set(associatedPins.map(p => p.replace(/[^0-9]/g, '')).filter(p => p.length === 14)));
  const lookups = await Promise.all(
    uniquePins.map(async (pin) => {
      const [assessorAddr, addressPoints] = await Promise.all([
        lookupAddressFromPin(pin),
        lookupAddressPointsForPin(pin),
      ]);
      return [assessorAddr, ...addressPoints];
    })
  );

  for (const group of lookups) {
    for (const addr of group) {
      if (addresses.length >= 10) break;
      addIfNew(addr);
    }
  }

  return addresses;
}

interface SearchOutcome { fromCache?: boolean; save?: Parameters<typeof cachePin>[2] }
type FoundParcel = SearchOutcome & { parcel: PinLookupResult; allAnswered: boolean };
const parcelSearches = new Map<string, Promise<FoundParcel>>();

/** The page asks for the parcel and for its whole county record at the same moment: one search serves both. */
function searchParcel(address: string, lat?: number, lon?: number): Promise<FoundParcel> {
  const key = JSON.stringify([address, lat ?? null, lon ?? null]);
  // Everyone who joins also learns whether a source failed, so an incomplete answer is never shared.
  return withBackup(() => {
    let search = parcelSearches.get(key);
    if (!search) {
      search = (async () => {
        const outcome: SearchOutcome = {};
        const { value: parcel, allAnswered } = await watched(() => findParcelNow(address, lat, lon, outcome));
        // With a source down, a neighbor or "no match" can win by default. Never save that for a month.
        if (outcome.save && allAnswered) await cachePin(createCacheKey(address), address, outcome.save);
        return { ...outcome, parcel, allAnswered };
      })().finally(() => parcelSearches.delete(key));
      parcelSearches.set(key, search);
    }
    return search;
  }, found => found.allAnswered);
}

/** Only which parcel it is, so the tax bill does not wait for the rest of the county record. */
export async function findPin(address: string, lat?: number, lon?: number): Promise<Pick<PinLookupResult, 'pin' | 'confidence'>> {
  const { parcel: { pin, confidence } } = await searchParcel(address, lat, lon);
  return { pin, confidence };
}

/** The parcel and its whole county record. */
export async function resolvePinFromAddress(address: string, lat?: number, lon?: number): Promise<PinLookupResult> {
  const { parcel } = await searchParcel(address, lat, lon);
  const { pin } = parcel;
  if (!pin) return parcel;
  // Not saved with the PIN, as they may have changed since. None needs another's answer.
  const [building, saleHistory, appealHistory, assessorAppeals, assessedValues, exemptionHistory] = await Promise.all([
    assessorBuilding(pin).catch(error => { console.error('[PIN RESOLVER] Building facts failed:', error.message); return null; }),
    fetchSaleHistory(pin),
    fetchAppealHistory(pin),
    fetchAssessorAppeals(pin),
    fetchAssessedValues(pin),
    fetchExemptionHistory(pin),
  ]);
  return {
    ...parcel,
    // Never the copy saved with the address: that was matched by street number, not by parcel.
    commercialData: building?.commercial ?? undefined,
    propertyType: building?.commercial?.propertyTypeUse ?? parcel.propertyType,
    units: building?.units ?? undefined,
    characteristicsData: building?.characteristics ?? undefined,
    saleHistory: saleHistory || undefined,
    appealHistory: appealHistory || undefined,
    assessorAppeals: assessorAppeals || undefined,
    assessedValues: assessedValues || undefined,
    exemptionHistory: exemptionHistory || undefined,
  };
}

async function findParcelNow(
  address: string,
  lat: number | undefined,
  lon: number | undefined,
  outcome: SearchOutcome,
): Promise<PinLookupResult> {
  // Resolve unit identity BEFORE accepting any cached PIN or location fallback.
  const identity = await resolveCondoUnitIdentity(address);
  if (identity.applies && !identity.pin) return {
    pin: null, source: "assessor_api", confidence: "none",
    error: identity.error, unitCandidates: identity.unitCandidates,
  };
  const cacheKey = createCacheKey(address);
  
  const cached = await getCachedPin(cacheKey);
  if (cached && (!identity.pin || cached.pin === identity.pin)) {
    if (cached.isNegativeCache) {
      // If we now have coordinates, bypass the negative cache and try the geo fallback —
      // the original lookup likely ran before coordinates were available.
      if (lat !== undefined && lon !== undefined) {
        console.log('[PIN RESOLVER] Negative cache found but coordinates available — bypassing to attempt geo fallback...');
        // Fall through to resolution logic below
      } else {
        return {
          pin: null,
          source: 'cache',
          confidence: 'none',
          error: 'No matching property found (cached)',
        };
      }
    } else {
      outcome.fromCache = true;
      return {
        pin: cached.pin,
        source: (cached.source as 'assessor_api' | 'commercial_api') || 'cache',
        confidence: cached.confidence as 'high' | 'medium' | 'low',
        propertyType: cached.propertyType || undefined,
        commercialData: cached.commercialData || undefined,
        filedAs: cached.filedAs || undefined,
        nearestAddress: cached.source === 'geo_fallback' ? cached.filedAs || undefined : undefined,
        matchedUnit: identity.matchedUnit,
      };
    }
  }
  
  const unitNumber = addressUnit(address) || undefined;
  const addressForLookup = withoutAddressUnit(address);
  const street = countyStreet(addressForLookup);
  
  if (!street?.name) {
    return {
      pin: null,
      source: 'none',
      confidence: 'none',
      error: 'Could not parse address',
    };
  }
  
  // Building facts are read by parcel number once the parcel is known, so nothing here waits for them.
  const result = identity.pin ? { pin: identity.pin, confidence: "high" as const }
    : await lookupPinFromAssessor(street, lat, lon, unitNumber);
  if (result.pin) {
    const found = { pin: result.pin, confidence: result.confidence, source: 'assessor_api' as const };
    outcome.save = found;
    return { ...found, matchedUnit: identity.matchedUnit };
  }

  const commercial = await lookupPinFromCommercial(street);
  if (commercial.pin) {
    const found = { pin: commercial.pin, confidence: commercial.confidence, source: 'commercial_api' as const };
    outcome.save = found;
    return found;
  }

  // Try enhanced address matching (Address Points + Parcel Addresses datasets)
  console.log('[PIN RESOLVER] Trying enhanced address matching...');
  const match = await matchAddress(address, lat, lon);
  if (match) {
    if (match.condo) {
      const unit = match.filedAs ? await resolveCondoUnitIdentity(filedCondoAddress(match, address)) : null;
      if (unit?.pin) {
        const found = { pin: unit.pin, source: 'address_matcher' as const, confidence: 'high' as const };
        outcome.save = { ...found, nearestAddress: match.filedAs };
        return { ...found, matchedUnit: unit.matchedUnit, filedAs: match.filedAs ?? undefined };
      }
      return {
        pin: null, source: 'assessor_api', confidence: 'none', unitCandidates: unit?.unitCandidates,
        error: unit?.error ?? 'This address is a condo building, where every unit has its own PIN. Add the unit number.',
      };
    }
    const found = {
      pin: match.pin,
      source: match.how === 'neighbor' ? 'address_neighbor' as const : 'address_matcher' as const,
      confidence: match.how === 'listed' ? 'high' as const : 'medium' as const,
    };
    outcome.save = { ...found, nearestAddress: match.filedAs };
    return { ...found, filedAs: match.filedAs ?? undefined };
  }
  
  // Try exempt parcel lookup (for non-profits, government, religious properties)
  console.log('[PIN RESOLVER] Checking exempt parcels database...');
  const exemptResult = await lookupExemptParcel(street);
  if (exemptResult.pin) {
    outcome.save = {
      pin: exemptResult.pin,
      confidence: exemptResult.confidence,
      source: 'exempt_api',
      propertyType: exemptResult.ownerName || undefined,
    };
    
    return {
      pin: exemptResult.pin,
      source: 'exempt_api' as any,
      confidence: exemptResult.confidence,
      propertyType: `Exempt - ${exemptResult.ownerName || 'Tax Exempt Property'}`,
      note: exemptResult.ownerName ? `Tax-exempt property owned by: ${exemptResult.ownerName}` : undefined,
    };
  }
  
  // Try geo-based fallback if we have lat/lon coordinates
  if (lat !== undefined && lon !== undefined) {
    console.log('[PIN RESOLVER] Trying geo-based fallback with lat/lon...');
    const geoResult = await lookupPinByLocation(lat, lon);
    if (geoResult.pin) {
      outcome.save = {
        pin: geoResult.pin,
        confidence: 'low',
        source: 'geo_fallback',
        nearestAddress: geoResult.nearestAddress,
      };
      
      return {
        pin: geoResult.pin,
        source: 'geo_fallback' as any,
        confidence: 'low',
        nearestAddress: geoResult.nearestAddress || undefined,
        note: `Property not found in assessor database. Showing nearest parcel: ${geoResult.nearestAddress}`,
      };
    }
  }
  
  // Cache negative result
  outcome.save = {
    pin: null,
    confidence: 'none',
    source: 'none',
  };
  
  return {
    pin: null,
    source: 'none',
    confidence: 'none',
    error: 'No matching property found. This may be a tax-exempt or non-profit property not in the Cook County Assessor database.',
  };
}

export interface ProximityData {
  dataYear: string;
  numPinsInHalfMile: number;
  foreclosures: {
    countInHalfMilePast5Years: number;
    per1000Pins: number;
    dataYear: string;
  };
  schools: {
    countInHalfMile: number;
    dataYear: string;
  };
  park: {
    name: string;
    distanceFt: number;
    dataYear: string;
  } | null;
  hospital: {
    name: string;
    distanceFt: number;
    dataYear: string;
  } | null;
  university: {
    name: string;
    distanceFt: number;
    dataYear: string;
  } | null;
  stadium: {
    name: string;
    distanceFt: number;
    dataYear: string;
  } | null;
  highway: {
    name: string;
    distanceFt: number;
    dailyTraffic: number;
    dataYear: string;
  } | null;
  vacantLand: {
    distanceFt: number;
    nearestPin: string;
    dataYear: string;
  } | null;
  ctaStop: {
    name: string;
    distanceFt: number;
    routeName: string;
    dataYear: string;
  } | null;
  metraStop: {
    name: string;
    distanceFt: number;
    routeName: string;
    dataYear: string;
  } | null;
  bikeTrail: {
    distanceFt: number;
    dataYear: string;
  } | null;
  water: {
    name: string;
    distanceFt: number;
    dataYear: string;
  } | null;
  lakeMichigan: {
    distanceFt: number;
    dataYear: string;
  } | null;
  airportNoise: number | null;
  busStops: {
    countInHalfMile: number;
    dataYear: string;
  };
}

export async function fetchProximityData(pin14: string): Promise<ProximityData | null> {
  try {
    const pin10 = pin14.replace(/-/g, '').substring(0, 10);
    
    console.log(`[PROXIMITY API] Querying for PIN10: ${pin10}`);
    
    const url = `${PROXIMITY_API_BASE}?pin10=${pin10}&$order=year DESC&$limit=5`;
    const response = await askCounty(url);
    
    if (!response.ok) {
      console.error(`[PROXIMITY API] Error: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.log(`[PROXIMITY API] No data found for PIN10: ${pin10}`);
      return null;
    }
    
    const row = data[0];
    console.log(`[PROXIMITY API] Found data for year: ${row.year}, total rows: ${data.length}`);
    
    return {
      dataYear: row.year || '',
      numPinsInHalfMile: parseInt(row.num_pin_in_half_mile) || 0,
      foreclosures: {
        countInHalfMilePast5Years: parseInt(row.num_foreclosure_in_half_mile_past_5_years) || 0,
        per1000Pins: parseFloat(row.num_foreclosure_per_1000_pin_past_5_years) || 0,
        dataYear: row.num_foreclosure_data_year || row.year || '',
      },
      schools: {
        countInHalfMile: parseInt(row.num_school_in_half_mile) || 0,
        dataYear: row.num_school_data_year || row.year || '',
      },
      park: row.nearest_park_name ? {
        name: row.nearest_park_name,
        distanceFt: parseFloat(row.nearest_park_dist_ft) || 0,
        dataYear: row.nearest_park_data_year || row.year || '',
      } : null,
      hospital: row.nearest_hospital_name ? {
        name: row.nearest_hospital_name,
        distanceFt: parseFloat(row.nearest_hospital_dist_ft) || 0,
        dataYear: row.nearest_hospital_data_year || row.year || '',
      } : null,
      university: row.nearest_university_name ? {
        name: row.nearest_university_name,
        distanceFt: parseFloat(row.nearest_university_dist_ft) || 0,
        dataYear: row.nearest_university_data_year || row.year || '',
      } : null,
      stadium: row.nearest_stadium_name ? {
        name: row.nearest_stadium_name,
        distanceFt: parseFloat(row.nearest_stadium_dist_ft) || 0,
        dataYear: row.nearest_stadium_data_year || row.year || '',
      } : null,
      highway: row.nearest_road_highway_name ? {
        name: row.nearest_road_highway_name,
        distanceFt: parseFloat(row.nearest_road_highway_dist_ft) || 0,
        dailyTraffic: parseFloat(row.nearest_road_highway_daily_traffic) || 0,
        dataYear: row.nearest_road_highway_data_year || row.year || '',
      } : null,
      vacantLand: row.nearest_vacant_land_pin10 ? {
        distanceFt: parseFloat(row.nearest_vacant_land_dist_ft) || 0,
        nearestPin: row.nearest_vacant_land_pin10,
        dataYear: row.nearest_vacant_land_data_year || row.year || '',
      } : null,
      ctaStop: row.nearest_cta_stop_name ? {
        name: row.nearest_cta_stop_name,
        distanceFt: parseFloat(row.nearest_cta_stop_dist_ft) || 0,
        routeName: row.nearest_cta_route_name || '',
        dataYear: row.nearest_cta_stop_data_year || row.year || '',
      } : null,
      metraStop: row.nearest_metra_stop_name ? {
        name: row.nearest_metra_stop_name,
        distanceFt: parseFloat(row.nearest_metra_stop_dist_ft) || 0,
        routeName: row.nearest_metra_route_name || '',
        dataYear: row.nearest_metra_stop_data_year || row.year || '',
      } : null,
      bikeTrail: row.nearest_bike_trail_dist_ft ? {
        distanceFt: parseFloat(row.nearest_bike_trail_dist_ft) || 0,
        dataYear: row.nearest_bike_trail_data_year || row.year || '',
      } : null,
      water: row.nearest_water_name ? {
        name: row.nearest_water_name,
        distanceFt: parseFloat(row.nearest_water_dist_ft) || 0,
        dataYear: row.nearest_water_data_year || row.year || '',
      } : null,
      lakeMichigan: row.lake_michigan_dist_ft ? {
        distanceFt: parseFloat(row.lake_michigan_dist_ft) || 0,
        dataYear: row.lake_michigan_data_year || row.year || '',
      } : null,
      airportNoise: row.airport_dnl_total ? parseFloat(row.airport_dnl_total) : null,
      busStops: {
        countInHalfMile: parseInt(row.num_bus_stop_in_half_mile) || 0,
        dataYear: row.num_bus_stop_data_year || row.year || '',
      },
    };
  } catch (error) {
    console.error('[PROXIMITY API] Error:', error);
    return null;
  }
}
