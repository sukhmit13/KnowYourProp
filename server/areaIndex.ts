import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import type { BBox, Feature, MultiPolygon, Polygon } from "geojson";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { fetchAgain } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { LODES_SOURCE, readLodes } from "./lodes";
import { getNmtcDataset } from "./nmtcData";
import { readSbifDistricts } from "./sbif";

/**
 * For each ZIP and community area: how many of its census tracts qualify for New Markets Tax Credits,
 * and which TIF districts in it take part in SBIF. Every figure is read from the program's own list.
 */
const FILE = "area_index.json";
const TIFS = "https://data.cityofchicago.org/resource/eejr-xtfb.geojson?$limit=1000";
/** The Census Bureau's list of every block, with its center. `city` is Chicago's place code. */
export const CHICAGO_BLOCKS = { url: `${LODES_SOURCE}/il_xwalk.csv.gz`, city: "1714000", columns: ["stplc", "trct", "zcta", "blklatdd", "blklondd"] };
/** A district has to cover at least this much of an area. Neighboring maps overlap by slivers along shared streets. */
const REAL_OVERLAP_SQ_METERS = 10_000;

type Shape = Feature<Polygon | MultiPolygon>;
export interface AreaFacts { sbifZones: { name: string }[]; nmtcTotalTracts: number; nmtcEligibleTracts: number; nmtcCoveragePct: number }
export interface AreaIndex extends ListFile { byZip: Record<string, AreaFacts>; byCommunityArea: Record<string, AreaFacts> }
export interface Block { tract: string; zip: string; lat: number; lon: number }

const shapes = (file: string): Shape[] => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")).features;
const inBox = ([west, south, east, north]: BBox, lon: number, lat: number) => lon >= west && lon <= east && lat >= south && lat <= north;

/** The area each point is in. Areas do not overlap, so the last answer is tried first. */
export function finder(areas: { id: string; shape: Shape }[]): (lon: number, lat: number) => string | null {
  const boxed = areas.map((a) => ({ ...a, box: turf.bbox(a.shape) }));
  let last = boxed[0];
  const holds = (a: typeof last, lon: number, lat: number) => inBox(a.box, lon, lat) && turf.booleanPointInPolygon([lon, lat], a.shape);
  return (lon, lat) => {
    if (!holds(last, lon, lat)) {
      const found = boxed.find((a) => holds(a, lon, lat));
      if (!found) return null;
      last = found;
    }
    return last.id;
  };
}
export const communityShapes = () => shapes("chicago_community_areas.geojson").map((shape) => ({ id: String(Number(shape.properties?.area_numbe ?? shape.properties?.area_num_1)), shape }));

/** Tracts by ZIP (every ZIP a tract reaches into) and by community area (the one holding most of its blocks). */
export function placeTracts(blocks: Block[], communityAt: (lon: number, lat: number) => string | null) {
  const byZip = new Map<string, Set<string>>(), counts = new Map<string, Map<string, number>>();
  for (const { tract, zip, lat, lon } of blocks) {
    if (!byZip.has(zip)) byZip.set(zip, new Set());
    byZip.get(zip)!.add(tract);
    const area = communityAt(lon, lat);
    if (!area) continue;
    if (!counts.has(tract)) counts.set(tract, new Map());
    counts.get(tract)!.set(area, (counts.get(tract)!.get(area) ?? 0) + 1);
  }
  const byArea = new Map<string, Set<string>>();
  for (const [tract, areas] of Array.from(counts)) {
    const [area] = Array.from(areas).sort((a, b) => b[1] - a[1])[0];
    if (!byArea.has(area)) byArea.set(area, new Set());
    byArea.get(area)!.add(tract);
  }
  return { byZip, byArea };
}

export function districtsIn(area: Shape, districts: Shape[]): string[] {
  const box = turf.bbox(area);
  return Array.from(new Set(districts.filter((d) => {
    const [west, south, east, north] = turf.bbox(d);
    if (west > box[2] || east < box[0] || south > box[3] || north < box[1]) return false;
    const shared = turf.intersect(turf.featureCollection([area, d]));
    return !!shared && turf.area(shared) >= REAL_OVERLAP_SQ_METERS;
  }).map((d) => String(d.properties?.name)))).sort();
}

async function build(): Promise<Record<string, AreaIndex>> {
  const blocks: Block[] = [];
  const [sbif, tifs, nmtc] = await Promise.all([
    readSbifDistricts(),
    fetchAgain(TIFS).then((r) => { if (!r.ok) throw new Error(`City TIF map HTTP ${r.status}`); return r.json(); }),
    getNmtcDataset(),
    readLodes(CHICAGO_BLOCKS.url, CHICAGO_BLOCKS.columns, ([city, tract, zip, lat, lon]) => {
      if (city === CHICAGO_BLOCKS.city) blocks.push({ tract, zip, lat: Number(lat), lon: Number(lon) });
    }),
  ]);
  if (blocks.length < 30_000) throw new Error(`Only ${blocks.length} Chicago blocks returned`);
  const plain = (name: unknown) => String(name ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const taking = new Set(sbif.map(plain));
  const districts = (tifs.features as Shape[]).filter((f) => f.geometry && taking.has(plain(f.properties?.name)));
  if (districts.length < taking.size * 0.8) throw new Error(`Only ${districts.length} of ${taking.size} SBIF districts are on the City's TIF map`);

  const communities = communityShapes();
  const { byZip, byArea } = placeTracts(blocks, finder(communities));
  const facts = (tracts: Set<string> | undefined, shape: Shape | undefined): AreaFacts => {
    const all = Array.from(tracts ?? []);
    const unknown = all.filter((t) => !nmtc.tracts.has(t));
    if (unknown.length) throw new Error(`Tract ${unknown[0]} is not on the New Markets list`);
    const eligible = all.filter((t) => nmtc.tracts.get(t)!.eligible).length;
    return {
      sbifZones: shape ? districtsIn(shape, districts).map((name) => ({ name })) : [],
      nmtcTotalTracts: all.length, nmtcEligibleTracts: eligible, nmtcCoveragePct: all.length ? Math.round((eligible / all.length) * 100) : 0,
    };
  };
  const zipShapes = new Map(shapes("chicago_zcta.geojson").map((s) => [String(s.properties?.ZCTA5CE10 ?? s.properties?.GEOID10), s]));
  const index: AreaIndex = {
    generatedAt: new Date().toISOString(),
    byZip: Object.fromEntries(CHICAGO_ZIPS.map((zip) => [zip, facts(byZip.get(zip), zipShapes.get(zip))])),
    byCommunityArea: Object.fromEntries(communities.map(({ id, shape }) => [id, facts(byArea.get(id), shape)])),
  };
  if (Object.keys(index.byCommunityArea).length !== 77 || Object.values(index.byCommunityArea).some((a) => !a.nmtcTotalTracts)) throw new Error("A community area has no census tracts");
  return { [FILE]: index };
}
export const AREA_INDEX: KeptList = { key: "area-index-v1", files: [FILE], days: 14, build };

let kept: AreaIndex | null = null;
onListChange(FILE, () => { kept = null; });
export function areaIndex(): AreaIndex | null {
  try { return kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); }
  catch (err: any) { console.error("[area index]", err?.message); return null; }
}
/** Ten areas with the most of something, most first. */
export function topAreas(count: (facts: AreaFacts) => number) {
  const index = areaIndex();
  const rank = (areas: Record<string, AreaFacts>) => Object.entries(areas).map(([id, facts]) => ({ id, facts, count: count(facts) }))
    .filter((a) => a.count > 0).sort((a, b) => b.count - a.count || b.facts.nmtcTotalTracts - a.facts.nmtcTotalTracts).slice(0, 10);
  return {
    zips: rank(index?.byZip ?? {}),
    areas: rank(index?.byCommunityArea ?? {}).map((a) => ({ ...a, name: COMMUNITY_AREA_NAMES[a.id] })),
  };
}
