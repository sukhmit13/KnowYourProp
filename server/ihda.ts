import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * IHDA's down payment help, kept from its own pages and refreshed weekly: the open programs, the Cook County
 * income and price limits, and the census tracts on its map of federally targeted areas.
 */
const PAGES = { programs: "https://www.ihdamortgage.org/program-directory", limits: "https://www.ihdamortgage.org/limits" };
const TRACTS = "https://services2.arcgis.com/yAa1Drbi9Pe26CQh/arcgis/rest/services/Targeted_and_Non_Targeted_Tracts_Web_Layer/FeatureServer/2";
const FILE = "ihda_programs.json";

export interface IhdaProgram { name: string; amount: string; most: number; kind: "Forgivable" | "Deferred" | "Repayable"; term: string; firstTimeOnly: boolean }
export interface IhdaLimits { income: number; homeIncome: [number, number]; price: [number, number]; homePrice: [number, number] }
export interface IhdaList extends ListFile {
  effective: string | null;
  programs: IhdaProgram[];
  limits: { targeted: IhdaLimits; other: IhdaLimits };
  targeted_geoids: string[]; other_geoids: string[];
}

/** The records a page carries in its own data, found by a field that only they have. */
function records(page: string, field: string): any[] {
  const found = new Map<string, any>(), start = /"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})":\{/g;
  for (let m = start.exec(page); m; m = start.exec(page)) {
    const from = m.index + m[0].length - 1;
    let depth = 0, quoted = false, end = from;
    for (; end < page.length; end++) {
      const c = page[end];
      if (quoted) { if (c === "\\") end++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) break;
    }
    try {
      const row = JSON.parse(page.slice(from, end + 1));
      if (field in row) found.set(m[1], row);
    } catch { /* not one of the records */ }
  }
  return Array.from(found.values());
}

export function readPrograms(page: string): IhdaProgram[] {
  const open = records(page, "dpAmaxInt").filter((r) => r.programStatus?.includes("Active") && !r.hideProgram);
  const programs = open.map((r): IhdaProgram => {
    const firstTimeOnly = /only/i.test(r.homebuyerStatus ?? "");
    if (!r.title || !r.assistanceAmt || !(r.dpAmaxInt > 0) || !r.termLengthText || !["Forgivable", "Deferred", "Repayable"].includes(r.programType)
      || !(firstTimeOnly || /repeat/i.test(r.homebuyerStatus ?? ""))) throw new Error("IHDA: a program is unreadable");
    return { name: r.title, amount: r.assistanceAmt, most: r.dpAmaxInt, kind: r.programType, term: r.termLengthText, firstTimeOnly };
  });
  if (!programs.length) throw new Error("IHDA: no open programs were found");
  return programs.sort((a, b) => b.most - a.most);
}

export function readLimits(page: string): Pick<IhdaList, "limits" | "effective"> {
  const cook = records(page, "pp_ah_1").filter((r) => /\bCook\b/.test(r.counties_list ?? ""));
  const of = (type: string): IhdaLimits => {
    const rows = cook.filter((r) => r.limit_type === type), r = rows[0];
    const limits: IhdaLimits | null = rows.length === 1 ? {
      income: r.income_general, homeIncome: [r.income_access_home_1_2, r.income_access_home_3_plus],
      price: [r.pp_gen_1, r.pp_gen_2], homePrice: [r.pp_ah_1, r.pp_ah_2],
    } : null;
    if (!limits || !Object.values(limits).flat().every((n) => Number.isFinite(n) && n > 50_000)) throw new Error(`IHDA: the ${type} limits for Cook County are unreadable`);
    return limits;
  };
  const words = page.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return { limits: { targeted: of("Targeted"), other: of("Non-Targeted") }, effective: words.match(/Effective on reservations dated\s*(\d\d\/\d\d\/\d{4})/)?.[1] ?? null };
}

export function readTracts(rows: any[]): Pick<IhdaList, "targeted_geoids" | "other_geoids"> {
  if (rows.length < 1_300 || rows.some((r) => !/^17031\d{6}$/.test(r?.GEOID) || !["TARGETED", "NOT TARGETED"].includes(r.HO_Target))) throw new Error("IHDA: the targeted area map did not fully answer");
  const ids = (status: string) => rows.filter((r) => r.HO_Target === status).map((r) => r.GEOID as string).sort();
  return { targeted_geoids: ids("TARGETED"), other_geoids: ids("NOT TARGETED") };
}

async function read(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "property-report-site/1.0" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`IHDA: HTTP ${res.status}`);
  return res.text();
}

export const IHDA_LIST: KeptList = {
  key: "ihda-v1", files: [FILE], days: 7,
  build: async () => {
    const query = new URLSearchParams({ where: "COUNTYFP='031'", outFields: "GEOID,HO_Target", returnGeometry: "false", resultRecordCount: "2000", f: "json" });
    const [programs, limits, map] = await Promise.all([read(PAGES.programs), read(PAGES.limits), read(`${TRACTS}/query?${query}`)]);
    const tracts = JSON.parse(map);
    if (!Array.isArray(tracts?.features) || tracts.exceededTransferLimit) throw new Error("IHDA: the targeted area map did not fully answer");
    return { [FILE]: { generatedAt: new Date().toISOString(), source: PAGES, programs: readPrograms(programs), ...readLimits(limits), ...readTracts(tracts.features.map((f: any) => f.attributes)) } };
  },
};

let list: IhdaList | undefined;
onListChange(FILE, () => { list = undefined; });
export interface IhdaHere extends Pick<IhdaList, "programs" | "limits" | "effective"> { targeted: boolean | null }
/** IHDA's terms and whether this tract is on its targeted map. Null targeted means the tract is unknown or not on the map. */
export function ihdaFor(tractGeoid: string | null | undefined): IhdaHere | null {
  try { list ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as IhdaList; } catch { return null; }
  const { programs, limits, effective } = list;
  return { programs, limits, effective, targeted: tractGeoid && list.targeted_geoids.includes(tractGeoid) ? true : tractGeoid && list.other_geoids.includes(tractGeoid) ? false : null };
}

const $ = (n: number) => `$${n.toLocaleString("en-US")}`;
const PAYBACK: { kind: IhdaProgram["kind"]; head: string; terms: (term: string) => string; rule: string }[] = [
  { kind: "Forgivable", head: "Forgiven if you stay", terms: (t) => `forgiven over ${t}`, rule: "No monthly payment. Sell or refinance sooner and you repay what is left." },
  { kind: "Deferred", head: "Owed when you sell or refinance", terms: (t) => `due after ${t} at the latest`, rule: "No monthly payment, but all of it is paid back." },
  { kind: "Repayable", head: "Paid back monthly", terms: (t) => `over ${t} at 0% interest`, rule: "This payment is on top of the mortgage." },
];
/** IHDA publishes the monthly schedule for this program only: https://www.ihdamortgage.org/homebuyers/program/OpeningDoors */
const MONTHLY = "Opening Doors";

/** What the card says for a building with this many homes; one home when the count is unknown. */
export function ihdaCard(here: IhdaHere, homes: number | null | undefined): { statement: string; detailColumns: Array<{ head: string; items: string[] }> } {
  const two = homes === 2, at = two ? 1 : 0, size = two ? "two-unit building" : "home";
  const { targeted: yes, other: no } = here.limits, first = here.programs.filter((p) => p.firstTimeOnly), names = first.map((p) => p.name).join(" and ");
  const area = here.targeted === true ? "This address is in one of IHDA's targeted areas, so the higher limits apply and even buyers who own a home now can use every program."
    : here.targeted === false ? "This address is not in one of IHDA's targeted areas, so the standard limits apply."
    : "We could not tell whether this address is in one of IHDA's targeted areas, which have higher limits. Check IHDA's map.";
  const price = (l: IhdaLimits) => `${$(l.price[at])}${names ? `, or ${$(l.homePrice[at])} for ${names}` : ""}`;
  const cap = here.targeted === null ? `The most this ${size} can cost is ${$(no.price[at])}, or ${$(yes.price[at])} in a targeted area.`
    : `The most this ${size} can cost is ${price(here.targeted ? yes : no)}.`;
  const who = (p: IhdaProgram) => !p.firstTimeOnly || here.targeted === true ? "First-time and repeat buyers" : "First-time buyers only, or qualified veterans";
  const most = Math.max(...here.programs.map((p) => p.most));
  const income = (l: IhdaLimits) => [`Income of everyone on the loan: ${$(l.income)}`, ...(names ? [`Income for ${names}: ${$(l.homeIncome[0])} for 1 or 2 people, ${$(l.homeIncome[1])} for 3 or more`] : [])];
  const limits = (l: IhdaLimits, where: string) => ({ head: `Limits ${where}${here.effective ? `, since ${here.effective}` : ""}`, items: [`Price of this ${size}: ${price(l)}`, ...income(l)] });
  return {
    statement: `IHDA lends buyers up to ${$(most)} toward the down payment and closing costs of a home they will live in. ${area} ${cap}`,
    detailColumns: [
      ...PAYBACK.map(({ kind, head, terms, rule }) => {
        const own = here.programs.filter((p) => p.kind === kind), monthly = own.find((p) => p.name === MONTHLY && kind === "Forgivable");
        return { head, items: own.length ? [...own.map((p) => `${p.name}: ${p.amount.replace(/^Flat /, "")}, ${terms(p.term)}. ${who(p)}.`), rule,
          ...(monthly ? [`${MONTHLY} is forgiven a little each month. Leave halfway and you repay ${$(monthly.most / 2)}.`] : [])] : [] };
      }).filter((c) => c.items.length),
      { head: "Do I have to be a first-time buyer?", items: [
        ...(first.length ? [here.targeted === true ? `Not at this address. ${names} is normally for first-time buyers, but that rule is dropped in targeted areas.`
          : `Only for ${names}. That means no ownership of a main home in the last three years. Qualified veterans are exempt${here.targeted === null ? ", and so is everyone in a targeted area" : ""}.`] : []),
      ] },
      ...(here.targeted === null ? [limits(no, "outside targeted areas"), limits(yes, "in targeted areas")] : [limits(here.targeted ? yes : no, "at this address")]),
      { head: "Every program", items: ["You live in the home within 60 days of closing", "Credit score of 640 or more", "You put in $1,000 or 1% of the price, whichever is more", "IHDA's own 30-year fixed mortgage, through a regular lender approved to offer it. Ask yours, or see IHDA's list at ihdamortgage.org/lenders", "Homebuyer class before closing"] },
    ],
  };
}
