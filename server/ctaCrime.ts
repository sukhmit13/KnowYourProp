import fs from "fs";
import type { CtaCrime } from "../shared/crime";
import { crimeGroup } from "./crimeGroup";
import { communityShapes, finder } from "./areaIndex";
import { ask, LAST_YEAR } from "./crimeFile";
import { RAIL_FILE } from "./ridershipRefresh";
import { remember } from "./sharedCache";
import { ctaRailStations, type RailStation } from "./transit";

/** The City's own words for the place. Car parks, tracks and buses are left out: they can be far from any station. */
export const AT_A_STATION = ["CTA STATION", "CTA PLATFORM", "CTA TRAIN", 'CTA "L" TRAIN'];
export const BUS_STOP = "CTA BUS STOP";
/** Measured on the year to December 2026: 96% of station and platform reports and 90% of train reports are this close to a station. */
const REACH_MILES = 250 / 1609.344;
const NEARBY_MILES = 1, SHOWN = 2;

export interface CtaReport { fbi_cd?: string; _location_description?: string; latitude?: string; longitude?: string }
export type Ridership = Record<string, { months: Record<string, { total: number }> }>;

function miles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180, a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(a));
}
const away = (s: RailStation, lat: number, lon: number) => Math.min(...s.points.map((p) => miles(p.lat, p.lon, lat, lon)));

/** Each report goes to its closest station only, so no report is counted at two. `stations` must be the ones inside Chicago: other cities' police are not in the file. */
export function stationCrime(lat: number, lon: number, reports: CtaReport[], stations: RailStation[], ridership: Ridership): Omit<CtaCrime, "busStops"> {
  const months = Array.from(new Set(Object.values(ridership).flatMap((s) => Object.keys(s.months)))).sort().slice(-12);
  const counts = new Map(stations.map((s) => [s.id, { total: 0, onTrains: 0, violent: 0, property: 0 }]));
  for (const row of reports) {
    const y = Number(row.latitude), x = Number(row.longitude);
    if (!AT_A_STATION.includes(row._location_description ?? "") || !y || !x) continue;
    let best: RailStation | null = null, least = REACH_MILES;
    for (const s of stations) { const d = away(s, y, x); if (d <= least) { best = s; least = d; } }
    if (!best) continue;
    const c = counts.get(best.id)!, group = crimeGroup(String(row.fbi_cd ?? "").trim().toUpperCase());
    c.total++;
    if (row._location_description!.includes("TRAIN")) c.onTrains++;
    if (group !== "other") c[group]++;
  }
  // A station with a month missing was closed or renamed for part of the year, so it gets no rate.
  const riders = (id: string) => {
    const kept = months.map((m) => ridership[id]?.months[m]?.total);
    return months.length === 12 && kept.every((n) => typeof n === "number" && n > 0) ? kept.reduce((sum: number, n) => sum + n!, 0) : null;
  };
  const rate = (count: number, people: number) => Math.round(count / people * 1e7) / 10;
  const rated = stations.map((s) => ({ count: counts.get(s.id)!.total, riders: riders(s.id) })).filter((s): s is { count: number; riders: number } => s.riders != null);
  const all = rated.reduce((sum, s) => sum + s.riders, 0);
  // Compared before rounding, so two stations that only look equal are not treated as a tie.
  const lowerThan = (count: number, people: number) => {
    const higher = rated.filter((s) => s.count / s.riders > count / people).length;
    return rated.length > 1 ? Math.floor(higher / (rated.length - 1) * 100) : null;
  };
  return {
    stations: stations.map((s) => ({ s, d: away(s, lat, lon) })).filter(({ d }) => d <= NEARBY_MILES).sort((a, b) => a.d - b.d).slice(0, SHOWN).map(({ s, d }) => {
      const c = counts.get(s.id)!, people = riders(s.id);
      return { name: s.name, lines: s.lines, miles: Math.round(d * 100) / 100, ...c, riders: people, perMillion: people ? rate(c.total, people) : null, lowerThanPercent: people ? lowerThan(c.total, people) : null };
    }),
    city: all ? { perMillion: rate(rated.reduce((sum, s) => sum + s.count, 0), all), stations: rated.length } : null,
    ridersTo: months.length === 12 ? months[11] : null,
  };
}

/** One download a day, shared by every report. */
export async function fetchStationCrime(lat: number, lon: number): Promise<Omit<CtaCrime, "busStops">> {
  const reports = await remember<CtaReport[]>("crime-dates", "cta-stations-v1", 1, async () => {
    const rows = await ask(LAST_YEAR, {
      select: "fbi_cd,_location_description,latitude,longitude",
      where: `_location_description in (${AT_A_STATION.map((p) => `'${p}'`).join(",")})`, limit: "50000",
    });
    // An empty answer means the City renamed the places, never that a year passed without a report.
    if (!rows.length || rows.length >= 50_000) throw new Error(`The City's crime file gave ${rows.length} station reports`);
    return rows;
  });
  const inChicago = finder(communityShapes());
  const stations = ctaRailStations().filter((s) => inChicago(s.points[0].lon, s.points[0].lat));
  if (!stations.length) throw new Error("CTA stations are not loaded yet");
  return stationCrime(lat, lon, reports, stations, JSON.parse(await fs.promises.readFile(RAIL_FILE, "utf8")));
}
