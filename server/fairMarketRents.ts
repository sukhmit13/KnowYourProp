/**
 * HUD Small Area Fair Market Rents by ZIP code. A new set takes effect every October 1.
 * HUD's data service has the new set first but needs a free key (HUD_API_TOKEN). Without one,
 * HUD's public map layer is used, which can lag. The copy in server/data is the last resort.
 */
import fs from "fs";
import path from "path";
import { getShared, putShared } from "./sharedCache";

export interface Rents { efficiency: number; oneBed: number; twoBed: number; threeBed: number; fourBed: number }
export interface RentTable { fiscalYear: number; byZip: Record<string, Rents> }

const AREA = "METRO16980M16980"; // Chicago-Joliet-Naperville
const API = `https://www.huduser.gov/hudapi/public/fmr/data/${AREA}`;
const LAYER = "https://services.arcgis.com/VTyQ9soqVukalItT/ArcGIS/rest/services/HUD_PDR_Small_Area_Fair_Market_Rents/FeatureServer/1/query";
const LAYER_ITEM = "https://www.arcgis.com/sharing/rest/content/items/6458c67bad2a4cc7aa97514ef7ba8a0e?f=json";
export const FILE_YEAR = 2026;

export const fiscalYearOn = (day: Date) => day.getUTCFullYear() + (day.getUTCMonth() >= 9 ? 1 : 0);

const complete = (r: Rents) => Object.values(r).every((n) => Number.isFinite(n) && n > 0);
function table(fiscalYear: number, rows: [string, Rents][]): RentTable {
  const good = rows.filter(([zip, r]) => /^\d{5}$/.test(zip) && complete(r));
  if (!fiscalYear || good.length < 50) throw new Error("HUD reply was incomplete");
  return { fiscalYear, byZip: Object.fromEntries(good) };
}

export function fromApi(body: any): RentTable {
  const rows = Array.isArray(body?.data?.basicdata) ? body.data.basicdata : [];
  return table(Number(body?.data?.year ?? rows[0]?.year), rows.map((r: any) => [String(r.zip_code), {
    efficiency: Number(r.Efficiency), oneBed: Number(r["One-Bedroom"]), twoBed: Number(r["Two-Bedroom"]),
    threeBed: Number(r["Three-Bedroom"]), fourBed: Number(r["Four-Bedroom"]),
  }]));
}

/** The layer does not date its rows; its catalog entry states the fiscal year. */
export function fromLayer(body: any, item: any): RentTable {
  const year = String(item?.description ?? "").replace(/<[^>]+>|&nbsp;/g, " ").match(/Fiscal Year\s+(20\d\d)/i)?.[1];
  return table(Number(year), (body?.features ?? []).map(({ attributes: a }: any) => [String(a.ID), {
    efficiency: a.SAFMR_0BR, oneBed: a.SAFMR_1BR, twoBed: a.SAFMR_2BR, threeBed: a.SAFMR_3BR, fourBed: a.SAFMR_4BR,
  }]));
}

async function json(url: string, headers?: Record<string, string>): Promise<any> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const savedCopy = (): RentTable => ({
  fiscalYear: FILE_YEAR, byZip: JSON.parse(fs.readFileSync(path.join(process.cwd(), "server/data/chicago_fmr.json"), "utf8")),
});

async function live(year: number): Promise<RentTable | null> {
  const token = process.env.HUD_API_TOKEN;
  const tries: (() => Promise<RentTable>)[] = [
    ...(token ? [() => json(`${API}?year=${year}`, { Authorization: `Bearer ${token}` }).then(fromApi)] : []),
    () => Promise.all([
      json(`${LAYER}?${new URLSearchParams({ where: `HUD_CODE='${AREA}'`, outFields: "ID,SAFMR_0BR,SAFMR_1BR,SAFMR_2BR,SAFMR_3BR,SAFMR_4BR", resultRecordCount: "1000", f: "json" })}`),
      json(LAYER_ITEM),
    ]).then(([body, item]) => fromLayer(body, item)),
  ];
  let best: RentTable | null = null;
  for (const attempt of tries) {
    try {
      const found = await attempt();
      if (!best || found.fiscalYear > best.fiscalYear) best = found;
      if (best.fiscalYear >= year) break;
    } catch (err) { console.warn("[fmr] HUD source unavailable:", (err as Error).message); }
  }
  return best;
}

let running: Promise<RentTable> | null = null;
export function getFairMarketRents(today = new Date()): Promise<RentTable> {
  const year = fiscalYearOn(today);
  running ??= (async () => {
    // A set for the current year does not change. An older one is looked for again after a day,
    // and at once when a key is added.
    const key = [year, !!process.env.HUD_API_TOKEN];
    const current = await getShared<RentTable>("hud-fmr", year, 60);
    if (current) return current.body;
    const lagging = await getShared<RentTable>("hud-fmr-older", key, 1);
    if (lagging) return lagging.body;
    const found = await live(year);
    if (!found) return savedCopy();
    if (found.fiscalYear >= year) await putShared("hud-fmr", year, found);
    else await putShared("hud-fmr-older", key, found);
    return found;
  })().finally(() => { running = null; });
  return running;
}
