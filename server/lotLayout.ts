import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { withCountySize, type Behind, type LotLayout, type LotWidths, type LotPicture, type MappedBuilding, type Point, type Side } from "../shared/lotLayout";
import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames, type CountyStreet } from "./countyStreet";
import { MONTHLY_DAYS, remember } from "./sharedCache";

const CITY_LOTS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query";
/** Every parcel, from the Clerk's tax map. The City's lots above leave out those without an address, so blocks have holes. */
const COUNTY_PARCELS = "https://gis.cookcountyil.gov/traditional/rest/services/clerkCadastre/MapServer/1/query";
/** Curbs from the City's operational map, the same service as the lot lines. */
const CITY_CURBS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/60/query";
const COUNTY_CARDS = "https://datacatalog.cookcountyil.gov/resource/x54s-btds.json";
const COUNTY_BUILDINGS = "https://gis.cookcountyil.gov/traditional/rest/services/buildingFootprint_2022/MapServer/0/query";
const COUNTY_PHOTOS = "https://gis.cookcountyil.gov/imagery/rest/services";
const CITY_STREETS = "https://data.cityofchicago.org/resource/pr57-gg9e.json";
const CITY_PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
/** The outlines come from a scan flown in spring 2022. */
const SCANNED = "2022-03-01";
/** Narrower than this is a neighbor's outline leaning over the lot line, or a shed. */
const SLIVER_FEET = 6;
/** The map cuts some buildings into pieces. Pieces this close are one building. A garage can stand 2 feet off a porch. */
const JOINED_FEET = 1.5;

type Xy = [number, number];
type Ring = [number, number][];
type Shape = Feature<Polygon | MultiPolygon>;
export interface Outline { rings: Ring[]; height: number | null }

const feetPerDegree = 364567;
const outer = (shape: Shape): Ring[] =>
  (shape.geometry.type === "Polygon" ? [shape.geometry.coordinates] : shape.geometry.coordinates).map((p) => p[0] as Ring);
const areaOf = (r: Xy[]) => Math.abs(r.reduce((sum, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return sum + x * b - a * y; }, 0)) / 2;

/** How far a building can cross the side lines, both together, and still count as this lot's alone. */
const SIDE_FEET = 6;
/** Walls this close to square, in degrees, are square. Tracing a photo leaves them slightly off. */
const SQUARE_WITHIN = 12;
/** A corner that would have to move farther than this is left where the County put it. */
const CORNER_FEET = 2.5;
/** Straightens an outline's nearly square corners. Angled walls keep their angle. */
export function squareCorners(ring: Xy[]): Xy[] {
  const pts = ring.filter((p, i) => i === 0 || Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]) > 0.05);
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.05) pts.pop();
  if (pts.length < 4) return ring;
  // The direction most of the wall length shares, counting a wall and one square to it as the same.
  let c = 0, s = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), a = Math.atan2(q[1] - p[1], q[0] - p[0]) * 4; c += l * Math.cos(a); s += l * Math.sin(a); });
  const turn = Math.atan2(s, c) / 4, cos = Math.cos(turn), sin = Math.sin(turn);
  const flat = pts.map(([x, y]): Xy => [x * cos + y * sin, y * cos - x * sin]);
  const limit = Math.sin((SQUARE_WITHIN * Math.PI) / 180);
  const walls = flat.map((p, i) => {
    const q = flat[(i + 1) % flat.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    return { l, axis: Math.abs(dy) <= l * limit ? 1 : Math.abs(dx) <= l * limit ? 0 : null, at: Math.abs(dy) <= l * limit ? (p[1] + q[1]) / 2 : (p[0] + q[0]) / 2 };
  });
  const moved = flat.map((p, i): Xy => {
    const to: Xy = [p[0], p[1]];
    for (const axis of [0, 1] as const) {
      const near = [walls[(i + walls.length - 1) % walls.length], walls[i]].filter((w) => w.axis === axis);
      if (near.length) to[axis] = near.reduce((n, w) => n + w.at * w.l, 0) / near.reduce((n, w) => n + w.l, 0);
    }
    return Math.hypot(to[0] - p[0], to[1] - p[1]) <= CORNER_FEET ? to : p;
  });
  const back = moved.map(([x, y]): Xy => [x * cos - y * sin, x * sin + y * cos]);
  return [...back, back[0]];
}

/** Thinner than this at the end of an outline is a fence, a wall or a slip of the tracing, not building. */
const THIN_FEET = 3;
/** Where a ring starts and ends along one axis once thin strips at either end are left off. */
function solid(ring: Xy[], axis: 0 | 1): [number, number] {
  const across = axis === 0 ? 1 : 0, values = ring.map((p) => p[axis]), low = Math.min(...values), high = Math.max(...values);
  const thick = (at: number) => {
    const hits: number[] = [];
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]];
      if ((a[axis] <= at) !== (b[axis] <= at)) hits.push(a[across] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[across] - a[across]));
    }
    hits.sort((a, b) => a - b);
    let sum = 0;
    for (let i = 1; i < hits.length; i += 2) sum += hits[i] - hits[i - 1];
    return sum >= THIN_FEET;
  };
  let [from, to] = [low, high];
  while (from + 0.25 < high && !thick(from + 0.125)) from += 0.25;
  while (to - 0.25 > from && !thick(to - 0.125)) to -= 0.25;
  return to - from < 1 ? [low, high] : [from, to];
}
/** The ring without thin strips sticking out at its ends. */
function withoutStrips(ring: Xy[]): Xy[] {
  const [a, b] = solid(ring, 0), [c, d] = solid(ring, 1);
  if ([a, b, c, d].every((v, i) => Math.abs(v - (i % 2 ? Math.max : Math.min)(...ring.map((p) => p[i >> 1]))) < 0.2)) return ring;
  try {
    const cut = turf.intersect(turf.featureCollection([turf.polygon([ring]), turf.polygon([[[a, c], [b, c], [b, d], [a, d], [a, c]]])])) as Shape | null;
    return cut ? outer(cut).sort((x, y) => areaOf(y) - areaOf(x))[0] : ring;
  } catch { return ring; }
}

/** A curb nearer or farther than this is not the one in front of the lot. */
const CURB_FEET = [3, 60];
/** Feet shown on each side of the lot. */
const SIDE_VIEW = 20;

/** Open ground this wide between two lots, in feet, with no street in it, is an alley. Closer than the first and the lots touch. */
const ALLEY_FEET = [7, 40], TOUCHING_FEET = 4;
/** How far back to look. A wide street with its sidewalks is within this. */
const LOOK_BACK = 90;
export interface Around { lots: Ring[]; streets: { name: string; lines: Ring[] }[] }

interface Piece { outline: Xy[];  s: [number, number]; t: [number, number]; area: number; full: { width: number; depth: number; area: number } | null; height: number | null; past: { front: number; rear: number }; over: number }

/** The nearest place a line crosses straight back from the rear lot line, in feet from it. */
function nextBack(lines: Xy[][], at: number, rear: number, from: number): number {
  let nearest = Infinity;
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if ((a[0] <= at) === (b[0] <= at)) continue;
    const away = a[1] + ((at - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) - rear;
    if (away >= from && away < nearest) nearest = away;
  }
  return nearest;
}
/**
 * Looks straight back from points along the rear line. The middle three must see the same thing, or nothing is said. Behind an
 * alley they may look down open ground instead, as where another alley meets this one, if two points in all see the alley. The
 * outer two only help there, as the next lot's side line can sit a little inside this one's.
 */
function behindLot(land: { s: [number, number]; t: [number, number] }, around: { lots: Xy[][]; streets: { name: string; lines: Xy[][] }[] }): Behind | undefined {
  const look = (k: number): Behind | "open" | null => {
    const at = land.s[0] + k * (land.s[1] - land.s[0]), rear = land.t[1];
    const lot = nextBack(around.lots, at, rear, -TOUCHING_FEET);
    const street = around.streets.map((r) => ({ name: r.name, away: nextBack(r.lines, at, rear, 0) })).sort((a, b) => a.away - b.away)[0];
    if (street && street.away < Math.min(lot, LOOK_BACK)) return { kind: "street", name: street.name };
    return lot <= TOUCHING_FEET ? { kind: "lot" } : lot >= ALLEY_FEET[0] && lot <= ALLEY_FEET[1] ? { kind: "alley" } : lot > ALLEY_FEET[1] ? "open" : null;
  };
  const alley = (x: Behind | "open" | null) => !!x && x !== "open" && x.kind === "alley";
  const middle = [0.2, 0.5, 0.8].map(look), [first] = middle;
  if (first && first !== "open" && middle.every((x) => JSON.stringify(x) === JSON.stringify(first))) return first;
  return middle.every((x) => alley(x) || x === "open") && [...middle, look(0.05), look(0.95)].filter(alley).length >= 2 ? { kind: "alley" } : undefined;
}

/** Measures a lot from its outline, the buildings on it and the line of the street it is addressed on. All in degrees. */
export function measureLayout(lot: Ring, buildings: Outline[], street: Ring[], curbs: Ring[] = [], around?: Around): LotLayout {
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
  const degrees = ([x, y]: Xy): Xy => [lon0 + x / across, lat0 + y / feetPerDegree];
  const pieces: Piece[] = buildings.flatMap(({ rings: drawn, height }) => {
    const level = squareCorners(drawn[0].map(xy)).map(([x, y]): Xy => [x * s[0] + y * s[1], x * t[0] + y * t[1]]);
    const rings = [withoutStrips(level).map(([a, b]): Xy => degrees([a * s[0] + b * t[0], a * s[1] + b * t[1]])), ...drawn.slice(1)];
    let cut: Shape | null = null;
    try { cut = turf.intersect(turf.featureCollection([lotShape, turf.polygon(rings)])) as Shape | null; } catch { return []; }
    if (!cut) return [];
    const outline = turned(rings[0]), whole = box(outline);
    const past = { front: Math.max(0, land.t[0] - whole.t[0]), rear: Math.max(0, whole.t[1] - land.t[1]) };
    return outer(cut).map((ring) => {
      const inside = box(turned(ring));
      // A building mostly on this lot keeps its full size even where the lot line is drawn across it.
      // One that reaches well over a side line is probably joined to the neighbor's.
      const full = inside.area >= whole.area * 0.6 && whole.s[1] - whole.s[0] - (inside.s[1] - inside.s[0]) <= SIDE_FEET ? { width: whole.s[1] - whole.s[0], depth: whole.t[1] - whole.t[0], area: whole.area } : null;
      return { ...inside, outline, full, height, past, over: full ? Math.max(land.s[0] - whole.s[0], whole.s[1] - land.s[1], 0) : 0 };
    });
  }).filter((p) => Math.min(p.area / (p.t[1] - p.t[0]), p.area / (p.s[1] - p.s[0])) >= SLIVER_FEET).sort((a, b) => b.area - a.area);

  const round = Math.round;
  const compass = ([x, y]: Xy): Side => Math.abs(x) > Math.abs(y) ? (x > 0 ? "East" : "West") : y > 0 ? "North" : "South";
  const size = (p: Piece): MappedBuilding => ({
    width: round(p.full?.width ?? p.s[1] - p.s[0]), depth: round(p.full?.depth ?? p.t[1] - p.t[0]), footprint: round(p.full?.area ?? p.area), height: p.height ? round(p.height) : null,
  });
  const lotSize = { lotWidth: round(land.area / depth), lotDepth: round(depth), mapSqft: round(land.area) };

  // The photo is turned so the street is at the top. Right is then a quarter turn from the way to the rear.
  const right: Xy = [-t[1], t[0]], mirrored = right[0] * s[0] + right[1] * s[1] < 0;
  const tenth = (n: number) => Math.round(n * 10) / 10;
  const drawn = (ring: Xy[]) => ring.map(([a, b]): Point => [tenth(mirrored ? land.s[1] - a : a - land.s[0]), tenth(b - land.t[0])]);
  // Straight out from the middle of the front lot line to the first curb.
  const middleS = (land.s[0] + land.s[1]) / 2, outs: number[] = [];
  for (const line of curbs.map(turned)) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if ((a[0] <= middleS) !== (b[0] <= middleS)) outs.push(land.t[0] - (a[1] + ((middleS - a[0]) / (b[0] - a[0])) * (b[1] - a[1])));
  }
  const nearest = Math.min(...outs.filter((o) => o >= CURB_FEET[0]));
  const curb = nearest <= CURB_FEET[1] ? round(nearest) : undefined;
  const rear = around && behindLot(land, { lots: around.lots.map(turned), streets: around.streets.map((r) => ({ name: r.name, lines: r.lines.map(turned) })) });
  const runs = Math.max(0, ...pieces.map((p) => p.past.rear));
  const view: LotPicture["view"] = [-SIDE_VIEW, -((curb ?? 16) + 12), tenth(width + SIDE_VIEW), tenth(depth + Math.min(runs, 20) + Math.max(20, (width + 2 * SIDE_VIEW) / 6))];
  const half = Math.hypot(view[2] - view[0], view[3] - view[1]) / 2;
  // The middle of the view, back in feet east and north of the lot's first corner.
  const mid = [(view[0] + view[2]) / 2, (view[1] + view[3]) / 2];
  const ms = mirrored ? land.s[1] - mid[0] : land.s[0] + mid[0], mt = land.t[0] + mid[1];
  const center: Xy = [ms * s[0] + mt * t[0], ms * s[1] + mt * t[1]];
  const [w0, s0] = degrees([center[0] - half, center[1] - half]), [e0, n0] = degrees([center[0] + half, center[1] + half]);
  const picture: LotPicture = {
    box: [w0, s0, e0, n0].map((n) => Number(n.toFixed(7))) as LotPicture["box"],
    place: [
      2 * half * right[0], 2 * half * t[0], -2 * half * right[1], -2 * half * t[1],
      mid[0] - half * right[0] + half * right[1], mid[1] - half * t[0] + half * t[1],
    ].map((n) => Number(n.toFixed(4))) as LotPicture["place"],
    view, curb, rear, lot: drawn(turned(lot)), north: [Number(right[1].toFixed(4)), Number(t[1].toFixed(4))],
    buildings: Array.from(new Set(pieces.map((p) => p.outline))).map(drawn),
  };
  if (!pieces.length) return { status: "measured", ...lotSize, picture, building: null, front: null, behind: null, sides: [], over: 0, rear: [], past: 0, pastEnd: null, since: [] };

  let main = pieces[0], rest = pieces.slice(1);
  for (;;) {
    const joined = rest.find((p) => p.t[0] <= main.t[1] + JOINED_FEET && p.t[1] >= main.t[0] - JOINED_FEET);
    if (!joined) break;
    rest = rest.filter((p) => p !== joined);
    main = {
      s: span([...main.s, ...joined.s]), t: span([...main.t, ...joined.t]), area: main.area + joined.area,
      outline: main.outline, full: main.full && joined.full ? {
        width: Math.max(main.full.width, joined.full.width, span([...main.s, ...joined.s])[1] - span([...main.s, ...joined.s])[0]),
        depth: span([...main.t, ...joined.t])[1] - span([...main.t, ...joined.t])[0], area: main.full.area + joined.full.area,
      } : null,
      height: main.height == null ? joined.height : Math.max(main.height, joined.height ?? 0), past: main.past, over: Math.max(main.over, joined.over),
    };
  }
  // The outline can sit a foot or two over one side line, because the two maps do not line up perfectly. The building is as wide as
  // it is, so the other side is what the lot has left, not the longer distance to an outline drawn in the wrong place.
  const gaps: [number, number] = [Math.max(0, main.s[0] - land.s[0]), Math.max(0, land.s[1] - main.s[1])];
  const edge = box(main.outline).s, crosses = [land.s[0] - edge[0], edge[1] - land.s[1]].map((n) => n > 0.25);
  let moved = 0;
  if (main.full && main.over < 3 && crosses[0] !== crosses[1]) {
    const open = crosses[0] ? 1 : 0, left = Math.max(0, land.area / depth - main.full.width);
    if (left < gaps[open]) {
      moved = tenth((gaps[open] - left) * (open === 1 ? 1 : -1) * (mirrored ? -1 : 1));
      gaps[open] = left;
      gaps[1 - open] = 0;
    }
  }
  const pastFront = Math.max(...pieces.map((p) => p.past.front)), pastRear = Math.max(...pieces.map((p) => p.past.rear));
  return {
    status: "measured", ...lotSize, picture, building: size(main),
    front: Math.max(0, round(main.t[0] - land.t[0])), behind: Math.max(0, round(land.t[1] - main.t[1])),
    sides: [
      { side: compass([-s[0], -s[1]]), feet: round(gaps[0]), exact: tenth(gaps[0]) },
      { side: compass(s), feet: round(gaps[1]), exact: tenth(gaps[1]) },
    ],
    over: round(main.over), moved,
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
  // A car charger or an opener in the garage moves no walls.
  if (/\b(coach house|garage)\b/i.test(work) && !/electric|alarm|plumbing|hvac/i.test(String(row.work_type ?? ""))) return "Garage or coach house work";
  return /\baddition\b(?! to (the )?(above|previous|permit))/i.test(work) && !/\b(no|without) addition/i.test(work) ? "Building addition" : null;
}

async function laterPermits(street: CountyStreet): Promise<{ date: string; what: string }[] | null> {
  try {
    const rows = await read("City permits", `${CITY_PERMITS}?${new URLSearchParams({
      $select: "issue_date,permit_type,work_type,work_description", $order: "issue_date DESC", $limit: "200",
      $where: `issue_date>='${SCANNED}' AND street_number='${street.houseNumber}' AND street_direction='${street.direction}' AND (${countyStreetNames(street.name).map((n) => `street_name like '${n.replace(/'/g, "''")}%'`).join(" OR ")})`,
    })}`);
    return rows.flatMap((row: any) => { const what = outlineWork(row); return what ? [{ date: String(row.issue_date).slice(0, 10), what }] : []; });
  } catch (err: any) { console.warn("[lot-layout]", err.message); return null; }
}

/** The newest year the County has photographed. A new flight shows up by itself. */
async function newestPhoto(): Promise<number | null> {
  try {
    return await remember("lot-photo-year", ["cook"], MONTHLY_DAYS, async () => {
      const { services } = await read("County photos", `${COUNTY_PHOTOS}?f=json`);
      const years = (services ?? []).map((x: any) => Number(/^CookOrtho(20\d\d)$/.exec(x.name)?.[1])).filter(Boolean);
      if (!years.length) throw new Error("County photos are not listed");
      return Math.max(...years);
    });
  } catch (err: any) { console.warn("[lot-layout]", err.message); return null; }
}

/** The County's photo of one lot, as a base64 JPEG. Refuses anything but a lot-sized piece of Chicago. */
/** `close` is for a reader that needs to see surfaces: the same dots, drawn larger. */
export function getLotPhoto(year: number, box: number[], close = false): Promise<string> {
  const [w, s, e, n] = box;
  const ok = Number.isInteger(year) && year >= 2009 && year <= 2100 && box.length === 4 && box.every(Number.isFinite)
    && w > -88 && e < -87.4 && s > 41.6 && n < 42.1 && e > w && n > s && e - w < 0.004 && n - s < 0.003;
  if (!ok) throw new RangeError("Not a lot in Chicago");
  return remember("lot-photo", [year, ...box, ...(close ? ["close"] : [])], MONTHLY_DAYS, async () => {
    // The photo has two dots a foot. Three keeps edges clean once it is turned.
    const tall = (n - s) * feetPerDegree, across = (e - w) * feetPerDegree * Math.cos((n * Math.PI) / 180);
    const high = Math.min(1500, Math.round(tall * (close ? Math.min(9, 1500 / Math.max(tall, across)) : 3)));
    // Shaped like the box in degrees. For any other shape the County quietly shows a larger area.
    const wide = Math.round((high * (e - w)) / (n - s));
    const response = await fetch(`${COUNTY_PHOTOS}/CookOrtho${year}/ImageServer/exportImage?${new URLSearchParams({
      bbox: box.join(","), bboxSR: "4326", imageSR: "4326", size: `${wide},${high}`, format: "jpg", compressionQuality: "85", interpolation: "RSP_BilinearInterpolation", f: "image",
    })}`, { signal: AbortSignal.timeout(15000) });
    const bytes = response.ok && /^image\//.test(response.headers.get("content-type") ?? "") ? Buffer.from(await response.arrayBuffer()) : null;
    // A blank square, where a flight has no coverage, is far smaller than a real photo.
    if (!bytes || bytes.length < wide * high * (close ? 0.01 : 0.02)) throw new Error("County photo did not answer");
    return bytes.toString("base64");
  });
}

/** The lot size on the Assessor's newest card. null when there is no card, or several that differ. */
async function countyLotSize(pin10: string): Promise<number | null> {
  const rows = await read("County lot size", `${COUNTY_CARDS}?${new URLSearchParams({
    $select: "year,char_land_sf", $where: `pin='${pin10}0000'`, $order: "year DESC", $limit: "10",
  })}`);
  const newest = rows.filter((r: any) => r.year === rows[0].year).map((r: any) => Number(r.char_land_sf));
  return newest.length && newest.every((n: number) => n > 0 && n === newest[0]) ? newest[0] : null;
}

/** How far around to compare lot widths, in feet, and the fewest lots that make a fair comparison. */
const WIDTHS_WITHIN = 660, FEWEST_LOTS = 20;
/** The short side, long side and squareness of the smallest rectangle around a lot, so tilted streets measure the same. */
export function lotRectangle(ring: Ring): { width: number; depth: number; fill: number } {
  const across = feetPerDegree * Math.cos((ring[0][1] * Math.PI) / 180), pts = ring.map(([x, y]): Xy => [(x - ring[0][0]) * across, (y - ring[0][1]) * feetPerDegree]);
  let best = { width: 0, depth: 0, fill: 0 }, least = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], l = Math.hypot(dx, dy);
    if (l < 1) continue;
    const a = pts.map(([x, y]) => (x * dx + y * dy) / l), b = pts.map(([x, y]) => (y * dx - x * dy) / l);
    const w = Math.max(...a) - Math.min(...a), h = Math.max(...b) - Math.min(...b);
    if (w * h < least) { least = w * h; best = { width: Math.min(w, h), depth: Math.max(w, h), fill: areaOf(pts) / (w * h) }; }
  }
  return best;
}
/** Only whole, regular lots are compared. Corners cut off, double blocks and railroad strips would bend the middle. */
export function compareWidths(own: number, rings: Ring[]): LotWidths | null {
  const widths = rings.map(lotRectangle).filter((r) => r.fill > 0.95 && r.depth >= 90 && r.depth <= 180 && r.width >= 15 && r.width <= 100).map((r) => r.width).sort((a, b) => a - b);
  return widths.length < FEWEST_LOTS ? null : { feet: WIDTHS_WITHIN, lots: widths.length, middle: Math.round(widths[Math.floor(widths.length / 2)]), narrower: widths.filter((w) => w < own - 1).length };
}
async function parcelsAround([w, s, e, n]: number[]): Promise<Ring[]> {
  const up = WIDTHS_WITHIN / feetPerDegree, over = up / Math.cos((s * Math.PI) / 180), found = new Map<string, Ring>();
  for (let page = 0; page < 4; page++) {
    const r = await read("County parcel map", `${COUNTY_PARCELS}?${new URLSearchParams({
      geometry: [w - over, s - up, e + over, n + up].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "PIN10", resultOffset: String(page * 1000), resultRecordCount: "1000", f: "json",
    })}`);
    if (!Array.isArray(r.features)) throw new Error("County parcel map did not answer");
    for (const f of r.features) if (f.geometry?.rings?.length && !found.has(f.attributes.PIN10)) found.set(f.attributes.PIN10, f.geometry.rings[0]);
    if (!r.exceededTransferLimit) return Array.from(found.values());
  }
  throw new Error("County parcel map did not answer in full");
}

/** Whether a stretch of street carries this house number, on the odd or even side it belongs to. */
export const servesHouse = (r: any, house: number) => [[r.l_f_add, r.l_t_add], [r.r_f_add, r.r_t_add]].some(([a, b]) => {
  const from = Math.min(Number(a), Number(b)), to = Math.max(Number(a), Number(b));
  return from > 0 && from % 2 === house % 2 && house >= from && house <= to;
});
const streetTitle = (r: any) => [r.pre_dir, r.street_nam, r.street_typ].filter(Boolean).join(" ").toLowerCase().replace(/\b[a-z]/g, (c: string) => c.toUpperCase());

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
  const [outlines, streets, since, year, curbs, countySqft, near, lotsAround] = await Promise.all([
    read("County building map", `${COUNTY_BUILDINGS}?${new URLSearchParams({
      geometry: [w, s, e, n].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "Height", f: "json",
    })}`),
    read("City street map", `${CITY_STREETS}?${new URLSearchParams({
      $select: "the_geom,pre_dir,street_nam,street_typ,status,l_f_add,l_t_add,r_f_add,r_t_add", $limit: "200", $where: `intersects(the_geom,'POLYGON((${corners}))')`,
    })}`),
    laterPermits(street),
    newestPhoto(),
    // Only the street and sidewalk labels need this, so a failure leaves them off.
    read("City curb map", `${CITY_CURBS}?${new URLSearchParams({
      geometry: [w - reach / 2, s - reach / 2, e + reach / 2, n + reach / 2].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "OBJECTID", f: "json",
    })}`).then((r) => (r.features ?? []).flatMap((f: any) => f.geometry?.paths ?? []) as Ring[], (err) => { console.warn("[lot-layout]", err.message); return null; }),
    countyLotSize(pin10).catch((err) => { console.warn("[lot-layout]", err.message); return undefined; }),
    // Only the label behind the lot needs this, so a failure leaves it off.
    read("County parcel map", `${COUNTY_PARCELS}?${new URLSearchParams({
      geometry: [w - reach / 4, s - reach / 4, e + reach / 4, n + reach / 4].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "PIN10", f: "json",
    })}`).then((r) => r.exceededTransferLimit || !Array.isArray(r.features) ? null : r.features, (err) => { console.warn("[lot-layout]", err.message); return null; }),
    // Only the width comparison needs this, so a failure leaves it off.
    parcelsAround([w, s, e, n]).catch((err) => { console.warn("[lot-layout]", err.message); return null; }),
  ]);
  if (!Array.isArray(outlines.features) || outlines.exceededTransferLimit) throw new Error("County building map did not answer in full");
  const drawn = (r: any): Ring[] => r.the_geom?.type === "LineString" ? [r.the_geom.coordinates] : r.the_geom?.coordinates ?? [];
  const names = countyStreetNames(street.name);
  const own = (r: any) => r.pre_dir === street.direction && names.includes(r.street_nam) && (!street.suffix || r.street_typ === street.suffix);
  // The City can draw two lines under one street name. The one numbered for this house is the one in front of it.
  const named = streets.filter(own), numbered = named.filter((r: any) => servesHouse(r, Number(street.houseNumber)));
  const lines = (numbered.length ? numbered : named).flatMap(drawn);
  const around: Around | undefined = near ? {
    lots: near.filter((f: any) => f.attributes.PIN10 !== pin10).flatMap((f: any) => f.geometry?.rings ?? []),
    streets: streets.filter((r: any) => r.status !== "V").map((r: any) => ({ name: streetTitle(r), lines: drawn(r) })),
  } : undefined;
  const layout = measureLayout(ring[0], outlines.features.map((f: any) => ({ rings: f.geometry.rings, height: Number(f.attributes.Height) || null })), lines, curbs ?? [], around);
  if (layout.status !== "measured") return layout;
  const settled = countySqft === undefined ? layout : withCountySize(layout, countySqft);
  return { ...settled, since, widths: lotsAround && compareWidths(settled.lotWidth, lotsAround), widthsRead: !!lotsAround, aroundRead: !!near, picture: year ? { ...settled.picture!, year } : undefined };
}

/** Lot and building sizes for one address, shared by every report. Kept only when every source answered. */
export function getLotLayout(address: string, pin: string): Promise<LotLayout> {
  const street = countyStreet(address), lot = pin.replace(/\D/g, "").slice(0, 10);
  if (!street?.direction || lot.length !== 10) return Promise.resolve({ status: "no-lot" });
  return remember("lot-layout-widths2", [lot, street], MONTHLY_DAYS, () => findLayout(lot, street), (found) => found.status !== "measured" || (found.since !== null && !!found.picture && found.countySqft !== undefined && found.aroundRead !== false && found.widthsRead !== false));
}
