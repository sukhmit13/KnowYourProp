import type { KeptList, ListFile } from "./keptLists";

/** Tracts the State treats as R3 areas, and those of highest need, from the map the State's own R3 office keeps for applicants. */
const LAYER = "https://services7.arcgis.com/STABTjA7FDHnQRU8/arcgis/rest/services/Illinois_Tracts_and_R3_Areas/FeatureServer/0";
const FILE = "r3_target_tracts.json";
const MIN_COOK = 300;

export function r3File(rows: any[], now: string): ListFile {
  const areas = rows.filter((row) => row?.R3 === "Yes");
  if (areas.some((row) => !/^17031\d{6}$/.test(row.GEOID) || !["Yes", "No"].includes(row.HighNeedArea))) throw new Error("R3 areas: a tract is unreadable");
  if (areas.length < MIN_COOK) throw new Error(`R3 areas: only ${areas.length} Cook County tracts`);
  const ids = (list: any[]) => Array.from(new Set(list.map((row) => row.GEOID as string))).sort();
  return { generatedAt: now, source: LAYER, targeted_geoids: ids(areas), high_need_geoids: ids(areas.filter((row) => row.HighNeedArea === "Yes")) };
}

export const R3_AREAS: KeptList = {
  key: "r3-areas-v1", files: [FILE], days: 14,
  build: async () => {
    const query = new URLSearchParams({ where: "COUNTYFP='031'", outFields: "GEOID,R3,HighNeedArea", returnGeometry: "false", resultRecordCount: "2000", f: "json" });
    const res = await fetch(`${LAYER}/query?${query}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`R3 areas: HTTP ${res.status}`);
    const body: any = await res.json();
    // A cut-off or refused answer comes back as a normal page.
    if (!Array.isArray(body?.features) || body.exceededTransferLimit) throw new Error("R3 areas: the State's map did not fully answer");
    return { [FILE]: r3File(body.features.map((f: any) => f.attributes), new Date().toISOString()) };
  },
};
