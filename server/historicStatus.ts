import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { HistoricStatus, Listed, RegisterListing } from "../shared/historicStatus";
import type { HistoricRecord } from "../shared/incentiveRules";
import { findCityAddress } from "./cityAddress";
import { countyStreet, sameCountyStreet, type CountyStreet } from "./countyStreet";
import { resolvePinFromAddress } from "./pinResolver";
import { DEFAULT_DAYS, getShared, remember } from "./sharedCache";

/**
 * Landmark, landmark district, National Register and historic survey status for one property,
 * read live from the City's maps. An outline counts when it covers the property's own lot, or when
 * the City's record names this address. Being near a listed building never counts.
 */
type Shape = Feature<Polygon | MultiPolygon, Record<string, any>>;
type Spot = { lat: number; lon: number };
export type Fetcher = (url: string) => Promise<any>;

const MAPS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps";
const LOTS = `${MAPS}/operational/MapServer/1/query`;
const layer = (id: number) => `${MAPS}/Zoning/MapServer/${id}/query`;
const SURVEY = "https://data.cityofchicago.org/resource/2u8t-236p.geojson";
/** How far around the lot to read outlines. An address point can sit in the street. */
const REACH_METERS = 75;
/** Without a lot the point is only an estimate along the block, so look further for a record that names the address. */
const REACH_WITHOUT_LOT = 200;
/** A neighbor's outline is drawn up to a third over the lot line; a building on the lot covers at least half. */
const ON_LOT = 0.4;

const fetchJson: Fetcher = async (url) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data?.error) throw new Error(`Service error ${data.error.code ?? ""}`);
      return data;
    } catch (err) {
      if (attempt === 2) throw err;
    }
  }
};
const shapes = (data: any): Shape[] => {
  if (!Array.isArray(data?.features)) throw new Error("Unexpected reply");
  return data.features.filter((f: any) => f.geometry && f.properties);
};
const text = (value: unknown): string | null => {
  const t = String(value ?? "").replace(/\s+/g, " ").trim();
  return t && !/^null$/i.test(t) ? t : null;
};
const number = (value: unknown): number | null => {
  const n = parseInt(String(value ?? ""), 10);
  return n > 0 ? n : null;
};
/** The map writes dates as text (9/23/2026) in one layer and as a time stamp in another. */
export function isoDate(value: unknown): string | null {
  if (typeof value === "number") return new Date(value).toISOString().slice(0, 10);
  const m = String(value ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** How much of the smaller of the two is shared, so a big campus and a small coach house both work. */
export function overlap(a: Shape, b: Shape): number {
  const both = turf.intersect(turf.featureCollection([turf.feature(a.geometry), turf.feature(b.geometry)]) as any);
  return both ? turf.area(both) / Math.min(turf.area(a), turf.area(b)) : 0;
}
const shareOfLot = (lot: Shape, area: Shape) => {
  const both = turf.intersect(turf.featureCollection([turf.feature(lot.geometry), turf.feature(area.geometry)]) as any);
  return both ? turf.area(both) / turf.area(lot) : 0;
};

/** Reads text such as "1538-1542 N. Clark St. / 108 W. Germania Place" into its number ranges and streets. */
const recordedStreets = (recorded: string | null) =>
  Array.from((recorded ?? "").matchAll(/(\d+)(?:\s*-\s*(\d+))?\s+([NSEW](?:orth|outh|ast|est)?\b[^\d/;,&]*(?:\d+(?:st|nd|rd|th)[^\d/;,&]*)?)/gi)).map(([, from, to, rest]) => ({
    low: Number(from),
    // "1538-42" means 1538 to 1542.
    high: Math.max(Number(from), to ? Number(to.length < from.length ? from.slice(0, from.length - to.length) + to : to) : 0),
    // The survey leaves "King" out of King Drive: "S DR MARTIN LUTHER DR".
    street: rest.replace(/@.*/, "").replace(/\b(?:DR\.? )?MARTIN LUTHER(?: KING)?(?: JR\.?)?(?= DR\b|\s*$)/i, "KING").trim(),
  }));
/** The City writes "7059 South Shore Dr" for a street whose own name is South Shore. */
const sameStreet = (house: string | number, recorded: string, street: CountyStreet) =>
  sameCountyStreet(`${house} ${recorded}`, street) === "same" || sameCountyStreet(`${house} ${street.direction} ${recorded}`, street) === "same";
export function namesAddress(recorded: string | null, street: CountyStreet | null): boolean {
  if (!street?.direction) return false;
  const asked = Number(street.houseNumber);
  return recordedStreets(recorded).some((r) => asked >= r.low && asked <= r.high && (asked - r.low) % 2 === 0
    && sameStreet(asked, r.street, street));
}
const onSameStreet = (recorded: string | null, street: CountyStreet | null) => {
  const found = recordedStreets(recorded);
  return !!street?.direction && found.length > 0 && found.every((r) => sameStreet(street.houseNumber, r.street, street));
};

type LotFinder = (address: string | undefined, spot: Spot, get: Fetcher) => Promise<{ at: Spot; street?: string; lot: Shape | null; byPin?: () => Promise<Shape | null> }>;
/** The City's own building point finds the lot at once. The county PIN takes longer, so it is asked only when needed. */
const findLot: LotFinder = async (address, spot, get) => {
  if (!address) return { at: spot, lot: null };
  const ask = async (query: Record<string, string>) =>
    shapes(await get(`${LOTS}?${new URLSearchParams({ outFields: "PIN14", outSR: "4326", f: "geojson", ...query })}`))[0] ?? null;
  const city = await findCityAddress(address).catch(() => null);
  const point = city?.kind === "one" ? city.match.lot : undefined;
  const lot = point ? await ask({ geometry: `${point.lon},${point.lat}`, geometryType: "esriGeometryPoint", inSR: "4326" }).catch(() => null) : null;
  return {
    at: point ?? (city?.kind === "one" ? city.match : spot), lot,
    // "7059 South Shore Dr" is 7059 S South Shore Dr. Only the City's list knows that.
    street: city?.kind === "one" ? city.match.street : undefined,
    byPin: async () => {
      const found = await resolvePinFromAddress(address, spot.lat, spot.lon).catch(() => null);
      const pin = String(found?.pin ?? "").replace(/\D/g, "");
      // A neighbor's PIN, or the nearest parcel to the point, only stands in for this address. Its lot is not this lot.
      if (!/^\d{14}$/.test(pin) || found?.source === "address_neighbor" || found?.source === "geo_fallback") return null;
      // A condo has its own PIN, but the lot is drawn once under the building's first ten digits.
      return ask({ where: `PIN14 LIKE '${pin.slice(0, 10)}%'` }).catch(() => null);
    },
  };
};

export async function lookupHistoricStatus(spot: Spot, address?: string, get: Fetcher = fetchJson, lotFinder: LotFinder = findLot): Promise<HistoricStatus> {
  const { at, lot, byPin, street: known } = await lotFinder(address, spot, get);
  const typed = known ?? address;
  const street = typed ? countyStreet(typed) : null;
  const first = await compare(at, lot, street, get);
  if (lot || !first.open || !byPin) return first.answer;
  const parcel = await byPin();
  return parcel ? (await compare(at, parcel, street, get)).answer : first.answer;
}

/** "open" means an outline is near and nothing says whose it is. */
async function compare(at: Spot, lot: Shape | null, street: CountyStreet | null, get: Fetcher): Promise<{ answer: HistoricStatus; open: boolean }> {
  let anyOpen = false;
  const point = turf.point([at.lon, at.lat]);
  // Always search around the address too, so a lot drawn elsewhere can never hide the building the City lists here.
  const around = turf.featureCollection([
    turf.buffer(point, lot ? REACH_METERS : REACH_WITHOUT_LOT, { units: "meters" })!,
    ...(lot ? [turf.buffer(lot, REACH_METERS, { units: "meters" })!] : []),
  ] as any[]);
  const close = turf.circle([at.lon, at.lat], REACH_METERS, { units: "meters", steps: 16 });
  const [west, south, east, north] = turf.bbox(around);
  const map = (id: number) => get(`${layer(id)}?${new URLSearchParams({
    geometry: [west, south, east, north].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "*", f: "geojson",
  })}`).then(shapes);
  const survey = () => get(`${SURVEY}?${new URLSearchParams({
    $where: `intersects(the_geom,'POLYGON((${west} ${south},${east} ${south},${east} ${north},${west} ${north},${west} ${south}))')`, $limit: "1000",
  })}`).then(shapes);

  const list = async <T>(name: string, read: () => Promise<Shape[]>, isArea: (s: Shape) => boolean, recorded: (s: Shape) => string | null, item: (s: Shape) => T) => {
    try {
      let open = false;
      const named: Shape[] = [], onLot: Shape[] = [];
      for (const shape of await read()) {
        if (isArea(shape)) {
          if (lot) { if (shareOfLot(lot, shape) >= 0.5) onLot.push(shape); continue; }
          const ring = turf.circle([at.lon, at.lat], 40, { units: "meters", steps: 12 }).geometry.coordinates[0];
          const inside = ring.filter((p) => turf.booleanPointInPolygon(p, shape)).length;
          if (inside === ring.length) onLot.push(shape);
          else if (inside > 0) open = true;
          continue;
        }
        const address = recorded(shape);
        if (namesAddress(address, street)) named.push(shape);
        else if (lot) { if (overlap(lot, shape) >= ON_LOT) onLot.push(shape); }
        // Another number on the same street is another building. On a cross street it may be this one's other door.
        else if (!onSameStreet(address, street) && turf.booleanIntersects(close, shape)) open = true;
      }
      const mine = [...named, ...onLot];
      if (!mine.length && open) anyOpen = true;
      return { status: (mine.length ? "yes" : open ? "unknown" : "no") as Listed, items: mine.map(item) };
    } catch (err) {
      console.warn(`[historic] ${name} unavailable:`, (err as Error).message);
      return { status: "unknown" as Listed, items: [] as T[] };
    }
  };

  const surveyAddress = (p: Record<string, any>) => {
    const [low, high, dir, name, type] = number(p.low_addr) && text(p.street_name)
      ? [number(p.low_addr), number(p.high_addr), p.direction, p.street_name, p.street_type]
      : [number(p.bldg_f_add), number(p.bldg_t_add), p.bldg_pre_d, p.bldg_st_name, p.bldg_st_type];
    if (!low || !text(name)) return null;
    return [high && high > low ? `${low}-${high}` : low, text(dir), text(name), text(type)?.replace(/^\.$/, "")].filter(Boolean).join(" ");
  };
  const place = (value: unknown) => {
    const name = text(value);
    // Many entries repeat the address where a name would go.
    return name && !/^\d+\s*-?\s*\d*\s+[NSEW]\b/i.test(name) ? name : null;
  };
  const isRegisterDistrict = (s: Shape) => /district/i.test(`${s.properties.TYPE_MAIN ?? ""} ${s.properties.NAME ?? ""}`);

  const [landmark, district, register, rated] = await Promise.all([
    list("Landmarks", () => map(5).then((all) => all.filter((s) => !/^y/i.test(String(s.properties.PENDING ?? "")))), () => false, (s) => text(s.properties.ADDRESS), ({ properties: p }) => ({
      name: text(p.NAME) ?? "Chicago Landmark", id: text(p.ID), address: text(p.ADDRESS), built: text(p.DATE_BUILT), architect: text(p.ARCHITECT), designated: isoDate(p.LANDMARK),
    })),
    list("Landmark districts", () => map(6), () => true, () => null, ({ properties: p }) => ({ name: text(p.NAME) ?? "Chicago Landmark District", id: text(p.NUMBER_), designated: isoDate(p.DATE_) })),
    list("National Register", () => map(8), isRegisterDistrict, (s) => text(s.properties.ADDRESS), (s): RegisterListing => ({
      name: text(s.properties.NAME) ?? "National Register listing", district: isRegisterDistrict(s), nationalLandmark: /National Historic Landmark/i.test(String(s.properties.TYPE_MAIN ?? "")),
    })),
    // A few entries carry no color; those buildings appear on the landmark list instead.
    list("Historic survey", () => survey().then((all) => all.filter((s) => text(s.properties.color))), () => false, (s) => surveyAddress(s.properties), ({ properties: p }) => ({
      color: text(p.color)!, address: surveyAddress(p), name: place(p.landmarkna), year: number(p.startyear), decade: number(p.decade), demolished: /^y/i.test(String(p.demolished ?? "")),
    })),
  ]);
  return { answer: { landmark, district, register, survey: rated }, open: anyOpen };
}

const key = (spot: Spot, address?: string) => ["v1", address?.trim().toUpperCase().replace(/\s+/g, " ") ?? null, spot.lat.toFixed(5), spot.lon.toFixed(5)];
const allChecked = (h: HistoricStatus) => [h.landmark, h.district, h.register, h.survey].every((l) => l.status !== "unknown");

/** One lookup per property, shared by every section and every user. An answer with a gap is not kept. */
export const getHistoricStatus = (spot: Spot, address?: string): Promise<HistoricStatus> =>
  remember("historic", key(spot, address), DEFAULT_DAYS, () => lookupHistoricStatus(spot, address), allChecked);

/** The saved answer only, for work that must not call outside sources. */
export const savedHistoricStatus = async (spot: Spot, address?: string): Promise<HistoricStatus | null> =>
  (await getShared<HistoricStatus>("historic", key(spot, address), DEFAULT_DAYS))?.body ?? null;

/** The same answers in the form the incentive rules read. Null means a list could not be checked. */
export function historicRecord(h: HistoricStatus): Required<HistoricRecord> {
  const known = (status: Listed) => (status === "unknown" ? null : status === "yes");
  const hit = h.register.items.find((r) => !r.district) ?? h.register.items[0];
  return {
    isOfficialLandmark: known(h.landmark.status), isLandmarkDistrict: known(h.district.status),
    register: { status: h.register.status, name: hit?.name, place: hit && (hit.district ? "district" : "building") },
  };
}
