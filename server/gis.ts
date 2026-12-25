
import fs from 'fs';
import path from 'path';
import { getOfficialAreas } from './officialAreas';
import { inOpportunityZone, tifLabel, type OfficialAreas } from '../shared/officialAreas';
import { hasUserSpecifiedUnit, stripCensusUnitArtifact } from './utils/addressNormalize';
import { firstGeocodeMatch } from './utils/geocodeFallback';
import { AmbiguousAddressError, findCityAddress, formatCityAddress, sameHouse } from './cityAddress';
import * as turf from '@turf/turf';
import axios from 'axios';
import type { FeatureCollection, Polygon, MultiPolygon, Feature, Point } from 'geojson';

// Configuration Constants from instructions
const ZONING_FIELD = 'zone_class';
const COMMUNITY_AREA_FIELD = 'community';
const WARD_ID_FIELD = 'ward_id';

// Chicago Zoning API Configuration
const CHICAGO_ZONING_API_URL = 'https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/Zoning/MapServer/1/query';
const COOK_COUNTY_ASSESSOR_API = 'https://datacatalog.cookcountyil.gov/resource/c49d-89sn.json';
const ZONING_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
const ZONING_FALLBACK_TTL_MS = 10 * 60 * 1000; // retry the live map soon after using the saved copy

// Parcel centroid cache (address -> {lat, lon})
interface ParcelCentroid {
  lat: number;
  lon: number;
  pin: string;
}
const parcelCentroidCache = new Map<string, ParcelCentroid | null>();

// Get parcel centroid coordinates from Cook County Assessor API
// These are more accurate than Census coordinates for zoning lookups
async function getParcelCentroid(address: string): Promise<ParcelCentroid | null> {
  // Check cache first
  const cacheKey = address.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (parcelCentroidCache.has(cacheKey)) {
    return parcelCentroidCache.get(cacheKey) || null;
  }

  try {
    // Parse address components
    const match = address.toUpperCase().match(/^(\d+)\s+(?:(N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?\s+)?(.+?)(?:\s+(ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|DR|DRIVE|RD|ROAD|CT|COURT|PL|PLACE|WAY|LN|LANE|TER|TERRACE|PKWY|PARKWAY|CIR|CIRCLE))?(?:,|\s|$)/i);
    
    if (!match) {
      console.log('[PARCEL] Could not parse address:', address);
      parcelCentroidCache.set(cacheKey, null);
      return null;
    }

    const houseNumber = match[1];
    const direction = (match[2] || '').replace(/\./g, '').trim();
    const dirAbbrev = direction === 'NORTH' ? 'N' : direction === 'SOUTH' ? 'S' : direction === 'EAST' ? 'E' : direction === 'WEST' ? 'W' : direction;
    let streetName = (match[3] || '').trim();
    
    // Remove suffix from street name for more flexible matching
    streetName = streetName.replace(/\s+(ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|DR|DRIVE|RD|ROAD|CT|COURT|PL|PLACE|WAY|LN|LANE|TER|TERRACE|PKWY|PARKWAY|CIR|CIRCLE)$/i, '');

    // Build query - use wildcard when direction is missing to match any direction
    let query: string;
    if (dirAbbrev) {
      query = `property_address like '${houseNumber} ${dirAbbrev} ${streetName}%' AND property_city='CHICAGO'`;
    } else {
      query = `property_address like '${houseNumber} %${streetName}%' AND property_city='CHICAGO'`;
    }
    
    const url = `${COOK_COUNTY_ASSESSOR_API}?$where=${encodeURIComponent(query)}&$limit=5`;
    console.log('[PARCEL] Querying Cook County Assessor:', url);
    
    const response = await axios.get(url, { timeout: 10000 });
    
    if (response.data && Array.isArray(response.data) && response.data.length > 0) {
      const record = response.data[0];
      const lat = parseFloat(record.latitude);
      const lon = parseFloat(record.longitude);
      const pin = record.pin;
      
      if (!isNaN(lat) && !isNaN(lon)) {
        console.log(`[PARCEL] Found centroid for ${address}: lat=${lat}, lon=${lon}, pin=${pin}`);
        const result = { lat, lon, pin };
        parcelCentroidCache.set(cacheKey, result);
        return result;
      }
    }
    
    console.log('[PARCEL] No parcel data found for:', address);
    parcelCentroidCache.set(cacheKey, null);
    return null;
  } catch (error) {
    console.error('[PARCEL] Error fetching parcel centroid:', error instanceof Error ? error.message : error);
    return null;
  }
}

// Zoning cache structure
interface ZoningCacheEntry {
  zoneClass: string;
  zoneType: string | null;
  ordinanceDate: string | null;
  updateTimestamp: string | null;
  cachedAt: number;
}

// In-memory cache for zoning lookups (key: "lat,lon" with 5 decimal precision)
const zoningCache = new Map<string, ZoningCacheEntry>();

// Generate cache key from coordinates (rounded to 5 decimals for ~1m precision)
function getZoningCacheKey(lat: number, lon: number): string {
  return `${lat.toFixed(5)},${lon.toFixed(5)}`;
}

// Query live Chicago Zoning API
async function queryChicagoZoningAPI(lat: number, lon: number): Promise<ZoningCacheEntry | null> {
  try {
    // Build point geometry for spatial query with explicit spatial reference
    const geometry = JSON.stringify({
      x: lon,
      y: lat,
      spatialReference: { wkid: 4326 }
    });

    const params = new URLSearchParams({
      geometry: geometry,
      geometryType: 'esriGeometryPoint',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'ZONE_CLASS,ZONE_TYPE,ORDINANCE_DATE,UPDATE_TIMESTAMP',
      returnGeometry: 'false',
      f: 'json'
    });

    const fullUrl = `${CHICAGO_ZONING_API_URL}?${params.toString()}`;
    console.log(`[ZONING API] Querying: lat=${lat}, lon=${lon}`);
    console.log(`[ZONING API] Full URL: ${fullUrl}`);
    
    const response = await axios.get(fullUrl, {
      timeout: 5000 // 5 second timeout
    });

    console.log(`[ZONING API] Raw response: ${JSON.stringify(response.data)}`);

    if (response.data && response.data.features && response.data.features.length > 0) {
      const feature = response.data.features[0];
      const attrs = feature.attributes || {};
      
      const entry: ZoningCacheEntry = {
        zoneClass: attrs.ZONE_CLASS || 'Unknown',
        zoneType: attrs.ZONE_TYPE || null,
        ordinanceDate: attrs.ORDINANCE_DATE || null,
        updateTimestamp: attrs.UPDATE_TIMESTAMP || null,
        cachedAt: Date.now()
      };
      
      console.log(`[ZONING API] ZONE_CLASS returned: ${entry.zoneClass}`);
      return entry;
    }
    
    console.log('[ZONING API] No features returned');
    return null;
  } catch (error) {
    console.error('[ZONING API] Error:', error instanceof Error ? error.message : error);
    return null;
  }
}

// Get zoning from live API with GeoJSON fallback
async function getZoningWithCache(lat: number, lon: number, point: Feature<Point>): Promise<string> {
  const cacheKey = getZoningCacheKey(lat, lon);
  
  // Check in-memory cache first
  const cached = zoningCache.get(cacheKey);
  if (cached && (Date.now() - cached.cachedAt) < ZONING_CACHE_TTL_MS) {
    console.log(`[ZONING] Cache hit for ${cacheKey}: ${cached.zoneClass}`);
    return cached.zoneClass;
  }
  
  // Query live Chicago Zoning API first
  console.log(`[ZONING] Cache miss for ${cacheKey}, querying live API...`);
  const apiResult = await queryChicagoZoningAPI(lat, lon);
  if (apiResult) {
    zoningCache.set(cacheKey, apiResult);
    return apiResult.zoneClass;
  }
  
  // API failed - try GeoJSON fallback
  console.log('[ZONING] API failed - trying local GeoJSON fallback...');
  if (geoData.zoning) {
    for (const feature of geoData.zoning.features) {
      if (turf.booleanPointInPolygon(point, feature)) {
        const zoneClass = feature.properties?.[ZONING_FIELD] || 'Unknown';
        console.log(`[ZONING] Found in local GeoJSON: ${zoneClass}`);
        
        // Cache the result from GeoJSON
        const entry: ZoningCacheEntry = {
          zoneClass,
          zoneType: null,
          ordinanceDate: null,
          updateTimestamp: null,
          cachedAt: Date.now() - ZONING_CACHE_TTL_MS + ZONING_FALLBACK_TTL_MS
        };
        zoningCache.set(cacheKey, entry);
        return zoneClass;
      }
    }
    console.log('[ZONING] Not found in local GeoJSON either');
  }
  
  return 'Zoning not found';
}

interface AldermanInfo {
  name: string;
  website?: string;
  wardOffice?: string;
  cityHallAddress?: string;
  cityHallPhone?: string;
  email?: string;
  phone?: string;
}

interface AldermenData {
  [ward: string]: AldermanInfo;
}

interface GeoConfig {
  zoning?: FeatureCollection<Polygon | MultiPolygon>;
  communityAreas?: FeatureCollection<Polygon | MultiPolygon>;
  wards?: FeatureCollection<Polygon | MultiPolygon>;
  aduZones?: FeatureCollection<Polygon | MultiPolygon>;
}

let aldermenData: AldermenData = {};

// Load GeoJSON data into memory
const dataDir = path.join(process.cwd(), 'server', 'data');
const geoData: GeoConfig = {};

function loadGeoJSON(filename: string): FeatureCollection<Polygon | MultiPolygon> | undefined {
  try {
    const filePath = path.join(dataDir, filename);
    if (fs.existsSync(filePath)) {
      console.log(`Loading GeoJSON: ${filename}`);
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    } else {
      console.warn(`GeoJSON file not found: ${filename} - spatial lookups will be disabled for this layer.`);
      return undefined;
    }
  } catch (err) {
    console.error(`Error loading ${filename}:`, err);
    return undefined;
  }
}

// Load aldermen data
function loadAldermenData(): AldermenData {
  try {
    const filePath = path.join(dataDir, 'aldermen.json');
    if (fs.existsSync(filePath)) {
      console.log('Loading aldermen data');
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Error loading aldermen.json:', err);
  }
  return {};
}

// Council-member stats (years in office, attendance) from chicago.councilmatic.org
interface AldermanStats { name: string; yearsInOffice: string; attendance: string; councilmaticUrl?: string; }
let aldermenStatsData: Record<string, AldermanStats> = {};

function loadAldermenStatsData(): Record<string, AldermanStats> {
  try {
    const filePath = path.join(dataDir, 'aldermenStats.json');
    if (fs.existsSync(filePath)) {
      console.log('Loading aldermen stats data');
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (err) {
    console.error('Error loading aldermenStats.json:', err);
  }
  return {};
}

export function getAldermanStatsForWard(ward: string): AldermanStats | null {
  return aldermenStatsData[ward] || null;
}

// Initialize data
export function initGIS() {
  aldermenStatsData = loadAldermenStatsData();
  geoData.zoning = loadGeoJSON('chicago_zoning.geojson');
  geoData.communityAreas = loadGeoJSON('chicago_community_areas.geojson');
  geoData.wards = loadGeoJSON('chicago_wards.geojson');
  geoData.aduZones = loadGeoJSON('chicago_adu_zones.geojson');
  aldermenData = loadAldermenData();
}

// Get alderman info for a ward
export function getAldermanForWard(ward: string): AldermanInfo | null {
  return aldermenData[ward] || null;
}

// In-memory cache for ADU RS zone lookups (keyed by "lat,lon")
interface AduZoneResult {
  zone: string;
  display: string;
  limitations: string;
}
const aduZoneCache = new Map<string, AduZoneResult | null>();

// Determine ADU eligibility based on zoning and location
// Per Chicago Zoning Ordinance §17-7-0570:
//   RT, RM, B, C1, C2 → eligible by zoning alone
//   RS1, RS2, RS3     → query Chicago's live ADU Allowed RS Areas service
const ADU_SERVICE_URL =
  'https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/ADUAllowedRS2AA_view/FeatureServer/0/query';

export async function lookupAduZoneByCoordinates(lat: number, lon: number, zoning?: string | null): Promise<AduZoneResult | null> {
  const zoningUpper = (zoning || '').toUpperCase();

  // RT, RM, any B, C1, or C2 → eligible by zoning alone (no API call needed)
  if (/^(RT|RM|B[0-9\-]|C1|C2)/.test(zoningUpper)) {
    return { zone: 'Zoning-Eligible', display: 'Eligible by zoning classification.', limitations: 'No Limitations' };
  }

  // Only RS1, RS2, RS3 need the live polygon check
  const isRS = /^RS-?[123]/.test(zoningUpper);
  if (!isRS) return null;

  const cacheKey = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  if (aduZoneCache.has(cacheKey)) return aduZoneCache.get(cacheKey)!;

  try {
    const params = new URLSearchParams({
      geometry: `${lon},${lat}`,
      geometryType: 'esriGeometryPoint',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'Zone,Display_Te,Text',
      f: 'json',
    });
    const res = await fetch(`${ADU_SERVICE_URL}?${params}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`ADU service HTTP ${res.status}`);
    const data = await res.json() as {
      features?: Array<{ attributes: { Zone?: string; Display_Te?: string; Text?: string } }>;
    };
    const attrs = data.features?.[0]?.attributes;
    if (!attrs) {
      aduZoneCache.set(cacheKey, null);
      return null;
    }
    const result: AduZoneResult = {
      zone: attrs.Zone || 'RS Area',
      display: attrs.Display_Te || '',
      limitations: attrs.Text || 'No Limitations',
    };
    aduZoneCache.set(cacheKey, result);
    return result;
  } catch (err: any) {
    console.error('[ADU] Live lookup failed, falling back to local GeoJSON:', err.message);
    // Fallback to local GeoJSON if the live API is unavailable
    if (geoData.aduZones) {
      const point = turf.point([lon, lat]);
      for (const feature of geoData.aduZones.features) {
        if (turf.booleanPointInPolygon(point, feature)) {
          const zone = feature.properties?.area || 'RS Area';
          const result: AduZoneResult = { zone, display: '', limitations: 'No Limitations' };
          aduZoneCache.set(cacheKey, result);
          return result;
        }
      }
    }
    aduZoneCache.set(cacheKey, null);
    return null;
  }
}

// Census Geocoder Response Type
interface CensusResponse {
  result: {
    addressMatches: Array<{
      coordinates: { x: number; y: number };
      addressComponents: {
        city?: string; state?: string; zip?: string;
      };
      geographies: {
        "Census Tracts": Array<{ GEOID: string }>;
      };
      matchedAddress: string;
    }>;
  };
}

export interface GISResult {
  lat: number;
  lon: number;
  tractGeoid: string | null;
  zipCode: string | null;
  tifName: string | null;
  zoning: string | null;
  communityArea: string | null;
  ward: string | null;
  alderman: string | null;
  aldermanUrl: string | null;
  aldermanPhone: string | null;
  aldermanEmail: string | null;
  aldermanWardOffice: string | null;
  aldermanYearsInOffice: string | null;
  aldermanAttendance: string | null;
  aldermanCouncilmaticUrl: string | null;
  opportunityZone: boolean | null;
  officialAreas: OfficialAreas | null;
  aduZone: string | null;
  aduZoneDisplay: string | null;
  aduZoneLimitations: string | null;
  formattedAddress: string;
  city: 'chicago' | 'philadelphia';
}

export async function lookupLocation(address: string): Promise<GISResult> {
  // Normalize address before sending to Census — remove country suffix, abbreviate state names
  // The Census geocoder fails on "Illinois" (must be "IL"), "United States", etc.
  const normalizeForCensus = (addr: string): string => {
    return addr
      .replace(/,?\s*United States$/i, '')
      .replace(/,?\s*US$/i, '')
      .replace(/,?\s*USA$/i, '')
      .replace(/,\s*Illinois\b/gi, ', IL')
      .replace(/,\s*Pennsylvania\b/gi, ', PA')
      .replace(/,\s*Indiana\b/gi, ', IN')
      .replace(/,\s*Wisconsin\b/gi, ', WI')
      .replace(/,\s*Michigan\b/gi, ', MI')
      .replace(/,\s*Ohio\b/gi, ', OH')
      .replace(/\s+/g, ' ')
      .trim();
  };

  // Also abbreviate spelled-out street directions and suffixes for stricter Census endpoints
  const abbreviateStreet = (addr: string): string => {
    return addr
      .replace(/\bNorth\b(?=\s+\w)/g, 'N')
      .replace(/\bSouth\b(?=\s+\w)/g, 'S')
      .replace(/\bEast\b(?=\s+\w)/g, 'E')
      .replace(/\bWest\b(?=\s+\w)/g, 'W')
      .replace(/\bStreet\b/gi, 'St')
      .replace(/\bAvenue\b/gi, 'Ave')
      .replace(/\bBoulevard\b/gi, 'Blvd')
      .replace(/\bDrive\b/gi, 'Dr')
      .replace(/\bRoad\b/gi, 'Rd')
      .replace(/\bCourt\b/gi, 'Ct')
      .replace(/\bPlace\b/gi, 'Pl')
      .replace(/\bLane\b/gi, 'Ln')
      .replace(/\bParkway\b/gi, 'Pkwy')
      .replace(/\bTerrace\b/gi, 'Ter')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const normalizedAddress = normalizeForCensus(address);
  let providerFailed = false;
  const onGeocodeFailure = (name: string, error: unknown) => {
    providerFailed = true;
    console.warn(`[Geocode fallback] ${name} failed:`, error instanceof Error ? error.message : String(error));
  };

  // Quick city pre-check from address string (before Census call)
  // Used to skip Chicago-specific API calls for Philadelphia addresses
  const isLikelyPhilly = /philadelphia|phila(,| |$)|philly|\b191\d{2}\b|\b190\d{2}\b/i.test(normalizedAddress);

  // Helper: call the Census geographies endpoint and return parsed data
  const callGeographies = async (addr: string) => {
    const encoded = encodeURIComponent(addr);
    const url = `https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=${encoded}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`;
    console.log(`Geocoding URL: ${url}`);
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error(`Census API error: ${resp.statusText}`);
    return (await resp.json()) as CensusResponse;
  };

  // Helper: fall back to locations endpoint (more lenient) + reverse-geocode tract
  const callLocationsWithTract = async (addr: string) => {
    const encoded = encodeURIComponent(addr);
    const locUrl = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encoded}&benchmark=Public_AR_Current&format=json`;
    console.log(`[Geocode fallback] Locations URL: ${locUrl}`);
    const locResp = await fetch(locUrl, { signal: AbortSignal.timeout(12000) });
    if (!locResp.ok) return null;
    const locData = await locResp.json() as any;
    const locMatches = locData?.result?.addressMatches?.filter((m: any) => sameHouse(addr, m.matchedAddress));
    if (!locMatches || locMatches.length === 0) return null;
    const locMatch = locMatches[0];
    const { x: locLon, y: locLat } = locMatch.coordinates;
    // Reverse-geocode coordinates to get Census tract
    const revUrl = `https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${locLon}&y=${locLat}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`;
    let tractGeoid: string | null = null;
    try {
      const revResp = await fetch(revUrl, { signal: AbortSignal.timeout(8000) });
      if (revResp.ok) {
        const revData = await revResp.json() as any;
        tractGeoid = revData?.result?.geographies?.['Census Tracts']?.[0]?.GEOID || null;
      }
    } catch (_) {}
    return { matchedAddress: locMatch.matchedAddress, lon: locLon, lat: locLat, tractGeoid, zip: locMatch.addressComponents?.zip || null };
  };

  // Retry on an empty match AND on a provider failure/timeout. Previously a
  // thrown Census error skipped every remaining provider.
  const abbreviated = abbreviateStreet(normalizedAddress);
  const addressForms = [...new Set([normalizedAddress, abbreviated])];
  // The city's own finder runs alongside Census and settles which side of town is meant.
  const cityAnswerPromise = isLikelyPhilly ? null : findCityAddress(normalizedAddress).catch(error => {
    onGeocodeFailure('City address finder', error);
    return null;
  });
  const data: CensusResponse = await firstGeocodeMatch(
    addressForms.map(addr => ({
      name: 'Census geographies',
      lookup: async () => {
        const reply = await callGeographies(addr);
        const matches = reply.result?.addressMatches?.filter(m => sameHouse(addr, m.matchedAddress)) ?? [];
        return { ...reply, result: { ...reply.result, addressMatches: matches } };
      },
    })),
    result => !!result.result?.addressMatches?.length,
    onGeocodeFailure,
  ) ?? { result: { addressMatches: [] } };

  // Helper: reverse-geocode lat/lon to Census tract GEOID
  const reverseGeocodeTract = async (lon: number, lat: number): Promise<string | null> => {
    try {
      const revUrl = `https://geocoding.geo.census.gov/geocoder/geographies/coordinates?x=${lon}&y=${lat}&benchmark=Public_AR_Current&vintage=Current_Current&format=json`;
      const revResp = await fetch(revUrl, { signal: AbortSignal.timeout(8000) });
      if (!revResp.ok) return null;
      const revData = await revResp.json() as any;
      return revData?.result?.geographies?.['Census Tracts']?.[0]?.GEOID || null;
    } catch (_) { return null; }
  };

  // Helper: Nominatim (OpenStreetMap) geocoder — free, no key required, broad coverage
  const callNominatim = async (addr: string) => {
    const encoded = encodeURIComponent(addr);
    const url = `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=1&addressdetails=1&countrycodes=us`;
    console.log(`[Geocode fallback] Nominatim URL: ${url}`);
    try {
      const resp = await fetch(url, {
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'ChicagoEligibilityScreener/1.0 (knowyourprop.com)' }
      });
      if (!resp.ok) return null;
      const results = await resp.json() as any[];
      if (!results || results.length === 0) return null;
      const r = results[0];
      const nomLon = parseFloat(r.lon);
      const nomLat = parseFloat(r.lat);
      const zip: string | null = r.address?.postcode || null;
      // Build a clean formatted address from Nominatim components
      const houseNum = r.address?.house_number || '';
      const road = r.address?.road || '';
      const city = r.address?.city || r.address?.town || r.address?.village || 'Chicago';
      const stateAbbr = r.address?.state === 'Illinois' ? 'IL' : (r.address?.state || 'IL');
      const displayName: string = [houseNum, road].filter(Boolean).join(' ').trim()
        ? `${[houseNum, road].filter(Boolean).join(' ')}, ${city}, ${stateAbbr}${zip ? ' ' + zip : ''}`
        : r.display_name || addr;
      if (houseNum && !sameHouse(addr, displayName)) return null;
      const tractGeoid = await reverseGeocodeTract(nomLon, nomLat);
      return { matchedAddress: displayName, lon: nomLon, lat: nomLat, tractGeoid, zip };
    } catch (error) {
      onGeocodeFailure('Nominatim', error);
      return null;
    }
  };

  let fallbackResult: { matchedAddress: string; lon: number; lat: number; tractGeoid: string | null; zip: string | null } | null = null;
  const cityAnswer = await cityAnswerPromise;
  const censusCity = data.result.addressMatches[0]?.addressComponents?.city;
  const namesAnotherCity = !!censusCity && !/^chicago$/i.test(censusCity) && normalizedAddress.toUpperCase().includes(censusCity.toUpperCase());
  if (cityAnswer?.kind === 'choose' && !namesAnotherCity) {
    throw new AmbiguousAddressError(cityAnswer.options.map(option => option.street));
  }
  if (cityAnswer?.kind === 'one' && !namesAnotherCity) {
    const { match: city } = cityAnswer;
    const agreeing = data.result.addressMatches.filter(m =>
      turf.distance([m.coordinates.x, m.coordinates.y], [city.lon, city.lat], { units: 'meters' }) <= 400);
    data.result.addressMatches = agreeing;
    if (!agreeing.length) {
      fallbackResult = {
        matchedAddress: formatCityAddress(city), lon: city.lon, lat: city.lat,
        tractGeoid: await reverseGeocodeTract(city.lon, city.lat), zip: city.zip,
      };
    }
  }

  // 3. If still not found, fall back to Census locations endpoint + reverse tract lookup
  if (!fallbackResult && (!data.result.addressMatches || data.result.addressMatches.length === 0)) {
    console.log(`[Geocode fallback] Trying Census locations endpoint for: ${normalizedAddress}`);
    fallbackResult = await firstGeocodeMatch(
      addressForms.map(addr => ({
        name: 'Census locations',
        lookup: () => callLocationsWithTract(addr),
      })),
      () => true,
      onGeocodeFailure,
    );
  }

  // 4. Final fallback: Nominatim (OpenStreetMap)
  if (!fallbackResult && (!data.result.addressMatches || data.result.addressMatches.length === 0)) {
    console.log(`[Geocode fallback] Trying Nominatim for: ${normalizedAddress}`);
    fallbackResult = await callNominatim(normalizedAddress);
    if (!fallbackResult) {
      fallbackResult = await callNominatim(abbreviateStreet(normalizedAddress));
    }
    if (!fallbackResult) {
      if (providerFailed) {
        throw new Error('Address lookup services are temporarily unavailable. Please try again shortly.');
      }
      throw new Error('Address not found. Please include the full city and state (e.g. "Chicago, IL" or "Philadelphia, PA") and use a valid street address.');
    }
  }

  // Use first match (from geographies or fallback)
  const userSpecifiedUnit = hasUserSpecifiedUnit(address);
  let lon: number, lat: number, formattedAddress: string, tractGeoid: string | null, zipCode: string | null;
  let match: (typeof data.result.addressMatches)[0] | null = null;

  if (fallbackResult) {
    lon = fallbackResult.lon;
    lat = fallbackResult.lat;
    tractGeoid = fallbackResult.tractGeoid;
    zipCode = fallbackResult.zip;
    formattedAddress = userSpecifiedUnit ? fallbackResult.matchedAddress : stripCensusUnitArtifact(fallbackResult.matchedAddress);
  } else {
    match = data.result.addressMatches[0];
    lon = match.coordinates.x;
    lat = match.coordinates.y;
    formattedAddress = userSpecifiedUnit ? match.matchedAddress : stripCensusUnitArtifact(match.matchedAddress);
    tractGeoid = match.geographies["Census Tracts"]?.[0]?.GEOID || null;
    zipCode = match.addressComponents?.zip || null;
  }
  if (!zipCode) {
    const zipMatch = formattedAddress.match(/\b(\d{5})(?:-\d{4})?\b/);
    zipCode = zipMatch ? zipMatch[1] : null;
  }

  // 2. Perform Spatial Lookups
  const point = turf.point([lon, lat]);
  
  // Zoning below does not need these, so both run at the same time.
  const officialAreasPromise = isLikelyPhilly ? null : getOfficialAreas(lat, lon);
  officialAreasPromise?.catch(() => {}); // reported where it is awaited

  // Use parcel centroid coordinates for more accurate zoning lookup (Chicago only)
  let zoningLat = lat;
  let zoningLon = lon;
  let zoning: string | null = null;

  if (!isLikelyPhilly) {
    const parcelData = await getParcelCentroid(formattedAddress);
    if (parcelData) {
      console.log(`[ZONING] Using parcel centroid coordinates: ${parcelData.lat}, ${parcelData.lon} (instead of Census: ${lat}, ${lon})`);
      zoningLat = parcelData.lat;
      zoningLon = parcelData.lon;
    } else {
      // Census estimates a spot along the street, often in front of a neighbor with other zoning.
      const cityAnswer = await cityAnswerPromise;
      const city = cityAnswer?.kind === 'one' && sameHouse(formattedAddress, cityAnswer.match.street) ? cityAnswer.match : null;
      if (city) {
        zoningLat = city.lot?.lat ?? city.lat;
        zoningLon = city.lot?.lon ?? city.lon;
      }
      console.log(`[ZONING] No parcel data available, using ${city ? 'the city address finder' : 'Census coordinates'}: ${zoningLat}, ${zoningLon}`);
    }
    const zoningPoint = turf.point([zoningLon, zoningLat]);
    zoning = await getZoningWithCache(zoningLat, zoningLon, zoningPoint);
  }

  const officialAreas = await officialAreasPromise;
  const tifName: string | null = officialAreas ? tifLabel(officialAreas) : null;

  // 3. Community Area lookup
  let communityArea: string | null = "Data not configured";
  if (geoData.communityAreas) {
    communityArea = "Unknown Community Area";
    for (const feature of geoData.communityAreas.features) {
      if (turf.booleanPointInPolygon(point, feature)) {
        const name = feature.properties?.[COMMUNITY_AREA_FIELD];
        if (name) {
          // Convert from uppercase to title case for better display
          communityArea = name.split(' ')
            .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
        }
        break;
      }
    }
  }

  // 4. Ward lookup
  let ward: string | null = null;
  let alderman: string | null = null;
  let aldermanUrl: string | null = null;
  let aldermanPhone: string | null = null;
  let aldermanEmail: string | null = null;
  let aldermanWardOffice: string | null = null;
  let aldermanYearsInOffice: string | null = null;
  let aldermanAttendance: string | null = null;
  let aldermanCouncilmaticUrl: string | null = null;
  if (geoData.wards) {
    for (const feature of geoData.wards.features) {
      if (turf.booleanPointInPolygon(point, feature)) {
        ward = feature.properties?.[WARD_ID_FIELD] || null;
        if (ward) {
          const aldermanInfo = getAldermanForWard(ward);
          if (aldermanInfo) {
            alderman = aldermanInfo.name;
            aldermanUrl = aldermanInfo.website || null;
            aldermanPhone = aldermanInfo.phone || null;
            aldermanEmail = aldermanInfo.email || null;
            aldermanWardOffice = aldermanInfo.wardOffice || null;
          }
          const aldermanStats = getAldermanStatsForWard(ward);
          if (aldermanStats) {
            aldermanYearsInOffice = aldermanStats.yearsInOffice || null;
            aldermanAttendance = aldermanStats.attendance || null;
            aldermanCouncilmaticUrl = aldermanStats.councilmaticUrl || null;
          }
        }
        break;
      }
    }
  }

  // 5. Opportunity Zone status from the official maps; null means it could not be checked
  const opportunityZone = officialAreas ? inOpportunityZone(officialAreas) : null;

  // 6. ADU Zone lookup — per Chicago Zoning Ordinance §17-7-0570
  const aduZone = await lookupAduZoneByCoordinates(lat, lon, zoning);

  // Detect city from Census response state/county info
  const stateCode = match?.addressComponents?.state || match?.geographies["States"]?.[0]?.STUSAB || '';
  const countyName = (match?.geographies["Counties"]?.[0]?.NAME || '').toUpperCase();
  const city: 'chicago' | 'philadelphia' =
    (stateCode === 'PA' && (countyName.includes('PHILADELPHIA') || zipCode?.startsWith('19')))
      ? 'philadelphia'
      : 'chicago';

  return {
    lat,
    lon,
    tractGeoid,
    zipCode,
    tifName: city === 'philadelphia' ? null : tifName,
    zoning: city === 'philadelphia' ? null : zoning,
    communityArea: city === 'philadelphia' ? null : communityArea,
    ward: city === 'philadelphia' ? null : ward,
    alderman: city === 'philadelphia' ? null : alderman,
    aldermanUrl: city === 'philadelphia' ? null : aldermanUrl,
    aldermanPhone: city === 'philadelphia' ? null : aldermanPhone,
    aldermanEmail: city === 'philadelphia' ? null : aldermanEmail,
    aldermanWardOffice: city === 'philadelphia' ? null : aldermanWardOffice,
    aldermanYearsInOffice: city === 'philadelphia' ? null : aldermanYearsInOffice,
    aldermanAttendance: city === 'philadelphia' ? null : aldermanAttendance,
    aldermanCouncilmaticUrl: city === 'philadelphia' ? null : aldermanCouncilmaticUrl,
    opportunityZone,
    officialAreas,
    aduZone: city === 'philadelphia' ? null : (aduZone?.zone || null),
    aduZoneDisplay: city === 'philadelphia' ? null : (aduZone?.display || null),
    aduZoneLimitations: city === 'philadelphia' ? null : (aduZone?.limitations || null),
    formattedAddress,
    city,
  };
}

