import { check, features, fetchJson, pointQuery, type Fetcher } from "./officialAreas";

/**
 * City program areas, asked of the same live maps the City's own lookup pages use.
 * Every answer is yes, no or unknown: a map that did not respond is never a "no".
 */
const CITY_MAP = "https://gisapps.chicago.gov/arcgis/rest/services/ExternalApps/operational/MapServer";
const CITY_LAYERS = "https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services";
const NOF_PRIORITY = `${CITY_LAYERS}/NOF_PriorityCorridor_20241112/FeatureServer/10`;
const NOF_ELIGIBLE = `${CITY_LAYERS}/NOF_EligibleCorridor_20241112/FeatureServer/10`;
export const NOF_LOOKUP = "https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=27d32392f70945c68d2d008a2808ca5c";
const MMRP_AREAS = `${CITY_LAYERS}/MMRP/FeatureServer/0`;
const MMRP_PAGE = "https://www.chicago.gov/city/en/depts/doh/provdrs/lenders/svcs/micro-market-recovery-program.html";

type Status = "yes" | "no" | "unknown";
export interface LocationIncentivesResult {
  industrialCorridor: { status: Status; inCorridor: boolean; name: string | null; region: string | null };
  enterpriseZone: { status: Status; inZone: boolean; zoneName: string | null };
  empowermentZone: { status: Status; inZone: boolean; zoneName: string | null };
  enterpriseCommunity: { status: Status; inCommunity: boolean; name: string | null; type: string | null };
  nof: { status: Status; corridor: "priority" | "eligible" | null; lookupUrl: string };
  checkedAt: string;
}

export interface MmrpResult {
  status: Status;
  inMmrpZone: boolean;
  zoneName: string | null;
  zoneType: null;
  source: string;
  learnMoreUrl: string;
}

export async function lookupLocationIncentives(lat: number, lon: number, get: Fetcher = fetchJson): Promise<LocationIncentivesResult> {
  const d = 0.002;
  // One request answers all four zone maps.
  const zones = get(`${CITY_MAP}/identify?${new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", sr: "4326", layers: "all:70,71,72,73", tolerance: "0",
    mapExtent: [lon - d, lat - d, lon + d, lat + d].join(","), imageDisplay: "400,400,96", returnGeometry: "false", f: "json",
  })}`).then((data) => {
    if (!Array.isArray(data?.results)) throw new Error("Unexpected reply");
    return data.results as any[];
  });
  const zone = async (id: number) => {
    let hit: any;
    const { status } = await check(`City of Chicago zone map, layer ${id}`, CITY_MAP, async () => {
      hit = (await zones).find((r) => r.layerId === id);
      return { status: hit ? "yes" : "no" };
    });
    return { status, is: status === "yes", at: (hit?.attributes ?? {}) as Record<string, string | undefined> };
  };
  const corridor = (layer: string) => check("City of Chicago NOF corridor map", NOF_LOOKUP, async () =>
    ({ status: features(await get(pointQuery(layer, lat, lon, "FID"))).length ? "yes" : "no" }));

  const [industrial, community, empowerment, enterprise, priority, eligible] = await Promise.all([
    zone(70), zone(71), zone(72), zone(73), corridor(NOF_PRIORITY), corridor(NOF_ELIGIBLE),
  ]);
  const on = priority.status === "yes" ? "priority" : eligible.status === "yes" ? "eligible" : null;
  return {
    industrialCorridor: { status: industrial.status, inCorridor: industrial.is, name: industrial.at.NAME ?? null, region: industrial.at.REGION ?? null },
    enterpriseZone: { status: enterprise.status, inZone: enterprise.is, zoneName: enterprise.is ? ["Enterprise Zone", enterprise.at.NAME].filter(Boolean).join(" ") : null },
    empowermentZone: { status: empowerment.status, inZone: empowerment.is, zoneName: empowerment.is ? empowerment.at.NAME ?? "Chicago Empowerment Zone" : null },
    enterpriseCommunity: { status: community.status, inCommunity: community.is, name: community.is ? community.at.NAME ?? "Enterprise Community" : null, type: community.at.TYPE ?? null },
    nof: {
      status: on ? "yes" : priority.status === "unknown" || eligible.status === "unknown" ? "unknown" : "no",
      corridor: on, lookupUrl: NOF_LOOKUP,
    },
    checkedAt: new Date().toISOString(),
  };
}

/** The City's current list of 11 areas. The open-data file of the same name is from October 2013 and lists 13 different ones. */
export async function lookupMmrp(lat: number, lon: number, get: Fetcher = fetchJson): Promise<MmrpResult> {
  const area = await check("City of Chicago MMRP area map", MMRP_PAGE, async () => {
    const hit = features(await get(pointQuery(MMRP_AREAS, lat, lon, "NAME")))[0];
    return { status: hit ? "yes" : "no", name: hit?.attributes?.NAME };
  });
  return {
    status: area.status, inMmrpZone: area.status === "yes",
    // The map misspells this one.
    zoneName: area.name?.replace("Garfeild", "Garfield") ?? null, zoneType: null,
    source: area.source, learnMoreUrl: MMRP_PAGE,
  };
}

/** One lookup per location a day. An answer with a piece missing is tried again after five minutes. */
function daily<T>(run: (lat: number, lon: number) => Promise<T>) {
  const cache = new Map<string, { until: number; value: Promise<T> }>();
  return (lat: number, lon: number): Promise<T> => {
    const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    if (cache.size > 5_000) cache.clear();
    const entry = { until: Date.now() + 24 * 60 * 60_000, value: run(lat, lon) };
    cache.set(key, entry);
    entry.value.then((v) => { if (JSON.stringify(v).includes('"status":"unknown"')) entry.until = Date.now() + 5 * 60_000; });
    return entry.value;
  };
}
export const checkLocationIncentives = daily((lat, lon) => lookupLocationIncentives(lat, lon));
export const checkMmrp = daily((lat, lon) => lookupMmrp(lat, lon));
