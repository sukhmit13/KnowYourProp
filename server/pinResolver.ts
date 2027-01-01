import type { Closing } from '../shared/titleCompany';
import { digits, stateRecordUrl, stateSalesOf, worthNoting } from './stateSales';
import type { ParcelSurroundings } from '../shared/whatsNearby';
import { mergeExemptions } from '@shared/exemptions';
import { billedExemptions } from './taxBillHistory';
import { ASSESSOR_APPEALS_SINCE, readAssessorAppeals, type AssessorAppeal } from '@shared/assessorAppeals';
import { db } from './db';
import { pinLookupCache, type PinLookupResult } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { filedCondoAddress, filedParcels, identifyPin, mainParcels, matchAddress, type Place } from './addressMatcher';
import { findCityAddress } from './cityAddress';
import { lotIsNear, suggestParcels } from './parcelSuggestions';
import { pinCacheKey } from './pinCacheKey';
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
    let same = matches.filter(item => item.match === 'same').map(item => item.row);

    if (unitNumber && same.length > 1) {
      const unit = unitNumber.toUpperCase().replace(/^(UNIT|APT|STE|SUITE|#)\s*/i, '').trim();
      const row = same.find((r: any) => (r.property_apt_no || '').trim().toUpperCase() === unit);
      return row ? { pin: pinOf(row), confidence: 'high' } : none;
    }
    same = await mainParcels(same, pinOf, row => String(row.property_apt_no ?? '').trim().toUpperCase() === 'HSE');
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

/** Finds a parcel only through its commercial valuation. The building's facts are read by parcel number afterwards. */
async function lookupPinFromCommercial(street: CountyStreet): Promise<{ pin: string | null; confidence: 'high' | 'medium' | 'low'; endingUnknown?: boolean }> {
  const response = await askCounty(`${COMMERCIAL_API_BASE}?${new URLSearchParams({ $where: countyStreetFilter('address', street), $order: 'year DESC', $limit: '100' })}`);
  const data = response.ok ? await response.json() : [];
  const pins = Array.isArray(data) ? Array.from(new Set(data.filter(row => sameCountyStreet(String(row.address ?? ''), street) === 'same')
    .map(row => String(row.keypin ?? row.pins?.split(',')[0] ?? '').replace(/\D/g, '')).filter(pin => pin.length === 14))) : [];
  // These records leave off the ending, so "63rd" could be the Street or the Place.
  const endingUnknown = /^\d/.test(street.name);
  return pins.length ? { pin: pins[0], confidence: pins.length === 1 && !endingUnknown ? 'high' : 'medium', endingUnknown } : { pin: null, confidence: 'low' };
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
  /** From the sale's Illinois transfer filing: a bank or court selling, a sale between relatives, and any part of the price not for the building. */
  saleKind?: string;
  relatedParties?: boolean;
  /** The filing's "was the property advertised for sale?" box was left unchecked on a priced sale. */
  notAdvertised?: true;
  otherAmount?: number;
  otherItems?: string | null;
  /** Homes the buyer and seller reported on the state's form. */
  filedUnits?: number;
  /** The form called it a "residence" and gave no unit count. */
  filedResidence?: true;
  /** The title company and escrow number on the state's form. Set, even if empty, whenever the form was read. */
  closing?: Closing;
  /** The state's own row. `fromState` marks a sale the county has not published yet. */
  recordUrl?: string;
  fromState?: boolean;
}

/** The county's sales, with what the state filing adds to each, and any newer sale only the state has so far. */
export function withStateFilings(county: SaleRecord[], filings: Awaited<ReturnType<typeof stateSalesOf>>): SaleRecord[] {
  const number = (doc: string) => digits(doc).replace(/^0+/, '');
  const adds = (f: (typeof filings)[number]) => ({
    recordUrl: stateRecordUrl(f.id), ...(f.closing ? { closing: f.closing } : {}), ...(f.kind ? { saleKind: f.kind } : {}),
    ...(f.units ? { filedUnits: f.units } : f.residence ? { filedResidence: true as const } : {}), ...(f.related ? { relatedParties: true } : {}), ...(!f.advertised && !f.notMarket && f.price >= 10_000 ? { notAdvertised: true as const } : {}),
    ...(worthNoting(f) ? { otherAmount: f.other, otherItems: f.items } : {}),
  });
  const byDoc = new Map(filings.map((f) => [number(f.doc), f]));
  const known = new Set(county.map((sale) => number(sale.docNo)));
  const newest = county.reduce((d, sale) => (sale.saleDate > d ? sale.saleDate : d), '').slice(0, 10);
  return [
    ...county.map((sale) => { const f = byDoc.get(number(sale.docNo)); return f ? { ...sale, ...adds(f) } : sale; }),
    // Older ones the county left out stay out: it had reason to, and its list is the baseline.
    ...filings.filter((f) => !known.has(number(f.doc)) && f.date > newest).map((f): SaleRecord => ({
      saleDate: f.date, salePrice: f.price, sellerName: f.seller, buyerName: f.buyer, deedType: f.deed, docNo: f.doc, year: f.date.slice(0, 4), dateIsExact: true, fromState: true,
      ...(f.parcels > 1 ? { parcelsInSale: f.parcels, multiParcelSale: true } : {}), ...(f.notMarket ? { nonMarketDeed: true } : {}), ...adds(f),
    })),
  ].sort((a, b) => b.saleDate.localeCompare(a.saleDate));
}

/** The parcel's recorded sales. If only the state fails to answer, the county's list stands as it was. */
export async function fetchSaleHistory(pin: string): Promise<SaleRecord[] | null> {
  const filings = stateSalesOf(pin).catch((err) => { console.error('[SALE HISTORY] State filings not read:', err.message); return []; });
  const county = await countySaleHistory(pin);
  return county && withStateFilings(county, await filings);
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

/** An empty list means the county answered and has no sale; null means it did not answer. */
async function countySaleHistory(pin: string): Promise<SaleRecord[] | null> {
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
    
    if (!Array.isArray(data)) return null;
    if (data.length === 0) {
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
          if (Array.isArray(archivedData)) return [];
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
    
    return sales;
    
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
    const response = await askCounty(`https://www.cookcountyassessor.com/pin/${pin}`, 4000, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml',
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
  noParcel?: PinLookupResult['noParcel'] | null;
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
    noParcel: record.noParcel || null,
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
  noParcel?: PinLookupResult['noParcel'];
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
        noParcel: options.noParcel ?? null,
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
      noParcel: options.noParcel ?? null,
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

const NO_PARCEL = 'No parcel found at this address.';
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
        // With a source down, "no match" can win by default. Never save that for a month.
        if (outcome.save && allAnswered) await cachePin(pinCacheKey(address), address, outcome.save);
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

/** The parcel and its whole county record. A PIN the user confirmed is read as it is: no search can overrule it. */
export async function resolvePinFromAddress(address: string, lat?: number, lon?: number, confirmedPin?: string | null): Promise<PinLookupResult> {
  const parcel: PinLookupResult = confirmedPin
    ? { pin: confirmedPin, source: 'confirmed', confidence: 'high' }
    : (await searchParcel(address, lat, lon)).parcel;
  const { pin } = parcel;
  if (!pin) return parcel;
  const street = parcel.matchedUnit || addressUnit(address) ? null : countyStreet(address);
  const started = Date.now();
  const timed = <T>(name: string, work: Promise<T>): Promise<T> => work.finally(() => {
    if (Date.now() - started > 5000) console.log(`[parcel-timing] ${pin}: ${name} took ${Date.now() - started} ms`);
  });
  // Not saved with the PIN, as they may have changed since. None needs another's answer.
  const [building, saleHistory, appealHistory, assessorAppeals, assessedValues, exemptionHistory, filed, filedAs] = await Promise.all([
    timed('building', assessorBuilding(pin).catch(error => { console.error('[PIN RESOLVER] Building facts failed:', error.message); return null; })),
    timed('sales', fetchSaleHistory(pin)),
    timed('Board appeals', fetchAppealHistory(pin)),
    timed('Assessor appeals', fetchAssessorAppeals(pin)),
    timed('assessed values', fetchAssessedValues(pin)),
    timed('exemptions', fetchExemptionHistory(pin)),
    street ? timed('other parcels', filedParcels(street).catch(() => null)) : null,
    confirmedPin ? timed('filed address', identifyPin(pin).catch(() => null)) : null,
  ]);
  const alsoHere = filed?.now.filter(row => row.pin !== pin) ?? [];
  return {
    ...parcel,
    ...(alsoHere.length ? { alsoHere } : {}),
    ...(filedAs?.address ? { filedAs: filedAs.address } : {}),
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
  const cacheKey = pinCacheKey(address);
  
  const cached = await getCachedPin(cacheKey);
  if (cached && (!identity.pin || cached.pin === identity.pin)) {
    if (cached.isNegativeCache) {
      outcome.fromCache = true;
      return { pin: null, source: 'none', confidence: 'none', error: NO_PARCEL, noParcel: cached.noParcel ?? undefined };
    } else {
      outcome.fromCache = true;
      return {
        pin: cached.pin,
        source: (cached.source as 'assessor_api' | 'commercial_api') || 'cache',
        confidence: cached.confidence as 'high' | 'medium' | 'low',
        propertyType: cached.propertyType || undefined,
        commercialData: cached.commercialData || undefined,
        filedAs: cached.filedAs || undefined,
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

  let placed: Promise<Place> | undefined;
  const place = () => placed ??= findCityAddress(addressForLookup).catch(() => null);
  const position = async () => {
    const city = await place();
    return city?.kind === 'one' ? city.match.lot ?? city.match : lat !== undefined && lon !== undefined ? { lat, lon } : null;
  };

  // The rest are asked together: each is needed only if the one before it finds nothing.
  const filed = filedParcels(street);
  const exempt = lookupExemptParcel(street);
  void place();
  const commercial = await lookupPinFromCommercial(street);
  const spot = commercial.pin && commercial.endingUnknown ? await position() : null;
  // Without its ending, "63rd" could be the Street or the Place, so the lot must also be where the address is.
  if (commercial.pin && (!commercial.endingUnknown || (spot && await lotIsNear(commercial.pin, spot)))) {
    const found = { pin: commercial.pin, confidence: commercial.confidence, source: 'commercial_api' as const };
    outcome.save = found;
    return found;
  }

  // Try enhanced address matching (Address Points + Parcel Addresses datasets)
  console.log('[PIN RESOLVER] Trying enhanced address matching...');
  const match = await matchAddress(address, lat, lon, filed, place);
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
      source: 'address_matcher' as const,
      confidence: match.how === 'listed' ? 'high' as const : 'medium' as const,
    };
    outcome.save = { ...found, nearestAddress: match.filedAs };
    return { ...found, filedAs: match.filedAs ?? undefined };
  }
  
  // Try exempt parcel lookup (for non-profits, government, religious properties)
  console.log('[PIN RESOLVER] Checking exempt parcels database...');
  const exemptResult = await exempt;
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
  
  // No parcel is filed here. Work out the likely one for the user to confirm, and never read its records before that.
  const city = await place();
  const noParcel = await suggestParcels(city?.kind === 'one' ? city.match.street : addressForLookup, await position(), (await filed).former);
  outcome.save = { pin: null, confidence: 'none', source: 'none', noParcel };
  return { pin: null, source: 'none', confidence: 'none', error: NO_PARCEL, noParcel };
}

/** Null when the County has no record of the parcel. Throws when the County does not answer, so the two never look alike. */
export async function fetchSurroundings(pin14: string): Promise<ParcelSurroundings | null> {
  const pin10 = pin14.replace(/\D/g, '').substring(0, 10);
  const response = await askCounty(`${PROXIMITY_API_BASE}?pin10=${pin10}&$order=year DESC&$limit=1`);
  if (!response.ok) throw new Error('The County did not answer about the surroundings');
  const [row] = await response.json();
  if (!row) return null;
  const feet = (value: unknown) => { const n = parseFloat(String(value)); return Number.isFinite(n) ? n : null; };
  /** One item, with its distance and the year the County last updated it. */
  const item = (key: string) => {
    const distanceFt = feet(row[`${key}_dist_ft`]);
    return distanceFt === null ? null : { distanceFt, dataYear: String(row[`${key}_data_year`] ?? row.year ?? '') };
  };
  const named = (key: string) => { const found = item(key), name = row[`${key}_name`]; return found && name ? { name: String(name), ...found } : null; };
  const highway = named('nearest_road_highway'), trail = item('nearest_bike_trail'), lot = item('nearest_vacant_land');
  const foreclosures = feet(row.num_foreclosure_in_half_mile_past_5_years);
  return {
    dataYear: String(row.year ?? ''),
    railroad: named('nearest_railroad'), stadium: named('nearest_stadium'),
    highway: highway && { ...highway, dailyTraffic: feet(row.nearest_road_highway_daily_traffic) ?? 0 },
    lakeMichigan: item('lake_michigan'),
    bikeTrail: trail && { names: [row.nearest_bike_trail_id, row.nearest_bike_trail_name].filter(Boolean).map(String), ...trail },
    vacantLand: lot && row.nearest_vacant_land_pin10 ? { nearestPin: String(row.nearest_vacant_land_pin10), ...lot } : null,
    foreclosures: foreclosures === null ? null : { count: foreclosures, per1000Pins: feet(row.num_foreclosure_per_1000_pin_past_5_years), dataYear: String(row.num_foreclosure_data_year ?? row.year ?? '') },
    airportNoise: feet(row.airport_dnl_total),
  };
}
