import { addressUnit, withoutAddressUnit } from '../shared/addressUnit';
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
  /** listed: the county ties this address to the lot. lot: the address stands on it. neighbor: only a nearby number is on file. */
  how: 'listed' | 'lot' | 'neighbor';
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

/** Lots get split, joined and turned into condos, so a PIN counts only if the county still uses it. */
async function current(pins: string[], how: AddressMatch['how']): Promise<AddressMatch | null> {
  const valid = Array.from(new Set(pins.filter(pin => /^\d{14}$/.test(pin))));
  const lots = Array.from(new Set(valid.map(pin => pin.slice(0, 10))));
  if (!lots.length) return null;
  const [active, filed] = await Promise.all([
    county('pabr-t5kh', { $select: 'pin,class', $where: `pin10 in (${quoted(lots)})`, $order: 'pin', $limit: '1000' }),
    county('3723-97qp', { $select: 'pin,prop_address_full', $where: `pin10 in (${quoted(lots)})`, $order: 'year DESC', $limit: '1000' }),
  ]);
  const row = active.find(item => valid.includes(item.pin)) ?? active.find(item => String(item.class) === '299');
  if (!row) return null;
  const condo = String(row.class) === '299' && !valid.includes(row.pin);
  const address = filed.find(item => item.pin === row.pin)?.prop_address_full;
  return { pin: row.pin, how, condo, filedAs: address ? withoutAddressUnit(String(address)) : null };
}

/** Last resort: the closest number on file on the same side of the street. */
async function neighbor(street: CountyStreet): Promise<AddressMatch | null> {
  if (!street.direction || !street.suffix) return null;
  const asked = Number(street.houseNumber);
  const suffixes = street.suffix === 'PKWY' ? ['PKWY', 'PKY'] : [street.suffix];
  const addresses: string[] = [];
  for (let number = Math.max(1, asked - 30); number <= asked + 30; number++) {
    if ((number - asked) % 2) continue;
    for (const name of countyStreetNames(street.name)) for (const suffix of suffixes) addresses.push(`${number} ${street.direction} ${name} ${suffix}`);
  }
  const found = await county('3723-97qp', {
    $select: 'pin,prop_address_full,year', $where: `prop_address_city_name='CHICAGO' AND prop_address_full in (${quoted(addresses)})`, $order: 'year DESC', $limit: '1000',
  });
  const distance = (row: any) => Math.abs(parseInt(row.prop_address_full, 10) - asked);
  const best = found.filter(row => row.year === found[0].year).sort((a, b) => distance(a) - distance(b))[0];
  return best ? { pin: best.pin, how: 'neighbor', condo: false, filedAs: best.prop_address_full } : null;
}

export async function matchAddress(address: string, lat?: number, lon?: number): Promise<AddressMatch | null> {
  const street = countyStreet(address);
  if (!street?.name) return null;
  const listed = await listedPins(street).then(pins => current(pins, 'listed'));
  if (listed) return listed;
  const nearby = neighbor(street);

  // The City places the building itself; a map service may place the address in the street.
  const city = await findCityAddress(withoutAddressUnit(address)).catch(() => null);
  const spots = [
    city?.kind === 'one' ? city.match.lot : undefined,
    lat !== undefined && lon !== undefined ? { lat, lon } : undefined,
  ];
  for (const spot of spots) {
    const lot = spot && await current(await lotPins(spot), 'lot');
    if (lot) return lot;
  }
  return nearby;
}

/** The filed address with the unit that was typed, for looking up a condo. */
export const filedCondoAddress = (match: AddressMatch, typed: string) => {
  const unit = addressUnit(typed);
  return `${match.filedAs}${unit ? ` UNIT ${unit}` : ''}, Chicago, IL`;
};
