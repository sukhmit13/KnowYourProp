import type { KeptList, ListFile } from "./keptLists";

/** The City's own boundary maps, kept current from its free data portal. `count` is the number of areas the map must hold, or the fewest it may. */
const MAPS = [
  { file: "chicago_community_areas.geojson", dataset: "igwz-8jzy", name: "community", days: 30, count: 77, exact: true },
  { file: "chicago_neighborhoods.geojson", dataset: "y6yq-dbs2", name: "pri_neigh", days: 30, count: 98, exact: false },
  { file: "chicago_wards.geojson", dataset: "p293-wvbd", name: "ward", days: 30, count: 50, exact: true },
  // The City's outlines stop at the city limits, so ZIPs shared with a suburb show only their Chicago part.
  { file: "chicago_zips.geojson", dataset: "unjd-c2ca", name: "zip", days: 30, count: 56, exact: false },
  // Districts start, end and are redrawn every year.
  { file: "chicago_tif.geojson", dataset: "eejr-xtfb", name: "name", days: 7, count: 60, exact: false },
];
type CityMap = (typeof MAPS)[number];

/** A short, unnamed or shapeless download must never replace a good map: every address is placed with these. */
export function checkedMap(map: CityMap, body: any, now: string): ListFile {
  const features = Array.isArray(body?.features) ? body.features : [];
  if (map.exact ? features.length !== map.count : features.length < map.count) throw new Error(`${map.file}: ${features.length} areas, expected ${map.count}`);
  if (features.some((f: any) => !f?.properties?.[map.name] || !/^(Multi)?Polygon$/.test(f?.geometry?.type) || !f.geometry.coordinates?.length)) throw new Error(`${map.file}: an area has no name or no outline`);
  return { type: "FeatureCollection", generatedAt: now, source: `https://data.cityofchicago.org/d/${map.dataset}`, features };
}

export const CITY_MAPS: KeptList[] = MAPS.map((map) => ({
  key: `map-${map.dataset}-v1`, files: [map.file], days: map.days,
  build: async () => {
    const res = await fetch(`https://data.cityofchicago.org/resource/${map.dataset}.geojson?$limit=1000`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${map.file}: HTTP ${res.status}`);
    return { [map.file]: checkedMap(map, await res.json(), new Date().toISOString()) };
  },
}));
export const CITY_MAP_FILES = MAPS.map((map) => map.file);
