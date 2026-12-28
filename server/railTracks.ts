import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { feetTo } from "./placesNearby";
import type { RailTracks } from "../shared/whatsNearby";

/**
 * How far Metra tracks and other railroad tracks are. The County lists only the closest railroad of any kind, so near an
 * "L" line it never says where the Metra or freight tracks are.
 * Where the tracks are: the Federal Railroad Administration's map. Which Metra line uses them: the routes in Metra's schedule file.
 */
const FILE = "rail_tracks.json";
const MAP = "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_North_American_Rail_Network_Lines/FeatureServer/0";
/** Chicago and about two miles around it. */
const AREA = "-87.98,41.61,-87.49,42.06";
type Point = [number, number];
interface Stretch { /** Metra line names, or null for tracks without commuter trains. */ lines: string[] | null; owner: string | null; kind: string; at: Point[][] }
interface RailList extends ListFile { mapYear: string; stretches: Stretch[] }

/** The map's kinds of track still in place and in service. Abandoned, removed, out-of-service lines and trails are left out. */
const KIND: Record<string, string> = { M: "main line", S: "siding", I: "industrial track", O: "industrial track", Y: "rail yard" };
const OWNERS: Record<string, string> = {
  NS: "Norfolk Southern", UP: "Union Pacific", IHB: "Indiana Harbor Belt", CN: "Canadian National", BRC: "Belt Railway of Chicago", BNSF: "BNSF", CSXT: "CSX",
  CPKC: "Canadian Pacific Kansas City", CRL: "Chicago Rail Link", CSS: "Chicago South Shore & South Bend", AMTK: "Amtrak", NIRC: "Metra", IAIS: "Iowa Interstate",
  MWRD: "Metropolitan Water Reclamation District",
};
const SOUTH_SHORE = "South Shore Line";
const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Each Metra line's route, as one path for each way it runs. */
export function readRoutes(shapes: string, routes: string): { line: string; at: Point[] }[] {
  const rows = (text: string) => text.trim().split(/\r?\n/).slice(1).map((row) => row.split(",").map((cell) => cell.trim()));
  const names = new Map(rows(routes).map((r) => [r[0], r[2]] as [string, string]));
  const paths = new Map<string, { order: number; at: Point }[]>();
  for (const [id, lat, lon, order] of rows(shapes)) {
    if (!paths.has(id)) paths.set(id, []);
    paths.get(id)!.push({ order: Number(order), at: [Number(lon), Number(lat)] });
  }
  return Array.from(paths.entries()).map(([id, points]) => {
    const line = names.get(id.replace(/_[IO]B_\d+$/, ""));
    if (!line) throw new Error(`Metra route ${id} has no line name`);
    return { line, at: points.sort((a, b) => a.order - b.order).map((p) => p.at) };
  });
}

/** Points along a stretch, including halfway between its corners. */
const along = (line: Point[]): Point[] => line.flatMap((p, i) => i ? [[(p[0] + line[i - 1][0]) / 2, (p[1] + line[i - 1][1]) / 2] as Point, p] : [p]);
export function readStretches(features: any[], routes: { line: string; at: Point[] }[]): Stretch[] {
  return features.flatMap((f): Stretch[] => {
    const { NET, PASSNGR, RROWNER1 } = f.properties ?? {}, kind = KIND[NET], shape = f.geometry;
    if (!kind || !shape) return [];
    const at: Point[][] = shape.type === "LineString" ? [shape.coordinates] : shape.coordinates;
    const owner = OWNERS[RROWNER1] ?? null, kept = at.map((line) => line.map(([lon, lat]) => [round(lon), round(lat)] as Point));
    // B is Amtrak and commuter trains together; C is commuter trains.
    if (PASSNGR !== "B" && PASSNGR !== "C") return [{ lines: null, owner, kind, at: kept }];
    if (RROWNER1 === "NICD") return [{ lines: [SOUTH_SHORE], owner: null, kind, at: kept }];
    const points = at.flatMap(along);
    const lines = routes.filter((r) => points.filter(([lon, lat]) => feetTo(lat, lon, { at: [r.at], area: false }) <= 200).length >= points.length * 0.8).map((r) => r.line);
    return [{ lines: Array.from(new Set(lines)).sort(), owner, kind, at: kept }];
  });
}

async function build(): Promise<Record<string, ListFile>> {
  const get = async (url: string) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) }), body: any = res.ok ? await res.json() : null;
    if (!body || body.error) throw new Error(`Railroad map: HTTP ${res.status}`);
    return body;
  };
  const zip = new AdmZip(path.join(DATA_DIR, "gtfs", "metra_gtfs.zip")), read = (name: string) => {
    const entry = zip.getEntry(name);
    if (!entry) throw new Error(`Metra's schedule file has no ${name}`);
    return entry.getData().toString("utf8");
  };
  const routes = readRoutes(read("shapes.txt"), read("routes.txt")), features: any[] = [];
  const updated = Number((await get(`${MAP}?f=json`)).editingInfo?.dataLastEditDate);
  for (let page = 0, more = true; more && page < 10; page++) {
    const q = new URLSearchParams({ where: "1=1", geometry: AREA, geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", outFields: "NET,PASSNGR,RROWNER1", orderByFields: "OBJECTID", resultOffset: String(page * 2000), resultRecordCount: "2000", f: "geojson" });
    const rows = (await get(`${MAP}/query?${q}`)).features;
    features.push(...rows);
    more = rows.length === 2000;
  }
  const stretches = readStretches(features, routes), commuter = stretches.filter((s) => s.lines);
  const found = new Set(commuter.flatMap((s) => s.lines!)), expected = new Set(routes.map((r) => r.line));
  const missing = Array.from(expected).filter((line) => !found.has(line)), unnamed = commuter.filter((s) => !s.lines!.length).length;
  if (!updated || stretches.length < 1500 || missing.length || unnamed > commuter.length * 0.05) throw new Error(`Railroad map: ${stretches.length} stretches, ${unnamed} commuter stretches unnamed, missing ${missing.join(", ") || "none"}`);
  return { [FILE]: { generatedAt: new Date().toISOString(), mapYear: String(new Date(updated).getUTCFullYear()), stretches } as RailList };
}
export const RAIL_TRACKS: KeptList = { key: "rail-tracks-v1", files: [FILE], days: 30, build };

let kept: RailList | null = null;
onListChange(FILE, () => { kept = null; });

/** The nearest tracks with commuter trains, and the nearest without them. */
export function nearestRail(lat: number, lon: number, { stretches, mapYear }: Pick<RailList, "stretches" | "mapYear">): RailTracks {
  const nearest = (commuter: boolean) => stretches.filter((s) => !!s.lines === commuter).map((s) => ({ s, distanceFt: Math.round(feetTo(lat, lon, { at: s.at, area: false })) })).sort((a, b) => a.distanceFt - b.distanceFt)[0];
  const metra = nearest(true), other = nearest(false);
  return {
    commuter: metra ? { lines: metra.s.lines!, distanceFt: metra.distanceFt } : null,
    other: other ? { owner: other.s.owner, kind: other.s.kind, distanceFt: other.distanceFt } : null, dataYear: mapYear,
  };
}
export function railTracks(lat: number, lon: number): RailTracks | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as RailList; } catch { return null; }
  return nearestRail(lat, lon, kept);
}
