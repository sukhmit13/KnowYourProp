import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { formatPin, type NoParcel, type ParcelSuggestion } from "../shared/parcelSuggestion";
import { withoutAddressUnit } from "../shared/addressUnit";
import type { FiledParcels } from "./addressMatcher";
import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames, sameCountyStreet, type CountyStreet } from "./countyStreet";

/**
 * When the county has no parcel at an address, this works out which lot it probably is and
 * what the records show about why. The answer is only ever offered to the user to confirm.
 * No tax, owner or lien record may be read from it until they do.
 */
const COUNTY = "https://datacatalog.cookcountyil.gov/resource";
const CITY_LOTS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query";
const CITY_PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
const CITY_BUILDINGS = "https://data.cityofchicago.org/resource/syp8-uezg.geojson";
/** A permit can carry a mistyped PIN, so its lot must also be around the address. */
const PERMIT_METERS = 120;
/** Lots this close to equally near are told apart by street number. */
const TIE_METERS = 2;
/** Farther than this from the City's position for the address, a lot is a guess not worth offering. */
const MAX_METERS = 40;
/** The City places an address a few steps in front of its own lot. Across the street is at least this far. */
const ACROSS_METERS = 12;
const MAX_SUGGESTIONS = 3;
/** The City's building outlines wander over lot lines by a foot or two. */
const STANDS_ON = 0.1;
const CAMPUS_ACRES = 3;

type Shape = Feature<Polygon | MultiPolygon>;
interface Lot { pin10: string; shape: Shape; meters: number }

const quoted = (values: string[]) => values.map(value => `'${value.replace(/'/g, "''")}'`).join(",");
async function read(url: string): Promise<any> {
  const response = await askCounty(url);
  return response.ok ? response.json() : null;
}
const county = async (dataset: string, params: Record<string, string>): Promise<any[]> => {
  const rows = await read(`${COUNTY}/${dataset}.json?${new URLSearchParams(params)}`);
  return Array.isArray(rows) ? rows : [];
};

async function lotsNear(point: { lat: number; lon: number }, meters: number): Promise<Lot[]> {
  const data = await read(`${CITY_LOTS}?${new URLSearchParams({
    geometry: `${point.lon},${point.lat}`, geometryType: "esriGeometryPoint", inSR: "4326", outSR: "4326",
    distance: String(meters), units: "esriSRUnit_Meter", outFields: "PIN14", f: "geojson",
  })}`);
  const at = turf.point([point.lon, point.lat]);
  const lots = new Map<string, Lot>();
  for (const shape of (data?.features ?? []) as Shape[]) {
    const pin10 = String(shape.properties?.PIN14 ?? "").slice(0, 10);
    if (!/^\d{10}$/.test(pin10) || !shape.geometry) continue;
    const distance = Math.max(0, turf.pointToPolygonDistance(at, shape, { units: "meters" }));
    if (!lots.has(pin10) || distance < lots.get(pin10)!.meters) lots.set(pin10, { pin10, shape, meters: distance });
  }
  return Array.from(lots.values()).sort((a, b) => a.meters - b.meters);
}

const plain = (name: string) => name.replace(/[^A-Z0-9]/g, "");

/** Standing buildings whose City address range includes this number, on the same side of the street. */
async function buildingsNamed(street: CountyStreet, point: { lat: number; lon: number }): Promise<Shape[]> {
  const [w, s, e, n] = turf.bbox(turf.circle([point.lon, point.lat], 150, { units: "meters" }));
  const data = await read(`${CITY_BUILDINGS}?${new URLSearchParams({
    $select: "the_geom,f_add1,t_add1,pre_dir1,st_name1,st_type1", $limit: "1000",
    $where: `within_box(the_geom,${n},${w},${s},${e}) AND bldg_statu='ACTIVE' AND pre_dir1='${street.direction}'`,
  })}`);
  const names = countyStreetNames(street.name).map(plain);
  // 28th Place is not 28th Street.
  const otherEnding = (type: unknown) => !!type && !!street.suffix && !!countyStreet(`1 N X ${type}`)?.suffix && countyStreet(`1 N X ${type}`)!.suffix !== street.suffix;
  const number = Number(street.houseNumber);
  return ((data?.features ?? []) as Shape[]).filter(({ geometry, properties: p }) => {
    const low = Number(p?.f_add1), high = Math.max(low, Number(p?.t_add1) || 0);
    return geometry && low > 0 && names.includes(plain(String(p?.st_name1 ?? "").toUpperCase())) && !otherEnding(p?.st_type1)
      && low <= number && number <= high && (number - low) % 2 === 0;
  });
}

/** Lots named on building permits issued for exactly this address, with how many permits name each. */
async function permittedLots(street: CountyStreet): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!street.direction) return counts;
  const rows = await read(`${CITY_PERMITS}?${new URLSearchParams({
    $select: "pin_list,street_name", $order: "issue_date DESC", $limit: "500",
    $where: `street_number='${street.houseNumber}' AND street_direction='${street.direction}' AND pin_list is not null AND (${countyStreetNames(street.name).map(name => `street_name like '${name.replace(/'/g, "''")}%'`).join(" OR ")})`,
  })}`);
  for (const row of Array.isArray(rows) ? rows : []) {
    if (sameCountyStreet(`${street.houseNumber} ${street.direction} ${row.street_name}`, street) !== "same") continue;
    const lots = new Set((String(row.pin_list).match(/\d[\d-]{8,17}/g) ?? []).map(pin => pin.replace(/\D/g, "").slice(0, 10)));
    for (const lot of Array.from(lots)) if (lot.length === 10) counts.set(lot, (counts.get(lot) ?? 0) + 1);
  }
  return counts;
}

function share(lot: Shape, building: Shape): number {
  try {
    const shared = turf.intersect(turf.featureCollection([lot, building]));
    return shared ? turf.area(shared) / Math.min(turf.area(lot), turf.area(building)) : 0;
  } catch { return 0; }
}

/** Whether a lot is where the City places the address, for records that leave the street ending off. */
export async function lotIsNear(pin: string, point: { lat: number; lon: number }): Promise<boolean> {
  return (await lotsNear(point, MAX_METERS)).some(lot => lot.pin10 === pin.slice(0, 10));
}

const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;


/**
 * Lots the county still uses, with the address each is filed under. A condo building has no PIN of
 * its own, so it is named without one.
 */
async function describe(pin10s: string[]): Promise<Map<string, { pin: string | null; address: string | null; condo: boolean }>> {
  if (!pin10s.length) return new Map();
  const [active, filed] = await Promise.all([
    county("pabr-t5kh", { $select: "pin,pin10,class", $where: `pin10 in (${quoted(pin10s)})`, $order: "pin", $limit: "3000" }),
    county("3723-97qp", { $select: "pin,pin10,prop_address_full", $where: `pin10 in (${quoted(pin10s)}) AND prop_address_full is not null`, $order: "year DESC", $limit: "3000" }),
  ]);
  const found = new Map<string, { pin: string | null; address: string | null; condo: boolean }>();
  for (const pin10 of pin10s) {
    const rows = active.filter(row => row.pin10 === pin10);
    if (!rows.length) continue;
    const condo = rows.some(row => String(row.class) === "299" || String(row.class) === "399");
    const row = condo ? null : rows.find(item => item.pin === `${pin10}0000`) ?? rows[0];
    const address = filed.find(item => row ? item.pin === row.pin : item.pin10 === pin10)?.prop_address_full;
    found.set(pin10, { pin: row?.pin ?? null, address: address ? withoutAddressUnit(String(address)) : null, condo });
  }
  return found;
}

/** Same street, other side: 4356 cannot be the lot for 4359. */
const acrossTheStreet = (address: string | null, street: CountyStreet) => {
  const filed = address ? countyStreet(address) : null;
  return !!filed && filed.direction === street.direction && countyStreetNames(street.name).includes(filed.name)
    && (Number(filed.houseNumber) - Number(street.houseNumber)) % 2 !== 0;
};

export async function suggestParcels(address: string, point: { lat: number; lon: number } | null, former: FiledParcels["former"] = []): Promise<NoParcel> {
  const street = countyStreet(withoutAddressUnit(address));
  if (!street?.name) return { suggestions: [], why: [] };
  const typed = [street.houseNumber, street.direction, street.name, street.suffix].filter(Boolean).join(" ");
  const [near, buildings, permits] = await Promise.all([
    point ? lotsNear(point, PERMIT_METERS) : [],
    point && street.direction ? buildingsNamed(street, point) : [],
    permittedLots(street),
  ]);

  // First the lots City permits name for this address, then those under a building the City gives it, then the closest.
  const permitted = near.filter(lot => permits.has(lot.pin10)).sort((a, b) => permits.get(b.pin10)! - permits.get(a.pin10)!);
  const under = near.filter(lot => !permits.has(lot.pin10)).map(lot => ({ ...lot, on: Math.max(0, ...buildings.map(building => share(lot.shape, building))) }))
    .filter(lot => lot.on >= STANDS_ON).sort((a, b) => b.on - a.on);
  const close = near.filter(lot => lot.meters <= MAX_METERS && !permits.has(lot.pin10) && !under.some(item => item.pin10 === lot.pin10));
  const considered: (Lot & { on?: number })[] = [...permitted, ...under, ...close].slice(0, 25);
  const known = await describe(considered.map(lot => lot.pin10));

  const usable = considered.flatMap(lot => {
    const facts = known.get(lot.pin10);
    const onBuilding = under.some(item => item.pin10 === lot.pin10);
    const named = permits.get(lot.pin10) ?? 0;
    if (!facts || (!named && !onBuilding && lot.meters > ACROSS_METERS && acrossTheStreet(facts.address, street))) return [];
    return [{ ...lot, ...facts, onBuilding, named }];
  });
  // Between lots about equally close, prefer the same street, then the nearest number on it.
  const numberGap = (address: string | null) => {
    const filed = address ? countyStreet(address) : null;
    return filed && countyStreetNames(street.name).includes(filed.name) ? Math.abs(Number(filed.houseNumber) - Number(street.houseNumber)) : Infinity;
  };
  const first = usable.findIndex(lot => !lot.named && !lot.onBuilding);
  if (first >= 0) {
    const tied = usable.slice(first).filter(lot => lot.meters <= usable[first].meters + TIE_METERS);
    usable.splice(first, tied.length, ...tied.sort((a, b) => (numberGap(a.address) - numberGap(b.address)) || a.meters - b.meters));
  }
  // A lot well beyond the closest one only adds noise.
  const chosen = usable.filter(lot => lot.named || lot.onBuilding || lot.meters <= usable[0].meters + 15).slice(0, MAX_SUGGESTIONS);
  const suggestions = chosen.map((lot): ParcelSuggestion => ({
    pin: lot.pin, address: lot.address, condo: lot.condo,
    basis: lot.named ? "permit" : lot.onBuilding ? "building" : "nearest", ...(lot.named ? { permits: lot.named } : {}), feet: Math.round(lot.meters * 3.281),
  }));

  const why: string[] = [];
  if (former.length) {
    const last = Math.max(...former.map(item => item.year));
    const pins = former.slice(0, 4).map(item => formatPin(item.pin));
    why.push(`The county listed this address until ${last} under PIN ${list(pins)}${former.length > pins.length ? ` and ${former.length - pins.length} more` : ""}. ${former.length > 1 ? "Those PINs are" : "That PIN is"} no longer in use, which happens when lots are split, combined or turned into condos.`);
  }
  const lead = chosen[0];
  if (lead) {
    // Being closest is not proof.
    const which = lead.named || lead.onBuilding ? "the likely" : "the closest";
    const Which = which.replace("the", "The");
    const shared = usable.filter(lot => lot.onBuilding);
    if (shared.length > 1) why.push(`The City’s building map shows this building on ${shared.length} separate lots, and each lot has its own PIN.`);
    const filed = lead.address ? countyStreet(lead.address) : null;
    if (filed && !countyStreetNames(street.name).includes(filed.name)) {
      why.push(`The county files each lot under one address, and ${which} lot is filed on a different street: ${lead.address}. That is common for corner buildings.`);
    } else if (filed && lead.address && !sameCountyStreet(lead.address, street) && filed.houseNumber !== street.houseNumber) {
      why.push(`The county files each lot under one address, and ${which} lot is filed under ${lead.address}. One lot can cover several street numbers.`);
    }
    const acres = turf.area(lead.shape) / 4046.86;
    if (acres >= CAMPUS_ACRES) why.push(`${Which} lot covers about ${acres.toFixed(1)} acres. Large sites such as campuses, hospitals and housing developments can hold many addresses under one PIN.`);
  }
  const gone = considered.find(lot => !known.has(lot.pin10) && (lot.meters <= ACROSS_METERS || lot.on));
  if (gone && !former.length) why.push(`The City’s lot map shows PIN ${formatPin(`${gone.pin10}0000`)} here, but it is not on the county’s current parcel list. That happens after lots are split, combined or renumbered.`);
  if (!why.length) why.push(`The county has no parcel filed under ${typed}, and its records do not show why.`);
  return { suggestions, why };
}
