import { condoExtras, countyRows, MARKET_SALE, median, quoted, salesFrom, type SaleRow } from './countySales';

const CACHE_TTL = 14 * 24 * 60 * 60 * 1000;
const compsCache = new Map<string, { data: CompsResult; ts: number }>();

export interface ComparableSale {
  pin: string;
  address: string;
  salePrice: number;
  saleDate: string;
  sqft: number | null;
  beds: number | null;
  fullBaths: number | null;
  halfBaths: number | null;
  distanceMiles: number;
  pricePerSqft: number | null;
  similarityScore: number;
  propertyClass: string;
  buyerName: string | null;
}

export interface MarketAnalysis {
  estimatedValue: number | null;
  medianSalePrice: number | null;
  medianPricePerSqft: number | null;
  priceRange: { low: number; high: number } | null;
  basedOnComps: number;
  confidence: 'High' | 'Medium' | 'Low' | 'None';
}

export interface CompsResult {
  comparables: ComparableSale[];
  marketAnalysis: MarketAnalysis;
  searchParams: { radiusMiles: number; monthsBack: number; propertyClass: string };
  totalCandidates: number;
  error: string | null;
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3959;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface Parcel { pin: string; lat: string; lon: string; nbhd_code?: string; township_code?: string }
interface Building { sqft: number | null; beds: number | null; fullBaths: number | null; halfBaths: number | null }

/** Every parcel of this class in the square around the point. The circle is cut out of it afterwards. */
function parcelsAround(lat: number, lng: number, miles: number, propertyClass: string): Promise<Parcel[]> {
  const up = miles / 68.7, across = miles / (69.17 * Math.cos((lat * Math.PI) / 180));
  return countyRows<Parcel>('pabr-t5kh', {
    $select: 'pin,lat,lon,nbhd_code,township_code',
    $where: `class='${propertyClass}' AND lat between '${lat - up}' and '${lat + up}' AND lon between '${lng - across}' and '${lng + across}'`,
  });
}

const count = (value: unknown) => (Number(value) > 0 ? Math.round(Number(value)) : null);

/** Size, bedrooms and baths from the Assessor's newest record. Land and commercial buildings have none there. */
async function buildings(pins: string[], propertyClass: string): Promise<Map<string, Building>> {
  const condo = propertyClass === '299';
  if (!condo && !propertyClass.startsWith('2')) return new Map();
  const since = new Date().getFullYear() - 2;
  const chunks = Array.from({ length: Math.ceil(pins.length / 150) }, (_, i) => pins.slice(i * 150, i * 150 + 150));
  const rows = (await Promise.all(chunks.map((chunk) => countyRows(condo ? '3r7i-mrz4' : 'x54s-btds', {
    $select: condo ? 'pin,year,char_unit_sf,char_bedrooms,char_full_baths,char_half_baths' : 'pin,year,card,char_bldg_sf,char_beds,char_fbath,char_hbath',
    $where: `pin in (${quoted(chunk)}) AND year >= ${since}`, $order: 'year DESC',
  }, 50_000, 4000)))).flat();
  const newest = new Map<string, any[]>();
  for (const row of rows) {
    const same = newest.get(row.pin);
    if (!same) newest.set(row.pin, [row]);
    else if (same[0].year === row.year) same.push(row);
  }
  // A house and a coach house on one lot are two records of one property, and were sold together.
  const sum = (list: any[], field: string) => count(list.reduce((n, row) => n + (Number(row[field]) || 0), 0));
  return new Map(Array.from(newest, ([pin, list]) => [pin, condo
    ? { sqft: count(list[0].char_unit_sf), beds: count(list[0].char_bedrooms), fullBaths: count(list[0].char_full_baths), halfBaths: count(list[0].char_half_baths) }
    : { sqft: sum(list, 'char_bldg_sf'), beds: sum(list, 'char_beds'), fullBaths: sum(list, 'char_fbath'), halfBaths: sum(list, 'char_hbath') }]));
}

async function addressesOf(pins: string[]): Promise<Map<string, string>> {
  if (!pins.length) return new Map();
  const rows = await countyRows<{ pin: string; prop_address_full?: string }>('3723-97qp', {
    $select: 'pin,prop_address_full', $where: `pin in (${quoted(pins)}) AND year >= ${new Date().getFullYear() - 3}`, $order: 'year DESC',
  }, 1000, 2500);
  const found = new Map<string, string>();
  for (const row of rows) if (row.prop_address_full && !found.has(row.pin)) found.set(row.pin, titleCase(row.prop_address_full));
  return found;
}

function emptyResult(propertyClass: string, radiusMiles: number, monthsBack: number, error: string | null = null): CompsResult {
  return {
    comparables: [],
    marketAnalysis: { estimatedValue: null, medianSalePrice: null, medianPricePerSqft: null, priceRange: null, basedOnComps: 0, confidence: 'None' },
    searchParams: { radiusMiles, monthsBack, propertyClass },
    totalCandidates: 0,
    error,
  };
}

const MAX_RADIUS = 3.0;
const RADIUS_STEP = 0.25;

export async function getComparableSales(
  lat: number,
  lng: number,
  propertyClass: string,
  sqft: number | null,
  beds: number | null,
  baths: number | null,
  radiusMiles = 0.75,
  monthsBack = 18
): Promise<CompsResult> {
  if (!/^[0-9A-Z]{2,4}$/i.test(propertyClass)) throw new Error('Unknown property class');
  const cacheKey = [lat.toFixed(4), lng.toFixed(4), propertyClass, sqft, beds, baths, radiusMiles, monthsBack].join(',');
  const cached = compsCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;

  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - monthsBack);
  const since = startDate.toISOString().split('T')[0];

  /** Sales of one property of this class within the distance. */
  const salesWithin = async (miles: number) => {
    const parcels = await parcelsAround(lat, lng, miles, propertyClass);
    const where = new Map(parcels.map((p) => [p.pin, haversine(lat, lng, Number(p.lat), Number(p.lon))]));
    const nbhds = new Set(parcels.map((p) => p.nbhd_code).filter((n): n is string => !!n));
    if (!nbhds.size) return [];
    const townships = Array.from(new Set(parcels.map((p) => p.township_code).filter((t): t is string => !!t)));
    const [rows, ...extras] = await Promise.all([
      countyRows<SaleRow>('wvhk-k5uv', {
        $select: 'pin,class,sale_date,sale_price,buyer_name,doc_no,num_parcels_sale',
        $where: `nbhd in (${quoted(nbhds)}) AND class in ('${propertyClass}','201') AND sale_date > '${since}' AND sale_price > 50000 AND ${MARKET_SALE}`,
        $order: 'sale_date DESC',
      }),
      ...(propertyClass === '299' ? townships.map(condoExtras) : []),
    ]);
    const garages = new Set<string>();
    extras.forEach((list) => list.forEach((pin) => garages.add(pin)));
    return salesFrom(rows, garages).flatMap((sale) => {
      const distance = sale.only && where.get(sale.only.pin);
      return sale.only && distance != null && distance <= miles ? [{ sale, pin: sale.only.pin, distance }] : [];
    });
  };

  let found: Awaited<ReturnType<typeof salesWithin>>;
  try {
    found = await salesWithin(radiusMiles);
    if (!found.length && radiusMiles < MAX_RADIUS) found = await salesWithin(MAX_RADIUS);
  } catch (err) {
    console.error('[COMPS] Sales fetch error:', err);
    return emptyResult(propertyClass, radiusMiles, monthsBack, 'Sales data could not be retrieved from Cook County. This does not mean there were no sales.');
  }

  // The nearest distance, in quarter-mile steps, with at least one sale.
  let searchRadius = radiusMiles;
  while (searchRadius < MAX_RADIUS && !found.some((f) => f.distance <= searchRadius)) searchRadius = Math.min(MAX_RADIUS, searchRadius + RADIUS_STEP);
  const nearby = found.filter((f) => f.distance <= searchRadius);
  if (!nearby.length) {
    const none = emptyResult(propertyClass, searchRadius, monthsBack);
    compsCache.set(cacheKey, { data: none, ts: Date.now() });
    return none;
  }

  let error: string | null = null;
  const details = await buildings(Array.from(new Set(nearby.map((f) => f.pin))), propertyClass).catch((err) => {
    console.error('[COMPS] Building records error:', err);
    error = 'Building sizes could not be retrieved from Cook County, so sales are ranked by distance and date only.';
    return new Map<string, Building>();
  });

  const joined: ComparableSale[] = nearby.map(({ sale, pin, distance }) => {
    const building = details.get(pin);
    const comp = { sqft: building?.sqft ?? null, beds: building?.beds ?? null, fullBaths: building?.fullBaths ?? null, halfBaths: building?.halfBaths ?? null };
    let score = 100;
    // Farther away counts against a comp more.
    score -= distance <= 0.25 ? 5 : distance <= 0.5 ? 10 : distance <= 0.75 ? 15 : distance <= 1.0 ? 20 : distance <= 1.5 ? 25 : 30;
    if (sqft && comp.sqft) score -= (Math.abs(sqft - comp.sqft) / sqft) * 40;
    if (beds !== null && comp.beds !== null) score -= Math.abs(beds - comp.beds) * 8;
    if (baths !== null && comp.fullBaths !== null) score -= Math.abs(baths - comp.fullBaths) * 5;
    score -= ((Date.now() - new Date(sale.date).getTime()) / 86400000 / 30) * 1.5;
    return {
      pin, address: '', salePrice: sale.price, saleDate: sale.date, ...comp,
      distanceMiles: Math.round(distance * 100) / 100,
      pricePerSqft: comp.sqft ? Math.round(sale.price / comp.sqft) : null,
      similarityScore: Math.max(0, Math.round(score)),
      propertyClass, buyerName: sale.buyer,
    };
  });
  joined.sort((a, b) => b.similarityScore - a.similarityScore || a.distanceMiles - b.distanceMiles);
  const topComps = joined.slice(0, 10);
  const addresses = await addressesOf(topComps.map((c) => c.pin)).catch(() => new Map<string, string>());
  for (const comp of topComps) comp.address = addresses.get(comp.pin) ?? '';

  const prices = topComps.map(c => c.salePrice).filter(Boolean);
  const ppsfList = topComps.map(c => c.pricePerSqft).filter((v): v is number => v !== null);

  const medianPrice = prices.length ? median(prices) : null;
  const medianPpsf = ppsfList.length ? median(ppsfList) : null;
  const estimatedValue = medianPpsf && sqft ? Math.round((medianPpsf * sqft) / 1000) * 1000 : null;

  const avgScore = topComps.length ? topComps.reduce((s, c) => s + c.similarityScore, 0) / topComps.length : 0;
  const confidence: MarketAnalysis['confidence'] =
    topComps.length >= 5 && avgScore >= 55 ? 'High' :
    topComps.length >= 3 && avgScore >= 40 ? 'Medium' :
    topComps.length > 0 ? 'Low' : 'None';

  const result: CompsResult = {
    comparables: topComps,
    marketAnalysis: {
      estimatedValue,
      medianSalePrice: medianPrice,
      medianPricePerSqft: medianPpsf,
      priceRange: prices.length ? { low: Math.min(...prices), high: Math.max(...prices) } : null,
      basedOnComps: topComps.length,
      confidence,
    },
    searchParams: { radiusMiles: searchRadius, monthsBack, propertyClass },
    totalCandidates: joined.length,
    error,
  };

  if (!error) compsCache.set(cacheKey, { data: result, ts: Date.now() });
  console.log(`[COMPS] Done — ${topComps.length} comps, confidence=${confidence}`);
  return result;
}

function titleCase(str: string): string {
  return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
