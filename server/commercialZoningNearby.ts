import { features, fetchJson, pointQuery, type Fetcher } from "./officialAreas";
import { mainStreetAt } from "./mainStreets";
import { remember } from "./sharedCache";
import type { CommercialZoningNearby } from "../shared/zoningFilings";

const ZONING_BOUNDARIES = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/Zoning/MapServer/1";
const FEET = 100; // the lots beside, behind and across the street

/** Business (B), commercial (C) and downtown (D) districts within 100 feet, from the City's zoning map. */
export async function commercialZoningNear(lat: number, lon: number, get: Fetcher = fetchJson): Promise<CommercialZoningNearby> {
  const rows = features(await get(`${pointQuery(ZONING_BOUNDARIES, lat, lon, "ZONE_CLASS")}&distance=${FEET}&units=esriSRUnit_Foot`));
  if (!rows.length) throw new Error("The City's zoning map has nothing at this location");
  const found = rows.map((r) => String(r.attributes?.ZONE_CLASS ?? "").trim()).filter((zone) => /^(B|C|D[CXRS])\d*-/.test(zone));
  return { feet: FEET, districts: Array.from(new Set(found)).sort() };
}

export async function getCommercialZoningNear(lat: number, lon: number, address: string): Promise<CommercialZoningNearby> {
  const near = await remember("commercial-zoning-nearby", [lat.toFixed(5), lon.toFixed(5)], 14, () => commercialZoningNear(lat, lon));
  return { ...near, mainStreet: mainStreetAt(address, lat, lon) };
}
