// reportPdf.ts
// Server-side PDF export of a property report — a purpose-built paper document,
// NOT a print of the webpage. Phase 1 (review draft): cover, table of contents,
// executive summary (the one-page insight report), Property Snapshot, and
// Zoning & Ward. Later phases add the remaining sections + appendix.
//
// Design language matches the website: paper tones, navy/indigo accents,
// Instrument Serif display + Inter body (same fonts as the insight report).

import { SALE_TYPES, houseSizeTable, salePriceTable } from '../shared/salePrices';
import { classifyClass, getTransactionTrends, type TransactionTrendsResult } from './transactionTrends';
import { persistentTransactionTrendsCache } from './transactionTrendsCache';
import { SHORT_STAY_ADJUSTMENT_URL, SHORT_STAY_EXCEPTIONS, SHORT_STAY_LIMITS, SHORT_STAY_OPTIONS, SHORT_STAY_RULES_URL } from '../shared/ruleBook';
import { ratingNote, ratingText } from '../shared/schoolRating';
import { mapsSearch } from '../shared/mapLink';
import { pricesByGroup, notStarted, centerKey } from '../shared/daycarePosted';
import { postedNear } from './daycarePosted';
import { rentalAdsFor } from './rentalAds';
import { adParking, type RentalAds } from '../shared/rentalAds';
import { industryRows } from "@shared/tractJobs";
import { countyUnits } from '@shared/propertyUnits';
import { demolitionDelay, historicTakeaway, isHistoricStatus } from "../shared/historicStatus";
import { ASSESSOR_APPEALS_SINCE, assessorOutcome, type AssessorAppeal } from '@shared/assessorAppeals';
import { chromium } from 'playwright';
import { chromiumLaunchOverrides } from './playwrightEnv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { storage } from './storage';
import { getPropertyTax } from './propertyTax';
import { latestFullBillYear } from '@shared/taxSaleStatus';
import { lastFullBill, nextChicagoReassessment, taxBillRows } from '@shared/taxBillTable';
import { resolvePinFromAddress } from './pinResolver';
import { EXEMPTION_TYPES, exemptionReceived, exemptionRules, formatExemptionValue, ownerExemptionsApply, EXEMPTIONS_URL, EXEMPTION_FILING_URL, SENIOR_FREEZE_URL } from '../shared/exemptions';
import { getZoningInfo } from '@shared/zoningData';
import { directionName } from '../shared/transit';
import { findNearestTransit, initTransit, isTransitInitialized } from './transit';
import { getNearbySchools, type NearbySchoolsResult, type CpsSchool } from './schoolsNearby';
import { getCommunityAreaChildcareAccess } from './childcare';
import { agesText } from "../shared/childcareDesert";
import { nearbyChildcare } from './childcareProviders';
import type { CheckResult } from './incentivesChecker';
import { getDemographicTrends, type DemographicTrends } from './demographics';
import { fetchPermitHistory } from './permits';
import { fetchAreaCrime, fetchNearbyCrime } from './crime';
import { getNearbyRequests } from './serviceRequests';
import { getGettingAround } from './gettingAround';
import { blockText, garageOnRecord, lengthText, often, parkingText, PARKING_GAP, runText, type GettingAround } from '../shared/gettingAround';
import { comparedWithHomes, reportedHere, surgeLine, topicLabel, type NearbyRequests } from '../shared/serviceRequests';
import { comparedWithAreas, comparedWithBusStops, comparedWithStations, type AreaCrime, type NearbyCrime } from '../shared/crime';
import { getSBALoans } from './sbaLoans';
import { getComparableSales, type CompsResult } from './comparableSales';
import { getAirbnbStats, type AirbnbNeighborhoodStats } from './airbnbStats';
import { getGroceryAccessByCommunityArea, type GroceryAccessData } from './grocery-stores';
import { ruleOut } from '@shared/incentiveRules';
import { checkTODStatus, type TODStatus } from './transit';
import { checkNmtcEligibility } from './nmtc';
import { getNearbyProjects } from './nearbyProjects';
import { isProposed, isUnderWay, projectCounts, type NearbyProjects } from '../shared/nearbyProjects';
import { areaLean, marginLabel } from '../shared/elections';
import type { AreaElections } from '../shared/elections';
import type { CommunityLanguages, CommunityVehicles } from '../shared/communityProfile';
import { communityProfile } from './communityProfile';
import { getSeniorsData, type SeniorsEntry } from './localDemographics';
import { findNearbyRestaurants, findNearbyCoffeeShops, findNearbyBars, findNearbyHotels, findNearbyGasStations, findNearbyEvStations } from './ev-stations';
import { getNewBusinesses } from './newBusinesses';
import { openingCounts } from '../shared/newBusinesses';
import { rentBasisLabel, rentShown } from '@shared/listedRents';
import { buildListingChecks, houseClaims } from '@shared/listingChecks';

/** GET/POST against our own free local-data routes (no auth, no paid calls). */
import { loadReportRecord } from './reportRecord';
import { incentiveContext, localApi } from './reportInputs';
import { listingParking, listingParkingSource, listingParkingText } from '../shared/listingParking';
import { listingAsShown, headerListing, marketStatus, isOnMarket } from '../shared/marketStatus';
import type { Run, PropertyTaxResult } from '@shared/schema';

const __pdfDirname = path.dirname(fileURLToPath(import.meta.url));

export interface WardInfo {
  ward: string | null;
  alderman: string | null;
  aldermanPhone?: string | null;
  aldermanEmail?: string | null;
}

interface GatheredData {
  lat: number | null;
  lon: number | null;
  zoning: string | null;
  zoningName: string | null;
  zoningDescription: string | null;
  communityArea: string | null;
  tifName: string | null;
  opportunityZone: boolean | null;
  tractGeoid: string | null;
  zipCode: string | null;
  pin: string | null;
  tax: PropertyTaxResult | null;
  insightHtml: string | null;
  insightGeneratedAt: Date | null;
  listing: any | null;
  transit: { ctaRail: any[]; ctaBus: any[]; metra: any[] } | null;
  schools: NearbySchoolsResult | null;
  childcare: Awaited<ReturnType<typeof getCommunityAreaChildcareAccess>> | null;
  /** Prices nearby centers post, as already saved. This document never starts a search. */
  posted: Awaited<ReturnType<typeof postedNear>> | null;
  /** The saved rental ad for this address. Printing never starts a search. */
  rentalAds?: RentalAds | null;
  incentives: CheckResult[] | null;
  demographics: DemographicTrends | null;
  languages: CommunityLanguages | null;
  pinDetail: any | null;           // saleHistory / assessedValues / appealHistory / exemptionHistory
  permits: any | null;
  violations: any | null;
  crime: NearbyCrime | null;
  requests: NearbyRequests | null;
  around: GettingAround | null;
  crimeRank: AreaCrime | null;
  hmda: any | null;
  saleTrends?: TransactionTrendsResult | null;
  sba: any | null;
  comps: CompsResult | null;
  airbnb: AirbnbNeighborhoodStats | null;
  grocery: GroceryAccessData | null;
  tod: TODStatus | null;
  nmtc: any | null;
  sbif: any | null;
  mmrp: any | null;
  lodes: any | null;
  elections: any | null;
  vehicle: CommunityVehicles | null;
  seniors: SeniorsEntry | null;
  amenities: Record<string, { total: number; within1: number; names: string[] }> | null;
  licenses: any | null;
  traffic: any | null;
  /** Null when the City's records could not be read. */
  developments: NearbyProjects | null;
  landmark: any | null;
  /** When the report's data was collected. */
  collected: { from: string; to: string } | null;
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
/** An address or a business, linked to Google Maps. */
const place = (words: unknown, ...at: (string | null | undefined)[]) => words ? `<a class="pl" href="${esc(mapsSearch(...at))}">${esc(words)}</a>` : '—';

function fmtNum(n: number | null | undefined): string {
  return n == null ? '—' : n.toLocaleString('en-US');
}

function fmtMoney(n: number | null | undefined): string {
  return n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US');
}

/** Tax-year cells arrive as numbers or numeric strings; render as dollars. */
function fmtMoneyish(v: unknown): string {
  if (v == null || v === '') return '—';
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,]/g, ''));
  return Number.isFinite(n) ? '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v);
}

function fmtPin(pin: string): string {
  const p = pin.replace(/[^0-9]/g, '');
  return p.length === 14
    ? `${p.slice(0, 2)}-${p.slice(2, 4)}-${p.slice(4, 7)}-${p.slice(7, 10)}-${p.slice(10)}`
    : pin;
}

function titleCaseAddress(addr: string): string {
  return addr.replace(/\w\S*/g, (w) =>
    /^(IL|USA|US|NE|NW|SE|SW|N|S|E|W)$/i.test(w) && w === w.toUpperCase()
      ? w.toUpperCase()
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
  );
}

/** Cache-only geocode read, mirroring the geocode route's normalization. */
async function readGeocodeFromCache(address: string) {
  const cleaned = address
    .replace(/,?\s*(United States|USA|US)$/i, '')
    .replace(/,\s*Illinois\b/gi, ', IL')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const stripped = cleaned.replace(/\s+(APT|UNIT|STE|SUITE|#|FL|FLOOR)\s*\S+/gi, '').replace(/\s+/g, ' ').trim();
  return (await storage.getGeocodeAnyAge(stripped)) ?? (await storage.getGeocodeAnyAge(cleaned));
}

/** The project details every incentive rule needs, taken from the saved report. */
async function gatherData(run: Run, ward?: WardInfo): Promise<GatheredData> {
  const d: GatheredData = {
    lat: null, lon: null, zoning: null, zoningName: null, zoningDescription: null,
    communityArea: null, tifName: null, opportunityZone: null, tractGeoid: null,
    zipCode: null, pin: null, tax: null, insightHtml: null, insightGeneratedAt: null,
    listing: null, transit: null, schools: null, childcare: null, posted: null, incentives: null,
    demographics: null, languages: null,
    pinDetail: null, permits: null, violations: null, crime: null, crimeRank: null, requests: null, around: null,
    hmda: null, sba: null, comps: null, airbnb: null, grocery: null, tod: null,
    nmtc: null, sbif: null, mmrp: null, lodes: null, elections: null, vehicle: null,
    seniors: null, amenities: null, licenses: null, traffic: null, developments: null,
    landmark: null, collected: null,
  };
  // The PDF prints the saved report. Only what the report never showed is looked up.
  const record = await loadReportRecord(run.id);
  const api = <T = any>(pathname: string, body: Record<string, unknown> | undefined, wanted: Record<string, unknown> = body ?? {}) =>
    record.use<T | null>(decodeURIComponent(pathname.split('?')[0]), wanted, () => localApi<T>(pathname, body));

  // Saved locations are keyed by the Census spelling of an address, which can differ from the report's.
  const geo = record.find('/api/geocoding/lookup', { address: run.address })
    ?? await readGeocodeFromCache(run.address).catch(() => undefined)
    ?? await localApi('/api/geocoding/lookup', { address: run.address }).catch(() => null);
  if (geo) {
    d.lat = parseFloat(String(geo.lat));
    d.lon = parseFloat(String(geo.lon));
    d.zoning = geo.zoning ?? null;
    d.communityArea = geo.communityArea ?? null;
    d.tifName = geo.tifName ?? null;
    d.opportunityZone = geo.opportunityZone ?? null;
    d.tractGeoid = geo.tractGeoid ?? null;
    d.zipCode = geo.zipCode ?? null;
  }

  if (d.zoning) {
    const zi = getZoningInfo(d.zoning);
    if (zi) {
      d.zoningName = (zi as any).name ?? null;
      d.zoningDescription = (zi as any).description ?? null;
    }
  }

  // Everything below runs at the same time. Only comparable sales (property class) and
  // incentives (property class) wait, because they need those answers.
  const parcelReady = (async () => {
  try {
    const pinResult = await record.use('/api/pins/resolve', { address: run.address, pin: run.confirmedPin ?? null }, () => resolvePinFromAddress(run.address, d.lat ?? undefined, d.lon ?? undefined, run.confirmedPin));
    d.pin = (pinResult as any)?.pin ?? null;
    d.pinDetail = pinResult ?? null;
  } catch (err) {
    console.error('[REPORT PDF] PIN resolution failed:', (err as Error).message);
  }

  if (d.pin) {
    try {
      d.tax = await record.use('/api/property-tax', { pin: d.pin }, () => getPropertyTax(d.pin!, { address: run.address }));
    } catch (err) {
      console.error('[REPORT PDF] Property tax fetch failed:', (err as Error).message);
    }
  }
  })();

  const insight = (run as any).insightReportContent;
  if (insight?.html) {
    d.insightHtml = insight.html as string;
    d.insightGeneratedAt = (run as any).insightReportGeneratedAt ?? null;
  }

  // Stored listing snapshot (no live/paid fetch from the PDF path)
  d.listing = (run as any).listingSnapshot ?? null;

  // The remaining sections are independent — gather in parallel; each failure
  // logs and leaves the section explicitly marked unavailable.
  const soft = <T,>(p: Promise<T>, label: string): Promise<T | null> => {
    let timer: NodeJS.Timeout | undefined;
    const tooSlow = new Promise<null>((resolve) => {
      timer = setTimeout(() => { console.error(`[REPORT PDF] ${label} timed out after 25s`); resolve(null); }, 25_000);
      timer.unref?.();
    });
    return Promise.race([p, tooSlow])
      .catch((err) => { console.error(`[REPORT PDF] ${label} failed:`, (err as Error).message); return null; })
      .finally(() => clearTimeout(timer));
  };

  const at = { lat: d.lat, lon: d.lon }, atLng = { lat: d.lat, lng: d.lon };
  const firstWave = Promise.all([
    d.lat != null && d.lon != null
      ? soft(record.use('/api/transit/nearby', at, async () => { if (!isTransitInitialized()) await initTransit(); return findNearestTransit(d.lat!, d.lon!, 5); }), 'transit')
      : null,
    d.lat != null && d.lon != null ? soft(record.use('/api/schools-nearby', at, () => getNearbySchools(d.lat!, d.lon!)), 'schools') : null,
    d.communityArea ? soft(getCommunityAreaChildcareAccess(d.communityArea), 'childcare') : null,
    d.communityArea ? soft(getDemographicTrends(d.communityArea), 'demographics') : null,
    d.communityArea ? soft(getAirbnbStats(d.communityArea), 'airbnb') : null,
  ]);

  // --- Everything else (free/local/public sources only) ---
  const hasGeo = d.lat != null && d.lon != null;
  let permitsCombined: Promise<any> | null = null;
  const [permits, violations, crime, crimeRank, requests, around, hmda, sba, comps, developments, licenses, landmark, nmtc, sbif, mmrp, lodes, elections, traffic, saleTrends] = await Promise.all([
    (permitsCombined ??= soft(api('/api/permits-violations-combined', { primaryAddress: run.address }), 'permits')).then((r: any) => r?.permitsData ?? r?.permits ?? null),
    (permitsCombined ??= soft(api('/api/permits-violations-combined', { primaryAddress: run.address }), 'violations')).then((r: any) => r?.violationsData ?? r?.violations ?? null),
    hasGeo ? soft((async () => record.find<NearbyCrime>('/api/crime-stats', atLng) ?? fetchNearbyCrime(d.lat!, d.lon!, run.address))(), 'crime') : null,
    d.communityArea ? soft(record.use('/api/crime-tract-ranking', { communityArea: d.communityArea }, async () => fetchAreaCrime(d.communityArea!)), 'crime ranking') : null,
    hasGeo && d.communityArea ? soft(record.use<NearbyRequests>('/api/service-requests', { lat: d.lat, lon: d.lon, address: run.address }, () => getNearbyRequests(d.lat!, d.lon!, run.address)), '311 reports') : null,
    hasGeo && d.communityArea ? soft(record.use<GettingAround>('/api/getting-around', { lat: d.lat, lon: d.lon, address: run.address }, () => getGettingAround(run.address, d.lat!, d.lon!)), 'getting around') : null,
    (d.tractGeoid || d.communityArea)
      ? soft(api(`/api/hmda-stats?${d.tractGeoid ? `tract=${encodeURIComponent(d.tractGeoid)}&` : ''}${d.communityArea ? `communityArea=${encodeURIComponent(d.communityArea)}` : ''}`, undefined, { tract: d.tractGeoid, communityArea: d.communityArea }), 'hmda')
      : null,
    d.zipCode ? soft(record.use('/api/sba-loans', { zip: d.zipCode, rules: 4 }, () => getSBALoans(d.zipCode!)), 'sba') : null,
    hasGeo ? parcelReady.then(() => {
      const t0 = d.tax;
      return t0?.propertyClass
        ? soft(record.use('/api/comparable-sales', { ...atLng, propertyClass: t0.propertyClass, rules: 4 }, () => getComparableSales(d.lat!, d.lon!, t0.propertyClass!, { sqft: t0.buildingSquareFeet ?? null })), 'comps')
        : null;
    }) : null,
    hasGeo ? soft(record.use('/api/nearby-projects', at, () => getNearbyProjects(d.lat!, d.lon!)), 'developments') : null,
    hasGeo ? soft(record.use('/api/new-businesses', at, () => getNewBusinesses(d.lat!, d.lon!)), 'licenses') : null,
    hasGeo ? soft(api('/api/landmark-status', { ...at, address: run.address }, at), 'landmark') : null,
    hasGeo ? soft(record.use('/api/nmtc/check', at, () => checkNmtcEligibility(d.lat!, d.lon!)), 'nmtc') : null,
    d.tifName ? soft(api('/api/sbif/check', { tifName: d.tifName }), 'sbif') : null,
    hasGeo ? soft(api('/api/mmrp/check', at), 'mmrp') : null,
    d.tractGeoid ? soft(api(`/api/lodes?tractGeoid=${encodeURIComponent(d.tractGeoid)}`, undefined, { tractGeoid: d.tractGeoid }), 'lodes') : null,
    d.communityArea ? soft(api(`/api/elections/${encodeURIComponent(d.communityArea)}`, undefined), 'elections') : null,
    hasGeo ? soft(api(`/api/traffic-count?lat=${d.lat}&lon=${d.lon}`, undefined, at), 'traffic') : null,
    d.zipCode ? soft(record.use('/api/transaction-trends', { zip: d.zipCode, rules: 3 }, () => getTransactionTrends(d.zipCode!, persistentTransactionTrendsCache)), 'area sale prices') : null,
  ]);
  await parcelReady;
  const [transit, schools, childcare, demographics, airbnb] = await firstWave;
  d.transit = transit as any;
  d.schools = schools;
  d.childcare = childcare;
  d.rentalAds = await soft(rentalAdsFor(run.address, { start: false }), 'rental ad');
  if (d.lat != null && d.lon != null) d.posted = await soft(postedNear(nearbyChildcare(d.lat, d.lon, 1).locations, { start: false }), 'daycare prices');
  d.demographics = demographics;
  d.airbnb = airbnb;
  d.permits = permits; d.violations = violations; d.crime = crime; d.crimeRank = crimeRank; d.requests = requests; d.around = around;
  d.hmda = hmda; d.saleTrends = saleTrends; d.sba = sba; d.comps = comps; d.licenses = licenses; d.landmark = landmark;
  // Same request the web report makes, with the same project details, so both always agree.
  if (hasGeo) {
    const purpose = incentiveContext(run, d);
    d.incentives = (await soft(api<{ results: CheckResult[] }>('/api/incentives', {
      ...purpose, lat: d.lat, lon: d.lon, tractGeoid: d.tractGeoid, zipCode: d.zipCode, zoningCode: d.zoning,
      address: run.address,
    }, { ...at, role: purpose.role, transactionType: purpose.transactionType, projectType: purpose.projectType }), 'incentives'))?.results ?? null;
  }
  d.nmtc = nmtc; d.sbif = sbif; d.mmrp = mmrp; d.lodes = lodes; d.elections = elections; d.traffic = traffic;
  d.developments = developments;

  // Local-data reads
  try { if (d.communityArea && hasGeo) d.grocery = getGroceryAccessByCommunityArea(d.communityArea, d.lat!, d.lon!); } catch (e) { console.error('[REPORT PDF] grocery failed:', (e as Error).message); }
  try { if (d.transit) d.tod = await checkTODStatus(d.lat!, d.lon!, d.transit as any); } catch (e) { console.error('[REPORT PDF] tod failed:', (e as Error).message); }
  const profile = communityProfile(d.communityArea);
  d.vehicle = profile?.vehicles ?? null;
  d.languages = profile?.languages ?? null;
  try { d.seniors = getSeniorsData(d.communityArea); } catch (e) { console.error('[REPORT PDF] seniors failed:', (e as Error).message); }
  if (hasGeo) {
    const amen: NonNullable<GatheredData['amenities']> = {};
    const grab = (label: string, fn: () => any, listKey: 'locations' | 'stations' | 'hotels') => {
      try {
        const r = fn();
        if (!r) return;
        const list = (r[listKey] ?? r.locations ?? r.stations ?? []) as any[];
        amen[label] = { total: r.totalFound ?? list.length, within1: r.within1Mile ?? 0, names: list.slice(0, 4).map((x: any) => x.name) };
      } catch (e) { console.error(`[REPORT PDF] amenity ${label} failed:`, (e as Error).message); }
    };
    grab('Restaurants', () => findNearbyRestaurants(d.lat!, d.lon!, 1), 'locations');
    grab('Coffee shops', () => findNearbyCoffeeShops(d.lat!, d.lon!, 1), 'locations');
    grab('Bars & lounges', () => findNearbyBars(d.lat!, d.lon!, 1), 'locations');
    grab('Hotels', () => findNearbyHotels(d.lat!, d.lon!, 3), 'hotels');
    grab('Gas stations', () => findNearbyGasStations(d.lat!, d.lon!, 3), 'stations');
    grab('EV charging', () => findNearbyEvStations(d.lat!, d.lon!, 3), 'stations');
    d.amenities = Object.keys(amen).length ? amen : null;
  }

  d.collected = record.collected();
  console.log(`[REPORT PDF] run ${run.id}: ${record.reused} sections from the saved report; looked up: ${record.lookedUp.join(', ') || 'nothing'}`);
  return d;
}

/** One labeled fact cell used across sections. */
function fact(label: string, value: string, note?: string): string {
  return `<div class="cell"><div class="cl">${esc(label)}</div><div class="cv">${esc(value)}</div>${note ? `<div class="cn">${esc(note)}</div>` : ''}</div>`;
}

/** Small badge for school ratings / statuses. */
function tag(text: string, cls: string): string {
  return `<span class="tg ${cls}">${esc(text)}</span>`;
}

function schoolRows(list: CpsSchool[], rated: boolean): string {
  return list.map((s) => `
      <tr>
        <td>${place(s.name, s.name)}${s.servesAddress ? ' ' + tag('Serves this address', 'tg-bd') : ''}</td>
        <td>${esc(s.gradesOffered || '—')}</td>
        ${rated ? `<td>${esc(ratingText(s.stateRating).replace('State rating: ', ''))}</td>` : ''}
        <td>${s.distanceMiles != null ? s.distanceMiles.toFixed(2) + ' mi' : '—'}</td>
      </tr>`).join('');
}

export function buildReportPdfHtml(run: Run, d: GatheredData, ward: WardInfo, opts: { preparedFor?: string } = {}): string {
  const address = titleCaseAddress(run.address);
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });
  const collected = d.collected ? Array.from(new Set([day(d.collected.from), day(d.collected.to)])).join(' to ') : null;
  const mapboxKey = process.env.MAPBOX_PUBLIC_KEY;
  const mapUrl = mapboxKey && d.lat != null && d.lon != null
    ? `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/pin-l+2b3a9e(${d.lon},${d.lat})/${d.lon},${d.lat},14.6,0/660x330@2x?access_token=${mapboxKey}&attribution=false&logo=false`
    : null;

  // --- Cover ---
  const cover = `
  <section class="cover">
    <div class="cov-brand"><span class="cov-mark">KnowYourProp</span><span class="cov-tag">Chicago Property Intelligence</span></div>
    <div class="cov-hero">
      <div class="cov-kicker">PROPERTY REPORT</div>
      <h1 class="cov-addr">${esc(address)}</h1>
      <div class="cov-sub">${esc([d.communityArea, ward.ward ? `Ward ${ward.ward}` : null, d.zipCode ? `Chicago, IL ${d.zipCode}` : 'Chicago, IL'].filter(Boolean).join(' • '))}</div>
    </div>
    ${mapUrl ? `<img class="cov-map" src="${mapUrl}" alt="Location map">` : ''}
    <div class="cov-meta">
      <div><div class="cl">REPORT DATE</div><div class="cv sm">${esc(today)}</div></div>
      ${collected ? `<div><div class="cl">DATA COLLECTED</div><div class="cv sm">${esc(collected)}</div></div>` : ''}
      ${d.pin ? `<div><div class="cl">PARCEL (PIN)</div><div class="cv sm">${esc(fmtPin(d.pin))}</div></div>` : ''}
      ${opts.preparedFor ? `<div><div class="cl">PREPARED FOR</div><div class="cv sm">${esc(opts.preparedFor)}</div></div>` : ''}
    </div>
    <div class="cov-foot">Compiled from Chicago &amp; Cook County public records • knowyourprop.com</div>
  </section>`;

  // Sections are assembled as {title, html} so the TOC and numbering stay in sync.
  const sections: Array<{ title: string; html: (no: string) => string }> = [];

  // --- Executive summary: the one-page insight report, embedded at scale ---
  sections.push({
    title: 'Executive Summary — Our Take',
    html: (no) => d.insightHtml
      ? `
  <section class="page-break exec">
    <iframe class="insight-frame" sandbox="allow-same-origin" srcdoc="${esc(d.insightHtml)}" scrolling="no"></iframe>
  </section>`
      : `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Executive Summary</h2>
    <p class="unavail">No insight report has been generated for this property yet. Generate one from the web report to include it here.</p>
  </section>`,
  });

  // --- Property snapshot ---
  const t = d.tax;
  sections.push({ title: 'Property Snapshot', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Property Snapshot</h2>
    <div class="grid3">
      ${fact('Parcel (PIN)', d.pin ? fmtPin(d.pin) : d.pinDetail?.noParcel ? 'No parcel found at this address' : 'Unavailable')}
      ${fact('Owner of record', 'Unavailable', 'Tax mailing information is not ownership evidence')}
      ${fact('Property class', t?.propertyClass ?? '—')}
      ${fact('Building sq ft', fmtNum(t?.buildingSquareFeet))}
      ${fact('Land sq ft', fmtNum(t?.landSquareFeet))}
      ${fact('Year built', t?.yearBuilt != null ? String(t.yearBuilt) : '—')}
      ${fact('Building type', t?.buildingType ?? '—')}
      ${fact('Stories', t?.stories != null ? String(t.stories) : '—')}
      ${fact('Use', t?.buildingUse ?? '—')}
    </div>
    <h3 class="sub-h">Property Taxes</h3>
    <div class="grid3">
      ${fact('Most recent bill', fmtMoney(t?.totalAnnualTaxAmount ?? lastFullBill(t)?.billed), latestFullBillYear(t?.taxYears) ? `Tax year ${latestFullBillYear(t?.taxYears)}` : t?.totalAnnualTaxAmount == null && lastFullBill(t) ? `Tax year ${lastFullBill(t)!.year}, Assessor's bill record` : undefined)}
      ${fact('Payment status', t?.paymentStatus === 'due' ? 'Balance due' : t?.paymentStatus ? t.paymentStatus.charAt(0).toUpperCase() + t.paymentStatus.slice(1) : '—')}
      ${fact('Assessor record', t?.assessorUrl ? 'cookcountyassessor.com' : '—')}
    </div>
    <h3 class="sub-h">Tax bill mailing information · Cook County Treasurer</h3>
    <div class="grid3">
      ${fact('County-listed recipient', t?.taxMailing?.recipientName || 'Not returned by Cook County Treasurer')}
      ${fact('Tax mailing address', t?.taxMailing?.addressLines?.join(', ') || 'Not returned by Cook County Treasurer')}
      ${fact('Mailing record checked', t?.taxMailing?.checkedAt ? new Date(t.taxMailing.checkedAt).toLocaleDateString('en-US') : 'Not available')}
    </div>
    <p class="body-p">This is where the county sends the tax bill. It is not proof of legal ownership or occupancy and may differ from the property address.</p>
    ${taxBillRows(t).length ? `
    <table class="dt">
      <thead><tr><th>Tax year</th><th>Billed</th><th>Amount due</th></tr></thead>
      <tbody>
        ${taxBillRows(t).map(y => `<tr><td>${esc(y.year)}</td><td>${fmtMoneyish(y.billed)}</td><td>${y.fromAssessor ? 'Not confirmed' : fmtMoneyish(y.amountDue)}</td></tr>`).join('')}
      </tbody>
    </table>
    <p class="fn">${taxBillRows(t).some(y => y.fromAssessor) ? "Amounts marked Not confirmed are full-year totals from the Cook County Assessor's tax database; the Treasurer has not confirmed payment. " : ''}Chicago is reassessed every three years. Next reassessment: ${nextChicagoReassessment(t)}.</p>` : ''}
    ${isHistoricStatus(d.landmark) ? `<h3 class="sub-h">Historic Status</h3><p class="body-p">${esc(historicTakeaway(d.landmark))}${
      demolitionDelay(d.landmark) ? ' The City can hold a demolition permit for up to 90 days.' : ''}</p>
    <p class="fn">City of Chicago landmark map, National Register list and Historic Resources Survey. A survey rating is not a landmark designation.</p>` : ''}
    ${d.pinDetail?.saleHistory?.length ? `
    <h3 class="sub-h">Sale History</h3>
    <table class="dt">
      <thead><tr><th>Date</th><th>Price</th><th>Buyer</th><th>Seller</th><th>Deed</th></tr></thead>
      <tbody>${d.pinDetail.saleHistory.slice(0, 6).map((s: any) => `<tr><td>${esc(s.saleDate?.slice(0, 10) ?? '—')}</td><td>${s.salePrice ? fmtMoney(s.salePrice) : '—'}</td><td>${esc(s.buyerName || '—')}</td><td>${esc(s.sellerName || '—')}</td><td>${esc(s.deedType || '—')}</td></tr>`).join('')}</tbody>
    </table>` : ''}
    ${d.pinDetail?.assessedValues?.length ? `
    <h3 class="sub-h">Assessed Values</h3>
    <table class="dt">
      <thead><tr><th>Year</th><th>Class</th><th>Land</th><th>Building</th><th>Total (certified)</th></tr></thead>
      <tbody>${d.pinDetail.assessedValues.slice(0, 5).map((a: any) => `<tr><td>${esc(a.year)}</td><td>${esc(a.propertyClass || '—')}</td><td>${fmtMoney(a.certifiedLand || a.mailedLand)}</td><td>${fmtMoney(a.certifiedBuilding || a.mailedBuilding)}</td><td>${fmtMoney(a.certifiedTotal || a.mailedTotal)}</td></tr>`).join('')}</tbody>
    </table>` : ''}
    ${d.pinDetail?.appealHistory?.length ? `
    <h3 class="sub-h">Appeals to the Board of Review · since 2010</h3>
    <table class="dt">
      <thead><tr><th>Tax year</th><th>Type</th><th>Assessor total</th><th>Board total</th><th>Result</th><th>Attorney</th></tr></thead>
      <tbody>${d.pinDetail.appealHistory.map((a: any) => `<tr><td>${esc(a.taxYear)}</td><td>${esc(a.appealType || '—')}</td><td>${fmtMoney(a.assessorTotalValue)}</td><td>${fmtMoney(a.borTotalValue)}</td><td>${esc(a.result || '—')}</td><td>${esc([[a.attorneyFirstName, a.attorneyLastName].filter(Boolean).join(' '), a.attorneyFirmName].filter(Boolean).join(', ') || '—')}</td></tr>`).join('')}</tbody>
    </table>` : ''}
    ${d.pinDetail?.assessorAppeals?.length ? `
    <h3 class="sub-h">Appeals to the Assessor · since ${ASSESSOR_APPEALS_SINCE}</h3>
    <table class="dt">
      <thead><tr><th>Tax year</th><th>Type</th><th>As mailed</th><th>After appeal</th><th>Result</th><th>Filed by</th></tr></thead>
      <tbody>${d.pinDetail.assessorAppeals.map((a: AssessorAppeal) => { const outcome = assessorOutcome(a); return `<tr><td>${a.taxYear}</td><td>${esc(a.appealType || '—')}</td><td>${fmtMoney(a.mailedTotal)}</td><td>${outcome.kind === 'open' ? '—' : fmtMoney(a.certifiedTotal)}</td><td>${esc(outcome.label)}</td><td>${esc(a.filedBy || '—')}</td></tr>`; }).join('')}</tbody>
    </table>` : ''}
    ${d.pinDetail?.exemptionHistory?.some((row: any) => EXEMPTION_TYPES.some(([key]) => exemptionReceived(row, key))) ? `
    <h3 class="sub-h">Exemption History · Cook County Assessor</h3>
    <table class="dt">
      <thead><tr><th>Tax year</th>${EXEMPTION_TYPES.filter(([key]) => d.pinDetail.exemptionHistory.some((row: any) => exemptionReceived(row, key))).map(([, label]) => `<th>${esc(label)}</th>`).join('')}</tr></thead>
      <tbody>${[...d.pinDetail.exemptionHistory].sort((a, b) => Number(b.year) - Number(a.year)).map((row: any) => `<tr><td>${esc(row.year)}</td>${EXEMPTION_TYPES.filter(([key]) => d.pinDetail.exemptionHistory.some((history: any) => exemptionReceived(history, key))).map(([key]) => `<td>${esc(formatExemptionValue(row, key))}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
    <p class="body-p">Received is the Assessor's reported receipt status. An unpublished amount is not zero and is not deducted again from a tax bill. Not reported does not mean denied.</p>` : ''}
    ${ownerExemptionsApply(t?.propertyClass) ? `
    <h3 class="sub-h">Who Can Get an Exemption</h3>
    <table class="dt"><tbody>${exemptionRules(new Date().getFullYear()).map(({ name, rule }) => `<tr><td>${esc(name)}</td><td>${esc(rule)}</td></tr>`).join('')}</tbody></table>
    <p class="body-p">Rules: Cook County Assessor, <a href="${EXEMPTIONS_URL}">all exemptions</a> and <a href="${SENIOR_FREEZE_URL}">the senior freeze</a>. Apply for one, or for one missing from a past year: <a href="${EXEMPTION_FILING_URL}">the County's online forms</a>, free.</p>` : ''}
  </section>` });

  // --- Nearby construction: the same count as the section on the site, each project once ---
  const NC = d.developments?.sources.permits !== 'failed' && d.developments ? d.developments : null;
  sections.push({ title: 'New Construction', html: (no) => {
    const near = NC && projectCounts(NC.projects), going = NC?.projects.filter((p) => isUnderWay(p) && p.work !== 'demolition').sort((x, y) => (y.units ?? 0) - (x.units ?? 0) || x.distanceMi - y.distanceMi) ?? [];
    return `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> New Construction</h2>
    ${near ? `
      <div class="grid3">
        ${fact('Units under way', fmtNum(near.homesUnderWay), `${near.residentialUnderWay} residential projects within one mile`)}
        ${fact('Commercial projects under way', fmtNum(near.commercialUnderWay), 'With an active permit')}
        ${fact('Projects with an active permit', fmtNum(near.underWay), 'Each project counted once')}
      </div>
      ${going.length ? `<table class="dt"><thead><tr><th>Address</th><th>Status</th><th>Date</th><th>Distance</th><th>Homes</th></tr></thead><tbody>${going.slice(0, 10).map((p) => `<tr><td>${place(p.address, p.address)}</td><td>${esc(p.status)}</td><td>${esc(p.date?.slice(0, 10) || '—')}</td><td>${p.distanceMi.toFixed(2)} mi</td><td>${p.unitsAmbiguous || p.units == null ? '—' : p.units}</td></tr>`).join('')}</tbody></table>${going.length > 10 ? `<p class="fn">The 10 largest of ${going.length}.</p>` : ''}` : '<p class="unavail">No project with an active permit was found within one mile.</p>'}
      <p class="fn">Source: Chicago Building Permits. Status is the City’s own. Major renovations are jobs with a reported cost of $1 million or more.</p>
    ` : '<p class="unavail">Building permits could not be checked.</p>'}
  </section>`; } });

  // --- Permits, violations & area development ---
  const P = d.permits, V = d.violations;
  const proposed = (d.developments?.projects ?? []).filter(isProposed).sort((x, y) => x.distanceMi - y.distanceMi);
  const proposedKnown = !!d.developments && (['council', 'plan', 'board'] as const).every((k) => d.developments!.sources[k] === 'ok');
  sections.push({ title: 'Permits, Violations & Development Activity', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Permits, Violations &amp; Development Activity</h2>
    ${P && !P.apiError ? `
    <div class="grid3">
      ${fact('Building permits, last 5 years', fmtNum(P.totalPermits), P.mostRecent ? `Most recent: ${P.mostRecent.date?.slice(0, 10)} (${P.mostRecent.type})` : undefined)}
      ${fact('Estimated cost, last 5 years', fmtMoney(P.totalEstimatedCost))}
      ${fact('Expired, suspended or revoked', fmtNum(P.expiredOrIncomplete))}
    </div>
    <p class="body-p">By type: ${esc(`new construction ${P.byType?.newConstruction ?? 0} • renovation ${P.byType?.renovation ?? 0} • repair ${P.byType?.repair ?? 0} • demolition ${P.byType?.demolition ?? 0} • other ${P.byType?.other ?? 0}`)}</p>
    ${(() => {
      const rows = [...(P.permits ?? []), ...(P.olderPermits ?? [])].slice(0, 10);
      return rows.length ? `
    ${P.olderPermitsSummary ? `<p class="fn">Plus ${P.olderPermitsSummary.count} older permits (${P.olderPermitsSummary.earliestYear}–${P.olderPermitsSummary.latestYear}, ${fmtMoney(P.olderPermitsSummary.totalEstimatedCost)} estimated) included below.</p>` : ''}
    <table class="dt">
      <thead><tr><th>Date</th><th>Type</th><th>Status</th><th>Cost</th><th>Scope</th></tr></thead>
      <tbody>${rows.map((p: any) => `<tr><td>${esc((p.issueDate ?? p.date ?? '').slice(0, 10) || '—')}</td><td>${esc(String(p.permitType ?? p.type ?? '—').replace(/^PERMIT[ –-]+/i, ''))}</td><td>${esc(p.status || 'Not published')}</td><td>${p.estimatedCost != null ? fmtMoney(p.estimatedCost) : '—'}</td><td class="wrap">${esc(String(p.workDescription ?? p.description ?? '—').slice(0, 110))}</td></tr>`).join('')}</tbody>
    </table>` : '';
    })()}` : '<p class="unavail">Permit history unavailable.</p>'}
    <h3 class="sub-h">Building Violations</h3>
    ${V && !V.apiError ? `
    <div class="grid3">
      ${fact('Listed open by the City', fmtNum(V.openViolations))}
      ${fact('Last 5 years', fmtNum(V.totalViolationsLast5Years))}
      ${fact('Complied', fmtNum(V.statusBreakdown?.complied))}
    </div>` : '<p class="unavail">Violation history unavailable.</p>'}
    <h3 class="sub-h">Proposed Nearby — Within 1 Mile</h3>
    ${proposed.length ? `
    <table class="dt">
      <thead><tr><th>Address</th><th>Distance</th><th>Homes</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>${proposed.slice(0, 8).map((p) => `<tr><td class="wrap">${place(p.address, p.address)}</td><td>${p.distanceMi.toFixed(1)} mi</td><td>${p.units ?? '—'}</td><td>${esc(p.status)}</td><td>${esc(p.date?.slice(0, 10) ?? '—')}</td></tr>`).join('')}</tbody>
    </table>${proposed.length > 8 ? `<p class="unavail">The nearest 8 of ${proposed.length}.</p>` : ''}` : proposedKnown ? '<p class="unavail">None found in City zoning records.</p>' : '<p class="unavail">City zoning records could not be fully checked.</p>'}
  </section>` });

  // --- Zoning & ward ---
  sections.push({ title: 'Zoning & Ward', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Zoning &amp; Ward</h2>
    <div class="z-hero">
      <div class="z-code">${esc(d.zoning ?? '—')}</div>
      <div class="z-name">
        <div class="z-title">${esc(d.zoningName ?? 'Zoning unavailable')}</div>
        ${d.zoningDescription ? `<div class="z-desc">${esc(d.zoningDescription)}</div>` : ''}
      </div>
    </div>
    <div class="grid3">
      ${fact('Ward', ward.ward ? `Ward ${ward.ward}` : '—')}
      ${fact('Alderman', ward.alderman ?? '—', ward.aldermanPhone ?? undefined)}
      ${fact('Community area', d.communityArea ?? '—')}
      ${fact('TIF district', d.tifName ?? "Couldn't check", 'City of Chicago TIF map')}
      ${fact('Opportunity Zone', d.opportunityZone == null ? "Couldn't check" : d.opportunityZone ? 'Yes' : 'No', 'HUD Opportunity Zone maps')}
      ${fact('Census tract', d.tractGeoid ?? '—')}
    </div>
    <div class="grid3">
      ${d.tod ? fact('Transit-Oriented Development', d.tod.inTOD ? 'Qualifies' : 'Does not qualify', d.tod.inTOD ? `${d.tod.todType}${d.tod.nearestStation ? ` — ${d.tod.nearestStation}` : ''}${d.tod.distance != null ? ` (${d.tod.distance.toFixed(2)} mi)` : ''}` : d.tod.closestRailStation ? `Nearest rail: ${d.tod.closestRailStation.name} (${d.tod.closestRailStation.distance.toFixed(2)} mi)` : undefined) : fact('Transit-Oriented Development', 'Unavailable')}
      ${d.mmrp && typeof d.mmrp.inMmrpZone === 'boolean' ? fact('MMRP zone', d.mmrp.inMmrpZone ? `In zone${d.mmrp.zoneName ? ` — ${d.mmrp.zoneName}` : ''}` : 'Not in zone') : ''}
      ${d.nmtc ? fact('NMTC eligibility', d.nmtc.eligible ? 'Eligible tract' : 'Not eligible', d.nmtc.severeDistress ? 'Severe distress criteria met' : undefined) : ''}
    </div>
  </section>` });

  // --- Active listing (stored snapshot only — never a live paid fetch) ---
  const L = listingAsShown(d.listing, d.pinDetail?.saleHistory);
  if (L) {
    const checkRows = L.status === 'not_found' ? [] : buildListingChecks([...(L.claims ?? []), ...houseClaims(L)], {
      card: d.pinDetail?.characteristicsData,
      livingArea: Number(d.tax?.buildingSquareFeet) || null,
      taxBills: taxBillRows(d.tax).filter((bill) => bill.complete),
      lotSizeSf: d.tax?.landSquareFeet ?? null,
      assessorApartments: countyUnits(d.tax, d.pinDetail)?.dwellings ?? null,
      yearBuilt: d.tax?.yearBuilt ?? null,
      permitYears: d.permits?.permits?.map((p: any) => new Date(p.issueDate).getFullYear()).filter(Number.isFinite),
    });
    const market = marketStatus(L, d.pinDetail?.saleHistory);
    const onMarket = isOnMarket(market);
    sections.push({ title: 'Listing Status', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Listing Status</h2>
    <div class="grid3">
      ${fact('Status', market?.label ?? '—', [market?.detail, headerListing(L, d.pinDetail?.saleHistory).why, L.checkedAt ? `Checked ${new Date(L.checkedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : null].filter(Boolean).join(' · ') || undefined)}
      ${fact(onMarket ? 'List price' : 'Last asking price', L.listPrice != null ? fmtMoney(L.listPrice) : '—', onMarket && L.daysOnMarket != null ? `${L.daysOnMarket} days on market` : !onMarket && L.daysToSale != null ? `${L.daysToSale} days from listing to sale (RentCast)` : undefined)}
      ${fact('Source', L.sourceName ?? '—', L.listedDate ? `Listed ${L.listedDate}` : undefined)}
      ${L.soldPrice != null && (L.status === 'off_market' || L.status === 'pending') ? fact('Sold price', fmtMoney(L.soldPrice), L.soldDate ?? undefined) : ''}
      ${L.unitCount != null ? fact('Units', String(L.unitCount)) : ''}
      ${L.grossAnnualIncome != null ? fact('Gross annual income', fmtMoney(L.grossAnnualIncome)) : ''}
      ${L.statedNoi != null ? fact('Stated NOI', fmtMoney(L.statedNoi)) : ''}
    </div>
    ${L.remarksSummary ? `<h3 class="sub-h">Listing Summary</h3><p class="body-p">${esc(L.remarksSummary)}</p>` : ''}
    ${checkRows.length ? `<h3 class="sub-h">Claims Checked Against the Record</h3><table class="dt"><thead><tr><th>Claim</th><th>Record</th><th>Result</th></tr></thead><tbody>${checkRows.map((check) => `<tr><td>${esc(check.claimLabel)}</td><td>${esc(check.recordLabel)}${check.note ? `<br><small>${esc(check.note)}</small>` : ''}</td><td>${esc(check.result)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${L.keyFacts?.length ? `<h3 class="sub-h">Key Facts</h3><ul class="bl">${L.keyFacts.slice(0, 10).map((f: string) => `<li>${esc(f)}</li>`).join('')}</ul>${L.keyFacts.length > 10 ? `<p class="fn">+${L.keyFacts.length - 10} more listing highlights in the web report.</p>` : ''}` : ''}
    ${L.status !== 'not_found' && L.disclosures?.length ? `<h3 class="sub-h">Seller Disclosures</h3><ul class="bl">${L.disclosures.map((text: string) => `<li>${esc(text)}</li>`).join('')}</ul>` : ''}
    ${L.rentRoll?.length ? `
    <h3 class="sub-h">Rents in the Listing</h3>
    <table class="dt">
      <thead><tr><th>Unit</th><th>Beds</th><th>Baths</th><th>Monthly rent</th><th>Basis</th><th>Lease ends</th></tr></thead>
      <tbody>${L.rentRoll.map((u: any) => `<tr><td>${esc(u.unit ?? '—')}</td><td>${esc(u.beds ?? '—')}</td><td>${esc(u.baths ?? '—')}</td><td>${esc(rentShown(u))}</td><td>${esc(rentBasisLabel(u))}</td><td>${esc(u.leaseEnds ?? '—')}</td></tr>`).join('')}</tbody>
    </table>` : ''}
    <p class="fn"><b>Seller-side listing claims, not verified property facts.</b> Record checks compare only claims the listing made and do not replace inspection, title review, lease diligence, or a current tax bill. Snapshot checked ${esc(L.checkedAt ? new Date(L.checkedAt).toLocaleDateString('en-US') : '—')} • ${L.sourceUrl ? esc(L.sourceUrl) : 'source link on the web report'}</p>
  </section>` });
  }

  // --- Market & valuation ---
  const C = d.comps, A = d.airbnb;
  sections.push({ title: 'Market & Valuation', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Market &amp; Valuation</h2>
    ${C?.marketAnalysis ? `
    <div class="grid3">
      ${fact('Sale price range', C.marketAnalysis.priceRange ? `${fmtMoney(C.marketAnalysis.priceRange.low)} to ${fmtMoney(C.marketAnalysis.priceRange.high)}` : '—', `${C.marketAnalysis.priceRange?.middleHalf ? 'Middle half of' : 'From'} ${C.marketAnalysis.basedOnComps} nearby recorded sales. Condition not known.`)}
      ${fact('Median sale price', fmtMoney(C.marketAnalysis.medianSalePrice))}
      ${fact('Median $/sq ft', C.marketAnalysis.medianPricePerSqft ? '$' + Math.round(C.marketAnalysis.medianPricePerSqft) : '—')}
    </div>
    ${C.comparables?.length ? `
    <h3 class="sub-h">Nearby Recorded Sales (${esc(String(C.searchParams.radiusMiles))} mi, last ${esc(String(C.searchParams.monthsBack))} months)</h3>
    <table class="dt">
      <thead><tr><th>Address</th><th>Sold</th><th>Price</th><th>Sq ft</th><th>$/sq ft</th><th>Dist</th></tr></thead>
      <tbody>${C.comparables.slice(0, 10).map((c) => `<tr><td>${place(c.address, c.address)}${c.kind ? `<br><i>${esc(c.kind)}, not counted</i>` : ''}</td><td>${esc(c.saleDate?.slice(0, 10) ?? '—')}</td><td>${fmtMoney(c.salePrice)}</td><td>${fmtNum(c.sqft)}</td><td>${c.pricePerSqft ? '$' + Math.round(c.pricePerSqft) : '—'}</td><td>${c.distanceMiles.toFixed(2)} mi</td></tr>`).join('')}</tbody>
    </table>` : ''}` : '<p class="unavail">Comparable sales unavailable (requires property class from tax records).</p>'}
    <h3 class="sub-h">Short-Term Rental Market${A ? ` — ${esc(A.neighbourhood)}` : ''}</h3>
    ${A ? `
    <div class="grid3">
      ${fact('Active listings', fmtNum(A.totalListings), `${fmtNum(A.hostCount)} hosts`)}
      ${A.entireHome ? fact('Entire home median rate', A.entireHome.medianListedPrice != null ? fmtMoney(A.entireHome.medianListedPrice) + '/night' : '—', A.entireHome.count != null ? `${A.entireHome.count} listings` : undefined) : ''}
      ${A.privateRoom ? fact('Private room median rate', A.privateRoom.medianListedPrice != null ? fmtMoney(A.privateRoom.medianListedPrice) + '/night' : '—', `${A.privateRoom.count} listings`) : ''}
      ${fact('Most guest reviews', A.peakMonths?.length ? A.peakMonths.join(', ') : '—')}
    </div>
    <p class="fn">Airbnb data as of ${esc(A.dataDate ?? '—')} (Inside Airbnb).</p>` : '<p class="unavail">Short-term rental data unavailable for this community area.</p>'}
    <table class="dt"><thead><tr><th>Building</th><th>Who can list it for stays under 30 nights, citywide</th></tr></thead><tbody>${SHORT_STAY_LIMITS.map((row) => `<tr><td>${esc(row.building)}</td><td class="wrap">${esc(row.limit)}</td></tr>`).join('')}</tbody></table>
    <table class="dt"><thead><tr><th>What to list</th><th>Allowed with 1 to 4 homes?</th></tr></thead><tbody>${SHORT_STAY_OPTIONS.map((row) => `<tr><td>${esc(row.name)}</td><td class="wrap">${esc(row.answer)}</td></tr>`).join('')}</tbody></table>
    <table class="dt"><thead><tr><th>Exception</th><th>When it applies, 1 to 4 homes</th></tr></thead><tbody>${SHORT_STAY_EXCEPTIONS.map((row) => `<tr><td>${esc(row.name)}</td><td class="wrap">${esc(row.when)}</td></tr>`).join('')}</tbody></table>
    <p class="fn">Source: City of Chicago <a href="${SHORT_STAY_RULES_URL}">rules</a> and <a href="${SHORT_STAY_ADJUSTMENT_URL}">application</a>, Municipal Code 4-14-010 to 4-14-100.</p>
  </section>` });

  // --- Financing & lending ---
  const Hy = Object.keys(d.hmda ?? {}).filter((y) => /^\d{4}$/.test(y) && (d.hmda[y]?.community || d.hmda[y]?.tract)).sort().pop() ?? '';
  const H = d.hmda?.[Hy]?.community ?? null;
  const Ht = d.hmda?.[Hy]?.tract ?? null;
  const S = d.sba;
  const priceRows = salePriceTable(d.saleTrends?.years ?? []);
  const sizeYears = d.saleTrends?.houseSizes?.years ?? [];
  const sizeRows = houseSizeTable(d.saleTrends?.houseSizes, classifyClass(d.tax?.propertyClass ?? '') === 'singleFamily' ? d.tax?.buildingSquareFeet : null);
  sections.push({ title: 'Financing & Lending', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Financing &amp; Lending</h2>
    <h3 class="sub-h">Local Mortgage Market (HMDA ${esc(Hy)})${d.communityArea ? ` — ${esc(d.communityArea)}` : ''}</h3>
    ${H ? `
    <div class="grid3">
      ${fact('Applications', fmtNum(H.total))}
      ${fact('Originated', (() => { const o = (H.byAction ?? []).find((a: any) => a.label === 'Originated'); return o ? `${fmtNum(o.count)} (${o.pct}%)` : '—'; })())}
      ${fact('Denied', (() => { const o = (H.byAction ?? []).find((a: any) => a.label === 'Denied'); return o ? `${fmtNum(o.count)} (${o.pct}%)` : '—'; })())}
    </div>
    ${H.byProductType?.length ? `<p class="body-p">Product mix: ${esc(H.byProductType.slice(0, 4).map((p: any) => `${p.label} ${p.pct}%`).join(' • '))}</p>` : ''}
    ${Ht ? `<p class="fn">Census tract level: ${fmtNum(Ht.total)} applications.</p>` : ''}` : '<p class="unavail">Mortgage lending data unavailable for this location.</p>'}
    <h3 class="sub-h">Area Transaction Trends${d.zipCode ? ` — ZIP ${esc(d.zipCode)}` : ''}</h3>
    ${priceRows.length ? `
    <table class="dt"><thead><tr><th>Median sale price</th>${SALE_TYPES.map((t) => `<th>${esc(t.label)}</th>`).join('')}</tr></thead><tbody>${priceRows.map((r) => `<tr><td>${r.change ? `<b>${esc(r.label)}</b>` : esc(r.label)}</td>${r.cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${sizeRows.length ? `<table class="dt"><thead><tr><th>Houses by size</th>${sizeYears.map((y) => `<th>${y}</th>`).join('')}<th>Since ${sizeYears[1]}</th><th>Since ${sizeYears[0]}</th></tr></thead><tbody>${sizeRows.map((r) => `<tr><td>${r.mine ? `<b>${esc(r.label)}</b>, this house's size` : esc(r.label)}</td>${r.cells.map((c) => `<td>${esc(c.price)} (${c.sales})</td>`).join('')}${r.changes.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="fn">Median price, with the number of sales beside it. Sizes are today's, so a house enlarged since it sold counts at its new size.</p>` : ''}
    <table class="dt"><thead><tr><th>Sales</th>${SALE_TYPES.map((t) => `<th>${esc(t.label)}</th>`).join('')}</tr></thead><tbody>${[...d.saleTrends!.years].reverse().map((y) => `<tr><td>${y.year}</td>${SALE_TYPES.map((t) => `<td>${fmtNum(y[t.key])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="fn">Describes the ZIP, not this address. Different buildings sell each year, so a median can move without any one home changing in value. A median needs five sales, and a change needs 20 in both years. Source: Cook County Assessor parcel sales.</p>` : '<p class="unavail">Area sale prices could not be checked.</p>'}
    <h3 class="sub-h">SBA Commercial Lending${d.zipCode ? ` — ZIP ${esc(d.zipCode)}` : ''}</h3>
    ${S?.summary ? `
    <div class="grid3">
      ${fact('SBA loans', fmtNum(S.summary.totalLoans), 'approved since fiscal 2020')}
      ${fact('Total approved', fmtMoney(S.summary.totalAmount))}
      ${fact('7(a) / 504 split', `${fmtNum(S.summary.total7aLoans)} / ${fmtNum(S.summary.total504Loans)}`)}
    </div>
    ${(S.loans7a ?? []).concat(S.loans504 ?? []).length ? `
    <table class="dt">
      <thead><tr><th>Borrower</th><th>Amount</th><th>Approved</th><th>Lender</th><th>Industry</th></tr></thead>
      <tbody>${[...(S.loans7a ?? []), ...(S.loans504 ?? [])].sort((a: any, b: any) => (b.approvalDate || '').localeCompare(a.approvalDate || '')).slice(0, 8).map((l: any) => `<tr><td>${esc(l.borrowerName)}</td><td>${fmtMoney(l.amount)}</td><td>${esc(l.approvalDate?.slice(0, 10) ?? '—')}</td><td class="wrap">${esc(String(l.lender).slice(0, 40))}</td><td class="wrap">${esc(String(l.naicsDescription).slice(0, 45))}</td></tr>`).join('')}</tbody>
    </table>` : ''}` : '<p class="unavail">SBA lending data unavailable for this ZIP.</p>'}
  </section>` });

  // --- Crime & safety ---
  const cr = d.crime, cRank = d.crimeRank;
  const crimeDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  sections.push({ title: 'Safety & Crime', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Safety &amp; Crime</h2>
    ${cr ? `
    <div class="grid3">
      ${cr.block ? fact('Reports on this block', fmtNum(cr.block.total), cr.block.name) : ''}
      ${fact('Reports within ¼ mile', fmtNum(cr.quarterMile.total), `${crimeDay(cr.from)} to ${crimeDay(cr.to)}`)}
      ${fact('Of those, violent', fmtNum(cr.quarterMile.violent), `${fmtNum(cr.quarterMile.property)} property • ${fmtNum(cr.quarterMile.other)} other`)}
    </div>
    ${cr.quarterMile.types.length ? `<p class="body-p">Within ¼ mile, by type: ${esc(cr.quarterMile.types.map((t) => `${t.type.toLowerCase()} ${t.count}`).join(' • '))}</p>` : ''}` : '<p class="unavail">Crime reports around this address could not be checked.</p>'}
    ${cRank ? `
    <div class="grid3">
      ${([['Violent crime rate', cRank.violent], ['Property crime rate', cRank.property]] as const).map(([label, r]) => fact(label, `${r.per1000} per 1,000 residents`, `${cRank.communityArea} • Chicago ${r.cityPer1000} • ${comparedWithAreas(r)}`)).join('')}
    </div>
    <p class="body-p">All reports in ${esc(cRank.communityArea)}, 12 months ending ${crimeDay(cRank.to)}, and the same months in earlier years: ${cRank.years.map((y) => `${y.to.slice(0, 4)}: ${fmtNum(y.count)}`).join(' • ')}</p>` : '<p class="unavail">Community area crime figures could not be checked.</p>'}
    ${cr?.cta?.stations.length ? `<p class="body-p"><b>At the nearest CTA stations:</b> ${cr.cta.stations.map((s) => `${esc(s.name)} (${s.miles} mi), ${fmtNum(s.total)} report${s.total === 1 ? '' : 's'}, ${fmtNum(s.violent)} violent${s.perMillion != null ? `, ${s.perMillion} per million riders${comparedWithStations(s) ? ` (${comparedWithStations(s)})` : ''}` : ''}`).join(' • ')}${cr.cta.city ? ` • All ${cr.cta.city.stations} stations: ${cr.cta.city.perMillion} per million riders` : ''}. These are already part of the counts above.</p>` : ''}
    ${cr?.cta?.bus ? `<p class="body-p"><b>Buses and bus stops within ¼ mile:</b> ${([['at bus stops', cr.cta.bus.atStops], ['on buses', cr.cta.bus.onBuses]] as const).map(([place, c]) => `${fmtNum(c.total)} report${c.total === 1 ? '' : 's'} ${place}, ${fmtNum(c.violent)} violent`).join('; ')}. ${cr.cta.bus.blocks.length ? `Recorded on: ${cr.cta.bus.blocks.map((b) => esc(b.block)).join('; ')}. ` : ''}${comparedWithBusStops(cr.cta.bus) ? `${comparedWithBusStops(cr.cta.bus)}. ` : ''}These are counts, not rates per rider.</p>` : ''}
    <p class="body-p">Violent and property follow the FBI code the City gives each report. Simple assault and battery are counted as other. Source: City of Chicago crime reports.</p>
  </section>` });

  // --- Neighborhood amenities ---
  const G = d.grocery;
  sections.push({ title: 'Neighborhood Amenities', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Neighborhood Amenities</h2>
    <h3 class="sub-h">Grocery Access${d.communityArea ? ` — ${esc(d.communityArea)}` : ''}</h3>
    ${G ? `
    <p class="body-p">${fmtNum(G.storeCount)} grocery stores serve this community area.${G.stores?.length ? ` Nearest: ${esc(G.stores.slice(0, 3).map((s: any) => `${s.name}${s.distance != null ? ` (${s.distance.toFixed(2)} mi)` : ''}`).join(' • '))}` : ''}</p>` : '<p class="unavail">Grocery access data unavailable.</p>'}
    <h3 class="sub-h">Nearby Businesses &amp; Services</h3>
    ${d.amenities ? `
    <table class="dt">
      <thead><tr><th>Category</th><th>Within radius</th><th>Within 1 mi</th><th>Closest examples</th></tr></thead>
      <tbody>${Object.entries(d.amenities).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${fmtNum(v.total)}</td><td>${fmtNum(v.within1)}</td><td class="wrap">${esc(v.names.join(', '))}</td></tr>`).join('')}</tbody>
    </table>
    <p class="fn">Restaurants, coffee, and bars counted within 1 mile; hotels, gas, and EV charging within 3 miles. Local licensed-business datasets.</p>` : '<p class="unavail">Nearby business data unavailable.</p>'}
    ${d.licenses?.businesses?.length ? (() => { const c = openingCounts(d.licenses.businesses); return `<p class="body-p">New businesses within 1 mile in the past 12 months, by first City license at the address: ${fmtNum(c.newLocation)} in new locations, ${fmtNum(c.replaced)} that replaced another business, and ${fmtNum(c.unclear)} at an address shared with others.</p>`; })() : ''}
    ${d.traffic?.latestCount ? `<p class="body-p">Street traffic: ${fmtNum(d.traffic.latestCount)} vehicles/day${d.traffic.roadName ? ` on ${esc(d.traffic.roadName)}` : ''}${d.traffic.directions?.length === 2 ? ' in both directions' : ` (${esc(directionName(d.traffic.direction)).toLowerCase()} only)`}${d.traffic.percentile ? ` — busier than ${esc(String(d.traffic.percentile))}% of Chicago streets counted the same way` : ''}${d.traffic.latestDate ? ` (counted ${esc(String(d.traffic.latestDate).slice(0, 10))})` : ''}.</p>` : ''}
  </section>` });

  const rq = d.requests;
  if (rq) sections.push({ title: 'Flooding, Sewers, Rats & Dumping', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Flooding, Sewers, Rats &amp; Dumping</h2>
    <p class="body-p">At this address since 2019: ${reportedHere(rq).map((r) => esc(`${r.label.toLowerCase()}, ${r.text}`)).join('; ') || 'nothing on file'}.</p>
    <table class="dt">
      <thead><tr><th>Different addresses reported to 311, past 12 months</th>${rq.blockName ? '<th>This block</th>' : ''}<th>Within ¼ mile</th>${rq.sample ? '<th>Compared with Chicago homes</th>' : ''}</tr></thead>
      <tbody>${rq.topics.map((t) => `<tr><td>${esc(topicLabel(t.id))}</td>${rq.blockName ? `<td>${fmtNum(t.block ?? 0)}</td>` : ''}<td>${fmtNum(t.near)}</td>${rq.sample ? `<td>${esc(comparedWithHomes(t.compared) ?? '—')}</td>` : ''}</tr>`).join('')}</tbody>
    </table>
    ${rq.basement.near ? `<p class="body-p">Water in the basement since 2019: ${fmtNum(rq.basement.near)} addresses within ¼ mile. ${esc(surgeLine(rq) ?? '')}</p>` : ''}
    <p class="fn">Only what people reported, so few reports doesn't mean a block stays dry. Source: City of Chicago 311 requests.</p>
  </section>` });

  // --- Location & transit ---
  const tr = d.transit;
  const transitTable = (rows: any[], label: string) => rows?.length ? `
    <h3 class="sub-h">${label}</h3>
    <table class="dt">
      <thead><tr><th>Stop / Station</th><th>Lines / Routes</th><th>Distance</th></tr></thead>
      <tbody>${rows.slice(0, 5).map((s: any) => `<tr><td>${esc(s.stopName)}</td><td>${esc((s.routes ?? []).join(', ') || '—')}</td><td>${s.distance != null ? s.distance.toFixed(2) + ' mi' : '—'}</td></tr>`).join('')}</tbody>
    </table>` : '';
  const ga = d.around, garage = garageOnRecord(d.pinDetail?.characteristicsData), ad = adParking(d.rentalAds), said = listingParking(L, marketStatus(L, d.pinDetail?.saleHistory));
  const aroundHtml = ga ? `
    <h3 class="sub-h">Street &amp; Parking</h3>
    <table class="dt"><tbody>
      ${said ? `<tr><td>Parking in the listing</td><td>${esc(listingParkingText(said))}<br><small>${esc(listingParkingSource(said))}</small></td></tr>` : ''}
      ${ad ? `<tr><td>Parking in the rental ad</td><td>${esc(ad.text)}<br><small>${esc(ad.note)}</small></td></tr>` : ''}
      ${garage ? `<tr><td>Garage, County record</td><td>${esc(garage)}</td></tr>` : ''}
      <tr><td>Street parking</td><td>${ga.parking ? esc(`${parkingText(ga.parking)} ${PARKING_GAP}`) : 'Could not be checked'}</td></tr>
      ${ga.street ? `<tr><td>Street</td><td>${esc([blockText(ga.street), `The block is ${lengthText(ga.street.blockFt)} long.`, runText(ga.street)].filter(Boolean).join(' '))}</td></tr>` : ''}
      <tr><td>Divvy</td><td>${ga.divvy ? esc(ga.divvy.half ? `Stations within ¼ mile: ${ga.divvy.quarter}. Within ½ mile: ${ga.divvy.half}. Closest: ${ga.divvy.nearest[0].name}, ${ga.divvy.nearest[0].miles.toFixed(2)} mi.` : 'No station within ½ mile.') : 'Could not be checked'}</td></tr>
    </tbody></table>
    ${ga.rides?.routes.length ? `<h3 class="sub-h">Rides Without a Transfer</h3>
    <table class="dt"><thead><tr><th>Route</th><th>From</th><th>Minutes on board, midday</th></tr></thead>
      <tbody>${ga.rides.routes.map((r) => `<tr><td>${esc(r.route)}<br>${esc(often(r))}</td><td>${esc(r.stop)}, ${r.miles.toFixed(2)} mi</td><td>${esc(r.to.map((t) => `${t.place} ${t.midday}`).join(', '))}</td></tr>`).join('')}</tbody></table>
    <p class="fn">Scheduled weekday times. The walk and the wait are extra. Sources: CTA and Metra schedules; City of Chicago Divvy, street and permit parking lists.</p>` : ''}` : '';
  sections.push({ title: 'Location & Transit', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Location &amp; Transit</h2>
    ${tr ? `
    ${transitTable(tr.ctaRail, 'CTA Rail')}
    ${transitTable(tr.metra, 'Metra')}
    ${transitTable(tr.ctaBus, 'CTA Bus')}` : '<p class="unavail">Transit data unavailable for this location.</p>'}
    ${aroundHtml}
    <h3 class="sub-h">Vehicles at Home${d.communityArea ? ` — ${esc(d.communityArea)}` : ''}</h3>
    ${d.vehicle ? `<p class="body-p">${d.vehicle.pctNoVehicle}% of ${fmtNum(d.vehicle.totalHouseholds)} households have no vehicle (citywide ${d.vehicle.cityPctNoVehicle}%), ${d.vehicle.pctOneVehicle}% have one and ${d.vehicle.pctTwoPlus}% have two or more. ACS ${d.vehicle.dataYear - 4}–${d.vehicle.dataYear}.</p>` : '<p class="unavail">Vehicle ownership data unavailable.</p>'}
    ${d.demographics ? `
    <h3 class="sub-h">Neighborhood Trends — ${esc(d.demographics.communityArea)} (2010 → 2023)</h3>
    <table class="dt">
      <thead><tr><th>Metric</th><th>2010</th><th>2023</th><th>Change</th></tr></thead>
      <tbody>${d.demographics.metrics.map((m) => `<tr><td>${esc(m.label)}</td><td>${esc(m.year2010)}</td><td>${esc(m.year2023)}</td><td class="${m.isPositive ? 'pos' : 'neg'}">${esc(m.change)}</td></tr>`).join('')}</tbody>
    </table>` : `
    <h3 class="sub-h">Neighborhood Trends</h3><p class="unavail">Demographic trend data unavailable for this location.</p>`}
    <h3 class="sub-h">Languages Spoken at Home</h3>
    ${d.languages?.topLanguages?.length
      ? `<p class="body-p">${esc(d.languages.topLanguages.slice(0, 5).map((l) => `${l.language} ${l.pct}%`).join(' • '))}${d.languages.nonEnglishPct != null ? ` — ${esc(String(d.languages.nonEnglishPct))}% speak a language other than English` : ''}</p>`
      : '<p class="unavail">Language data unavailable for this community area.</p>'}
    <h3 class="sub-h">Senior Population</h3>
    ${d.seniors ? `<p class="body-p">${esc(String(d.seniors.pct65Plus ?? 'Unavailable'))}% of residents are 65+ (${fmtNum(d.seniors.population65Plus)} of ${fmtNum(d.seniors.totalPopulation)}); ${d.seniors.pctSeniorsLivingAlone == null ? 'seniors living alone unavailable from this community-area source' : `${esc(String(d.seniors.pctSeniorsLivingAlone))}% of seniors live alone`}.</p><p class="src">Source: ${esc(d.seniors.source ?? '')}; ACS ${d.seniors.dataYear! - 4}–${d.seniors.dataYear}. Population estimates do not establish assisted-living demand. ${esc(d.seniors.refreshWarning ?? '')}</p>` : '<p class="unavail">Verified senior population data unavailable.</p>'}
    <h3 class="sub-h">Local Employment (Census LODES)</h3>
    ${d.lodes ? `<p class="body-p">${fmtNum(d.lodes.workersInTract)} people work in this census tract. Jobs by industry: ${d.lodes.years?.length ? industryRows(d.lodes.years).filter((r) => r.counts[r.counts.length - 1] > 0).map((r) => `${esc(r.label)} ${fmtNum(r.counts[r.counts.length - 1])}`).join(' • ') : `healthcare ${fmtNum(d.lodes.healthcareJobs)} • food service ${fmtNum(d.lodes.foodServiceJobs)} • retail ${fmtNum(d.lodes.retailJobs)} • arts &amp; entertainment ${fmtNum(d.lodes.artsEntertainmentJobs)}`}. ${fmtNum(d.lodes.highEarners)} of those jobs pay more than $3,333 a month. Data year ${esc(String(d.lodes.dataYear ?? 2021))}.</p>${d.lodes.years?.length ? `<p class="body-p">Jobs here by year: ${d.lodes.years.map((y: any) => `${y.year} ${fmtNum(y.workersInTract)}`).join(' • ')}. Residents working: ${d.lodes.years.map((y: any) => `${y.year} ${fmtNum(y.residentsWhoWork)}`).join(' • ')}. Counted at the start of April each year.</p>` : ''}` : '<p class="unavail">Employment data unavailable for this tract.</p>'}
    <h3 class="sub-h">Political Profile</h3>
    ${d.elections?.presidential?.length ? (() => {
      const { presidential, questions } = d.elections as AreaElections;
      const lean = areaLean(presidential)!;
      return `<p class="body-p">${lean.label}: average margin ${marginLabel(lean.average)} over ${presidential.length} presidential elections. ${presidential.map((p) => `${p.year}: ${marginLabel(p.margin)} (city ${marginLabel(p.cityMargin)}), turnout ${p.turnoutPct}%`).join(' • ')}.</p>
      ${questions.length ? `<p class="body-p">Statewide ballot questions, yes votes here: ${questions.map((q) => `${esc(q.title)}, ${q.year}: ${q.yesPct}% (city ${q.cityYesPct}%)`).join(' • ')}.</p>` : ''}`;
    })() : '<p class="unavail">Election data unavailable.</p>'}
  </section>` });

  // --- Schools & childcare ---
  const sch = d.schools;
  const cc = d.childcare;
  const near = d.lat != null && d.lon != null ? nearbyChildcare(d.lat, d.lon, 1) : null;
  const postedText = (c: { name: string; address: string }) => {
    const p = d.posted?.centers.find((x) => centerKey(x) === centerKey(c));
    if (!p || p.status === 'unchecked' || p.status === 'checking') return 'Not checked yet';
    if (p.status === 'failed') return 'Could not be checked';
    if (p.status !== 'posted' || !p.url) return 'None found';
    return `${notStarted(p.asOf) ? 'Upcoming: ' : ''}<a class="pl" href="${esc(p.url)}">${esc(pricesByGroup(p.prices).map((g) => `${g.group} ${g.text}`).join('; '))}</a>${p.asOf ? `, page says ${esc(p.asOf)}` : ', no date given'}`;
  };
  // Childcare copy honors the server contract: childrenPerSlot === null with
  // status 'desert' means zero licensed slots; null with 'unknown' = no data.
  const ccLine = !cc ? null
    : cc.status === 'unknown' ? `${cc.statusLabel}: ${fmtNum(cc.childrenUnder5)}.`
    : cc.childrenPerSlot === null
      ? `${cc.statusLabel} — no licensed childcare slots for ${fmtNum(cc.childrenUnder5)} children under 5.`
      : `${cc.statusLabel} — ${cc.childrenPerSlot} children under 5 per licensed slot (${fmtNum(cc.childrenUnder5)} children, ${fmtNum(cc.licensedSlots)} slots: ${fmtNum(cc.centerSlots)} in centers + ${fmtNum(cc.familyHomeSlots)} in home daycares).`;
  sections.push({ title: 'Schools & Childcare', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Schools &amp; Childcare</h2>
    ${sch ? `
    <p class="body-p">${sch.total} CPS schools within ${sch.radiusMiles} miles.${sch.zones.length ? ` Neighborhood schools for this address: ${sch.zones.map((z) => `${esc(z.name)} (grades ${esc(z.grades)})`).join('; ')}.` : ''}</p>
    ${sch.ratingYear ? `<p class="body-p">${esc(ratingNote(sch.ratingYear))}</p>` : ''}
    ${sch.elementary.length ? `<h3 class="sub-h">Elementary</h3><table class="dt"><thead><tr><th>School</th><th>Grades</th>${sch.ratingYear ? '<th>State rating</th>' : ''}<th>Distance</th></tr></thead><tbody>${schoolRows(sch.elementary, !!sch.ratingYear)}</tbody></table>` : ''}
    ${sch.middle.length ? `<h3 class="sub-h">Middle</h3><table class="dt"><thead><tr><th>School</th><th>Grades</th>${sch.ratingYear ? '<th>State rating</th>' : ''}<th>Distance</th></tr></thead><tbody>${schoolRows(sch.middle, !!sch.ratingYear)}</tbody></table>` : ''}
    ${sch.high.length ? `<h3 class="sub-h">High School</h3><table class="dt"><thead><tr><th>School</th><th>Grades</th>${sch.ratingYear ? '<th>State rating</th>' : ''}<th>Distance</th></tr></thead><tbody>${schoolRows(sch.high, !!sch.ratingYear)}</tbody></table>` : ''}
    <p class="fn">“Serves this address” marks schools whose CPS attendance area holds this address. Nearest first. Source: ${esc(sch.dataSource)}.</p>`
    : '<p class="unavail">School data unavailable for this location.</p>'}
    <h3 class="sub-h">Childcare Access${cc ? ` — ${esc(cc.communityArea)}` : ''}</h3>
    ${ccLine ? `<p class="body-p">${esc(ccLine)}</p><p class="fn">Childcare desert: more than 3 children under 5 per licensed slot (Center for American Progress). Slots: ${esc(cc!.sources.childcareSource)}, checked ${esc(cc!.sources.childcareYear)}. Children: ${esc(cc!.sources.childrenSource)}, ${esc(cc!.sources.childrenYear)}.</p>` : '<p class="unavail">Childcare data unavailable.</p>'}
    ${cc?.prices ? `<h3 class="sub-h">Average Daycare Prices Across ${esc(cc.prices.region)}, for Comparison</h3><table class="dt"><thead><tr><th>Age</th><th>Daycare center</th><th>Home daycare</th></tr></thead><tbody>${cc.prices.ages.map((a) => `<tr><td>${esc(a.age)}</td><td>$${fmtNum(Math.round(a.center))} a week</td><td>$${fmtNum(Math.round(a.home))} a week</td></tr>`).join('')}</tbody></table><p class="fn">Average full-time prices across ${esc(cc.prices.region)}, as of ${esc(cc.prices.asOf)}, not the prices of the daycares listed here. Source: ${esc(cc.prices.source)}.</p>` : ''}
    ${near ? `<p class="body-p">Within 1 mile of this address: ${fmtNum(near.rings[0].centers)} licensed ${near.rings[0].centers === 1 ? 'center' : 'centers'} with ${fmtNum(near.rings[0].centerSlots)} slots, and ${fmtNum(near.rings[0].homes)} ${near.rings[0].homes === 1 ? 'home daycare' : 'home daycares'} (run in the provider’s own home) with ${fmtNum(near.rings[0].homeSlots)} slots.</p>${near.locations.length ? `<h3 class="sub-h">Daycare centers within 1 mile${near.locations.length > 8 ? ` — nearest 8 of ${near.locations.length}` : ''}</h3><table class="dt"><thead><tr><th>Center</th><th>Address</th><th>Ages</th><th>Slots</th><th>Price on its website</th><th>Distance</th></tr></thead><tbody>${near.locations.slice(0, 8).map((c) => `<tr><td>${place(c.name, c.name, c.address)}</td><td>${esc(c.address)}</td><td>${esc(agesText(c.ages))}</td><td>${fmtNum(c.slots)}</td><td>${postedText(c)}</td><td>${c.distanceMiles.toFixed(2)} mi</td></tr>`).join('')}</tbody></table>` : ''}` : ''}
  </section>` });

  // --- Incentives & grants (one availability hierarchy, matching the web report) ---
  const inc = d.incentives;
  if (inc) {
    const active = inc.filter((i) => i.status === 'in_area' || i.status === 'potentially_eligible');
    const manual = inc.filter((i) => i.status === 'manual_check' || i.status === 'data_pending');
    const notAvail = inc.filter((i) => i.status === 'not_in_area' || i.status === 'not_applicable');
    sections.push({ title: 'Incentives & Grants', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Incentives &amp; Grants</h2>
    <p class="body-p">${active.length} program${active.length === 1 ? '' : 's'} available or potentially available at this location; ${manual.length} need${manual.length === 1 ? 's' : ''} one more fact.</p>
    ${active.length ? `<h3 class="sub-h">Available / Potentially Eligible</h3>${active.map((i) => `
    <div class="inc ${i.status === 'in_area' ? 'inc-yes' : 'inc-maybe'}">
      <div class="inc-h"><span class="inc-name">${esc(i.name)}</span>${tag(i.status === 'in_area' ? 'In area' : 'Potentially eligible', i.status === 'in_area' ? 'tg-lv' : 'tg-am')}</div>
      <div class="inc-b">${esc(i.statement)}</div>
      ${i.source ? `<div class="inc-n">Source: ${esc(i.source.label)}, ${esc(i.source.url)}</div>` : ''}
      ${i.applicationDates ? `<div class="inc-n">Application window: ${esc(i.applicationDates)}</div>` : ''}
    </div>`).join('')}` : ''}
    ${manual.length ? `<h3 class="sub-h">One Thing to Confirm</h3>${manual.map((i) => `
    <div class="inc inc-manual">
      <div class="inc-h"><span class="inc-name">${esc(i.name)}</span></div>
      <div class="inc-b">${esc(i.statement)}</div>
      ${i.source ? `<div class="inc-n">Source: ${esc(i.source.label)}, ${esc(i.source.url)}</div>` : ''}
    </div>`).join('')}` : ''}
    ${d.sbif?.sbif && !ruleOut('sbif', incentiveContext(run, d)) ? `<h3 class="sub-h">SBIF (Small Business Improvement Fund)</h3>
    <div class="inc ${d.sbif.sbif.authorized ? 'inc-yes' : 'inc-manual'}">
      <div class="inc-h"><span class="inc-name">${esc(d.sbif.sbif.statusLabel ?? (d.sbif.sbif.authorized ? 'Authorized in this TIF' : 'Not currently authorized'))}</span></div>
      ${d.sbif.sbif.notes ? `<div class="inc-b">${esc(d.sbif.sbif.notes)}</div>` : ''}
    </div>` : ''}
    ${notAvail.length ? `<h3 class="sub-h">Not Available / Not Applicable Here</h3><p class="fn">${esc(notAvail.map((i) => i.name).join(' • '))}</p>` : ''}
  </section>` });
  } else {
    sections.push({ title: 'Incentives & Grants', html: (no) => `
  <section class="chap">
    <h2 class="sec-h"><span class="sec-no">${no}</span> Incentives &amp; Grants</h2>
    <p class="unavail">Incentive screening unavailable for this location.</p>
  </section>` });
  }

  // --- Table of contents + numbered section bodies ---
  const toc = `
  <section class="page-break toc">
    <h2 class="sec-h"><span class="sec-no">Contents</span></h2>
    <ol class="toc-list">
      ${sections.map((s) => `<li><span>${esc(s.title)}</span></li>`).join('\n      ')}
    </ol>
  </section>`;
  const sectionHtml = sections.map((s, i) => s.html(String(i + 1).padStart(2, '0'))).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
<style>
  a.pl { color: inherit; text-decoration: underline; text-decoration-color: #3b4cca; }
  :root{
    --ink:#141414;--ink2:#54544f;--muted:#8b8a84;--line:#e7e5df;--paper:#faf9f6;
    --navy:#232d6e;--indigo:#2b3a9e;--indigo-soft:#ecedf9;--gold:#e0a615;
    --green:#2f7d3f;--red:#d13b26;
    --sans:"Inter",-apple-system,sans-serif;--disp:"Instrument Serif",Georgia,serif;--mono:"JetBrains Mono",ui-monospace,monospace;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:var(--sans);color:var(--ink);font-size:10.5px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .page-break{page-break-before:always}
  section{page-break-inside:auto}

  /* Cover */
  .cover{display:flex;flex-direction:column;height:9.2in}
  .cov-brand{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid var(--navy);padding-bottom:10px}
  .cov-mark{font-family:var(--disp);font-size:19px;color:var(--navy)}
  .cov-tag{font-family:var(--mono);font-size:8.5px;letter-spacing:.14em;color:var(--muted)}
  .cov-hero{background:var(--navy);border-bottom:3px solid var(--gold);border-radius:10px;color:#fff;padding:34px 34px 30px;margin-top:34px}
  .cov-kicker{font-family:var(--mono);font-size:10px;font-weight:700;letter-spacing:.18em;color:#aab0d8;margin-bottom:10px}
  .cov-addr{font-family:var(--disp);font-weight:400;font-size:37px;line-height:1.05;margin-bottom:10px}
  .cov-sub{font-size:12px;color:#c9cde6}
  .cov-map{width:100%;height:330px;object-fit:cover;border:1px solid var(--line);border-radius:10px;margin-top:16px}
  .cov-meta{display:flex;gap:44px;margin-top:22px;padding-top:16px;border-top:1px solid var(--line)}
  .cov-foot{margin-top:auto;font-size:9px;color:var(--muted);border-top:1px solid var(--line);padding-top:10px}

  /* Section headers */
  .sec-h{font-family:var(--disp);font-weight:400;font-size:23px;color:var(--ink);border-bottom:2px solid var(--navy);padding-bottom:8px;margin-bottom:16px;display:flex;align-items:baseline;gap:12px}
  .sec-no{font-family:var(--mono);font-size:11px;font-weight:700;color:var(--indigo);letter-spacing:.08em}
  .sub-h{font-family:var(--mono);font-size:9.5px;font-weight:700;letter-spacing:.12em;color:var(--muted);text-transform:uppercase;margin:16px 0 8px}

  /* TOC */
  .toc-list{list-style:none;counter-reset:toc;margin-top:6px}
  .toc-list li{counter-increment:toc;display:flex;justify-content:space-between;align-items:baseline;padding:9px 2px;border-bottom:1px solid var(--line);font-size:12px}
  .toc-list li::before{content:counter(toc,decimal-leading-zero);font-family:var(--mono);font-size:10px;font-weight:700;color:var(--indigo);margin-right:12px}
  .toc-list li span:first-of-type{flex:1}
  .toc-pending{color:var(--muted)}
  .toc-note{font-size:9px;color:var(--muted);font-style:italic}
  .toc-caveat{margin-top:14px;font-size:9.5px;color:var(--muted);background:var(--indigo-soft);border-radius:7px;padding:9px 12px}

  /* Insight report embed: 816px-wide fixed page scaled to the 700px print column */
  /* Window is exactly one scaled insight page (1056 * 0.857) — older stored
     reports can run slightly long; anything past page 1 is clipped. */
  .exec{height:905px;overflow:hidden}
  .insight-frame{width:816px;height:1056px;border:0;transform:scale(0.857);transform-origin:top left}

  /* Fact grids */
  .grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:6px}
  .cell{border:1px solid var(--line);border-radius:8px;background:var(--paper);padding:8px 11px;page-break-inside:avoid}
  .cl{font-family:var(--mono);font-size:7.5px;font-weight:700;letter-spacing:.08em;color:var(--muted);text-transform:uppercase;margin-bottom:3px}
  .cv{font-family:var(--disp);font-size:16px;line-height:1.15;color:var(--ink)}
  .cv.sm{font-size:13px}
  .cn{font-size:8.5px;color:var(--muted);margin-top:3px}

  /* Tables */
  .dt{width:100%;border-collapse:collapse;margin-top:8px;font-size:9.5px}
  .dt th{font-family:var(--mono);font-size:8px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);text-align:left;border-bottom:1.5px solid var(--navy);padding:5px 8px}
  .dt td{border-bottom:1px solid var(--line);padding:5px 8px}
  .dt tr{page-break-inside:avoid}

  /* Zoning hero */
  .z-hero{display:flex;gap:16px;align-items:center;background:var(--indigo-soft);border:1px solid var(--line);border-radius:10px;padding:14px 18px;margin-bottom:12px;page-break-inside:avoid}
  .z-code{font-family:var(--disp);font-size:34px;color:var(--indigo);flex:none}
  .z-title{font-weight:600;font-size:12.5px}
  .z-desc{font-size:10px;color:var(--ink2);margin-top:3px}

  /* Tags */
  .tg{display:inline-block;font-family:var(--mono);font-size:7.5px;font-weight:700;letter-spacing:.04em;border-radius:5px;padding:1.5px 6px;vertical-align:1px;margin-left:5px}
  .tg-lv{background:#edf6ef;color:var(--green)}
  .tg-bd{background:var(--indigo-soft);color:var(--indigo)}
  .tg-am{background:#fdf6cf;color:#96600a}

  /* Incentive cards */
  .inc{border:1px solid var(--line);border-left-width:4px;border-radius:8px;padding:8px 12px;margin-bottom:7px;page-break-inside:avoid}
  .inc-yes{border-left-color:var(--green);background:#f3f9f4}
  .inc-maybe{border-left-color:#e6a70a;background:#fefaf0}
  .inc-manual{border-left-color:var(--line);background:var(--paper)}
  .inc-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
  .inc-name{font-weight:600;font-size:10.5px}
  .inc-b{font-size:9.5px;color:var(--ink2);margin-top:3px;line-height:1.4}
  .inc-n{font-size:8.5px;color:var(--muted);margin-top:3px}

  .body-p{font-size:10.5px;color:var(--ink2);margin-bottom:6px}
  .bl{margin:2px 0 4px 16px;font-size:9.5px;color:var(--ink2)}
  .bl li{margin-bottom:2px}
  .pos{color:var(--green)} .neg{color:var(--red)}
  .rk{font-family:var(--mono);font-size:8.5px;color:var(--muted);width:18px}
  .wrap{word-break:break-word}
  .chap{margin-top:30px}
  .chap .sec-h{page-break-after:avoid}
  .sub-h{page-break-after:avoid}
  .fn{font-size:8.5px;color:var(--muted);margin-top:8px}
  .unavail{color:var(--muted);font-style:italic}
</style>
</head>
<body>
${cover}
${toc}
${sectionHtml}
</body>
</html>`;
}

// Only these hosts may be fetched while rendering (fonts + static map).
// Everything else — including anything a stored insight HTML might reference —
// is blocked, so the render browser can never reach internal services.
const ALLOWED_RENDER_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'api.mapbox.com']);

// At most one Chromium render at a time; extra requests queue here rather than
// launching parallel browsers. Simple promise-chain semaphore.
let renderQueue: Promise<unknown> = Promise.resolve();
const RENDER_TIMEOUT_MS = 90_000;

/** Render the full PDF for a run. Throws on hard failures (no browser, etc). */
export async function renderRunPdf(run: Run, ward: WardInfo, opts: { preparedFor?: string } = {}): Promise<Buffer> {
  const job = renderQueue.then(() => renderRunPdfNow(run, ward, opts));
  renderQueue = job.catch(() => {}); // keep the chain alive on failure
  return job;
}

async function renderRunPdfNow(run: Run, ward: WardInfo, opts: { preparedFor?: string } = {}): Promise<Buffer> {
  const data = await gatherData(run, ward);
  const html = buildReportPdfHtml(run, data, ward, opts);
  const address = titleCaseAddress(run.address);

  const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
  const killer = setTimeout(() => { browser.close().catch(() => {}); }, RENDER_TIMEOUT_MS);
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.protocol === 'data:' || url.protocol === 'about:' || ALLOWED_RENDER_HOSTS.has(url.hostname)) {
        return route.continue();
      }
      return route.abort();
    });
    await page.setContent(html, { waitUntil: 'load', timeout: 45000 });
    // Give web fonts a beat to settle before rasterizing
    await page.evaluate(() => (document as any).fonts?.ready);
    // Scale the embedded insight page to fit ONE pdf page exactly. Stored
    // insight HTML varies by template generation (some run taller than the
    // nominal 1056px), so wait for the srcdoc frame, then measure the real
    // content and fit it to the printable area (700.8 x ~945px inside margins).
    await page.waitForFunction(() => {
      const f = document.querySelector('.insight-frame') as HTMLIFrameElement | null;
      return !f || (f.contentDocument?.readyState === 'complete' && !!f.contentDocument.body);
    }, { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => {
      const frame = document.querySelector('.insight-frame') as HTMLIFrameElement | null;
      const wrap = document.querySelector('.exec') as HTMLElement | null;
      if (!frame || !wrap) return;
      const doc = frame.contentDocument;
      const inner = (doc?.querySelector('.page') as HTMLElement | null) ?? doc?.body ?? null;
      const contentH = Math.max(inner?.scrollHeight ?? 0, 1056);
      const scale = Math.min(700 / 816, 930 / contentH);
      frame.style.height = contentH + 'px';
      frame.style.transform = `scale(${scale})`;
      wrap.style.height = Math.ceil(contentH * scale) + 'px';
    });
    const pdf = await page.pdf({
      format: 'Letter',
      printBackground: true,
      displayHeaderFooter: true,
      margin: { top: '0.55in', bottom: '0.6in', left: '0.6in', right: '0.6in' },
      headerTemplate: `<div style="width:100%;font-family:Helvetica,Arial,sans-serif;font-size:7px;color:#8b8a84;padding:0 0.6in;display:flex;justify-content:space-between;"><span>${esc(address)}</span><span>Property Report</span></div>`,
      footerTemplate: `<div style="width:100%;font-family:Helvetica,Arial,sans-serif;font-size:7px;color:#8b8a84;padding:0 0.6in;display:flex;justify-content:space-between;"><span>Generated by KnowYourProp • knowyourprop.com</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    });
    return pdf;
  } finally {
    clearTimeout(killer);
    await browser.close().catch(() => {});
  }
}
