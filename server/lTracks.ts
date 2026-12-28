import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { feetTo } from "./placesNearby";
import type { LTracks } from "../shared/whatsNearby";

/**
 * How far the "L" tracks are, and whether they run above ground there. There is no usable noise figure for one address:
 * the federal noise map says it "should not be used to evaluate noise levels in individual locations".
 */
const FILE = "l_tracks.json", SET = "https://data.cityofchicago.org";
interface Stretch { lines: string; below: boolean; at: [number, number][][] }
interface TrackList extends ListFile { mapYear: string; stretches: Stretch[] }
const round = (n: number) => Math.round(n * 1e5) / 1e5;

export function readTracks(rows: any[]): Stretch[] {
  return rows.flatMap((r) => {
    const shape = r.the_geom, below = /^subway$/i.test(r.type ?? "");
    if (!shape || !r.lines || !(below || /elevated|at grade/i.test(r.type ?? ""))) return [];
    const lines: number[][][] = shape.type === "LineString" ? [shape.coordinates] : shape.coordinates;
    return [{ lines: String(r.lines).replace(/\(Exp\)/g, "(Express)"), below, at: lines.map((line) => line.map(([lon, lat]) => [round(lon), round(lat)] as [number, number])) }];
  });
}
async function build(): Promise<Record<string, ListFile>> {
  const get = async (url: string) => { const res = await fetch(url, { signal: AbortSignal.timeout(60_000) }); if (!res.ok) throw new Error(`"L" tracks: HTTP ${res.status}`); return res.json(); };
  const [rows, about] = await Promise.all([get(`${SET}/resource/xbyr-jnvx.json?$limit=2000`), get(`${SET}/api/views/xbyr-jnvx.json`)]);
  const stretches = readTracks(rows), updated = Number(about.rowsUpdatedAt);
  if (stretches.length < 140 || stretches.filter((s) => s.below).length < 15 || !updated) throw new Error(`"L" tracks: only ${stretches.length} came back`);
  return { [FILE]: { generatedAt: new Date().toISOString(), mapYear: String(new Date(updated * 1000).getUTCFullYear()), stretches } as TrackList };
}
export const L_TRACKS: KeptList = { key: "l-tracks-v1", files: [FILE], days: 30, build };

let kept: TrackList | null = null;
onListChange(FILE, () => { kept = null; });

/** The nearest tracks above ground, and the nearest subway when it is closer. */
export function nearestTracks(lat: number, lon: number, { stretches, mapYear }: Pick<TrackList, "stretches" | "mapYear">): LTracks {
  const nearest = (below: boolean) => stretches.filter((s) => s.below === below).map((s) => ({ lines: s.lines, distanceFt: Math.round(feetTo(lat, lon, s)) })).sort((a, b) => a.distanceFt - b.distanceFt)[0] ?? null;
  const above = nearest(false), subway = nearest(true);
  return { above, subway: subway && (!above || subway.distanceFt < above.distanceFt) ? subway : null, dataYear: mapYear };
}
export function lTracks(lat: number, lon: number): LTracks | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as TrackList; } catch { return null; }
  return nearestTracks(lat, lon, kept);
}
