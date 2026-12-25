import type { AreaCheck, LotRules, OfficialAreas, RegisterCheck, TransitServed } from "../shared/officialAreas";

/**
 * Live answers from the agencies' own maps. Every answer is yes, no or unknown:
 * an outage is never reported as "no".
 */
const HUD = "https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services";
const CITY_ZONING = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/Zoning/MapServer";
const TIF_DATA = "https://data.cityofchicago.org/resource/eejr-xtfb.json";
const QCT_SERVICE = `${HUD}/QUALIFIED_CENSUS_TRACTS_2026/FeatureServer`;
const QCT_ITEM = "https://www.arcgis.com/sharing/rest/content/items/f55f80843c9a436ba8e578a54cdd8cea?f=json";
const DDA_SERVICE = `${HUD}/Difficult_Development_Areas_2026/FeatureServer`;
const DDA_ITEM = "https://www.arcgis.com/sharing/rest/content/items/87d645f216024a07936c0f8bb0f20366?f=json";
const REGISTER_DATA = "https://data.cityofchicago.org/resource/bqx3-yhry.json";
/** An address point can sit on the sidewalk, so a listing this close is worth naming. */
const REGISTER_NEAR_METERS = 30;

export type Fetcher = (url: string) => Promise<any>;

const fetchJson: Fetcher = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  // ArcGIS reports a missing or broken layer as a normal reply with an error inside.
  if (data?.error) throw new Error(`Service error ${data.error.code ?? ""}`);
  return data;
};

const pointQuery = (service: string, lat: number, lon: number, fields = "*") =>
  `${service}/query?${new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", inSR: "4326",
    spatialRel: "esriSpatialRelIntersects", outFields: fields, returnGeometry: "false", f: "json",
  })}`;

const features = (data: any): any[] => {
  if (!Array.isArray(data?.features)) throw new Error("Unexpected reply");
  return data.features;
};

async function check(source: string, sourceUrl: string, run: () => Promise<Partial<AreaCheck> & { status: "yes" | "no" }>): Promise<AreaCheck> {
  const checkedAt = new Date().toISOString();
  try {
    return { source, sourceUrl, checkedAt, ...(await run()) };
  } catch (err) {
    console.warn(`[officialAreas] ${source} unavailable:`, (err as Error).message);
    return { source, sourceUrl, checkedAt, status: "unknown" };
  }
}

const OZ_PAGE = "https://dceo.illinois.gov/oppzn.html";
/** The first round of zones takes new investment through 2028; the second starts January 1, 2027. */
const OZ1_ENDS = "2028-12-31";
const OZ2_STARTS = "2027-01-01";

export async function lookupOfficialAreas(lat: number, lon: number, get: Fetcher = fetchJson, today = new Date()): Promise<OfficialAreas> {
  const day = today.toISOString().slice(0, 10);
  const [oz1, oz2, qct, dda, tif, register, { transit, lot }] = await Promise.all([
    check("HUD map of designated Opportunity Zones", OZ_PAGE, async () => {
      const inside = features(await get(pointQuery(`${HUD}/Opportunity_Zones/FeatureServer/13`, lat, lon))).length > 0;
      return { status: inside && day <= OZ1_ENDS ? "yes" : "no", detail: inside ? "New investments qualify through December 31, 2028." : undefined };
    }),
    check("HUD map of Opportunity Zones 2.0", OZ_PAGE, async () => {
      const inside = features(await get(pointQuery(`${HUD}/OpportunityZones2/FeatureServer/0`, lat, lon))).length > 0;
      return {
        status: inside ? "yes" : "no",
        detail: inside && day < OZ2_STARTS ? "This designation takes effect January 1, 2027." : undefined,
      };
    }),
    hudList("Qualified Census Tracts", `${QCT_SERVICE}/0`, QCT_ITEM, "GEOID", lat, lon, get, today),
    hudList("Difficult Development Areas", `${DDA_SERVICE}/0`, DDA_ITEM, "ZCTA5", lat, lon, get, today),
    check("City of Chicago TIF district map", "https://data.cityofchicago.org/d/eejr-xtfb", async () => {
      const rows = await get(`${TIF_DATA}?${new URLSearchParams({
        $select: "name,ref,expiration,repealed_d", $where: `intersects(the_geom,'POINT(${lon} ${lat})')`,
      })}`);
      if (!Array.isArray(rows)) throw new Error("Unexpected reply");
      const active = rows.find((r) => !r.repealed_d && (!r.expiration || String(r.expiration).slice(0, 10) >= day));
      return {
        status: active ? "yes" : "no", name: active?.name,
        expires: active?.expiration ? String(active.expiration).slice(0, 10) : undefined,
      };
    }),
    lookupRegister(lat, lon, get),
    lookupZoningMap(lat, lon, get),
  ]);
  return { oz1, oz2, qct, dda, tif, register, transit, lot };
}

/** HUD's yearly tax credit maps. The year is read from the catalog title, because the addresses are mislabeled. */
function hudList(title: string, layer: string, item: string, idField: string, lat: number, lon: number, get: Fetcher, today: Date): Promise<AreaCheck> {
  return check(`HUD ${title}`, "https://www.huduser.gov/portal/datasets/qct.html", async () => {
    const [data, entry] = await Promise.all([get(pointQuery(layer, lat, lon)), get(item)]);
    const year = String(entry?.title ?? "").match(/20\d\d/)?.[0];
    if (!year) throw new Error("List year not stated");
    const found = features(data)[0];
    return {
      status: found ? "yes" : "no", name: found?.attributes?.[idField] ?? undefined,
      source: `HUD ${title}, ${year} list`,
      detail: Number(year) > today.getUTCFullYear() ? `HUD's ${year} list applies to credit allocations made after December 31, ${Number(year) - 1}.` : undefined,
    };
  });
}

// The separate I/D column is blank for some districts, so read the full type.
const isDistrict = (r: any) => /district/i.test(String(r.type_main ?? "")) || /district/i.test(String(r.name ?? ""));

async function lookupRegister(lat: number, lon: number, get: Fetcher): Promise<RegisterCheck> {
  let place: RegisterCheck["place"];
  const base = await check("National Register of Historic Places, City of Chicago copy", "https://data.cityofchicago.org/d/bqx3-yhry", async () => {
    const rows = await get(`${REGISTER_DATA}?${new URLSearchParams({
      $select: `name,type_main,distance_in_meters(the_geom,'POINT(${lon} ${lat})') as meters`, $order: "meters", $limit: "10",
    })}`);
    if (!Array.isArray(rows)) throw new Error("Unexpected reply");
    const near = rows.filter((r) => r.meters != null && Number(r.meters) <= REGISTER_NEAR_METERS);
    const inside = near.filter((r) => Number(r.meters) === 0);
    const hit = inside.find((r) => !isDistrict(r)) ?? inside[0] ?? near[0];
    if (hit) place = !inside.length ? "nearby" : isDistrict(hit) ? "district" : "building";
    return { status: inside.length ? "yes" : "no", name: hit?.name };
  });
  return { ...base, place };
}

/** One request to the city's zoning map answers the transit area and every rule drawn on the lot. */
async function lookupZoningMap(lat: number, lon: number, get: Fetcher): Promise<{ transit: TransitServed; lot: LotRules }> {
  const d = 0.002;
  const reply = get(`${CITY_ZONING}/identify?${new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", sr: "4326", layers: "all:1,4,9,10,13,14,24", tolerance: "0",
    mapExtent: [lon - d, lat - d, lon + d, lat + d].join(","), imageDisplay: "400,400,96", returnGeometry: "false", f: "json",
  })}`).then((data) => {
    if (!Array.isArray(data?.results)) throw new Error("Unexpected reply");
    return (id: number) => data.results.filter((r: any) => r.layerId === id);
  });
  // The map writes the word "Null" for an empty field.
  const field = (r: any, name: string): string | undefined => {
    const value = String(Object.entries(r?.attributes ?? {}).find(([k]) => k.toLowerCase() === name)?.[1] ?? "").trim();
    return value && value !== "Null" ? value : undefined;
  };
  let extra: Omit<TransitServed, keyof AreaCheck> = { cta: false, metra: false, bus: [], downtown: false };
  let rules: Omit<LotRules, keyof AreaCheck> = { pedestrianStreet: false, specialDistricts: [] };
  const [transit, lot] = await Promise.all([
    check("City of Chicago zoning map, transit-served locations", "https://gisapps.cityofchicago.org/zoning/", async () => {
      const on = await reply;
      extra = {
        cta: on(13).length > 0, metra: on(24).length > 0, downtown: on(10).length > 0,
        bus: Array.from(new Set(on(14).map((r: any) => field(r, "street_nam") ?? "").filter(Boolean))) as string[],
      };
      return { status: extra.cta || extra.metra || on(14).length > 0 ? "yes" : "no" };
    }),
    check("City of Chicago zoning map", "https://gisapps.cityofchicago.org/zoning/", async () => {
      const on = await reply;
      const base = on(1)[0];
      const [month, day, year] = (field(base, "ordinance_date") ?? "").split(" ")[0].split("/");
      const record = field(base, "clerk_docno");
      const names = new Map<string, string | undefined>();
      for (const r of on(9)) {
        const name = field(r, "sd_name");
        if (name) names.set(name, field(r, "link"));
      }
      rules = {
        district: field(base, "zone_class"), pedestrianStreet: on(4).length > 0,
        specialDistricts: Array.from(names, ([name, link]) => ({ name, link })),
        rezoned: year && record
          ? { date: `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`, record, url: field(base, "clerk_url") } : undefined,
      };
      return { status: "yes" };
    }),
  ]);
  return { transit: { ...transit, ...extra }, lot: { ...lot, ...rules } };
}

const cache = new Map<string, { until: number; value: Promise<OfficialAreas> }>();

/** Shares one lookup per location for a day. An incomplete answer is retried after five minutes. */
export function getOfficialAreas(lat: number, lon: number): Promise<OfficialAreas> {
  const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size > 5_000) cache.clear();
  const entry = { until: Date.now() + 24 * 60 * 60_000, value: lookupOfficialAreas(lat, lon) };
  cache.set(key, entry);
  entry.value.then((areas) => {
    if (Object.values(areas).some((a) => a.status === "unknown")) entry.until = Date.now() + 5 * 60_000;
  });
  return entry.value;
}
