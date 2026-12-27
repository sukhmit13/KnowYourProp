import { cardUnits, residentialUnits } from '../shared/propertyUnits';
import { condoExtras, countyRows, MARKET_SALE, median, quoted, salesFrom, type SaleRow } from './countySales';
import { otherParcels, saleItems, stateRecordUrl, stateSalesAround, worthNoting, type StateSale } from './stateSales';

const CACHE_TTL = 14 * 24 * 60 * 60 * 1000;
const compsCache = new Map<string, { data: CompsResult; ts: number }>();

export interface CompPermit { type: 'Renovation' | 'New Construction'; date: string; cost: number | null }
export interface ComparableSale {
  pin: string;
  address: string;
  salePrice: number;
  saleDate: string;
  sqft: number | null;
  beds: number | null;
  fullBaths: number | null;
  halfBaths: number | null;
  /** Homes across every building on the lot, and how many buildings that is. */
  units: number | null;
  buildings: number | null;
  /** Homes on the sale filing, when that is not the county's number. Such a sale is not matched by units. */
  filedUnits: number | null;
  distanceMiles: number;
  pricePerSqft: number | null;
  pricePerUnit: number | null;
  propertyClass: string;
  buyerName: string | null;
  /** Same number of homes, or close in size where homes do not apply. */
  alike: boolean;
  /** Why the sale is shown but not counted, such as a bank selling. */
  kind: string | null;
  /** Null when the county's file was used, which does not say. */
  advertised: boolean | null;
  work: string | null;
  /** The part of the price that was not for the building, and what the form calls it. */
  other: { amount: number; items: string | null } | null;
  /** City renovation and new-construction permits, newest first. Null when they could not be checked. */
  permits: CompPermit[] | null;
  recordUrl: string | null;
}

export interface MarketAnalysis {
  medianSalePrice: number | null;
  medianPricePerSqft: number | null;
  medianPricePerUnit: number | null;
  /** The middle half of the prices, or lowest to highest when there are under eight. */
  priceRange: { low: number; high: number; middleHalf: boolean } | null;
  /** How many sales the figures rest on, and what those sales have in common with the property. */
  basedOnComps: number;
  basis: 'units' | 'size' | 'class';
  /** Shown but not counted. */
  notCounted: number;
}

export interface CompsResult {
  comparables: ComparableSale[];
  marketAnalysis: MarketAnalysis;
  searchParams: { radiusMiles: number; monthsBack: number; propertyClass: string };
  subject: { units: number | null; buildings: number | null; sqft: number | null };
  totalCandidates: number;
  source: 'state' | 'county';
  /** The newest filing read. */
  through: string | null;
  error: string | null;
}

export interface Subject { sqft?: number | null; beds?: number | null; baths?: number | null; units?: number | null; buildings?: number | null; pin?: string | null }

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
interface Building { sqft: number | null; beds: number | null; fullBaths: number | null; halfBaths: number | null; units: number | null; buildings: number | null }

/** Every parcel of this class in the square around the point. The circle is cut out of it afterwards. */
function parcelsAround(lat: number, lng: number, miles: number, propertyClass: string): Promise<Parcel[]> {
  const up = miles / 68.7, across = miles / (69.17 * Math.cos((lat * Math.PI) / 180));
  return countyRows<Parcel>('pabr-t5kh', {
    $select: 'pin,lat,lon,nbhd_code,township_code',
    $where: `class='${propertyClass}' AND lat between '${lat - up}' and '${lat + up}' AND lon between '${lng - across}' and '${lng + across}'`,
  });
}

const parts = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
const count = (value: unknown) => (Number(value) > 0 ? Math.round(Number(value)) : null);

/** Size, bedrooms and baths from the Assessor's newest record. Land and commercial buildings have none there. */
async function buildings(pins: string[], propertyClass: string): Promise<Map<string, Building>> {
  const condo = propertyClass === '299';
  if (!condo && !propertyClass.startsWith('2')) return new Map();
  const since = new Date().getFullYear() - 2;
  const rows = (await Promise.all(parts(pins, 150).map((chunk) => countyRows(condo ? '3r7i-mrz4' : 'x54s-btds', {
    $select: condo ? 'pin,year,char_unit_sf,char_bedrooms,char_full_baths,char_half_baths' : 'pin,year,card,class,char_bldg_sf,char_beds,char_fbath,char_hbath,char_apts,char_use,char_ncu',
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
    ? { sqft: count(list[0].char_unit_sf), beds: count(list[0].char_bedrooms), fullBaths: count(list[0].char_full_baths), halfBaths: count(list[0].char_half_baths), units: null, buildings: null }
    : { sqft: sum(list, 'char_bldg_sf'), beds: sum(list, 'char_beds'), fullBaths: sum(list, 'char_fbath'), halfBaths: sum(list, 'char_hbath'),
        units: residentialUnits(list.map((card) => ({ propertyClass: card.class ?? null, ...cardUnits(card) }) as any), null).dwellings, buildings: list.length }]));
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

const MAX_RADIUS = 3.0;
const RADIUS_STEP = 0.25;
const LISTED = 10;
/** Fewer alike sales than this and the figures use every nearby sale of the class. */
const ENOUGH = 5;
/** With more of the price than this going to equipment or goodwill, price per square foot would mislead. */
const MOSTLY_BUILDING = 0.1;
const YEAR = 365 * 86_400_000;

interface Found { pin: string; distance: number; date: string; price: number; buyer: string | null; filing: StateSale | null }

/** A price recorded again on the same parcel within a year is usually the same sale. */
export function withoutRepeats(sales: Found[]): Found[] {
  const kept: Found[] = [];
  for (const sale of [...sales].sort((a, b) => a.date.localeCompare(b.date)))
    if (!kept.some((k) => k.pin === sale.pin && k.price === sale.price && Date.parse(sale.date) - Date.parse(k.date) <= YEAR)) kept.push(sale);
  return kept;
}

/** The middle half of a list, lowest to highest when it is short. */
export function priceRange(prices: number[]): MarketAnalysis['priceRange'] {
  if (!prices.length) return null;
  const s = [...prices].sort((a, b) => a - b), at = (p: number) => s[Math.round((s.length - 1) * p)];
  return s.length >= 8 ? { low: at(0.25), high: at(0.75), middleHalf: true } : { low: s[0], high: s[s.length - 1], middleHalf: false };
}

export async function getComparableSales(lat: number, lng: number, propertyClass: string, subject: Subject = {}, radiusMiles = 0.75, monthsBack = 18): Promise<CompsResult> {
  if (!/^[0-9A-Z]{2,4}$/i.test(propertyClass)) throw new Error('Unknown property class');
  const { sqft = null, beds = null, baths = null, units = null, buildings: lots = null } = subject;
  const own = (subject.pin ?? '').replace(/\D/g, '');
  const cacheKey = [lat.toFixed(4), lng.toFixed(4), propertyClass, sqft, beds, baths, units, lots, own, radiusMiles, monthsBack].join(',');
  const cached = compsCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;

  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - monthsBack);
  const since = startDate.toISOString().split('T')[0];
  const none = (radius: number, source: CompsResult['source'], through: string | null, error: string | null): CompsResult => ({
    comparables: [], totalCandidates: 0, source, through, error, subject: { units, buildings: lots, sqft },
    marketAnalysis: { medianSalePrice: null, medianPricePerSqft: null, medianPricePerUnit: null, priceRange: null, basedOnComps: 0, basis: 'class', notCounted: 0 },
    searchParams: { radiusMiles: radius, monthsBack, propertyClass },
  });

  let source: CompsResult['source'] = 'state', through: string | null = null;

  // Building records are asked for as soon as the parcels are known, while the rest of the sale is still being read.
  let records: Promise<Map<string, Building>> | null = null;
  const readBuildings = (pins: string[]) => { records = buildings(Array.from(new Set(pins)), propertyClass); records.catch(() => {}); };

  /** Sales of one property of this class within the distance. The state's filings first; the county's own file if the state does not answer. */
  const salesWithin = async (miles: number): Promise<Found[]> => {
    const parcels = await parcelsAround(lat, lng, miles, propertyClass);
    const where = new Map(parcels.map((p) => [p.pin, haversine(lat, lng, Number(p.lat), Number(p.lon))]));
    const inCircle = (pin: string) => (where.get(pin) ?? Infinity) <= miles;
    if (!parcels.length) return [];
    const townships = Array.from(new Set(parcels.map((p) => p.township_code).filter((t): t is string => !!t)));
    const garages = propertyClass === '299' ? Promise.all(townships.map(condoExtras)).then((lists) => new Set(lists.flatMap((list) => Array.from(list)))) : Promise.resolve(new Set<string>());
    garages.catch(() => {});
    try {
      const all = await stateSalesAround(Array.from(where.keys()).filter(inCircle));
      const sales = all.filter((s) => s.date > since && !s.notMarket && inCircle(s.pin));
      readBuildings(sales.map((s) => s.pin));
      const several = sales.filter((s) => s.parcels > 1 && s.parcels <= 4);
      const extraPins = await otherParcels(several.map((s) => s.id));
      const spaces = await garages;
      const pins = Array.from(new Set(Array.from(extraPins.values()).flat())).filter((pin) => !spaces.has(pin));
      const classes = new Map((await Promise.all(parts(pins, 150).map((part) => countyRows<{ pin: string; class: string }>('pabr-t5kh', { $select: 'pin,class', $where: `pin in (${quoted(part)})` })))).flat().map((r) => [r.pin, r.class]));
      source = 'state';
      through = all.reduce((d, s) => (s.recorded > d ? s.recorded : d), '') || null;
      return withoutRepeats(sales.flatMap((filing) => {
        const covered = [filing.pin, ...(extraPins.get(filing.id) ?? []).filter((pin) => pin !== filing.pin)];
        // A garage or a condo parking space comes along with a home. Anything else makes it one price for several properties.
        const homes = covered.filter((pin) => !spaces.has(pin) && !['201', '301'].includes(classes.get(pin) ?? ''));
        if (homes.length !== 1 || covered.length < filing.parcels || !inCircle(homes[0])) return [];
        return [{ pin: homes[0], distance: where.get(homes[0])!, date: filing.date, price: filing.price, buyer: null, filing }];
      }));
    } catch (err) {
      console.error('[COMPS] State filings not read, using the county file:', (err as Error).message);
    }
    const nbhds = new Set(parcels.map((p) => p.nbhd_code).filter((n): n is string => !!n));
    if (!nbhds.size) return [];
    const rows = await countyRows<SaleRow>('wvhk-k5uv', {
      $select: 'pin,class,sale_date,sale_price,buyer_name,doc_no,num_parcels_sale',
      $where: `nbhd in (${quoted(nbhds)}) AND class in ('${propertyClass}','201') AND sale_date > '${since}' AND sale_price > 50000 AND ${MARKET_SALE}`,
      $order: 'sale_date DESC',
    });
    source = 'county';
    through = null;
    const list = salesFrom(rows, await garages).flatMap((sale) =>
      sale.only && inCircle(sale.only.pin) ? [{ pin: sale.only.pin, distance: where.get(sale.only.pin)!, date: sale.date.slice(0, 10), price: sale.price, buyer: sale.buyer, filing: null }] : []);
    readBuildings(list.map((sale) => sale.pin));
    return list;
  };

  let found: Found[];
  try {
    found = await salesWithin(radiusMiles);
    if (!found.length && radiusMiles < MAX_RADIUS) found = await salesWithin(MAX_RADIUS);
  } catch (err) {
    console.error('[COMPS] Sales fetch error:', err);
    return none(radiusMiles, source, null, 'Sales data could not be retrieved from Cook County. This does not mean there were no sales.');
  }
  // The property's own sale is in its ownership history, and is not a comparison.
  found = found.filter((f) => f.pin !== own);

  // The nearest distance, in quarter-mile steps, with at least one sale.
  let searchRadius = radiusMiles;
  while (searchRadius < MAX_RADIUS && !found.some((f) => f.distance <= searchRadius)) searchRadius = Math.min(MAX_RADIUS, searchRadius + RADIUS_STEP);
  const nearby = found.filter((f) => f.distance <= searchRadius);
  if (!nearby.length) {
    const nothing = none(searchRadius, source, through, null);
    if (source === 'state') compsCache.set(cacheKey, { data: nothing, ts: Date.now() });
    return nothing;
  }

  let error: string | null = null;
  const details = await (records ?? Promise.resolve(new Map<string, Building>())).catch((err) => {
    console.error('[COMPS] Building records error:', err);
    error = 'Building sizes could not be retrieved from Cook County, so sales are ranked by distance and date only.';
    return new Map<string, Building>();
  });

  const within = (a: number, b: number, share: number) => Math.abs(a - b) <= a * share;
  const byUnits = units != null && units >= 2;
  const joined = nearby.map(({ pin, distance, date, price, buyer, filing }) => {
    const building = details.get(pin);
    const size = building?.sqft ?? null, homes = building?.units ?? filing?.units ?? null;
    // The two records agree on about four in five buildings. Where they differ, neither is reliably the right one.
    const differs = !!(building?.units && filing?.units && building.units !== filing.units);
    const alike = byUnits ? homes != null && !differs && (units! <= 6 ? homes === units : within(units!, homes, 0.25)) : !!(sqft && size && within(sqft, size, 0.25));
    let score = 100;
    // Farther away counts against a comp more.
    score -= distance <= 0.25 ? 5 : distance <= 0.5 ? 10 : distance <= 0.75 ? 15 : distance <= 1.0 ? 20 : distance <= 1.5 ? 25 : 30;
    if (sqft && size) score -= (Math.abs(sqft - size) / sqft) * 40;
    if (beds != null && building?.beds != null) score -= Math.abs(beds - building.beds) * 8;
    if (baths != null && building?.fullBaths != null) score -= Math.abs(baths - building.fullBaths) * 5;
    // A coach house in back sells like another two-building lot.
    if (lots != null && building?.buildings != null && (lots > 1) !== (building.buildings > 1)) score -= 15;
    score -= ((Date.now() - new Date(date).getTime()) / 86400000 / 30) * 1.5;
    const split = filing && filing.other > filing.price * MOSTLY_BUILDING;
    const comp: ComparableSale = {
      pin, address: '', salePrice: price, saleDate: date, sqft: size, beds: building?.beds ?? null, fullBaths: building?.fullBaths ?? null, halfBaths: building?.halfBaths ?? null,
      units: homes, buildings: building?.buildings ?? null, filedUnits: differs ? filing!.units : null,
      distanceMiles: Math.round(distance * 100) / 100,
      pricePerSqft: size && !split ? Math.round(price / size) : null,
      pricePerUnit: homes && homes >= 2 && !split && !differs ? Math.round(price / homes) : null,
      propertyClass, buyerName: buyer, alike, kind: filing?.kind ?? null, advertised: filing ? filing.advertised : null, work: filing?.work ?? null,
      other: filing && worthNoting(filing) ? { amount: filing.other, items: null } : null, permits: null, recordUrl: filing ? stateRecordUrl(filing.id) : null,
    };
    return { comp, score, filing };
  });
  joined.sort((a, b) => Number(b.comp.alike) - Number(a.comp.alike) || b.score - a.score || a.comp.distanceMiles - b.comp.distanceMiles);
  const top = joined.slice(0, LISTED);
  const [addresses, items, permits] = await Promise.all([
    addressesOf(top.filter((t) => !t.filing?.street).map((t) => t.comp.pin)).catch(() => new Map<string, string>()),
    saleItems(top.flatMap((t) => (t.comp.other ? [t.filing!.id] : []))).catch(() => new Map<string, string | null>()),
    import('./permits').then(({ workNear }) => workNear(top.map((t) => ({ pin: t.comp.pin, address: t.filing?.street ?? '' })), `${startDate.getFullYear() - 5}-01-01`))
      .catch((err) => { console.error('[COMPS] City permits not read:', err.message); return null; }),
  ]);
  for (const { comp, filing } of top) {
    comp.address = addresses.get(comp.pin) ?? titleCase(shortStreet(filing?.street ?? ''));
    if (comp.other) comp.other.items = items.get(filing!.id) ?? null;
    comp.permits = permits?.get(comp.pin) ?? null;
  }

  // The figures use every alike sale, not only the ones listed. A bank or court selling is not what an ordinary buyer pays.
  const ordinary = joined.map((j) => j.comp).filter((c) => !c.kind), alike = ordinary.filter((c) => c.alike);
  const counted = alike.length >= ENOUGH ? alike : ordinary;
  // Stores, offices and big buildings of any size have no typical price; and two figures are not a middle.
  const mixed = counted !== alike && !propertyClass.startsWith('2');
  const middle = (values: (number | null)[]) => { const known = values.filter((v): v is number => v !== null); return known.length < 3 ? null : median(known); };
  const result: CompsResult = {
    comparables: top.map((t) => t.comp),
    marketAnalysis: {
      medianSalePrice: mixed ? null : middle(counted.map((c) => c.salePrice)), medianPricePerSqft: middle(counted.map((c) => c.pricePerSqft)), medianPricePerUnit: !byUnits ? null : middle(counted.map((c) => c.pricePerUnit)),
      priceRange: priceRange(counted.map((c) => c.salePrice)), basedOnComps: counted.length,
      basis: counted === alike ? (byUnits ? 'units' : 'size') : 'class', notCounted: joined.length - ordinary.length,
    },
    searchParams: { radiusMiles: searchRadius, monthsBack, propertyClass }, subject: { units, buildings: lots, sqft },
    totalCandidates: joined.length, source, through, error,
  };
  if (!error && permits && source === 'state') compsCache.set(cacheKey, { data: result, ts: Date.now() });
  return result;
}

/** Filings spell streets however the filer typed them: "2333 WEST HURON STREET" is 2333 W HURON ST everywhere else. */
const SHORT: Record<string, string> = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', STREET: 'ST', AVENUE: 'AVE', BOULEVARD: 'BLVD', DRIVE: 'DR', ROAD: 'RD', PLACE: 'PL', COURT: 'CT', PARKWAY: 'PKWY', TERRACE: 'TER' };
export const shortStreet = (street: string) => street.toUpperCase().trim().split(/\s+/).map((word) => word.replace(/[.,]+$/, ''))
  // A direction counts only straight after the number, and a street type only after the name: 10 N West St.
  .map((word, i) => (i === 1 || (i > 2 && !/^(NORTH|SOUTH|EAST|WEST)$/.test(word)) ? SHORT[word] ?? word : word)).join(' ');

function titleCase(str: string): string {
  return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
