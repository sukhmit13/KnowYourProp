import { boardWindowFor } from "@shared/appealFiling";
import {
  appealAnswer, COMPARED_CLASS, PAST_YEARS, groupsAround, LOWER, MARKET, middle, NEAREST, nearestHomes, perSqft, RADIUS, SEARCHES, SIZE, similarAge, similarSize,
  type AppealComp, type AppealComps, type CompKind, type Neighbor, type PastYear,
} from "../shared/appealComps";
import { classCode } from "../shared/assessorClasses";
import { getBlockFacts } from "./blockFacts";
import { countyStreet } from "./countyStreet";
import { countyRows, MARKET_SALE, quoted } from "./countySales";
import { getPtabCases } from "./ptab";
import { DEFAULT_DAYS, remember } from "./sharedCache";

const PARCELS = "pabr-t5kh", HOMES = "x54s-btds", VALUES = "uzyt-m557", BOARD = "7pny-nedm", ASSESSOR = "y282-6ig3", SALES = "wvhk-k5uv", ADDRESSES = "3723-97qp";
const CITY_PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
/** Sales are compared up to a quarter larger: a bigger home that sold for less is stronger still. */
const LARGER = 1.25, LISTED = 12, WON_YEARS = 3, SALE_MONTHS = 24;

const num = (value: unknown) => (Number(value) > 0 ? Number(value) : 0);
const chunks = <T,>(list: T[], size = 250) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
export type Read = (dataset: string, params: Record<string, string>) => Promise<any[]>;
const read: Read = (dataset, params) => countyRows(dataset, params, 50_000);
const forPins = async (get: Read, dataset: string, pins: string[], $select: string, also: string) =>
  (await Promise.all(chunks(pins).map((some) => get(dataset, { $select, $where: `pin in(${quoted(some)}) AND ${also}` })))).flat();

type Stage = "board" | "certified" | "mailed";
const STAGES: Stage[] = ["board", "certified", "mailed"];
/** The final figure at the same step for every home, or the step before where a home had none. */
const valueAt = (row: any, stage: Stage) => {
  for (const step of STAGES.slice(STAGES.indexOf(stage))) if (num(row?.[`${step}_tot`])) return { building: num(row[`${step}_bldg`]), total: num(row[`${step}_tot`]) };
  return null;
};
const VALUE_FIELDS = `pin,year,class,${STAGES.map((s) => `${s}_bldg,${s}_tot`).join(",")}`;

/** One home on one lot, with its size and age. A lot with two buildings or a shared building is not a fair match. */
export function oneBuilding(cards: any[]): { sqft: number; yearBuilt: number | null } | "two-buildings" | "no-size" {
  const newest = Math.max(...cards.map((c) => Number(c.year)));
  const now = cards.filter((c) => Number(c.year) === newest);
  if (!now.length) return "no-size";
  if (now.length > 1 || num(now[0].pin_num_cards) > 1 || (num(now[0].tieback_proration_rate) || 1) < 0.999) return "two-buildings";
  const sqft = num(now[0].char_bldg_sf);
  return sqft ? { sqft, yearBuilt: num(now[0].char_yrblt) || null } : "no-size";
}
/** The whole lot: one building, or two added together. The year is the bigger building's. Shared buildings and three or more are left out. */
export function wholeLot(cards: any[]): { sqft: number; yearBuilt: number | null; buildings: number } | "two-buildings" | "no-size" {
  const one = oneBuilding(cards);
  if (typeof one !== "string") return { ...one, buildings: 1 };
  const newest = Math.max(...cards.map((c) => Number(c.year)));
  const now = cards.filter((c) => Number(c.year) === newest);
  if (one === "no-size" || now.length !== 2 || String(now[0].card) === String(now[1].card)) return one;
  if (now.some((c) => (num(c.tieback_proration_rate) || 1) < 0.999 || num(c.pin_num_cards) > 2)) return one;
  const [big, small] = [...now].sort((a, b) => num(b.char_bldg_sf) - num(a.char_bldg_sf));
  return num(small.char_bldg_sf) ? { sqft: num(big.char_bldg_sf) + num(small.char_bldg_sf), yearBuilt: num(big.char_yrblt) || null, buildings: 2 } : "no-size";
}
const byPin = (rows: any[]) => {
  const map: Record<string, any[]> = {};
  for (const row of rows) (map[row.pin] ??= []).push(row);
  return map;
};
const CARD_FIELDS = "pin,year,card,char_bldg_sf,char_yrblt,tieback_proration_rate,pin_num_cards";
const distance = (a: any, b: any) => Math.hypot((Number(a.lat) - Number(b.lat)) * 69, (Number(a.lon) - Number(b.lon)) * 69 * Math.cos((Number(a.lat) * Math.PI) / 180));

/** Renovation and new construction on the lot in the past ten years. The permit file also names people, so only these columns are asked for. */
export async function permitWorkOn(pin: string): Promise<number | null> {
  try {
    const since = new Date(Date.now() - 10 * 365.25 * 86_400_000).toISOString().slice(0, 10);
    const response = await fetch(`${CITY_PERMITS}?${new URLSearchParams({
      $select: "permit_type,reported_cost", $limit: "1000", $where: `issue_date>='${since}' AND pin_list like '%${pin.slice(0, 10)}%'`,
    })}`, { signal: AbortSignal.timeout(20_000) });
    const rows = response.ok ? await response.json() : null;
    return Array.isArray(rows) ? rows.filter((r) => /RENOV|NEW CONS/i.test(r.permit_type)).reduce((sum, r) => sum + num(r.reported_cost), 0) : null;
  } catch { return null; }
}

/** Whether an address is on this block, either side of the street, up to the next named cross streets. */
export async function blockOf(address: string | undefined, facts = (a: string) => getBlockFacts(a, false)): Promise<(other: string) => boolean> {
  const own = address ? countyStreet(address) : null;
  if (!own) return () => false;
  const block = await facts(`${own.houseNumber} ${own.direction ?? ""} ${own.name} ${own.suffix ?? ""}`.replace(/\s+/g, " ").trim()).catch(() => null);
  const hundred = Math.floor(Number(own.houseNumber) / 100) * 100;
  const from = block ? block.from - 1 : hundred, to = block ? block.to + 1 : hundred + 99;
  return (other) => {
    const at = countyStreet(other), number = Number(at?.houseNumber);
    return !!at && at.direction === own.direction && at.name === own.name && number >= from && number <= to;
  };
}

/** The same homes and the same test for earlier years. A year is left out when the building was a different size or class then. */
export async function pastYears(get: Read, subject: Neighbor, code: string, taxYear: number, ownCards: any[], homes: Neighbor[], permitWork: number | null): Promise<PastYear[] | null> {
  const from = taxYear - PAST_YEARS, years = Array.from({ length: PAST_YEARS }, (_, i) => taxYear - 1 - i), pins = homes.map((h) => h.pin);
  try {
    const [ownValues, values, ownBoard, ownAssessor, board, assessor] = await Promise.all([
      get(VALUES, { $select: VALUE_FIELDS, $where: `pin='${subject.pin}' AND year>=${from} AND year<${taxYear}` }),
      forPins(get, VALUES, pins, VALUE_FIELDS, `year>=${from} AND year<${taxYear}`),
      get(BOARD, { $select: "tax_year", $where: `pin='${subject.pin}' AND tax_year>=${from}` }),
      get(ASSESSOR, { $select: "year", $where: `pin='${subject.pin}' AND year>=${from}` }),
      forPins(get, BOARD, pins, "pin,tax_year", `tax_year>=${from} AND result='Decrease'`),
      forPins(get, ASSESSOR, pins, "pin,year,mailed_tot,certified_tot", `year>=${from} AND change='change'`),
    ]);
    const inYear = (rows: any[], year: number, field = "year") => rows.filter((r) => Number(r[field]) === year);
    return years.flatMap((year) => {
      const own = inYear(ownValues, year)[0], then = wholeLot(inYear(ownCards, year));
      const value = own && classCode(own.class) === code ? valueAt(own, "board") : null;
      if (!value?.building || typeof then === "string" || then.sqft !== subject.sqft) return [];
      const rows = byPin(inYear(values, year));
      const around = homes.flatMap((h) => {
        const row = rows[h.pin]?.[0], found = row && classCode(row.class) === code ? valueAt(row, "board") : null;
        return found?.building ? [{ ...h, ...found }] : [];
      });
      const now = { ...subject, ...value }, { similar, sameAge } = groupsAround(now, around);
      const won = new Set([
        ...inYear(board, year, "tax_year").map((r) => r.pin),
        ...inYear(assessor, year).filter((r) => num(r.certified_tot) && num(r.certified_tot) < num(r.mailed_tot)).map((r) => r.pin),
      ]);
      return [{
        year, answer: appealAnswer(now, similar, sameAge, permitWork), perSqft: perSqft(now), middlePerSqft: middle(sameAge.map(perSqft)),
        neighborsWon: sameAge.filter((h) => won.has(h.pin)).length,
        reviewed: inYear(ownBoard, year, "tax_year").length ? "Board of Review" as const : inYear(ownAssessor, year).length ? "Assessor" as const : null,
      }];
    });
  } catch { return null; }
}

const titled = (text: string) => text.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const nothing = (skipped: AppealComps["skipped"]): AppealComps =>
  ({ skipped, answer: null, taxYear: null, stage: null, subject: null, similar: null, permitWork: null, cutShare: null, comps: [] });

/** `full` also finds the named comps an appeal packet would use. The report shows only the counts, so it skips those lookups. */
export async function findAppealComps(pin: string, get: Read = read, permits = permitWorkOn, full = true): Promise<AppealComps> {
  const thisYear = new Date().getFullYear();
  const [places, ownCards, ownValues] = await Promise.all([
    get(PARCELS, { $select: "pin,year,class,lat,lon,nbhd_code,township_code,township_name", $where: `pin='${pin}'`, $order: "year DESC" }),
    get(HOMES, { $select: CARD_FIELDS, $where: `pin='${pin}' AND year>=${thisYear - 2 - PAST_YEARS}` }),
    get(VALUES, { $select: VALUE_FIELDS, $where: `pin='${pin}' AND year>=${thisYear - 2}`, $order: "year DESC" }),
  ]);
  const place = places[0], code = classCode(place?.class), township = String(place?.township_name ?? "").trim() || null;
  const empty = (skipped: AppealComps["skipped"]): AppealComps => ({ ...nothing(skipped), township });
  if (/^299|^399/.test(code)) return empty("condo");
  if (!place?.lat || !COMPARED_CLASS.test(code)) return empty("class");
  const card = wholeLot(ownCards);
  if (typeof card === "string") return empty(card);
  const own = ownValues.find((row) => num(row.mailed_tot));
  const stage = STAGES.find((s) => num(own?.[`${s}_tot`]));
  const value = stage && valueAt(own, stage);
  if (!own || !stage || !value || !value.building) return empty("no-value");
  const taxYear = Number(own.year);
  const subject: Neighbor = { pin, miles: 0, ...card, ...value };
  const work = permits(pin);

  const farthest = SEARCHES[SEARCHES.length - 1].miles, up = farthest / 69, across = up / Math.cos((Number(place.lat) * Math.PI) / 180);
  const around = (await get(PARCELS, {
    $select: "pin,lat,lon",
    $where: `year=${Number(place.year)} AND class='${place.class}' AND township_code='${place.township_code}' AND nbhd_code='${place.nbhd_code}' AND lat between ${Number(place.lat) - up} and ${Number(place.lat) + up} AND lon between ${Number(place.lon) - across} and ${Number(place.lon) + across}`,
  })).filter((r) => r.pin !== pin && r.lat).map((r) => ({ pin: String(r.pin), miles: distance(place, r) })).filter((h) => h.miles <= farthest);

  const homesIn = async (some: typeof around): Promise<Neighbor[]> => {
    const cards = byPin(some.length ? await forPins(get, HOMES, some.map((h) => h.pin), CARD_FIELDS, `year>=${thisYear - 2}`) : []);
    const sized = some.flatMap((h) => {
      // A lot with two buildings counts as a match only when this lot has two as well.
      const one = cards[h.pin] ? (card.buildings === 2 ? wholeLot : oneBuilding)(cards[h.pin]) : "no-size";
      return typeof one === "string" || one.sqft < card.sqft * (1 - SIZE) || one.sqft > card.sqft * LARGER ? [] : [{ ...h, ...one }];
    });
    const values = byPin(sized.length ? await forPins(get, VALUES, sized.map((h) => h.pin), VALUE_FIELDS, `year=${taxYear}`) : []);
    return sized.flatMap((h) => {
      const row = values[h.pin]?.[0], found = row && classCode(row.class) === code ? valueAt(row, stage) : null;
      return found?.building ? [{ ...h, ...found }] : [];
    });
  };
  const homes = await homesIn(around.filter((h) => h.miles <= RADIUS));
  const { similar, sameAge } = groupsAround(subject, homes);
  const permitWork = await work;
  const answer = appealAnswer(subject, similar, sameAge, permitWork);
  const past = answer === "few" ? [] : await pastYears(get, subject, code, taxYear, ownCards, similar, permitWork);
  const ownPer = perSqft(subject), marketValue = subject.total * MARKET, ageMiddle = middle(sameAge.map(perSqft));
  const lower = sameAge.filter((h) => perSqft(h) < ownPer * LOWER);
  const result: AppealComps = {
    ...empty(null), buildings: card.buildings, propertyClass: code, past, answer, taxYear, permitWork,
    stage: { board: "Board of Review", certified: "Assessor, after appeals", mailed: "Assessor, as mailed" }[stage] as AppealComps["stage"],
    subject: { sqft: card.sqft, yearBuilt: card.yearBuilt, perSqft: ownPer, marketValue },
    similar: { homes: similar.length, perSqft: middle(similar.map(perSqft)), sameAge: sameAge.length, sameAgePerSqft: ageMiddle, lower: lower.length },
    cutShare: answer === "case" && ageMiddle ? ((ownPer - ageMiddle) * subject.sqft) / marketValue : null,
  };
  let nearest = nearestHomes(subject, homes);
  if (nearest.length < NEAREST) nearest = nearestHomes(subject, [...homes, ...await homesIn(around.filter((h) => h.miles > RADIUS))]);
  const near = nearest.filter((h) => h.lower).map((h) => h.pin!), WON = "pin,tax_year,result,assessor_totalvalue,bor_totalvalue", CUT = "pin,year,change,mailed_tot,certified_tot";
  const boardCuts = `tax_year>=${taxYear - WON_YEARS} AND result='Decrease'`, assessorCuts = `year>=${taxYear - WON_YEARS} AND change='change'`;
  const [nearBoard, nearAssessor] = await Promise.all([forPins(get, BOARD, near, WON, boardCuts), forPins(get, ASSESSOR, near, CUT, assessorCuts)]);
  const cut = new Set([
    ...nearBoard.filter((w) => num(w.bor_totalvalue) && num(w.bor_totalvalue) < num(w.assessor_totalvalue)).map((w) => String(w.pin)),
    ...nearAssessor.filter((w) => num(w.certified_tot) && num(w.certified_tot) < num(w.mailed_tot)).map((w) => String(w.pin)),
  ]);
  result.nearest = nearest.map((h) => ({ ...h, won: cut.has(h.pin!) }));
  if (full ? answer !== "case" : !near.length) return result;

  const since = new Date(Date.now() - SALE_MONTHS * 30.44 * 86_400_000).toISOString().slice(0, 10);
  const pins = (full ? homes : similar).map((h) => h.pin);
  const [sales, board, assessor, ownSales] = await Promise.all([
    forPins(get, SALES, pins, "pin,sale_date,sale_price", `sale_date>='${since}' AND is_multisale=false AND ${MARKET_SALE}`),
    full ? forPins(get, BOARD, pins, WON, boardCuts) : [],
    full ? forPins(get, ASSESSOR, pins, CUT, assessorCuts) : [],
  // The Board's form asks for a purchase since January 1 three years before the tax year; the Assessor's, two.
    get(SALES, { $select: "sale_date,sale_price", $where: `pin='${pin}' AND sale_date>='${taxYear - 3}-01-01' AND is_multisale=false AND ${MARKET_SALE}`, $order: "sale_date DESC" }),
  ]);
  const bought = ownSales.find((s) => num(s.sale_price) >= 50_000);
  result.purchase = bought ? { date: String(bought.sale_date).slice(0, 10), price: num(bought.sale_price) } : null;
  const sold = byPin(sales.filter((s) => num(s.sale_price) >= 50_000)), boardWins = byPin(board), assessorWins = byPin(assessor);
  const lastSale = (p: string) => (sold[p] ?? []).sort((a, b) => String(b.sale_date).localeCompare(String(a.sale_date)))[0];
  const similarSold = similar.flatMap((h) => { const sale = lastSale(h.pin); return sale ? [num(sale.sale_price)] : []; });
  result.sold = { homes: similarSold.length, above: similarSold.filter((price) => price > marketValue).length };
  if (!full) return result;
  const comps: AppealComp[] = homes.flatMap((h) => {
    const wins = [
      ...(boardWins[h.pin] ?? []).map((w) => ({ year: Number(w.tax_year), at: "Board of Review" as const, before: num(w.assessor_totalvalue) * MARKET, after: num(w.bor_totalvalue) * MARKET })),
      ...(assessorWins[h.pin] ?? []).map((w) => ({ year: Number(w.year), at: "Assessor" as const, before: num(w.mailed_tot) * MARKET, after: num(w.certified_tot) * MARKET })),
    ].filter((w) => w.after > 0 && w.after < w.before).sort((a, b) => b.year - a.year);
    const last = lastSale(h.pin);
    const isLower = similarSize(card.sqft, h) && similarAge(card.yearBuilt, h) && perSqft(h) < ownPer * LOWER;
    const soldForLess = !!last && h.sqft >= card.sqft && num(last.sale_price) < marketValue * LOWER;
    const kinds: CompKind[] = [...(isLower ? ["lower" as const] : []), ...(isLower && wins.length ? ["won" as const] : []), ...(soldForLess ? ["sold" as const] : [])];
    return kinds.length ? [{
      pin: h.pin, address: null, sameBlock: false, miles: Math.round(h.miles * 100) / 100, sqft: h.sqft, yearBuilt: h.yearBuilt, perSqft: perSqft(h), marketValue: h.total * MARKET, kinds,
      won: isLower ? wins[0] ?? null : null, sale: last ? { date: String(last.sale_date).slice(0, 10), price: num(last.sale_price) } : null,
    }] : [];
  });
  // The addresses say which of them share the block. Without them the list is by distance alone.
  const names = await forPins(get, ADDRESSES, [pin, ...comps.map((c) => c.pin)], "pin,year,prop_address_full", `year>=${thisYear - 3}`).catch(() => []);
  const filed: Record<string, string> = {};
  for (const row of names.sort((a, b) => Number(b.year) - Number(a.year))) if (row.prop_address_full) filed[row.pin] ??= String(row.prop_address_full);
  const onBlock = await blockOf(filed[pin]);
  for (const comp of comps) { comp.address = filed[comp.pin] ? titled(filed[comp.pin]) : null; comp.sameBlock = !!filed[comp.pin] && onBlock(filed[comp.pin]); }
  comps.sort((a, b) => Number(b.sameBlock) - Number(a.sameBlock) || a.miles - b.miles);
  // Nearest first, keeping room for the nearest wins and sales so they are not crowded out.
  const chosen = new Set([...(["won", "sold"] as const).flatMap((kind) => comps.filter((c) => c.kinds.includes(kind)).slice(0, 3)), ...comps].map((c) => c.pin).filter((p, i, all) => all.indexOf(p) === i).slice(0, LISTED));
  result.comps = comps.filter((c) => chosen.has(c.pin));
  return result;
}

/** Saved for everyone for two weeks. An answer without the permit check or the past years is not kept. */
export async function getAppealComps(pin: string): Promise<AppealComps> {
  const [found, ptab] = await Promise.all([
    remember("appeal-comps-6", pin, DEFAULT_DAYS, () => findAppealComps(pin, read, permitWorkOn, false), (c) => !!c.skipped || (c.permitWork != null && c.past != null)),
    getPtabCases(pin),
  ]);
  // Which homes were counted stays on the server. The page and the report need only the figures.
  // Added on the way out, never cached with the comps: the Board's sheet is re-read every week.
  const board = boardWindowFor(found.township, await import("./appealFiling").then((m) => m.boardDates()).catch(() => null));
  return { ...found, nearest: found.nearest?.map(({ pin: _, ...home }) => home), ptab, board };
}
