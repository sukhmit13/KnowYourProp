import { addressUnit, withoutAddressUnit } from '../shared/addressUnit';
import { isVacantClass } from '../shared/assessorClasses';
import { askCounty } from './askCounty';
import { findCityAddress } from './cityAddress';
import { countyStreet, countyStreetNames, sameCountyStreet, type CountyStreet } from './countyStreet';

/**
 * Finds the lot when the county does not list it under the address that was typed.
 * A corner building often has an address on each street, but the county files it under one.
 */
const COUNTY = 'https://datacatalog.cookcountyil.gov/resource';
const CITY_LOTS = 'https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query';

export interface AddressMatch {
  pin: string;
  /** listed: the county ties this address to the lot. lot: the address stands on it. */
  how: 'listed' | 'lot';
  /** The address the county files the lot under. */
  filedAs: string | null;
  /** Each condo has its own PIN, so the building's old PIN is not an answer. */
  condo: boolean;
}

async function rows(url: string): Promise<any[]> {
  const response = await askCounty(url);
  const data = response.ok ? await response.json() : null;
  return Array.isArray(data) ? data : data?.features?.map((feature: any) => feature.attributes) ?? [];
}
const county = (dataset: string, params: Record<string, string>) => rows(`${COUNTY}/${dataset}.json?${new URLSearchParams(params)}`);
const quoted = (values: string[]) => values.map(value => `'${value.replace(/'/g, "''")}'`).join(',');

/** The county's address file lists every address on a lot, not just the one it files the lot under. */
async function listedPins(street: CountyStreet): Promise<string[]> {
  const found = await county('78yw-iddh', {
    $select: 'pin,cmpaddabrv', $limit: '200',
    $where: `placename='Chicago' AND add_number='${street.houseNumber}'${street.direction ? ` AND lst_predir='${street.direction}'` : ''} AND st_name in (${quoted(countyStreetNames(street.name))})`,
  });
  return found.filter(row => sameCountyStreet(String(row.cmpaddabrv ?? ''), street) === 'same').map(row => String(row.pin ?? ''));
}

/** The lot a point stands on, from the City's lot map. Never the nearest one. */
async function lotPins(point: { lat: number; lon: number }): Promise<string[]> {
  return (await rows(`${CITY_LOTS}?${new URLSearchParams({
    geometry: `${point.lon},${point.lat}`, geometryType: 'esriGeometryPoint', inSR: '4326',
    outFields: 'PIN14', returnGeometry: 'false', f: 'json',
  })}`)).map(row => String(row.PIN14 ?? ''));
}

/**
 * Several parcels at one address, such as a house and its side lot: the ones with a building, then the
 * one the county marks "HSE". Otherwise the map point decides, and it can fall on either lot.
 */
export async function mainParcels<T>(parcels: T[], pinOf: (parcel: T) => string | null, isHouse: (parcel: T) => boolean): Promise<T[]> {
  if (parcels.length < 2) return parcels;
  const pins = parcels.map(pinOf).filter((pin): pin is string => /^\d{14}$/.test(pin ?? '')).slice(0, 200);
  const active: any[] = pins.length ? await county('pabr-t5kh', { $select: 'pin,class', $where: `pin in (${quoted(pins)})`, $limit: '200' }) : [];
  const classes = new Map(active.map(row => [row.pin, row.class]));
  const built = parcels.filter(parcel => { const kind = classes.get(pinOf(parcel) ?? ''); return kind && !isVacantClass(kind); });
  const kept = built.length ? built : parcels;
  const houses = kept.filter(isHouse);
  return houses.length ? houses : kept;
}

/** Lots get split, joined and turned into condos, so a PIN counts only if the county still uses it. */
async function current(pins: string[], how: AddressMatch['how']): Promise<AddressMatch | null> {
  const valid = Array.from(new Set(pins.filter(pin => /^\d{14}$/.test(pin))));
  const lots = Array.from(new Set(valid.map(pin => pin.slice(0, 10))));
  if (!lots.length) return null;
  const [active, filed] = await Promise.all([
    county('pabr-t5kh', { $select: 'pin,class', $where: `pin10 in (${quoted(lots)})`, $order: 'pin', $limit: '1000' }),
    county('3723-97qp', { $select: 'pin,prop_address_full', $where: `pin10 in (${quoted(lots)})`, $order: 'year DESC', $limit: '1000' }),
  ]);
  const here = active.filter(item => valid.includes(item.pin));
  const row = here.find(item => !isVacantClass(item.class)) ?? here[0] ?? active.find(item => String(item.class) === '299');
  if (!row) return null;
  const condo = String(row.class) === '299' && !valid.includes(row.pin);
  const address = filed.find(item => item.pin === row.pin)?.prop_address_full;
  return { pin: row.pin, how, condo, filedAs: address ? withoutAddressUnit(String(address)) : null };
}

export interface FiledParcels {
  /** Parcels the county files under this exact address now. A building and its side lot are often two. */
  now: { pin: string; address: string }[];
  /** PINs it used to file here that are no longer in use, with the last year each was listed. */
  former: { pin: string; year: number }[];
}

/** Every parcel the county files, or used to file, under exactly this address. */
export async function filedParcels(street: CountyStreet): Promise<FiledParcels> {
  if (!street.direction || !street.suffix) return { now: [], former: [] };
  const spelled = countyStreetNames(street.name).flatMap(name => {
    const base = `${street.houseNumber} ${street.direction} ${name} ${street.suffix}`;
    // The county marks the lot with the house on it "HSE" when a side lot has the same address.
    return [base, `${base} HSE`];
  });
  const filed = await county('3723-97qp', {
    $select: 'pin,prop_address_full,max(year) as year', $group: 'pin,prop_address_full', $order: 'year DESC', $limit: '200',
    $where: `prop_address_city_name='CHICAGO' AND prop_address_full in (${quoted(spelled)})`,
  });
  const latest = filed.filter((row, index) => filed.findIndex(item => item.pin === row.pin) === index);
  if (!latest.length) return { now: [], former: [] };
  const active = new Set((await county('pabr-t5kh', { $select: 'pin', $where: `pin in (${quoted(latest.map(row => row.pin))})`, $limit: '200' })).map(row => row.pin));
  const lastYear = Math.max(...latest.map(row => Number(row.year)));
  return {
    // A PIN in use that was since given another address belongs to that address.
    now: latest.filter(row => active.has(row.pin) && Number(row.year) >= lastYear - 1).map(row => ({ pin: row.pin, address: row.prop_address_full })),
    former: latest.filter(row => !active.has(row.pin)).map(row => ({ pin: row.pin, year: Number(row.year) })),
  };
}

export interface IdentifiedPin { pin: string; address: string | null; city: string | null }
/** What the county files a PIN under. Null when the PIN is not in use. Throws when the county does not answer. */
export async function identifyPin(pin: string): Promise<IdentifiedPin | null> {
  const ask = async (dataset: string, params: Record<string, string>): Promise<any[]> => {
    const response = await askCounty(`${COUNTY}/${dataset}.json?${new URLSearchParams(params)}`);
    if (!response.ok) throw new Error('The county did not answer');
    return response.json();
  };
  const [active, filed] = await Promise.all([
    ask('pabr-t5kh', { $select: 'pin', pin, $limit: '1' }),
    ask('3723-97qp', { $select: 'prop_address_full,prop_address_city_name', pin, $order: 'year DESC', $limit: '1' }),
  ]);
  if (!active.length) return null;
  return { pin, address: filed[0]?.prop_address_full?.trim() || null, city: filed[0]?.prop_address_city_name?.trim() || null };
}

export type Place = Awaited<ReturnType<typeof findCityAddress>> | null;

export async function matchAddress(
  address: string, lat?: number, lon?: number,
  filed?: Promise<FiledParcels>, place: () => Promise<Place> = () => findCityAddress(withoutAddressUnit(address)).catch(() => null),
): Promise<AddressMatch | null> {
  const street = countyStreet(address);
  if (!street?.name) return null;
  const [points, file] = await Promise.all([listedPins(street), filed ?? filedParcels(street)]);
  const listed = await current([...points, ...file.now.map(row => row.pin)], 'listed');
  if (listed) return listed;

  // The City places the building itself; a map service may place the address in the street.
  const city = await place();
  const spots = [
    city?.kind === 'one' ? city.match.lot : undefined,
    lat !== undefined && lon !== undefined ? { lat, lon } : undefined,
  ];
  for (const spot of spots) {
    const lot = spot && await current(await lotPins(spot), 'lot');
    if (lot) return lot;
  }
  return null;
}

/** The filed address with the unit that was typed, for looking up a condo. */
export const filedCondoAddress = (match: AddressMatch, typed: string) => {
  const unit = addressUnit(typed);
  return `${match.filedAs}${unit ? ` UNIT ${unit}` : ''}, Chicago, IL`;
};
