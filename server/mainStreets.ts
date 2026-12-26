import fs from "fs";
import path from "path";
import { parseAddresses } from "../shared/recordAddress";
import { titleCase } from "../shared/professionalRollUp";
import { getDevelopmentCorridor } from "./developmentPipeline";
import { DATA_DIR, type KeptList } from "./keptLists";

const FILE = "main_streets.json";
type Streets = Record<string, { name: string; blocks: [number, number][] }>;
const key = (a: { dir: string; name: string; suffix: string }) => `${a.dir}|${a.name}|${a.suffix}`;

/** Blocks the City classes as arterial (2) or collector (3) streets, by address range. Class 4 is every other street. */
export function mainStreetBlocks(rows: any[]): Streets {
  const streets: Streets = {};
  for (const row of rows) {
    const numbers = [row.l_f_add, row.l_t_add, row.r_f_add, row.r_t_add].map(Number).filter((n) => n > 0);
    const at = numbers.length ? parseAddresses(`${numbers[0]} ${row.pre_dir ?? ""} ${row.street_nam} ${row.street_typ ?? ""}`)[0] : null;
    if (!at) continue;
    const street = streets[key(at)] ??= { name: titleCase(`${row.street_nam} ${row.street_typ ?? ""}`.trim()), blocks: [] };
    street.blocks.push([Math.min(...numbers), Math.max(...numbers)]);
  }
  for (const street of Object.values(streets)) {
    const merged: [number, number][] = [];
    for (const [lo, hi] of street.blocks.sort((a, b) => a[0] - b[0])) {
      const last = merged[merged.length - 1];
      if (last && lo <= last[1] + 2) last[1] = Math.max(last[1], hi); else merged.push([lo, hi]);
    }
    street.blocks = merged;
  }
  return streets;
}

export const MAIN_STREETS: KeptList = {
  key: "main-streets-v1", files: [FILE], days: 30,
  build: async () => {
    const query = new URLSearchParams({ $select: "pre_dir,street_nam,street_typ,l_f_add,l_t_add,r_f_add,r_t_add", $where: "class in('2','3')", $order: "objectid", $limit: "50000" });
    const res = await fetch(`https://data.cityofchicago.org/resource/pr57-gg9e.json?${query}`, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from the City street file`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length < 10_000) throw new Error("The City street file came back short");
    return { [FILE]: { generatedAt: new Date().toISOString(), source: "City of Chicago Street Center Lines", streets: mainStreetBlocks(rows) } };
  },
};

let read: { at: number; streets: Streets } | null = null;
function streets(): Streets {
  if (!read || Date.now() - read.at > 3_600_000) {
    let found: Streets = {};
    try { found = JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")).streets; } catch { /* the named corridors below still answer */ }
    read = { at: Date.now(), streets: found };
  }
  return read.streets;
}

/** The main street an address is on, or null. Some shopping streets, such as 53rd, are side streets on the City's map, so the named corridors count too. */
export function mainStreetAt(address: string | null | undefined, lat?: number | null, lon?: number | null, all = streets()): string | null {
  for (const at of parseAddresses(address)) {
    const own = at.suffix ? [all[key(at)]] : Object.entries(all).filter(([k]) => k.startsWith(`${at.dir}|${at.name}|`)).map(([, s]) => s);
    const street = own.find((s) => s?.blocks.some(([lo, hi]) => at.lo <= hi && lo <= at.hi));
    if (street) return street.name;
  }
  // Spelled as the City's map spells it, so one street never shows up under two names.
  return getDevelopmentCorridor(address, lat, lon)?.name.replace(/ Street$/, " St").replace(/ Avenue$/, " Ave").replace(/ Boulevard$/, " Blvd").replace(/ Road$/, " Rd") ?? null;
}
