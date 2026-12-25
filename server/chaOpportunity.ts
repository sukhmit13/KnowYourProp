import { check, features, fetchJson, pointQuery, type Fetcher } from "./officialAreas";

/** The housing authority's own map of Mobility Areas, where voucher families can get a higher rent limit. */
const CHA_MOBILITY = "https://services1.arcgis.com/sKK1AM3Thge46YuC/arcgis/rest/services/Mobility_Area_2025/FeatureServer/0";
const IN_FORCE = "Mobility_Area_CURRENT___ORIGINA";
export const CHA_PAGE = "https://www.thecha.org/mobility";

export interface ChaMobilityResult {
  status: "yes" | "no" | "unknown";
  isMobilityArea: boolean;
  source: string;
  lastChecked: string;
}

export async function lookupChaMobilityArea(lat: number, lon: number, get: Fetcher = fetchJson): Promise<ChaMobilityResult> {
  const area = await check("Chicago Housing Authority Mobility Area map", CHA_PAGE, async () => {
    // The map covers every community area and marks each Yes or No. It also holds a 2025 projection that
    // is not in force; the authority draws its map from this field, and its count of 42 matches.
    const area = features(await get(pointQuery(CHA_MOBILITY, lat, lon, `community,${IN_FORCE}`)))[0]?.attributes;
    const listed = String(area?.[IN_FORCE] ?? "");
    if (listed !== "Yes" && listed !== "No") throw new Error("Mobility Area not stated");
    return { status: listed === "Yes" ? "yes" : "no" };
  });
  return { status: area.status, isMobilityArea: area.status === "yes", source: area.source, lastChecked: area.checkedAt };
}
