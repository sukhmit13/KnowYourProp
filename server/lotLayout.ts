import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { LotLayout, MappedBuilding, Side } from "../shared/lotLayout";
import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames, type CountyStreet } from "./countyStreet";
import { MONTHLY_DAYS, remember } from "./sharedCache";

const CITY_LOTS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query";
const COUNTY_BUILDINGS = "https://gis.cookcountyil.gov/traditional/rest/services/buildingFootprint_2022/MapServer/0/query";
const CITY_STREETS = "https://data.cityofchicago.org/resource/pr57-gg9e.json";
const CITY_PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
/** The outlines come from a scan flown in spring 2022. */
const SCANNED = "2022-03-01";
/** Narrower than this is a neighbor's outline leaning over the lot line, or a shed. */
const SLIVER_FEET = 6;
/** The map cuts some buildings into pieces. Pieces this close are one building. */
const JOINED_FEET = 3;

type Xy = [number, number];
type Ring = [number, number][];
type Shape = Feature<Polygon | MultiPolygon>;
export interface Outline { rings: Ring[]; height: number | null }

const feetPerDegree = 364567;
const outer = (shape: Shape): Ring[] =>
  (shape.geometry.type === "Polygon" ? [shape.geometry.coordinates] : shape.geometry.coordinates).map((p) => p[0] as Ring);
const areaOf = (r: Xy[]) => Math.abs(r.reduce((sum, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return sum + x * b - a * y; }, 0)) / 2;

interface Piece { s: [number, number]; t: [number, number]; area: number; height: number | null; past: { front: number; rear: number } }

/** Measures a lot from its outline, the buildings on it and the line of the street it is addressed on. All in degrees. */
export function measureLayout(lot: Ring, buildings: Outline[], street: Ring[]): LotLayout {
  const [lon0, lat0] = lot[0];
  const across = feetPerDegree * Math.cos((lat0 * Math.PI) / 180);
  const xy = ([lon, lat]: [number, number]): Xy => [(lon - lon0) * across, (lat - lat0) * feetPerDegree];
  const corners = lot.map(xy);
  const middle: Xy = [corners.reduce((n, p) => n + p[0], 0) / corners.length, corners.reduce((n, p) => n + p[1], 0) / corners.length];

  // The nearest stretch of the street gives the direction the lot faces.
  let facing: { gap: number; along: Xy; at: Xy } | null = null;
  for (const line of street) for (let i = 1; i < line.length; i++) {
    const a = xy(line[i - 1]), b = xy(line[i]);
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (!length) continue;
    const k = Math.max(0, Math.min(1, ((middle[0] - a[0]) * dx + (middle[1] - a[1]) * dy) / length ** 2));
    const at: Xy = [a[0] + k * dx, a[1] + k * dy], gap = Math.hypot(middle[0] - at[0], middle[1] - at[1]);
    if (!facing || gap < facing.gap) facing = { gap, along: [dx / length, dy / length], at };
  }
  if (!facing) return { status: "irregular" };

  // The lot's own edges are used from here on, as streets and lot lines are drawn separately.
  const { along, at } = facing;
  let front: { away: number; along: Xy } | null = null;
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = [corners[i - 1], corners[i]];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 8) continue;
    const turn = (dx * along[0] + dy * along[1]) / length;
    if (Math.abs(turn) < 0.94) continue;
    const away = Math.hypot((a[0] + b[0]) / 2 - at[0], (a[1] + b[1]) / 2 - at[1]);
    if (!front || away < front.away) front = { away, along: [(dx / length) * Math.sign(turn), (dy / length) * Math.sign(turn)] };
  }
  if (!front) return { status: "irregular" };
  const s = front.along;
  let t: Xy = [-s[1], s[0]];
  if ((middle[0] - at[0]) * t[0] + (middle[1] - at[1]) * t[1] < 0) t = [-t[0], -t[1]];
  const turned = (ring: Ring) => ring.map(xy).map(([x, y]): Xy => [x * s[0] + y * s[1], x * t[0] + y * t[1]]);
  const span = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)];
  const box = (ring: Xy[]) => ({ s: span(ring.map((p) => p[0])), t: span(ring.map((p) => p[1])), area: areaOf(ring) });

  const land = box(turned(lot));
  const width = land.s[1] - land.s[0], depth = land.t[1] - land.t[0];
  // Distances to a front or rear lot line mean something only when the lot is close to a rectangle.
  // On a lot wider than it is deep, usually a corner, the zoning front may be the other street.
  if (land.area / (width * depth) < 0.93 || width > depth) return { status: "irregular" };

  const lotShape = turf.polygon([lot]);
  const pieces: Piece[] = buildings.flatMap(({ rings, height }) => {
    let cut: Shape | null = null;
    try { cut = turf.intersect(turf.featureCollection([lotShape, turf.polygon(rings)])) as Shape | null; } catch { return []; }
    if (!cut) return [];
    const whole = box(turned(rings[0])).t, past = { front: Math.max(0, land.t[0] - whole[0]), rear: Math.max(0, whole[1] - land.t[1]) };
    return outer(cut).map((ring) => ({ ...box(turned(ring)), height, past }));
  }).filter((p) => Math.min(p.area / (p.t[1] - p.t[0]), p.area / (p.s[1] - p.s[0])) >= SLIVER_FEET).sort((a, b) => b.area - a.area);

  const round = Math.round;
  const compass = ([x, y]: Xy): Side => Math.abs(x) > Math.abs(y) ? (x > 0 ? "East" : "West") : y > 0 ? "North" : "South";
  const size = (p: Piece): MappedBuilding => ({
    width: round(p.s[1] - p.s[0]), depth: round(p.t[1] - p.t[0]), footprint: round(p.area), height: p.height ? round(p.height) : null,
  });
  const lotSize = { lotWidth: round(land.area / depth), lotDepth: round(depth) };
  if (!pieces.length) return { status: "measured", ...lotSize, building: null, front: null, behind: null, sides: [], rear: [], past: 0, pastEnd: null, since: [] };

  let main = pieces[0], rest = pieces.slice(1);
  for (;;) {
    const joined = rest.find((p) => p.t[0] <= main.t[1] + JOINED_FEET && p.t[1] >= main.t[0] - JOINED_FEET);
    if (!joined) break;
    rest = rest.filter((p) => p !== joined);
    main = {
      s: span([...main.s, ...joined.s]), t: span([...main.t, ...joined.t]), area: main.area + joined.area,
      height: main.height == null ? joined.height : Math.max(main.height, joined.height ?? 0), past: main.past,
    };
  }
  const pastFront = Math.max(...pieces.map((p) => p.past.front)), pastRear = Math.max(...pieces.map((p) => p.past.rear));
  return {
    status: "measured", ...lotSize, building: size(main),
    front: Math.max(0, round(main.t[0] - land.t[0])), behind: Math.max(0, round(land.t[1] - main.t[1])),
    sides: [
      { side: compass([-s[0], -s[1]]), feet: Math.max(0, round(main.s[0] - land.s[0])) },
      { side: compass(s), feet: Math.max(0, round(land.s[1] - main.s[1])) },
    ],
    rear: rest.filter((p) => p.t[0] > main.t[1]).sort((a, b) => a.t[0] - b.t[0]).map((p) => ({ ...size(p), gap: round(p.t[0] - main.t[1]) })),
    past: round(Math.max(pastFront, pastRear)), pastEnd: pastFront || pastRear ? (pastFront > pastRear ? "front" : "rear") : null,
    since: [],
  };
}

async function read(what: string, url: string): Promise<any> {
  const response = await askCounty(url);
  const body = response.ok ? await response.json() : null;
  if (!body || body.error) throw new Error(`${what} did not answer`);
  return body;
}
const quoted = (values: string[]) => values.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");

/** What a later permit could have changed on the map, or null when it could not have. */
export function outlineWork(row: any): string | null {
  const type = String(row.permit_type ?? ""), work = String(row.work_description ?? "");
  if (/WRECKING|DEMOLITION/i.test(type)) return "Demolition";
  if (/NEW CONSTRUCTION/i.test(type)) return "New construction";
  if (/\b(coach house|garage)\b/i.test(work)) return "Garage or coach house work";
  return /\baddition\b(?! to (the )?(above|previous|permit))/i.test(work) && !/\b(no|without) addition/i.test(work) ? "Building addition" : null;
}

async function laterPermits(street: CountyStreet): Promise<{ date: string; what: string }[] | null> {
  try {
    const rows = await read("City permits", `${CITY_PERMITS}?${new URLSearchParams({
      $select: "issue_date,permit_type,work_description", $order: "issue_date DESC", $limit: "200",
      $where: `issue_date>='${SCANNED}' AND street_number='${street.houseNumber}' AND street_direction='${street.direction}' AND (${countyStreetNames(street.name).map((n) => `street_name like '${n.replace(/'/g, "''")}%'`).join(" OR ")})`,
    })}`);
    return rows.flatMap((row: any) => { const what = outlineWork(row); return what ? [{ date: String(row.issue_date).slice(0, 10), what }] : []; });
  } catch (err: any) { console.warn("[lot-layout]", err.message); return null; }
}

async function findLayout(pin10: string, street: CountyStreet): Promise<LotLayout> {
  const lots = (await read("City parcel map", `${CITY_LOTS}?${new URLSearchParams({
    where: `PIN10='${pin10}'`, outFields: "PIN10,SHAPE.AREA", outSR: "4326", f: "json",
  })}`)).features;
  if (!Array.isArray(lots)) throw new Error("City parcel map did not answer");
  if (!lots.length) return { status: "no-lot" };
  // The map repeats a lot once per address. Different shapes under one PIN are not one lot.
  const sizes = lots.map((f: any) => Number(f.attributes["SHAPE.AREA"]));
  const ring = lots[0].geometry?.rings;
  if (ring?.length !== 1 || Math.max(...sizes) / Math.min(...sizes) > 1.02) return { status: "irregular" };
  const [w, s, e, n] = turf.bbox(turf.polygon(ring));
  // Far enough, about 400 feet, to reach the street in front of a deep lot.
  const reach = 0.0012;
  const corners = [[w - reach, s - reach], [e + reach, s - reach], [e + reach, n + reach], [w - reach, n + reach], [w - reach, s - reach]].map((p) => p.join(" ")).join(",");
  const [outlines, streets, since] = await Promise.all([
    read("County building map", `${COUNTY_BUILDINGS}?${new URLSearchParams({
      geometry: [w, s, e, n].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "Height", f: "json",
    })}`),
    read("City street map", `${CITY_STREETS}?${new URLSearchParams({
      $select: "the_geom", $limit: "200",
      $where: `pre_dir='${street.direction}' AND street_nam in(${quoted(countyStreetNames(street.name))})${street.suffix ? ` AND street_typ='${street.suffix}'` : ""} AND intersects(the_geom,'POLYGON((${corners}))')`,
    })}`),
    laterPermits(street),
  ]);
  if (!Array.isArray(outlines.features) || outlines.exceededTransferLimit) throw new Error("County building map did not answer in full");
  const lines = streets.flatMap((r: any) => r.the_geom?.type === "LineString" ? [r.the_geom.coordinates] : r.the_geom?.coordinates ?? []);
  const layout = measureLayout(ring[0], outlines.features.map((f: any) => ({ rings: f.geometry.rings, height: Number(f.attributes.Height) || null })), lines);
  return layout.status === "measured" ? { ...layout, since } : layout;
}

/** Lot and building sizes for one address, shared by every report. Kept only when every source answered. */
export function getLotLayout(address: string, pin: string): Promise<LotLayout> {
  const street = countyStreet(address), lot = pin.replace(/\D/g, "").slice(0, 10);
  if (!street?.direction || lot.length !== 10) return Promise.resolve({ status: "no-lot" });
  return remember("lot-layout", [lot, street], MONTHLY_DAYS, () => findLayout(lot, street), (found) => found.status !== "measured" || found.since !== null);
}
