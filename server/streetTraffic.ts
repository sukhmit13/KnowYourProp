/**
 * Street traffic from the City's camera counts (Average Daily Traffic Counts, gc7y-n4xa).
 * The City publishes each direction of a street as its own row, so a street's daily
 * total is two rows added together. When only one side is counted, the answer says so.
 */
import { remember } from "./sharedCache";

const DATA = "https://data.cityofchicago.org/resource/gc7y-n4xa.json";
export const TRAFFIC_SOURCE_URL = "https://data.cityofchicago.org/d/gc7y-n4xa";
/** Streets farther than this say little about the address. */
const MAX_FT = 3960; // three quarters of a mile
/** A year with fewer days than this is not shown as that year's average. */
const MIN_DAYS = 180;

export interface Side { id: string; road: string | null; dir: string; from: string | null; to: string | null; s: [number, number]; e: [number, number]; avg: number }
export interface Stretch { sides: Side[]; avg: number }

const OPPOSITE: Record<string, string> = { NB: "SB", SB: "NB", EB: "WB", WB: "EB", Northeast: "Southwest", Southwest: "Northeast", Northwest: "Southeast", Southeast: "Northwest" };
const near = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 0.0009 && Math.abs(a[1] - b[1]) < 0.0012;

/** Two sides are one stretch when they share a road, run opposite ways, and start where the other ends. */
export function pairSides(sides: Side[]): Stretch[] {
  const byRoad = new Map<string, Side[]>();
  for (const side of sides) if (side.road) byRoad.set(side.road, [...(byRoad.get(side.road) ?? []), side]);
  const used = new Set<string>();
  const out: Stretch[] = [];
  for (const side of sides) {
    if (used.has(side.id)) continue;
    used.add(side.id);
    const other = (byRoad.get(side.road ?? "") ?? []).find((o) => !used.has(o.id) && o.dir === OPPOSITE[side.dir] && near(o.s, side.e) && near(o.e, side.s));
    if (other) used.add(other.id);
    const both = other ? [side, other] : [side];
    out.push({ sides: both, avg: both.reduce((n, x) => n + x.avg, 0) });
  }
  return out;
}

/** Feet from a point to the stretch of street itself, not to its middle. */
export function feetToStreet(lat: number, lon: number, a: [number, number], b: [number, number]): number {
  const FT = 364_567; // feet in one degree of latitude
  const k = Math.cos((lat * Math.PI) / 180);
  const [ax, ay, bx, by] = [(a[1] - lon) * k * FT, (a[0] - lat) * FT, (b[1] - lon) * k * FT, (b[0] - lat) * FT];
  const [dx, dy] = [bx - ax, by - ay];
  const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** A year counts only when every side has at least half a year of counts in it. */
export function yearlyTotals(rows: { year: string; segmentid: string; avg_count: string; days: string }[], sides: number): { year: number; avgCount: number }[] {
  const years = new Map<number, number[]>();
  for (const r of rows) if (Number(r.days) >= MIN_DAYS) years.set(Number(r.year), [...(years.get(Number(r.year)) ?? []), Number(r.avg_count)]);
  return Array.from(years).filter(([, v]) => v.length === sides).sort((a, b) => a[0] - b[0])
    .map(([year, v]) => ({ year, avgCount: Math.round(v.reduce((x, y) => x + y, 0)) }));
}

async function ask(params: Record<string, string>): Promise<any[]> {
  const res = await fetch(`${DATA}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Traffic counts answered ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("Traffic counts: unexpected reply");
  return rows;
}

/** Every counted street in the city, looked up once a day for everyone. */
const citySides = () => remember<Side[]>("street-traffic", "city", 1, async () => {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const rows = await ask({
    $select: "segmentid,max(roadname) as road,max(direction) as dir,max(fromsegment) as a,max(tosegment) as b,avg(startlat) as slat,avg(startlon) as slon,avg(endlat) as elat,avg(endlon) as elon,avg(vehiclecount) as n",
    $where: `timestamp>='${since}T00:00:00.000'`, $group: "segmentid", $limit: "10000",
  });
  return rows.map((r) => ({ id: r.segmentid, road: r.road ?? null, dir: r.dir, from: r.a ?? null, to: r.b ?? null, s: [+r.slat, +r.slon], e: [+r.elat, +r.elon], avg: +r.n } as Side))
    .filter((x) => [...x.s, ...x.e, x.avg].every(Number.isFinite));
}, (rows) => rows.length > 0);

export const warmStreetTraffic = () => citySides().then(() => undefined);

/** Null means no counted street within three quarters of a mile. A failed lookup throws. */
export async function streetTraffic(lat: number, lon: number) {
  const stretches = pairSides(await citySides());
  let best: Stretch | null = null, feet = Infinity;
  for (const st of stretches) for (const side of st.sides) {
    const d = feetToStreet(lat, lon, side.s, side.e);
    if (d < feet) { feet = d; best = st; }
  }
  if (!best || feet > MAX_FT) return null;

  const ids = best.sides.map((x) => `'${x.id.replace(/'/g, "''")}'`).join(",");
  const [recent, yearly] = await Promise.all([
    ask({ $select: "segmentid,timestamp,vehiclecount", $where: `segmentid in (${ids})`, $order: "timestamp DESC", $limit: "90" }),
    ask({ $select: "date_extract_y(timestamp) as year,segmentid,avg(vehiclecount) as avg_count,count(*) as days", $where: `segmentid in (${ids})`, $group: "year,segmentid", $order: "year" }),
  ]);
  // The newest day that has every side.
  const byDay = new Map<string, Map<string, number>>();
  for (const r of recent) byDay.set(r.timestamp, (byDay.get(r.timestamp) ?? new Map()).set(r.segmentid, Number(r.vehiclecount)));
  const day = Array.from(byDay).find(([, v]) => v.size === best!.sides.length);
  const directions = best.sides.map((x) => ({ direction: x.dir, count: Math.round(day?.[1].get(x.id) ?? x.avg) }));

  // Compared only with streets counted the same way: both directions with both, one with one.
  const peers = best.sides.length === 2
    ? stretches.filter((x) => x.sides.length === 2).map((x) => x.avg)
    : stretches.flatMap((x) => x.sides.map((s) => s.avg));
  const busier = peers.filter((n) => n > best!.avg).length;
  const first = best.sides[0];
  return {
    segmentId: best.sides.map((x) => x.id).join("+"),
    roadName: first.road,
    direction: best.sides.length === 2 ? "both directions" : first.dir,
    directions,
    fromSegment: first.from,
    toSegment: first.to,
    distanceFt: Math.round(feet),
    latestCount: directions.reduce((n, x) => n + x.count, 0),
    latestDate: day ? day[0].slice(0, 10) : null,
    cityRank: busier + 1,
    cityTotal: peers.length,
    percentile: Math.round((peers.filter((n) => n < best!.avg).length / peers.length) * 100),
    yearlyAverages: yearlyTotals(yearly, best.sides.length),
    sourceUrl: TRAFFIC_SOURCE_URL,
  };
}
