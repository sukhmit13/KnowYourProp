import { askCounty } from "./askCounty";
import { DEFAULT_DAYS, remember } from "./sharedCache";

const CITY_LOTS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query";

/** Lot size drawn on the City's parcel map, for lots whose county record has none. */
export function lotAreaFrom(body: any): number | null {
  const areas = (body?.features ?? []).map((f: any) => Number(f.attributes?.["SHAPE.AREA"])).filter((n: number) => n > 0);
  if (!areas.length) return null;
  // The map repeats a lot once per address. Different shapes for one lot are not an answer.
  const low = Math.min(...areas), high = Math.max(...areas);
  return high / low > 1.02 ? null : Math.round(low);
}

export function getLotArea(pin: string): Promise<number | null> {
  const lot = pin.replace(/\D/g, "").slice(0, 10);
  return remember("lot-area", lot, DEFAULT_DAYS, () => measureLot(lot));
}

async function measureLot(lot: string): Promise<number | null> {
  const response = await askCounty(`${CITY_LOTS}?${new URLSearchParams({
    where: `PIN10='${lot}'`, outFields: "PIN10,SHAPE.AREA", returnGeometry: "false", f: "json",
  })}`);
  if (!response.ok) throw new Error(`City parcel map answered ${response.status}`);
  const body = await response.json();
  if (body?.error || !Array.isArray(body?.features)) throw new Error("City parcel map did not answer");
  return lotAreaFrom(body);
}
