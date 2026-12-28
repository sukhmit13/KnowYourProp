import { cityAddress } from "./permits";
import { feetTo } from "./placesNearby";
import { fetchStateTanks } from "./stateTanks";
import { recent } from "./sharedCache";
import { titleCase } from "../shared/professionalRollUp";
import type { CleanupLetter, EnvironmentHistory, EnvironmentNotice, EnvironmentTicket, PastUse, PastUseKind, StateTankRecord, TankSite } from "../shared/environmentHistory";

/**
 * The City's environmental files, by address. They also hold owners', companies' and inspectors' names. Those columns
 * are never asked for, and the free-text notes, which can carry a name, are read here and never passed on.
 */
const CITY = "https://data.cityofchicago.org/resource";
const METERS = 100;
export const NEARBY_FEET = 330;
const PAGE = 5000;
type Spot = NonNullable<ReturnType<typeof cityAddress>>;
type Row = Record<string, any>;

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
/** The tank file names its columns differently from the other four. */
const COLUMNS: Record<string, { low: string; side: string }> = {
  "ug5u-hxnx": { low: "street_number", side: "direction" }, "6gqn-e2ij": { low: "street_number_from", side: "street_direction" },
};
const columns = (set: string) => COLUMNS[set] ?? { low: "street_number_from", side: "direction" };

function whereHere(set: string, at: Spot): string {
  const { low, side } = columns(set), n = Number(at.number);
  return `(${side}=${quote(at.direction)} AND street_name in(${at.names.map(quote).join(",")}) AND (${low}=${n} OR (${low}<=${n} AND street_number_to>=${n})))`;
}
/** "1200-1210" covers 1206 but not 1207, which is across the street. St and Pl of the same name are different streets. */
export function isAt(set: string, row: Row, spots: Spot[]): boolean {
  const { low, side } = columns(set), from = Number(row[low]), to = Math.max(from, Number(row.street_number_to) || 0);
  return spots.some((at) => {
    const n = Number(at.number);
    return n >= from && n <= to && (n - from) % 2 === 0 && row[side] === at.direction && at.names.includes(String(row.street_name ?? "").toUpperCase())
      && (!at.type || !row.street_type || row.street_type === at.type);
  });
}

const ask = (set: string, select: string, where: string): Promise<Row[]> => recent(["environment", set, select, where], async () => {
  const { low, side } = columns(set);
  // The City's site can stall on the first question after a quiet spell, then answers at once. So a slow one is asked twice.
  const url = `${CITY}/${set}.json?${new URLSearchParams({ $select: `address,${low},street_number_to,${side},street_name,street_type,latitude,longitude,${select}`, $where: where, $limit: String(PAGE) })}`;
  const get = (ms: number) => fetch(url, { signal: AbortSignal.timeout(ms) });
  const res = await get(8_000).catch(() => get(20_000));
  const body = await res.json();
  if (!res.ok || !Array.isArray(body)) throw new Error(`City data ${set}: HTTP ${res.status}`);
  if (body.length >= PAGE) throw new Error(`City data ${set}: more than ${PAGE} rows`);
  return body;
});

/** Typing errors in the file run from the year 1901 to 2960. */
const yearOf = (date: unknown): number | null => { const y = Number(String(date ?? "").slice(0, 4)); return y >= 1910 && y <= new Date().getFullYear() ? y : null; };
const dayOf = (date: unknown) => yearOf(date) ? String(date).slice(0, 10) : null;
const span = (found: (number | null)[]) => { const y = found.filter((n): n is number => n != null); return { first: y.length ? Math.min(...y) : null, last: y.length ? Math.max(...y) : null }; };

// ── Tanks ────────────────────────────────────────────────────────────
const PRODUCTS: [string, RegExp][] = [
  ["heating oil", /HEATING|FUEL\s*OI|\bF\.?\s?O\b/], ["gasoline", /\bGAS(?!KET)|\bGSLN|\bGASLN|E-85/], ["diesel", /DIE?SEL|\bD\.?\s?O\b/],
  ["waste oil", /WASTE\s*OIL|USED\s*OIL|\bW\.?\s?O\b/], ["motor oil", /MOTOR OIL|LUB|NEW OIL|\bL\.?\s?O\b/], ["kerosene", /KERO|JET/], ["chemical or solvent", /CHEM|SOLV|NAP?H?THA|MINERAL SP|HAZARD|ALCOHOL/],
];
const productsIn = (text: string) => PRODUCTS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
/** "REMOVE 1-3.5K F.O. TANK & 1-6K GAS TANK" is two tanks. A note with no count is one. */
const tanksIn = (note: string) => Math.max(1, Array.from(note.matchAll(/(?:^|[\s&,(])(\d{1,2})\s?-\s?\(?\d[\d.,]*\s?(?:K\b|GAL|\d{2,})/g)).reduce((sum, m) => sum + Number(m[1]), 0));
const REMOVED = /REMOV|REOMV|\bREMV?\b/, FILLED = /SAND\s?FILL|PEA GRAVEL|ABANDON|\bFILL(?:ED)? (?:IN|W)/, REPLACED = /REPLAC/, PUT_IN = /\bINSS?T(?:ALL)?/;

export type TankEvent = { put: number; removed: number; filled: number; year: number | null; products: string[]; inUse?: boolean };
/** A 1940s to 1990s building permit. Its date is the permit's, for whatever the note says was done. Null when the note is not about a tank here. */
export function readTankPermit(row: Row): TankEvent | null {
  const note = String(row.comment ?? "").toUpperCase().replace(/^\s*WORK BY:[^;]*;?/, "").trim();
  if (!note || /^\(?SEE\b|WRONG ADDRESS/.test(note)) return null;
  const n = tanksIn(note), event = { put: 0, removed: 0, filled: 0, year: yearOf(row.installation_date), products: productsIn(note) };
  if (REPLACED.test(note)) return { ...event, put: n, removed: n };
  const out = REMOVED.test(note), fill = !out && FILLED.test(note), placed = PUT_IN.test(note);
  // One note for both jobs does not say how many of each, so neither is counted as more than one.
  if (placed && (out || fill)) return { ...event, put: 1, removed: out ? 1 : 0, filled: fill ? 1 : 0 };
  // An inspection or relining shows the tank was there, which is all a removal shows too.
  return { ...event, put: placed || !(out || fill) ? n : 0, removed: out ? n : 0, filled: fill ? n : 0 };
}
/** The later list has one row per tank, with what became of it. */
export function readListedTank(row: Row): TankEvent | null {
  const note = String(row.comment ?? "").split(/historic data from/i)[0].toUpperCase();
  if (/NOT FOUND|WRONG ADDRESS|NOT INSTALLED|TO BE INSTALLED/.test(note)) return null;
  const planned = /TO BE (REMOVED|ABANDONED)/.test(note), out = !planned && (REMOVED.test(note) || (!!row.removal_abandoned_date && !/ABANDON/.test(note))), fill = !planned && !out && /ABANDON/.test(note);
  return { inUse: !planned && !out && !fill && /IN\s?COMPLIANCE/.test(note) && !/NOT IN COMPLIANCE/.test(note), put: 1, removed: out ? 1 : 0, filled: fill ? 1 : 0, year: yearOf(row.installation_date), products: productsIn(`${row.tank_product ?? ""} ${/INSTALLED/.test(note) ? note : ""}`.toUpperCase()) };
}
/** Old permits and the later list describe the same tanks, so their counts are compared, never added. */
export function tankSite(address: string, feet: number, permits: TankEvent[], listed: TankEvent[], removals: (number | null)[]): TankSite | null {
  const all = [...permits, ...listed];
  if (!all.length && !removals.length) return null;
  const sum = (events: TankEvent[], key: "put" | "removed" | "filled") => events.reduce((n, e) => n + e[key], 0);
  const goneOf = (events: TankEvent[]) => sum(events, "removed") + sum(events, "filled");
  const from = goneOf(listed) >= goneOf(permits) ? listed : permits, gone = goneOf(from);
  const put = Math.max(sum(permits, "put"), sum(listed, "put"), gone, 1), state = gone >= put ? "gone" : !gone && removals.length && put === 1 ? "removal" : gone || removals.length ? "some" : "open";
  return {
    address, feet, put, gone, filled: sum(from, "filled"), state, inUse: state !== "gone" && listed.some((e) => e.inUse),
    products: PRODUCTS.map(([name]) => name).filter((name) => all.some((e) => e.products.includes(name))),
    newest: span(all.filter((e) => e.put).map((e) => e.year)).last,
    ...span(all.map((e) => e.year)), removalOnFile: span(removals).last,
  };
}

// ── Cleanup letters ──────────────────────────────────────────────────
export function readLetter(row: Row, address: string, feet: number): CleanupLetter {
  const note = String(row.comment ?? ""), says = (what: string) => { const m = note.match(new RegExp(`${what}:\\s*([YN])`, "i")); return m ? m[1].toUpperCase() === "Y" : null; };
  return {
    address, feet, date: dayOf(row.date), homes: says("RESIDENTIAL"), business: says("INDUSTRIAL/COMMERCIAL"),
    voided: /void/i.test(note) && !/reissu/i.test(note), incident: note.match(/IEMA #:\s*(\d{5,8})/i)?.[1] ?? null,
  };
}

// ── Past uses, from inspections and permits ──────────────────────────
const USE: [PastUseKind, RegExp][] = [
  ["leak", /LEAKING UST|L\.U\.S\.T/i], ["gas", /STAGE I|CLEANSING ORDINANCE|FILLING STATION|SERVICE STATION$/i], ["dry", /DRY CLEANING/i], ["auto", /MOTOR VEHICLE (REPAIR|FAC|REFIN)/i],
  ["waste", /(TRANSFER STATION|LANDFILL|RECYCLER|JUNKYARD|LIQUID WASTE|ROCK CRUSHER)|^DOE Recycling Facility .*(Class|Closeout)/i], ["hazmat", /HAZMAT/i], ["dump", /ILLEGAL DUMP|OPEN-DUMP/i],
];
/** A complaint is not a finding, so a caller's report is never read as a past use. */
export const useOf = (category: string, sub: string): PastUseKind | null => /^COMPLAINT/i.test(category) ? null : USE.find(([, pattern]) => pattern.test(`${category} ${sub}`.trim()))?.[0] ?? null;
export const isRemoval = (text: string) => /UST (REMOVAL|ABANDON)|UNDERGROUND STORAGE TANK (REMOV|ABANDON)/i.test(text) && !/PreInspection/i.test(text);

// ── Tickets ──────────────────────────────────────────────────────────
/** City Code sections in the City's own words, shortened. True: the ticket is about waste, fuel or asbestos. */
const CODES: Record<string, [string, boolean]> = {
  "7-28-080": ["Nuisance connected with a business", false], "7-28-060": ["Conditions harmful to health", false], "7-28-720": ["Piled-up materials or junk", false],
  "7-28-390": ["Dumping on the public way", true], "7-28-395": ["Construction debris on the public way", false], "7-28-440": ["Dumping on land without a permit", true], "7-28-450": ["Waste or junk vehicles left on a lot", true], "7-28-750": ["Open lot without a required fence", false],
  "13-32-125": ["Construction site not kept clean", false], "11-4-765": ["Construction site not kept clean", false], "11-4-760": ["Dusty material not contained", false], "11-4-2190": ["Sandblasting, grinding or chemical washing rules", false],
  "11-4-1500": ["Waste treatment or disposal", true], "11-4-1585": ["Waste not removed", true], "11-4-1040": ["Banned waste put into a sewer or waterway", true], "11-4-250": ["Waste handling without a permit", true], "11-4-2520": ["Recycling without a permit", true], "11-4-1905": ["Construction waste recycling paperwork", false],
  "11-4-660": ["Equipment without its certificate or instructions", false], "11-4-460": ["Certificate not posted", false], "11-4-620": ["Air pollution equipment permit", false], "11-4-030": ["Operating without a permit", false], "11-4-728": ["Motor vehicle repair shop rules", true], "11-4-730": ["Air pollution", false], "11-4-740": ["Open fire", false],
  "11-4-2170": ["Asbestos rules during demolition or renovation", true], "11-4-2180": ["Asbestos not kept in good condition", true], "11-4-2100": ["Tank work without a permit", true], "11-4-2115": ["Underground tank rules", true], "4-108-350": ["Fuel spill cleanup rules", true], "4-108-355": ["Gas station cleaning rules", true], "11-4-2835": ["Construction noise outside allowed hours", false],
};
/** Only results the City spells out. Its older one-letter codes are left off rather than guessed at. */
const OUTCOME: Record<string, string> = { LIABPLEA: "Admitted", LIABLE: "Found liable", LIABCONT: "Found liable", DEFAULT: "Found liable, no one appeared", NONSUIT: "Dropped by the City", NOTLIAB: "Found not liable" };
export function readTicket(row: Row): EnvironmentTicket {
  const code = String(row.code_violation ?? "").replace(/\//g, "-").match(/\d+-\d+-\d+/)?.[0] ?? "", known = CODES[code];
  return { count: 1, date: dayOf(row.violation_date), code, what: known?.[0] ?? (code ? `City Code ${code}` : "Reason not given"), ground: known?.[1] ?? false, outcome: OUTCOME[String(row.disposition ?? "").toUpperCase()] ?? null, fine: Number(row.fine_amount) > 0 ? Number(row.fine_amount) : null };
}

// ── The whole record ─────────────────────────────────────────────────
export interface EnvironmentRows { tanks: Row[] | null; holds: Row[] | null; inspections: Row[] | null; permits: Row[] | null; tickets: Row[] | null }
const PART: Record<keyof EnvironmentRows, string> = { tanks: "underground tanks", holds: "cleanup letters", inspections: "environmental inspections", permits: "environmental permits", tickets: "environmental tickets" };

export function buildEnvironmentHistory(lat: number, lon: number, addresses: string[], rows: EnvironmentRows, now: string): EnvironmentHistory {
  const spots = addresses.map(cityAddress).filter((a): a is Spot => !!a);
  const feetFrom = (set: string, r: Row) => isAt(set, r, spots) ? 0 : Math.max(1, Math.round(feetTo(lat, lon, { at: [[[Number(r.longitude), Number(r.latitude)]]] })));
  /** One entry per address; everything on the property is one entry. */
  const groups = <T extends Row>(set: string, all: T[]) => {
    const by = new Map<string, { address: string; feet: number; rows: T[] }>();
    for (const r of all) {
      const feet = feetFrom(set, r);
      if (!Number.isFinite(feet) || feet > NEARBY_FEET) continue;
      const address = titleCase(String(r.address ?? "").replace(/\s+/g, " ").trim()), key = feet === 0 ? "here" : address;
      const g = by.get(key) ?? { address, feet, rows: [] };
      by.set(key, g);
      g.rows.push(r);
    }
    return Array.from(by.values()).sort((a, b) => a.feet - b.feet);
  };
  const visits = [
    ...(rows.inspections ?? []).map((r) => ({ ...r, what: `${r.inspection_category ?? ""} ${r.inspection_sub_category ?? ""}`, use: useOf(r.inspection_category ?? "", r.inspection_sub_category ?? ""), when: r.inspection_date } as Row)),
    ...(rows.permits ?? []).map((r) => ({ ...r, what: `${r.application_type ?? ""} ${r.application_subtype ?? ""}`, use: useOf(r.application_type ?? "", r.application_subtype ?? ""), when: r.issue_date } as Row)),
  ];
  const removals = groups("i9rk-duva", visits.filter((r) => isRemoval(r.what)));
  const tankGroups = groups("ug5u-hxnx", (rows.tanks ?? []).filter((r) => /^UNDER/i.test(r.tank_type ?? "")));
  const removalAt = (g: { address: string; feet: number }) => removals.find((r) => g.feet === 0 ? r.feet === 0 : r.address === g.address);
  const tanks = [
    ...tankGroups.map((g) => {
      const old = g.rows.filter((r) => /DEPT\. OF BUILDINGS/.test(r.data_source ?? ""));
      const events = (from: Row[], read: (r: Row) => TankEvent | null) => from.map(read).filter((e): e is TankEvent => !!e);
      const permits = events(old, readTankPermit), listed = events(g.rows.filter((r) => !old.includes(r)), readListedTank);
      return permits.length || listed.length ? tankSite(g.address, g.feet, permits, listed, (removalAt(g)?.rows ?? []).map((r) => yearOf(r.when))) : null;
    }),
    // A removal with no tank on the list is still a tank record.
    ...removals.filter((r) => !tankGroups.some((g) => removalAt(g) === r)).map((g) => tankSite(g.address, g.feet, [], [], g.rows.map((r) => yearOf(r.when)))),
  ].filter((t): t is TankSite => !!t).sort((a, b) => a.feet - b.feet);

  const holds = groups("6gqn-e2ij", rows.holds ?? []);
  const letters = holds.flatMap((g) => g.rows.filter((r) => /NFR/i.test(r.moratorium_type ?? "")).map((r) => readLetter(r, g.address, g.feet)))
    .sort((a, b) => a.feet - b.feet || (b.date ?? "").localeCompare(a.date ?? ""));
  const notices = holds.flatMap((g) => (["street", "thorium"] as const).flatMap((kind): EnvironmentNotice[] => {
    const mine = g.rows.filter((r) => (kind === "street" ? /HIGHWAY AUTHORITY/i : /THORIUM/i).test(r.moratorium_type ?? ""));
    return mine.length ? [{ kind, address: g.address, feet: g.feet, date: mine.map((r) => dayOf(r.date)).sort().reverse()[0] ?? null }] : [];
  }));
  const uses = groups("i9rk-duva", visits.filter((r) => r.use)).flatMap((g) => USE.map(([kind]) => kind).flatMap((kind): PastUse[] => {
    // Dumping and hazardous materials visits next door say little about this property.
    if (g.feet > 0 && (kind === "hazmat" || kind === "dump")) return [];
    const mine = g.rows.filter((r) => r.use === kind);
    return mine.length ? [{ kind, address: g.address, feet: g.feet, ...span(mine.map((r) => yearOf(r.when))) }] : [];
  }));
  const tickets = (rows.tickets ?? []).filter((r) => isAt("yqn4-3th2", r, spots)).map(readTicket).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .reduce<EnvironmentTicket[]>((all, t) => { const same = all.find((o) => o.date === t.date && o.what === t.what && o.outcome === t.outcome && o.fine === t.fine); if (same) same.count++; else all.push(t); return all; }, []);
  return { checkedAt: now, feet: NEARBY_FEET, missed: (Object.keys(PART) as (keyof EnvironmentRows)[]).filter((k) => !rows[k]).map((k) => PART[k]), tanks, letters, notices, uses, tickets };
}

/** The State's list is current and the City's is not. The City's line for this property stays only when it counts more tanks. */
export function withState(h: EnvironmentHistory, state: StateTankRecord[] | null): EnvironmentHistory {
  if (!state) return { ...h, missed: [...h.missed, "the State's tank list"] };
  const listed = state.reduce((n, r) => n + r.tanks.length, 0);
  return { ...h, state, tanks: h.tanks.filter((t) => t.feet > 0 || t.put > listed) };
}
export async function fetchEnvironmentHistory(lat: number, lon: number, addresses: string[], pins: string[] = []): Promise<EnvironmentHistory> {
  const spots = addresses.map(cityAddress).filter((a): a is Spot => !!a);
  if (!spots.length) throw new Error("The address could not be read");
  const here = (set: string) => spots.map((at) => whereHere(set, at)).join(" OR ");
  const around = (set: string) => `(within_circle(location,${lat},${lon},${METERS}) OR ${here(set)})`;
  const load = (part: string, set: string, select: string, where: string) => ask(set, select, where).catch((err) => { console.error(`[environment] ${part}:`, err.message); return null; });
  const [state, tanks, holds, inspections, permits, tickets] = await Promise.all([
    Promise.race([fetchStateTanks(addresses, pins), new Promise<never>((_, no) => setTimeout(no, 18_000, new Error("no answer in 18 seconds")).unref())]).catch((err) => { console.error("[environment] State tanks:", err.message); return null; }),
    load("tanks", "ug5u-hxnx", "tank_type,tank_product,installation_date,removal_abandoned_date,comment,data_source", around("ug5u-hxnx")),
    load("holds", "6gqn-e2ij", "moratorium_type,date,comment", around("6gqn-e2ij")),
    load("inspections", "i9rk-duva", "inspection_category,inspection_sub_category,inspection_date", around("i9rk-duva")),
    load("permits", "ir7v-8mc8", "application_type,application_subtype,issue_date", around("ir7v-8mc8")),
    load("tickets", "yqn4-3th2", "violation_date,code_violation,disposition,fine_amount", here("yqn4-3th2")),
  ]);
  const rows = { tanks, holds, inspections, permits, tickets };
  if (Object.values(rows).every((r) => !r)) throw new Error("The City's environmental records did not answer");
  return withState(buildEnvironmentHistory(lat, lon, addresses, rows, new Date().toISOString()), state);
}
