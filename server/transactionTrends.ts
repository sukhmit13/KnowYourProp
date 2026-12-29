import { condoExtras, countyRows, MARKET_SALE, median, quoted, salesFrom, type SaleRow } from './countySales';
import { classMeaning } from '../shared/assessorClasses';
import { HOUSE_SIZES, type HouseSizes } from '../shared/salePrices';

const CACHE_TTL = 14 * 24 * 60 * 60 * 1000;
/** Before COVID, so the trend shows both sides of it. */
const FIRST_YEAR = 2019;
/** A middle price from fewer sales than this says little, so none is given. */
export const FEWEST_FOR_MEDIAN = 5;

type CatKey = 'singleFamily' | 'unit2to6' | 'condo' | 'apartments' | 'commercial';
const CATEGORIES: CatKey[] = ['singleFamily', 'unit2to6', 'condo', 'apartments', 'commercial'];
type Counts = Record<CatKey, number>;

/**
 * The Assessor's classes (shared/assessorClasses.ts), sorted by what the building is.
 * Land, garages, minor improvements, co-ops, exempt and not-for-profit property are none of these.
 */
export function classifyClass(value: string): CatKey | null {
  const cls = String(value).trim().toUpperCase().replace(/[A-Z]$/, '');
  if (/^(20[2-9]|210|234|278|295)$/.test(cls)) return 'singleFamily';
  if (cls === '211') return 'unit2to6';
  if (cls === '299') return 'condo';
  if (/^(313|314|315|391|396|913|914|915|991|996)$/.test(cls)) return 'apartments';
  // Buildings with stores and apartments.
  if (/^(212|318|918)$/.test(cls)) return 'commercial';
  // Stores, offices, hotels and industrial. Bare land and leftovers such as paving or a tenant's garage are not buildings.
  if (/^[5-8]/.test(cls) && !/\bland$|minor|garage used|golf/i.test(classMeaning(cls) ?? 'land')) return 'commercial';
  return null;
}

export interface YearSnapshot extends Counts {
  year: number;
  total: number;
  medianPrice?: Partial<Record<CatKey, number | null>>;
}

export interface TransactionTrendsResult {
  zip: string;
  years: YearSnapshot[];
  /** House prices by size. Missing when the county did not give the sizes, and then asked for again. */
  houseSizes?: HouseSizes;
  isStale?: boolean;
  lastUpdated?: string;
}

export interface TransactionTrendsCache {
  read(zip: string): Promise<{ result: TransactionTrendsResult; fetchedAt: number } | null>;
  write(zip: string, result: TransactionTrendsResult, fetchedAt: number): Promise<void>;
}

const zipResultCache = new Map<string, { result: TransactionTrendsResult; fetchedAt: number }>();
const zipInflight = new Map<string, Promise<TransactionTrendsResult>>();
const zipRefreshInflight = new Map<string, Promise<TransactionTrendsResult>>();

/** Sales by year and kind of building. A sale of two kinds of building at once is in the total only. */
export function yearlySales(rows: SaleRow[], extras: Set<string>, lastYear: number): YearSnapshot[] {
  const years = Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const out = new Map(years.map((year) => [year, {
    snapshot: { year, singleFamily: 0, unit2to6: 0, condo: 0, apartments: 0, commercial: 0, total: 0 } as YearSnapshot,
    prices: { singleFamily: [], unit2to6: [], condo: [], apartments: [], commercial: [] } as Record<CatKey, number[]>,
  }]));
  for (const sale of salesFrom(rows, extras)) {
    const year = out.get(Number(sale.date.slice(0, 4)));
    const kinds = Array.from(new Set(sale.rows.map((row) => classifyClass(row.class)).filter((k): k is CatKey => !!k)));
    if (!year || !kinds.length) continue;
    year.snapshot.total++;
    if (kinds.length > 1) continue;
    year.snapshot[kinds[0]]++;
    if (sale.only) year.prices[kinds[0]].push(sale.price);
  }
  return Array.from(out.values()).map(({ snapshot, prices }) => ({
    ...snapshot,
    medianPrice: Object.fromEntries(CATEGORIES.map((k) => [k, prices[k].length >= FEWEST_FOR_MEDIAN ? median(prices[k]) : null])),
  }));
}

/** Houses sold on their own, by size, for the last three years. Sizes are today's, so a house that grew since its sale counts at its new size. */
export function pricesBySize(rows: SaleRow[], extras: Set<string>, sizes: Map<string, number>, lastYear: number): HouseSizes {
  const years = [lastYear - 2, lastYear - 1, lastYear];
  const sold = salesFrom(rows, extras).filter((sale) => sale.only && classifyClass(sale.only.class) === 'singleFamily');
  return { years, rows: HOUSE_SIZES.map(({ key, from, to }) => ({
    key, byYear: years.map((year) => {
      const prices = sold.filter((sale) => { const size = sizes.get(sale.only!.pin) ?? 0; return Number(sale.date.slice(0, 4)) === year && size >= from && size < to; }).map((sale) => sale.price);
      return { sales: prices.length, median: prices.length >= FEWEST_FOR_MEDIAN ? median(prices) : null };
    }),
  })) };
}

async function houseSizesOf(rows: SaleRow[], lastYear: number): Promise<Map<string, number>> {
  const pins = Array.from(new Set(rows.filter((row) => classifyClass(row.class) === 'singleFamily' && Number(row.sale_date.slice(0, 4)) > lastYear - 3).map((row) => row.pin)));
  const chunks = Array.from({ length: Math.ceil(pins.length / 200) }, (_, i) => pins.slice(i * 200, i * 200 + 200));
  const cards = (await Promise.all(chunks.map((chunk) => countyRows<{ pin: string; year: string; char_bldg_sf?: string }>('x54s-btds', {
    $select: 'pin,year,char_bldg_sf', $where: `pin in (${quoted(chunk)}) AND year >= ${lastYear - 1}`,
  }, 50_000)))).flat();
  const newest = new Map<string, { year: string; size: number }>();
  for (const card of cards) {
    const had = newest.get(card.pin), size = Number(card.char_bldg_sf) || 0;
    // A house and a coach house on one lot are two records, sold together.
    if (!had || card.year > had.year) newest.set(card.pin, { year: card.year, size });
    else if (card.year === had.year) had.size += size;
  }
  return new Map(Array.from(newest, ([pin, { size }]) => [pin, size]));
}

async function fetchZipTrends(zip: string): Promise<TransactionTrendsResult> {
  const today = new Date().toISOString().slice(0, 10);
  const [parcels, [newest]] = await Promise.all([
    countyRows<{ pin: string; nbhd_code?: string; township_code?: string }>('pabr-t5kh', { $select: 'pin,nbhd_code,township_code', $where: `zip_code='${zip}'` }),
    countyRows<{ day?: string }>('wvhk-k5uv', { $select: 'max(sale_date) as day', $where: `sale_date <= '${today}'` }),
  ]);
  const nbhds = new Set(parcels.map((p) => p.nbhd_code).filter((n): n is string => !!n));
  if (!nbhds.size) throw new Error(`No parcels were returned for ZIP ${zip}; its sales cannot be found`);
  // Deeds reach the county file weeks late, so a year counts as complete once sales from the next one appear.
  const lastYear = Number(newest?.day?.slice(0, 4)) - 1;
  if (!(lastYear > FIRST_YEAR)) throw new Error('Cook County gave no date for its newest sale');

  const [sales, ...extras] = await Promise.all([
    countyRows<SaleRow>('wvhk-k5uv', {
      $select: 'pin,class,sale_date,sale_price,doc_no,num_parcels_sale',
      $where: `nbhd in (${quoted(nbhds)}) AND sale_date >= '${FIRST_YEAR}-01-01' AND sale_date < '${lastYear + 1}-01-01' AND ${MARKET_SALE}`,
    }),
    ...Array.from(new Set(parcels.map((p) => p.township_code).filter((t): t is string => !!t))).map(condoExtras),
  ]);
  if (!sales.length) throw new Error(`Cook County returned no sales around ZIP ${zip}; cannot confirm zero sales`);
  const inZip = new Set(parcels.map((p) => p.pin));
  const garages = new Set<string>();
  extras.forEach((list) => list.forEach((pin) => garages.add(pin)));
  const here = sales.filter((row) => inZip.has(row.pin));
  const sizes = await houseSizesOf(here, lastYear).catch((error) => {
    console.error(`[TransactionTrends] ZIP ${zip} house sizes failed:`, error);
    return null;
  });
  return { zip, years: yearlySales(here, garages, lastYear), ...(sizes && { houseSizes: pricesBySize(here, garages, sizes, lastYear) }) };
}

function refreshZip(zip: string, cache?: TransactionTrendsCache): Promise<TransactionTrendsResult> {
  const inflight = zipRefreshInflight.get(zip);
  if (inflight) return inflight;
  const requestedAt = Date.now();
  const request = fetchZipTrends(zip)
    .then(async (result) => {
      // Start time is the ordering key for overlapping refreshes across instances.
      const fetchedAt = requestedAt;
      zipResultCache.set(zip, { result, fetchedAt });
      if (cache) {
        try {
          await cache.write(zip, result, fetchedAt);
        } catch (error) {
          console.error(`[TransactionTrends] ZIP ${zip} could not save shared cache:`, error);
        }
      }
      return result;
    })
    .catch((error) => {
      console.error(`[TransactionTrends] ZIP ${zip} transaction trends failed:`, error);
      throw error;
    })
    .finally(() => zipRefreshInflight.delete(zip));
  zipRefreshInflight.set(zip, request);
  return request;
}

export async function getTransactionTrends(zip: string, cache?: TransactionTrendsCache): Promise<TransactionTrendsResult> {
  const cached = zipResultCache.get(zip);
  if (cached?.result.houseSizes && Date.now() - cached.fetchedAt < CACHE_TTL) return cached.result;
  const inflight = zipInflight.get(zip);
  if (inflight) return inflight;

  const request = (async () => {
    let persisted: Awaited<ReturnType<TransactionTrendsCache['read']>> = null;
    try {
      persisted = cache ? await cache.read(zip) : null;
    } catch (error) {
      console.error(`[TransactionTrends] ZIP ${zip} shared cache read failed; using available source data:`, error);
      if (cached) {
        void refreshZip(zip, cache).catch(() => {});
        return {
          ...cached.result,
          isStale: true,
          lastUpdated: new Date(cached.fetchedAt).toISOString(),
        };
      }
      return refreshZip(zip, cache);
    }
    if (persisted) {
      const valid = persisted.result?.zip === zip
        && Array.isArray(persisted.result.years)
        && persisted.result.years[0]?.year === FIRST_YEAR
        && !!persisted.result.houseSizes
        && persisted.result.years.every((year) => typeof year.unit2to6 === 'number');
      if (!valid) {
        console.error(`[TransactionTrends] ZIP ${zip} shared cache has an invalid response; fetching again`);
      } else if (Number.isFinite(persisted.fetchedAt)) {
        if (Date.now() - persisted.fetchedAt < CACHE_TTL) {
          zipResultCache.set(zip, persisted);
          return persisted.result;
        }
        // Answer immediately from the last successful source snapshot while
        // revalidating in the background. Never present it as live data.
        void refreshZip(zip, cache).catch(() => {});
        return {
          ...persisted.result,
          isStale: true,
          lastUpdated: new Date(persisted.fetchedAt).toISOString(),
        };
      }
    }
    return refreshZip(zip, cache);
  })()
    .finally(() => zipInflight.delete(zip));
  zipInflight.set(zip, request);
  return request;
}
