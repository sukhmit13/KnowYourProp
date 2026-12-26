import fs from "fs";
import path from "path";
import { findCityAddress } from "./cityAddress";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import type { NearestPlace, PlaceKind, PlacesNearby } from "../shared/whatsNearby";
import { titleCase } from "../shared/professionalRollUp";

/**
 * The closest park, library, hospital, college, bike route and supermarket. Every source is the list of
 * whoever runs or licenses the place, kept for the whole city, so a report never waits for one.
 */
const FILE = "nearby_places.json", GROCERIES = "grocery_stores.json";
const CITY = "https://data.cityofchicago.org/resource";
const FEET = 364_567.2;

type Point = [number, number];
export interface Place { name: string; address: string | null; detail: string | null; /** Longitude, latitude. One point, or the outline or line of something larger. */ at: Point[][]; area?: boolean }
type Lists = Record<Exclude<PlaceKind, "supermarket">, Place[]>;

const round = ([lon, lat]: number[]): Point => [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
const point = (lon: unknown, lat: unknown): Point[][] => [[round([Number(lon), Number(lat)])]];

/** Feet from a spot to a place: to its nearest edge or line, and 0 inside a park. */
export function feetTo(lat: number, lon: number, place: Pick<Place, "at" | "area">): number {
  const across = FEET * Math.cos(lat * Math.PI / 180);
  let best = Infinity, inside = false;
  for (const line of place.at) {
    let [x0, y0] = [(line[0][0] - lon) * across, (line[0][1] - lat) * FEET];
    best = Math.min(best, Math.hypot(x0, y0));
    for (let i = 1; i < line.length; i++) {
      const x1 = (line[i][0] - lon) * across, y1 = (line[i][1] - lat) * FEET, dx = x1 - x0, dy = y1 - y0;
      const t = dx || dy ? Math.max(0, Math.min(1, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(x0 + t * dx, y0 + t * dy));
      if ((y0 > 0) !== (y1 > 0) && x0 + (x1 - x0) * -y0 / (y1 - y0) > 0) inside = !inside;
      x0 = x1; y0 = y1;
    }
  }
  return place.area && inside ? 0 : best;
}

async function json(url: string, tries = 3): Promise<any> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return await res.json();
  } catch (err) {
    if (tries <= 1) throw err;
    await new Promise((done) => setTimeout(done, 2_000));
    return json(url, tries - 1);
  }
}
const enough = <T>(what: string, rows: T[], least: number): T[] => {
  if (!Array.isArray(rows) || rows.length < least) throw new Error(`${what}: only ${rows?.length ?? 0} came back`);
  return rows;
};
const rings = (shape: any): Point[][] => (shape?.type === "Polygon" ? [shape.coordinates] : shape?.coordinates ?? []).flat().map((ring: number[][]) => ring.map(round));

// ── Parks: the Chicago Park District's own map ───────────────────────
const IN_A_PARK: [string, string][] = [["playground", "playground"], ["pool_outdo", "outdoor pool"], ["pool_indoo", "indoor pool"], ["beach", "beach"], ["dog_friend", "dog area"], ["fitness_ce", "fitness center"], ["spray_feat", "water spray"]];
export function parkPlaces(rows: any[]): Place[] {
  return rows.flatMap((r) => {
    const at = rings(r.the_geom);
    // Land without anything built on it yet, and grass strips along boulevards.
    if (!at.length || !r.label || /UNIMPROVED|PENDING|PARKWAY/i.test(r.park_class ?? "")) return [];
    const has = IN_A_PARK.filter(([key]) => Number(r[key]) > 0).map(([, name]) => name), acres = Number(r.acres);
    return [{ name: /\b(park|trail|beach|playground|garden|preserve|sanctuary)s?\b/i.test(r.label) ? r.label : `${r.label} Park`, address: r.location ? titleCase(r.location).replace(/ King J$/, " King Jr Dr") : null,
      detail: [acres > 0 ? `${acres < 1 ? acres.toFixed(1) : Math.round(acres)} acres` : null, ...has].filter(Boolean).join(", ") || null, at, area: true }];
  });
}

// ── Hospitals: Medicare's certification file, republished every quarter ──
const suburbsNextDoor = /^(EVANSTON|OAK PARK|BERWYN|EVERGREEN PARK|OAK LAWN|MAYWOOD|MELROSE PARK)$/;
/** Filed under the owner's company name. */
const HOSPITAL_NAME: Record<string, string> = { "140010": "Evanston Hospital" };
/** Open general hospitals in Cook County whose own emergency department is on file. Closed ones stay in the file, marked ended. */
export function openHospitals(certified: any[]) {
  return certified.filter((h) => h.PGM_TRMNTN_CD === "00" && h.PRVDR_CTGRY_SBTYP_CD === "01" && h.FIPS_CNTY_CD === "031" && /^[1-9]$/.test(h.DCTD_ER_SRVC_CD ?? ""))
    .map((h) => ({
      name: HOSPITAL_NAME[h.PRVDR_NUM] ?? titleCase(String(h.FAC_NAME).replace(/\s+/g, " ").replace(/\s+(1|I)$/, "")).replace(/\bOf\b/g, "of").replace(/\bAnd\b/g, "and").replace(/\bOsf\b/, "OSF").replace(/^Macneal\b/, "MacNeal"),
      address: String(h.ST_ADR).trim(), city: String(h.CITY_NAME).trim(), zip: String(h.ZIP_CD).slice(0, 5),
    }));
}
async function placed(h: { address: string; city: string; zip: string }): Promise<Point | null> {
  const found = await json(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${new URLSearchParams({ address: `${h.address}, ${h.city}, IL ${h.zip}`, benchmark: "Public_AR_Current", format: "json" })}`).catch(() => null);
  const at = found?.result?.addressMatches?.[0]?.coordinates;
  if (at) return round([at.x, at.y]);
  if (h.city !== "CHICAGO") return null;
  const city = await findCityAddress(h.address).catch(() => null);
  if (city?.kind === "one") return round([city.match.lon, city.match.lat]);
  // Streets get renamed and hospitals stay put: the City's hospital map still has the old address.
  const house = h.address.match(/^(\d+)\s+([NSEW])/i);
  if (!house) return null;
  const map = await json(`https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/9/query?${new URLSearchParams({ where: `ADDRESS LIKE '${house[1]} ${house[2].toUpperCase()}%'`, outFields: "ADDRESS", outSR: "4326", f: "json" })}`).catch(() => null);
  return map?.features?.length === 1 ? round([map.features[0].geometry.x, map.features[0].geometry.y]) : null;
}
async function hospitals(): Promise<Place[]> {
  // This address always gives the newest quarter.
  const certified = await json(`https://data.cms.gov/data-api/v1/dataset/8ba0f9b4-9493-4aa0-9f82-44ea9468d1b5/data?${new URLSearchParams({ "filter[STATE_CD]": "IL", "filter[PRVDR_CTGRY_CD]": "01", size: "2000" })}`);
  const open = enough("Hospitals", openHospitals(enough("Medicare certifications", certified, 200)), 30);
  const spots: (Point | null)[] = [];
  for (let i = 0; i < open.length; i += 8) spots.push(...await Promise.all(open.slice(i, i + 8).map(placed)));
  // A hospital left off would make a farther one look closest.
  const lost = open.filter((h, i) => !spots[i] && (h.city === "CHICAGO" || suburbsNextDoor.test(h.city)));
  if (lost.length) throw new Error(`Hospitals without a position: ${lost.map((h) => h.name).join("; ")}`);
  return open.flatMap((h, i) => spots[i] ? [{ name: h.name, address: `${titleCase(h.address)}${h.city === "CHICAGO" ? "" : `, ${titleCase(h.city)}`}`, detail: null, at: [[spots[i]!]] }] : []);
}

// ── Colleges: the U.S. Department of Education's map ─────────────────
export function collegePlaces(rows: any[]): Place[] {
  return rows.flatMap(({ attributes: a }) => {
    const name = String(a.NAME ?? "").replace(/^City Colleges of Chicago-/, "").replace(/\s*-\s*$/, "").trim();
    // Trade and beauty schools, and head offices where nobody studies.
    if (!/university|college|seminary|bible institute|art institute|illinois institute of technology/i.test(name) || /barber|beauty|hair|cosmetolog|aesthetic|massage|career college|college of technology|school of nurse|mdt college|office|trning|training/i.test(name)) return [];
    return [{ name, address: `${a.STREET}${a.CITY === "Chicago" ? "" : `, ${a.CITY}`}`, detail: null, at: point(a.LON, a.LAT) }];
  });
}

async function build(): Promise<Record<string, ListFile>> {
  const [parks, libraries, hospital, colleges, routes] = await Promise.all([
    json(`${CITY}/ejsh-fztr.json?$limit=2000`), json(`${CITY}/x8fc-8rcq.json?$limit=500`), hospitals(),
    json(`https://services1.arcgis.com/Ua5sjt3LWTPigjyD/arcgis/rest/services/Postsecondary_School_Locations_Current/FeatureServer/0/query?${new URLSearchParams({ where: "STATE='IL' AND CNTY='17031'", outFields: "NAME,STREET,CITY,LAT,LON", returnGeometry: "false", f: "json" })}`).then((r) => r.features),
    json(`${CITY}/hvv9-38ut.json?$limit=5000`),
  ]);
  const lists: Lists = {
    park: enough("Parks", parkPlaces(enough("Park map", parks, 550)), 500),
    library: enough("Libraries", libraries, 75).filter((l: any) => l.location?.latitude).map((l: any) => ({ name: (/library/i.test(l.branch_) ? l.branch_ : `${l.branch_} Library`).replace("Washtington", "Washington"), address: l.address, detail: l.service_hours ?? null, at: point(l.location.longitude, l.location.latitude) })),
    hospital,
    college: enough("Colleges", collegePlaces(colleges), 35),
    bikeRoute: enough("Bike routes", routes, 700).filter((r: any) => r.the_geom && r.displayrou).map((r: any) => ({ name: r.displayrou, address: r.street ? titleCase(r.street) : null, detail: null, at: (r.the_geom.type === "LineString" ? [r.the_geom.coordinates] : r.the_geom.coordinates).map((line: number[][]) => line.map(round)) })),
  };
  return { [FILE]: { generatedAt: new Date().toISOString(), lists } };
}
/** Checked weekly: the library list gives current hours, and hospitals do close. */
export const NEARBY_PLACES: KeptList = { key: "nearby-places-v1", files: [FILE], days: 7, build };

let kept: { generatedAt: string; lists: Lists } | null = null, shops: Place[] | null = null;
onListChange(FILE, () => { kept = null; });
onListChange(GROCERIES, () => { shops = null; });
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));

/** "Jewel Food Store 3455" and "ALDI 62083 62083" carry the store's number in the federal list. */
export const shopName = (name: string) => {
  const plain = name.replace(/(\s+#?\d{2,})+$/, "").replace(/\s+(INC|LLC|LTD|CORP(ORATION)?)\.?$/i, "").trim() || name;
  return /^jewel food store$/i.test(plain) ? "Jewel-Osco" : plain === plain.toUpperCase() && !/^ALDI$/.test(plain) ? titleCase(plain) : plain;
};

export function placesNearby(lat: number, lon: number): PlacesNearby {
  try { kept ??= read(FILE); } catch { /* reported below as not read */ }
  try {
    shops ??= read(GROCERIES).stores.filter((s: any) => /^(Supermarket|Super Store)$/.test(s.storeType)).map((s: any) => ({ name: shopName(s.name), address: s.address, detail: null, at: point(s.longitude, s.latitude) }));
  } catch { /* the same */ }
  const lists: Partial<Record<PlaceKind, Place[]>> = { supermarket: shops ?? undefined, ...kept?.lists };
  const places: NearestPlace[] = [], unread: PlaceKind[] = [];
  for (const kind of ["supermarket", "park", "library", "hospital", "college", "bikeRoute"] as PlaceKind[]) {
    let best: Place | null = null, feet = Infinity;
    for (const place of lists[kind] ?? []) { const d = feetTo(lat, lon, place); if (d < feet) { best = place; feet = d; } }
    if (!best) unread.push(kind);
    else places.push({ kind, name: best.name, address: best.address, detail: best.detail, miles: feet / 5280 });
  }
  return { places, unread, checkedAt: kept?.generatedAt ?? null };
}
