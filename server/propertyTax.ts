import { db } from './db';
import { propertyTaxCache } from '@shared/schema';
import { derivePaymentStatus, extractSoldTaxYears } from '@shared/taxSaleStatus';
import { taxSaleHistory } from './taxSales';
import { eq } from 'drizzle-orm';
import { assessorBuilding, type AssessorBuilding } from './assessorBuilding';
import type { CountyBuilding, CountyUnits } from '../shared/propertyUnits';
import { assessorBills, billedExemptions } from './taxBillHistory';
import { taxBillRows } from '../shared/taxBillTable';
import { lookupState, startLookup } from './countyLookups';
import type { PropertyTaxResult, TaxYearEntry } from '@shared/schema';
import { retrieveTreasurerBill, runTreasurerProcess } from './treasurerProcess';
import { existsSync } from 'fs';
import path from 'path';
import type { TaxBillMailing } from '../shared/taxMailing';
import { mergeTaxMailing } from '../shared/taxMailing';
import { parseTreasurerMailing } from './treasurerMailing';
import { hasTaxBillEvidence } from '../shared/countyRecordEvidence';
import { buildZeroTaxReview, needsExemptRegister, needsZeroTaxReview } from '../shared/zeroTaxReview';
import { lookupParcelExemptions } from './parcelExemptionLookup';

const CACHE_DURATION_DAYS = 14;

const workspaceBrowsersPath = path.join(process.cwd(), 'playwright-browsers');
const playwrightEnv = existsSync(workspaceBrowsersPath)
  ? { PLAYWRIGHT_BROWSERS_PATH: workspaceBrowsersPath }
  : {};
const TREASURER_CACHE_DURATION_DAYS = 90;

function normalizePin(pin: string): string {
  return pin.replace(/[^0-9]/g, '');
}

function formatPin(pin: string): string {
  const p = normalizePin(pin);
  if (p.length === 14) {
    return `${p.slice(0,2)}-${p.slice(2,4)}-${p.slice(4,7)}-${p.slice(7,10)}-${p.slice(10)}`;
  }
  return pin;
}

function buildTreasurerUrl(pin: string): string {
  const formattedPin = formatPin(pin);
  return `https://www.cookcountytreasurer.com/setsearchparameters.aspx?mode=PIN&searchpin=${formattedPin}&isBusiness=false`;
}

function buildAssessorUrl(pin: string): string {
  const normalizedPin = normalizePin(pin);
  return `https://www.cookcountyassessor.com/pin/${normalizedPin}`;
}

interface BuildingCharsRecord {
  pin: string;
  year: string;
  card?: string;
  class?: string;
  pin_is_multicard?: boolean;
  pin_num_cards?: string;
  char_land_sf?: string;
  char_bldg_sf?: string;
  char_type_resd?: string;
  char_use?: string;
  char_apts?: string;
  char_bsmt?: string;
  char_attic_type?: string;
  char_yrblt?: string;
}

function parseStoriesFromType(typeResd: string | undefined): number | null {
  if (!typeResd) return null;
  const lower = typeResd.toLowerCase();
  if (lower.includes('1.5 story')) return 1.5;
  if (lower.includes('1 story')) return 1;
  if (lower.includes('2 story')) return 2;
  if (lower.includes('3 story')) return 3;
  if (lower.includes('split level')) return 2;
  return null;
}

interface AssessedValuesRecord {
  pin: string;
  year: string;
  class?: string;
}

interface PropertyData {
  taxYear: number | null;
  propertyClass: string | null;
  landSquareFeet: number | null;
  buildingSquareFeet: number | null;
  buildingType: string | null;
  buildingUse: string | null;
  units: CountyUnits | null;
  buildings: CountyBuilding[];
  lots: AssessorBuilding['lots'];
  basement: string | null;
  attic: string | null;
  yearBuilt: number | null;
  stories: number | null;
  success: boolean;
}

interface TreasurerData {
  totalAnnualTaxAmount: number | null;
  paymentStatus: 'current' | 'due' | 'delinquent' | 'sold' | 'unknown';
  taxYears: TaxYearEntry[];
  mailingOwnerName: string | null;
  taxMailing?: TaxBillMailing | null;
  soldTaxYears?: number[] | null;
}

export function hasUsableTreasurerData(data: TreasurerData | null | undefined): data is TreasurerData {
  if (!data) return false;
  // A status keyword without a parsed bill is not a successful bill retrieval.
  return hasTaxBillEvidence(data);
}

function getCachedTreasurerData(cached: any): TreasurerData | null {
  if (!cached?.paymentStatus) return null;
  const taxYears = (cached.taxYearsJson as TaxYearEntry[] | null) ?? [];
  return {
    totalAnnualTaxAmount: cached.totalAnnualTaxAmount != null
      ? parseFloat(String(cached.totalAnnualTaxAmount))
      : null,
    paymentStatus: cached.paymentStatus as TreasurerData['paymentStatus'],
    taxYears,
    soldTaxYears: cached.soldTaxYearsJson ?? null,
    mailingOwnerName: null,
    taxMailing: cached.taxMailingJson ?? null,
  };
}

const TREASURER_SEARCH_URL = 'https://www.cookcountytreasurer.com/setsearchparameters.aspx';

async function scrapeTreasurerData(pin: string): Promise<TreasurerData> {
  const formattedPin = formatPin(pin);
    const scriptPath = path.join(path.dirname(new URL(import.meta.url).pathname), 'treasurer-scraper.mjs');

    // Use a clean environment without tsx/loader hooks that would interfere with the
    // standalone .mjs script's Playwright execution
    const cleanEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) cleanEnv[k] = v;
    }

    // Strip tsx loader hooks from NODE_OPTIONS that would be inherited by the child
    // tsx uses --require and --import flags which interfere with standalone .mjs scripts
    delete cleanEnv.NODE_OPTIONS;

    // Point Playwright to the workspace-local browser binaries installed during build
    Object.assign(cleanEnv, playwrightEnv);

    return retrieveTreasurerBill(async timeoutMs => {
      console.log(`[TREASURER] Retrieving bill for ${normalizePin(pin)}`);
      const result = await runTreasurerProcess(process.execPath, [scriptPath, formattedPin], cleanEnv, timeoutMs);
      const parsed = parseTreasurerText(result.bodyText!);
      if (hasUsableTreasurerData(parsed)) {
        console.log(`[TREASURER] Verified bill for ${normalizePin(pin)}; parsedYears=${parsed.taxYears.length}`);
      }
      return parsed;
    }, hasUsableTreasurerData, (error, number) => {
      console.warn(`[TREASURER] Attempt ${number}/2 for ${normalizePin(pin)}: ${error.message}`);
    });
}

// Used by Market Discovery only. This deliberately bypasses the individual
// property-tax cache so a pilot scan cannot overwrite or refresh report data.
export async function scrapeTreasurerDataUncached(pin: string): Promise<TreasurerData> {
  return scrapeTreasurerData(pin);
}

export function parseTreasurerText(bodyText: string): TreasurerData {
  // innerText preserves the county's non-breaking spaces in year headings.
  // Normalize horizontal spacing without removing the year-block line breaks.
  bodyText = bodyText.replace(/[\u00a0\u202f]/g, ' ');
  const taxYears: TaxYearEntry[] = [];

  // Extract only the "Are Your Taxes Paid?" section to avoid nav menu false matches
  const paymentsSection = (() => {
    const start = bodyText.indexOf('Are Your Taxes Paid?');
    const end = bodyText.indexOf('20-Year Property Tax Bill History');
    if (start === -1) return bodyText;
    return end === -1 ? bodyText.slice(start) : bodyText.slice(start, end);
  })();

  // Match each tax year block: "Tax Year YYYY (billed in YYYY)"
  // Lookahead requires the full header format (preceded by \n) to avoid stopping early at
  // installment labels like "1st INSTALLMENT - Tax Year 2024" within the block.
  const yearBlockRegex = /Tax\s+Year\s+(\d{4})\s+\(billed\s+in\s+\d{4}\)\s*Total\s+Amount\s+Billed:\s*\$([0-9,]+\.?\d*)([\s\S]*?)(?=\n\s*Tax\s+Year\s+\d{4}\s+\(billed\s+in\s+\d{4}\)|$)/g;
  let match;

  while ((match = yearBlockRegex.exec(paymentsSection)) !== null) {
    const year = parseInt(match[1], 10);
    const billed = parseFloat(match[2].replace(/,/g, ''));
    const block = match[3];

    // Parse installments - original billed amount per installment
    const inst1Match = block.match(/1st INSTALLMENT[\s\S]*?Original Billed Amount:\s*\$([0-9,]+\.?\d*)/);
    const inst2Match = block.match(/2nd INSTALLMENT[\s\S]*?Original Billed Amount:\s*\$([0-9,]+\.?\d*)/);
    const installment1 = inst1Match ? parseFloat(inst1Match[1].replace(/,/g, '')) : 0;
    const installment2 = inst2Match ? parseFloat(inst2Match[1].replace(/,/g, '')) : 0;

    // Check for DELINQUENT watermark in this block
    const hasDelinquent = /DELINQUENT/i.test(block);

    // Strategy 1: find year-level "Total Amount Due:" (last occurrence)
    const totalDueMatches = [...block.matchAll(/Total Amount Due:\s*\$([0-9,]+\.?\d*)/g)];
    const currentDueMatches = [...block.matchAll(/Current Amount Due:\s*\$([0-9,]+\.?\d*)/g)];
    let amountDue = totalDueMatches.length > 0
      ? parseFloat(totalDueMatches[totalDueMatches.length - 1][1].replace(/,/g, ''))
      : 0;

    // Strategy 2: fallback — sum "Current Amount Due:" per installment (present in every installment block)
    if (amountDue === 0) {
      const currentDueSum = currentDueMatches.reduce((sum, m) => sum + parseFloat(m[1].replace(/,/g, '')), 0);
      if (currentDueSum > 0) amountDue = currentDueSum;
    }

    // Strategy 3: if DELINQUENT watermark present but still no amount, derive from installment current dues
    if (amountDue === 0 && hasDelinquent) {
      // Parse Current Amount Due per each installment section
      const inst1DueMatch = block.match(/1st INSTALLMENT[\s\S]*?Current Amount Due:\s*\$([0-9,]+\.?\d*)/);
      const inst2DueMatch = block.match(/2nd INSTALLMENT[\s\S]*?Current Amount Due:\s*\$([0-9,]+\.?\d*)/);
      const inst1Due = inst1DueMatch ? parseFloat(inst1DueMatch[1].replace(/,/g, '')) : 0;
      const inst2Due = inst2DueMatch ? parseFloat(inst2DueMatch[1].replace(/,/g, '')) : 0;
      amountDue = inst1Due + inst2Due;
    }

    let status: TaxYearEntry['status'];
    if (!inst2Match || (!totalDueMatches.length && !currentDueMatches.length)) {
      status = 'unknown'; // Neither an incomplete bill nor absent balance text proves payment.
    } else if (hasDelinquent && amountDue > 0) {
      status = amountDue < billed ? 'partial' : 'unpaid';
    } else if (amountDue === 0 && billed > 0) {
      status = 'paid';
    } else if (amountDue > 0 && amountDue < billed) {
      status = 'partial';
    } else if (amountDue >= billed && billed > 0) {
      status = 'unpaid';
    } else {
      status = 'unknown';
    }

    taxYears.push({ year, billed, installment1, installment2, amountDue, status,
      ...(hasDelinquent && amountDue > 0 ? { markedDelinquent: true } : {}) });
  }

  // Sort by year descending
  taxYears.sort((a, b) => b.year - a.year);

  // A newly issued first installment is not a complete annual bill. Keep its
  // year in the history, but use the latest year with both installments.
  const mostRecentBill = taxYears.find(year => year.installment2 > 0)?.billed ?? null;

  const soldTaxYears = extractSoldTaxYears(bodyText);

  // Also detect DELINQUENT keyword anywhere in the payments section as a safety net
  const hasDelinquentKeyword = /DELINQUENT/i.test(paymentsSection);

  // A historical sale is independent of the balances on the retrieved bills.
  const paymentStatus = derivePaymentStatus(taxYears, false, hasDelinquentKeyword);
  return { totalAnnualTaxAmount: mostRecentBill, paymentStatus, taxYears,
    mailingOwnerName: null, taxMailing: parseTreasurerMailing(bodyText),
    soldTaxYears: taxYears.length > 0 || soldTaxYears.length > 0 ? soldTaxYears : null };
}

/** The building facts in the shape the tax result carries. */
function propertyData(building: AssessorBuilding): PropertyData {
  // Commercial and condo parcels show those facts from their own records.
  const c = building.buildings.length ? building.characteristics! : null;
  return {
    taxYear: building.taxYear,
    propertyClass: building.propertyClass,
    landSquareFeet: c?.landSf ?? null,
    buildingSquareFeet: c?.buildingSf ?? null,
    buildingType: c?.buildingType ?? null,
    buildingUse: c?.use ?? null,
    units: building.units,
    buildings: building.buildings,
    lots: building.lots,
    basement: c?.basement ?? null,
    attic: c?.atticType ?? null,
    yearBuilt: c?.yearBuilt ?? null,
    stories: parseStoriesFromType(c?.buildingType ?? null),
    success: building.taxYear !== null,
  };
}

function getEmptyPropertyData(): PropertyData {
  return {
    taxYear: null,
    propertyClass: null,
    landSquareFeet: null,
    buildingSquareFeet: null,
    buildingType: null,
    buildingUse: null,
    units: null,
    buildings: [],
    lots: [],
    basement: null,
    attic: null,
    yearBuilt: null,
    stories: null,
    success: false,
  };
}

/** Saves a verified bill. Never touched by ordinary page loads. */
export async function saveTreasurerBill(pin: string, bill: TreasurerData): Promise<void> {
  const normalizedPin = normalizePin(pin);
  const row = { pin: normalizedPin, treasurerBillUrl: buildTreasurerUrl(normalizedPin) };
  await db.insert(propertyTaxCache).values(row).onConflictDoNothing({ target: propertyTaxCache.pin });
  const [existing] = await db.select().from(propertyTaxCache).where(eq(propertyTaxCache.pin, normalizedPin)).limit(1);
  const existingTreasurer = getCachedTreasurerData(existing);
  if (hasUsableTreasurerData(existingTreasurer) && !hasUsableTreasurerData(bill)) {
    console.warn(`[TREASURER] Ignoring empty refresh for ${normalizedPin}; preserving the last verified tax bill.`);
    return;
  }
  const now = new Date();
  // Mailing evidence has its own source timestamp and is independent of bill
  // parsing. An absent/failed mailing block cannot erase a verified record.
  const taxMailing = mergeTaxMailing(existing?.taxMailingJson, bill.taxMailing);
  await db.update(propertyTaxCache).set({
    totalAnnualTaxAmount: bill.totalAnnualTaxAmount !== null ? String(bill.totalAnnualTaxAmount) : null,
    paymentStatus: bill.paymentStatus,
    taxYearsJson: bill.taxYears as any,
    treasurerScrapedAt: now,
    fetchedAt: now,
    // Preserve affirmative historical evidence even if a later page omits its
    // warning. An omitted warning does not prove redemption or undo a past sale.
    ...(bill.soldTaxYears != null ? {
      soldTaxYearsJson: Array.from(new Set([...(existingTreasurer?.soldTaxYears ?? []), ...bill.soldTaxYears])).sort((a, b) => b - a),
    } : {}),
    ...(taxMailing ? { taxMailingJson: taxMailing } : {}),
  }).where(eq(propertyTaxCache.pin, normalizedPin));
}

/** Other parts of the site read the assessment year from the tax row. */
async function saveAssessmentYear(pin: string, taxYear: number | null): Promise<void> {
  const facts = { taxYearMostRecent: taxYear, fetchedAt: new Date(), lastSuccessfulFetchAt: new Date() };
  await db.insert(propertyTaxCache).values({ pin, treasurerBillUrl: buildTreasurerUrl(pin), ...facts })
    .onConflictDoUpdate({ target: propertyTaxCache.pin, set: facts });
}

interface BuildingFacts { data: PropertyData; answered: boolean }
async function buildingFacts(pin: string, refresh: boolean): Promise<BuildingFacts> {
  const building = await assessorBuilding(pin, refresh);
  const data = propertyData(building);
  if (data.success) await saveAssessmentYear(pin, data.taxYear);
  return { data, answered: building.answered };
}

export function isTreasurerCacheStale(cached: any): boolean {
  if (!cached?.treasurerScrapedAt) return true;
  const scraped = new Date(cached.treasurerScrapedAt);
  const msSinceScraped = Date.now() - scraped.getTime();
  // If the scrape returned no useful data (failed CAPTCHA or scraping error), allow a retry
  // after 1 hour — but not sooner, to avoid an infinite scraping loop.
  const taxYearsJson = cached.taxYearsJson ?? cached.taxYears;
  const taxYears = Array.isArray(taxYearsJson) ? taxYearsJson : [];
  if (!hasTaxBillEvidence({ taxYears, totalAnnualTaxAmount: cached.totalAnnualTaxAmount })) {
    // Repair old parser failures immediately: these incorrectly marked a
    // status-only response as verified and otherwise kept it for 90 days.
    if (cached.paymentStatus !== 'unknown') return true;
    const ONE_HOUR_MS = 60 * 60 * 1000;
    return msSinceScraped > ONE_HOUR_MS;
  }
  // Smart year-lag check: Cook County bills Tax Year N during year N+1.
  // If the most recent scraped year is more than 1 year behind the minimum
  // expected year (currentYear - 2), the cached data is outdated regardless
  // of how recently it was scraped — a new tax year has been billed since then.
  if (taxYears.length > 0) {
    const mostRecentCachedYear = Math.max(...taxYears.map((y: any) => y.year ?? 0));
    const currentYear = new Date().getFullYear();
    const minimumExpectedYear = currentYear - 2; // e.g. in 2026 we expect at least 2024
    if (mostRecentCachedYear < minimumExpectedYear) {
      console.log(`[TREASURER] Cache stale: most recent year ${mostRecentCachedYear} < expected ${minimumExpectedYear}`);
      return true;
    }
  }
  // An unpaid balance or a half-billed year changes as soon as someone pays or the
  // second bill comes out. A fully paid year does not change until the next bill.
  const newest = taxYears.reduce((a: any, b: any) => (b.year ?? 0) > (a?.year ?? 0) ? b : a, null);
  const settled = !!newest && newest.installment2 > 0 && taxYears.every((y: any) => !(y.amountDue > 0));
  const days = settled ? TREASURER_CACHE_DURATION_DAYS : CACHE_DURATION_DAYS;
  return msSinceScraped > days * 24 * 60 * 60 * 1000;
}

/** Reports made in one go wait this long for building facts. The page asks again instead: see PAGE_WAIT_MS. */
const BUILDING_FACTS_WAIT_MS = 15_000;
/** The page shows the bill at once and fills in slower county facts on its next check. */
export const PAGE_WAIT_MS = 1_000;

function savedBill(cached: any): TreasurerData | null {
  const bill = getCachedTreasurerData(cached);
  return bill && {
    ...bill,
    paymentStatus: derivePaymentStatus(bill.taxYears, bill.soldTaxYears == null && bill.paymentStatus === 'sold'),
  };
}

/** Logs whether the Treasurer's full-year bills agree with the Assessor's database. */
async function compareOffices(pin: string): Promise<void> {
  const [row] = await db.select().from(propertyTaxCache).where(eq(propertyTaxCache.pin, pin)).limit(1);
  const bills = taxBillRows({ taxYears: savedBill(row)?.taxYears ?? [], assessorBills: await assessorBills(pin) });
  const differ = bills.filter(year => year.assessorBilled !== undefined);
  console.log(`[TAX CHECK] ${pin}: ${differ.length ? differ.map(year => `TY${year.year} Treasurer $${year.billed}, Assessor $${year.assessorBilled}`).join('; ') : 'Treasurer and Assessor amounts agree'}`);
}

export async function getPropertyTax(pin: string, options: { forceRefresh?: boolean; address?: string; waitMs?: number } = {}): Promise<PropertyTaxResult> {
  const normalizedPin = normalizePin(pin);
  const treasurerBillUrl = buildTreasurerUrl(normalizedPin);
  const assessorUrl = buildAssessorUrl(normalizedPin);
  const now = new Date();
  const readRow = async () => (await db.select().from(propertyTaxCache).where(eq(propertyTaxCache.pin, normalizedPin)).limit(1))[0];

  // The bill and the building facts come from different county offices: ask both at once.
  const wait = new Promise<null>(resolve => setTimeout(resolve, options.waitMs ?? BUILDING_FACTS_WAIT_MS, null).unref());
  const building = Promise.race([
    buildingFacts(normalizedPin, options.forceRefresh === true)
      .catch(error => { console.error('[PROPERTY-TAX] Building facts failed:', error.message); return null; }),
    wait,
  ]);

  let cachedData: any = await readRow();
  // Bills saved before sale years and mailing details were collected need one more look.
  // A recent bill without them means the county page did not show them.
  const missingDetails = (cachedData?.soldTaxYearsJson == null || cachedData?.taxMailingJson == null)
    && !(new Date(cachedData?.treasurerScrapedAt ?? 0).getTime() > Date.now() - CACHE_DURATION_DAYS * 24 * 60 * 60 * 1000);
  const state = await lookupState(normalizedPin);
  if (state !== 'running' && (options.forceRefresh
    || (state !== 'failed' && (isTreasurerCacheStale(cachedData) || missingDetails)))) {
    const { started } = await startLookup(normalizedPin, async () => {
      await saveTreasurerBill(normalizedPin, await scrapeTreasurerData(normalizedPin));
      console.log(`[TREASURER] Bill verified and saved for ${normalizedPin}`);
      await compareOffices(normalizedPin);
    });
    if (started) console.log(`[TREASURER] Lookup started for ${normalizedPin}`);
  }

  const facts = await building;
  const assessorData = facts?.data ?? getEmptyPropertyData();

  // Ask whether the lookup is running before reading the bill, so a lookup that ends
  // in between is still seen as running and the page asks once more.
  const pending = await lookupState(normalizedPin) === 'running';
  cachedData = await readRow();
  const finalTreasurer = savedBill(cachedData);

  const baseResult: PropertyTaxResult = {
    pin: normalizedPin,
    taxYearMostRecent: assessorData.taxYear,
    treasurerBillUrl,
    fetchedAt: now.toISOString(),
    isStale: pending,
    source: finalTreasurer ? 'cook_county_treasurer' : 'cook_county_assessor',
    treasurerLookupStatus: pending ? 'pending' : hasUsableTreasurerData(finalTreasurer) ? 'ready' : 'failed',
    ...(facts ? {} : { buildingFactsPending: true }),
    assessorUrl,
    // Treasurer data
    totalAnnualTaxAmount: finalTreasurer?.totalAnnualTaxAmount ?? null,
    paymentStatus: finalTreasurer?.paymentStatus ?? (pending ? null : 'unknown'),
    taxYears: finalTreasurer?.taxYears ?? [],
    assessorBills: await assessorBills(normalizedPin),
    soldTaxYears: finalTreasurer?.soldTaxYears ?? null,
    taxSales: taxSaleHistory(normalizedPin),
    treasurerScrapedAt: cachedData?.treasurerScrapedAt?.toISOString() ?? null,
    // Assessor data
    landSquareFeet: assessorData.landSquareFeet,
    buildingSquareFeet: assessorData.buildingSquareFeet,
    buildingType: assessorData.buildingType,
    buildingUse: assessorData.buildingUse,
    apartments: assessorData.units?.dwellings != null ? String(assessorData.units.dwellings) : null,
    units: assessorData.units,
    buildings: assessorData.buildings,
    lots: assessorData.lots,
    basement: assessorData.basement,
    attic: assessorData.attic,
    yearBuilt: assessorData.yearBuilt,
    stories: assessorData.stories,
    propertyClass: assessorData.propertyClass,
    mailingOwnerName: null,
    taxMailing: finalTreasurer?.taxMailing ?? null,
  };

  if (facts && !assessorData.success) {
    // A county outage is not proof that the property has no record.
    baseResult.error = facts.answered
      ? 'Property not found in assessor database. This may be a commercial property or the PIN may be invalid.'
      : 'The county building records did not answer. This does not mean the property has no record.';
  }

  if (needsZeroTaxReview(baseResult)) {
    const exemptions = await billedExemptions(normalizedPin);
    const lookup = needsExemptRegister(baseResult, exemptions)
      ? await Promise.race([lookupParcelExemptions(normalizedPin), new Promise<null>(resolve => setTimeout(resolve, options.waitMs ?? 10_000, null).unref())])
      : { status: 'not_needed' as const, checkedAt: now.toISOString(), records: [] };
    if (lookup) baseResult.zeroTaxReview = buildZeroTaxReview(baseResult, lookup, exemptions);
    else baseResult.buildingFactsPending = true; // Still being looked up: the page asks again.
  }
  return baseResult;
}

// Called at server startup to purge any cached records written when the Treasurer
// scraper failed (Playwright not installed) — those records have paymentStatus='unknown'
// and no tax years, so they'd be served stale for 90 days without this cleanup.
export async function clearBadTaxCacheRecords(): Promise<void> {
  try {
    const { and, isNull, eq, or, sql } = await import('drizzle-orm');
    const deleted = await db
      .delete(propertyTaxCache)
      .where(
        and(
          eq(propertyTaxCache.paymentStatus, 'unknown'),
          isNull(propertyTaxCache.totalAnnualTaxAmount),
          or(
            isNull(propertyTaxCache.taxYearsJson),
            sql`${propertyTaxCache.taxYearsJson}::text = '[]'`,
          ),
        ),
      )
      .returning();
    if (deleted.length > 0) {
      console.log(`[STARTUP] Cleared ${deleted.length} bad property tax cache record(s) (unknown/empty from failed scrapes)`);
    }
  } catch (err: any) {
    console.error('[STARTUP] Failed to clear bad tax cache records:', err.message);
  }
}
