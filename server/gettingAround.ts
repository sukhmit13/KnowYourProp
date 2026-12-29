import { parseAddresses, type RecordAddress } from "../shared/recordAddress";
import type { Divvy, GettingAround, PermitParking, StreetFacts } from "../shared/gettingAround";
import { nearbyRides } from "./transitRides";

/** Divvy stations, the street itself and permit parking, from the City's own lists, for one address. */
const CITY = "https://data.cityofchicago.org/resource";
async function rows(set: string, query: Record<string, string>): Promise<any[]> {
  const res = await fetch(`${CITY}/${set}.json?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from City list ${set}`);
  const found = await res.json();
  if (!Array.isArray(found)) throw new Error(`City list ${set} sent no rows`);
  return found;
}
const milesTo = (lat: number, lon: number, bLat: number, bLon: number) => Math.hypot((bLat - lat) * 69.0, (bLon - lon) * 69.172 * Math.cos(lat * Math.PI / 180));

export function divvyNear(lat: number, lon: number, stations: any[]): Divvy {
  const near = stations.filter((s) => s.status === "In Service")
    .map((s) => ({ name: String(s.station_name).replace(/\*$/, "").trim(), docks: Number(s.total_docks) || 0, lat: Number(s.latitude), lon: Number(s.longitude), miles: milesTo(lat, lon, Number(s.latitude), Number(s.longitude)) }))
    .filter((s) => s.miles <= 0.5).sort((a, b) => a.miles - b.miles);
  const quarter = near.filter((s) => s.miles <= 0.25);
  return { quarter: quarter.length, quarterDocks: quarter.reduce((sum, s) => sum + s.docks, 0), half: near.length, nearest: near.map((s) => ({ ...s, miles: Math.round(s.miles * 100) / 100 })) };
}

// ── The street ───────────────────────────────────────────────────────
const COMPASS = { N: "north", S: "south", E: "east", W: "west" } as const;
const words = (text: string) => text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap, c) => gap + c.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => `Mc${c.toUpperCase()}`);
/** "2333|W|OHIO|ST|" as "W Ohio St". A dead end or an unnamed point has no name. */
function crossName(text: string | undefined): string | null {
  const [, dir, name, type] = String(text ?? "").split("|");
  if (name === "DEAD END") return "a dead end";
  return name ? [dir, words(name), words(type ?? "")].filter(Boolean).join(" ") : null;
}
interface Piece { row: any; from: [number, number]; to: [number, number]; feet: number }
const apart = (a: [number, number], b: [number, number]) => milesTo(a[1], a[0], b[1], b[0]) * 5280;
const same = (a: RecordAddress, b: RecordAddress) => a.name === b.name && (!a.dir || a.dir === b.dir) && (!a.suffix || !b.suffix || a.suffix === b.suffix);
function streetOf(row: any): RecordAddress | null {
  return parseAddresses(`1 ${row.pre_dir ?? ""} ${row.street_nam ?? ""} ${row.street_typ ?? ""}`)[0] ?? null;
}
/** Does this piece of street hold the house number, on the side with that kind of number? */
function holds(row: any, number: number): boolean {
  return [["l_f_add", "l_t_add"], ["r_f_add", "r_t_add"]].some(([f, t]) => {
    const a = Number(row[f]), b = Number(row[t]), lo = Math.min(a, b), hi = Math.max(a, b);
    return lo > 0 && number % 2 === lo % 2 && number >= lo && number <= hi;
  });
}
const numbers = (row: any) => [row.l_f_add, row.l_t_add, row.r_f_add, row.r_t_add].map(Number).filter((n) => n > 0);
/** The City draws a block's last address short of the corner, so a number just past it still counts when nothing else holds it. */
function nearNumber(pieces: Piece[], number: number): Piece[] {
  return pieces.flatMap((p) => {
    const all = numbers(p.row), gap = all.length ? Math.max(Math.min(...all) - number, number - Math.max(...all), 0) : Infinity;
    return gap <= 40 ? [{ p, gap }] : [];
  }).sort((a, b) => a.gap - b.gap).slice(0, 1).map(({ p }) => p);
}

export function streetFacts(address: string, all: any[]): StreetFacts | null {
  const at = parseAddresses(address)[0];
  if (!at) return null;
  const pieces: Piece[] = all.flatMap((row) => {
    const own = streetOf(row), line = row.the_geom?.coordinates;
    if (!own || !same(at, own) || !line?.length || /^(UC|V|P)$/.test(row.status ?? "")) return [];
    return [{ row, from: line[0][0], to: line[line.length - 1].slice(-1)[0], feet: Number(row.length) || 0 }];
  });
  let here = pieces.filter((p) => holds(p.row, at.lo));
  if (!here.length) here = nearNumber(pieces, at.lo);
  const types = new Set(here.map((p) => `${streetOf(p.row)!.dir}|${streetOf(p.row)!.suffix}`));
  if (!here.length || types.size > 1) return null; // Two streets share the name, so either could be meant.
  const [block] = here;
  // What the City's direction says must agree with how the street is drawn; otherwise only "one-way" is certain.
  const direction = (p: Piece): StreetFacts["travel"] => {
    const way = p.row.dir_travel, name = p.row.oneway_dir as keyof typeof COMPASS;
    if (way !== "F" && way !== "T") return "both";
    const [a, b] = way === "F" ? [p.from, p.to] : [p.to, p.from], dx = (b[0] - a[0]) * 0.745, dy = b[1] - a[1];
    const agrees = { N: dy, S: -dy, E: dx, W: -dx }[name];
    return agrees != null && agrees > 0 ? COMPASS[name] : "one-way";
  };
  // A boulevard is drawn as two one-way roads side by side, only one of them carrying the address.
  const middle = (p: Piece): [number, number] => [(p.from[0] + p.to[0]) / 2, (p.from[1] + p.to[1]) / 2];
  const travel = direction(block), opposite: Record<string, string> = { north: "south", south: "north", east: "west", west: "east" };
  const divided = travel !== "both" && pieces.some((p) => p !== block && direction(p) === opposite[travel] && apart(middle(p), middle(block)) < 200);

  // Follow the same street through each corner. The two sides of a corner can be drawn a few feet apart, so close ends count as joined.
  const used = new Set<Piece>([block]), covered = [numbers(block.row)];
  let tangled = divided;
  /** The pieces past one end of the block, each with what is at the corner before it, and what is at the far end. */
  const follow = (end: "from" | "to") => {
    const past: { p: Piece; corner: string | null }[] = [];
    let point = block[end], cross = crossName(end === "from" ? block.row.f_cross : block.row.t_cross);
    for (;;) {
      const next = pieces.filter((p) => !used.has(p)).flatMap((p) => [{ p, near: apart(p.from, point), out: "to" as const }, { p, near: apart(p.to, point), out: "from" as const }])
        .filter((c) => c.near <= 150).sort((a, b) => a.near - b.near)[0];
      if (!next) return { past, end: cross };
      // Two pieces with the same house numbers are side-by-side roadways, so the length would be counted twice.
      const range = numbers(next.p.row);
      if (range.length && covered.some((c) => c.length && Math.min(Math.max(...c), Math.max(...range)) - Math.max(Math.min(...c), Math.min(...range)) > 4)) tangled = true;
      covered.push(range); used.add(next.p); past.push({ p: next.p, corner: cross });
      point = next.p[next.out]; cross = crossName(next.out === "from" ? next.p.row.f_cross : next.p.row.t_cross);
    }
  };
  const sides = [follow("from"), follow("to")] as const;
  // The map also splits a block where nothing crosses, so the block goes on to the next corner with a name.
  let blockFt = block.feet;
  const between = sides.map(({ past, end }) => {
    for (const { p, corner } of past) { if (corner || tangled) return corner; blockFt += p.feet; }
    return end;
  }) as StreetFacts["between"];
  const own = streetOf(block.row)!, { row } = block;
  return {
    street: [own.dir, words(row.street_nam), words(row.street_typ ?? "")].filter(Boolean).join(" "), blockFt: Math.round(blockFt), between,
    travel: divided ? "both" : travel, divided,
    runFt: tangled ? null : Math.round(Array.from(used).reduce((sum, p) => sum + p.feet, 0)), ends: tangled ? [null, null] : [sides[0].end, sides[1].end],
  };
}

// ── Permit parking ───────────────────────────────────────────────────
export function permitParking(address: string, all: any[]): PermitParking | null {
  const at = parseAddresses(address)[0];
  if (!at) return null;
  const listed = all.filter((r) => r.status === "ACTIVE").filter((r) => {
    const own = parseAddresses(`1 ${r.street_direction ?? ""} ${r.street_name ?? ""} ${r.street_type ?? ""}`)[0];
    return own && same(at, own);
  });
  const block = Math.floor(at.lo / 100), side = at.lo % 2 ? "O" : "E", unique = (list: any[]) => Array.from(new Set(list.map((r) => String(r.zone)))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const holdsIt = (r: any) => Number(r.address_range_low) <= at.lo && at.lo <= Number(r.address_range_high);
  const onBlock = (r: any) => Math.floor(Number(r.address_range_low) / 100) <= block && block <= Math.floor(Number(r.address_range_high) / 100);
  const signs = listed.filter((r) => r.buffer !== "Y");
  const here = unique(signs.filter((r) => r.odd_even === side && holdsIt(r)));
  return { here, across: unique(signs.filter((r) => onBlock(r) && !(r.odd_even === side && holdsIt(r)))).filter((z) => !here.includes(z)),
    eligible: unique(listed.filter((r) => r.buffer === "Y" && r.odd_even === side && holdsIt(r))).filter((z) => !here.includes(z)) };
}

const quoted = (name: string) => name.replace(/'/g, "''");
export async function getGettingAround(address: string, lat: number, lon: number): Promise<GettingAround> {
  const at = parseAddresses(address)[0], missed: string[] = [];
  const part = async <T>(label: string, work: () => Promise<T>): Promise<T | null> => {
    try { return await work(); } catch (e) { console.error(`[getting-around] ${label}:`, (e as Error).message); missed.push(label); return null; }
  };
  const box = 0.5 / 69 * 1.05, wide = box / Math.cos(lat * Math.PI / 180);
  const [divvy, street, parking] = await Promise.all([
    part("Divvy stations", async () => divvyNear(lat, lon, await rows("bbyy-e7gq", { $select: "station_name,total_docks,status,latitude,longitude", $where: `latitude between ${lat - box} and ${lat + box} and longitude between ${lon - wide} and ${lon + wide}`, $limit: "500" }))),
    !at ? null : part("the street map", async () => streetFacts(address, await rows("pr57-gg9e", { $where: `street_nam like '%${quoted(at.name)}%'`, $limit: "3000", $select: "the_geom,pre_dir,street_nam,street_typ,l_f_add,l_t_add,r_f_add,r_t_add,oneway_dir,dir_travel,f_cross,t_cross,length,status" }))),
    !at ? null : part("permit parking", async () => permitParking(address, await rows("u9xt-hiju", { $where: `street_name like '%${quoted(at.name)}%' and status='ACTIVE'`, $limit: "3000", $select: "status,zone,odd_even,address_range_low,address_range_high,street_direction,street_name,street_type,buffer" }))),
  ]);
  const rides = nearbyRides(lat, lon);
  if (!rides) missed.push("ride times");
  return { rides, divvy, street, parking, missed };
}
