import type { BlockFacts, BlockLots } from "../shared/lotRules";
import { classCode, isVacantClass } from "../shared/assessorClasses";
import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames, type CountyStreet } from "./countyStreet";
import { MONTHLY_DAYS, remember } from "./sharedCache";

const COUNTY = "https://datacatalog.cookcountyil.gov/resource";
const CITY = "https://data.cityofchicago.org/resource";
const STREETS = "pr57-gg9e", ADDRESSES = "3723-97qp", PARCELS = "pabr-t5kh", HOMES = "x54s-btds", ADUS = "j4h8-ug9m";

export type Ask = (base: string, dataset: string, params: Record<string, string>) => Promise<any[]>;
const ask: Ask = async (base, dataset, params) => {
  const response = await askCounty(`${base}/${dataset}.json?${new URLSearchParams(params)}`);
  const data = response.ok ? await response.json() : null;
  if (!Array.isArray(data)) throw new Error(`${dataset} answered ${response.status}`);
  return data;
};
const quoted = (values: string[]) => values.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");
const title = (text: string) => text.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

interface Piece { sides: [number, number][]; from: string; to: string }
/** "3031|W|GEORGE|ST|" is George Street. An alley has no name, so it does not end a block. */
const crossName = (cross: unknown) => {
  const [, direction, name, type] = String(cross ?? "").split("|");
  return name?.trim() ? title([direction, name, type].filter(Boolean).join(" ")) : "";
};

/** The stretch of street between two named cross streets that holds this house number. */
export function findBlock(rows: any[], house: number): { from: number; to: number; crossStreets: [string, string]; other: [number, number] | null } | null {
  const range = (r: any, side: "l" | "r"): [number, number] => {
    const a = Number(r[`${side}_f_add`]), b = Number(r[`${side}_t_add`]);
    return [Math.min(a, b), Math.max(a, b)];
  };
  const pieces: Piece[] = rows.map((r) => {
    const sides = [range(r, "l"), range(r, "r")].filter(([, hi]) => hi > 0);
    const forward = Number(r.l_f_add) <= Number(r.l_t_add) && Number(r.r_f_add) <= Number(r.r_t_add);
    return { sides, from: crossName(forward ? r.f_cross : r.t_cross), to: crossName(forward ? r.t_cross : r.f_cross) };
  }).filter((p) => p.sides.length).sort((a, b) => a.sides[0][0] - b.sides[0][0]);
  const parity = house % 2;
  const mine = (p: Piece) => p.sides.find(([lo]) => lo % 2 === parity);
  let first = pieces.findIndex((p) => { const s = mine(p); return !!s && s[0] <= house && house <= s[1]; });
  if (first < 0) return null;
  let last = first;
  while (!pieces[first].from && first > 0) first--;
  while (!pieces[last].to && last < pieces.length - 1) last++;
  if (!pieces[first].from || !pieces[last].to) return null;
  const run = pieces.slice(first, last + 1);
  const span = (want: number): [number, number] | null => {
    const found = run.flatMap((p) => p.sides.filter(([lo]) => lo % 2 === want));
    return found.length ? [Math.min(...found.map(([lo]) => lo)), Math.max(...found.map(([, hi]) => hi))] : null;
  };
  const own = span(parity)!;
  // More than two hundred numbers is a gap in the street file, not a block.
  if (own[1] - own[0] > 200) return null;
  return { from: own[0], to: own[1], crossStreets: [pieces[first].from, pieces[last].to], other: span(1 - parity) };
}

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
type Kind = Exclude<keyof BlockLots, "lots" | "year">;
/** What stands on one lot, from its class and the apartments on its building cards. */
export function lotKind(classes: string[], apartments: string[]): Kind {
  const codes = classes.map((c) => classCode(c)).filter(Boolean) as string[];
  if (!codes.length) return "unclear";
  const has = (pattern: RegExp) => codes.some((c) => pattern.test(c));
  // Each condo has its own class 299 record; the lot holds one building.
  if (has(/^(299|399)$/)) { const units = codes.filter((c) => /^(299|399)$/.test(c)).length; return units === 2 ? "severalHomes" : units > 2 ? "threePlus" : "unclear"; }
  if (has(/^(313|314|315|318|391|396)$/)) return "threePlus";
  const counted = Math.max(0, ...apartments.map((a) => NUMBERS[String(a).trim().toLowerCase()] ?? 0));
  if (has(/^21[123]$/)) return counted >= 3 ? "threePlus" : counted === 2 ? "twoHomes" : has(/^211$/) ? "severalHomes" : "unclear";
  if (has(/^(20[2-9]|234|278|218|219)$/)) return "oneHome";
  if (codes.every((c) => isVacantClass(c) || /^(100|190|200|201|241|288|290|300|301|400|401|500|501|550|590|650)$/.test(c))) return "vacant";
  // Shops and offices can have apartments upstairs, so only plain one-story and special buildings are ruled out.
  if (codes.every((c) => /^(417|422|423|426|427|428|430|517|522|523|526|527|528|530|532|533|535|58\d|59[03]|68\d|69\d)$/.test(c))) return "noHomes";
  return "unclear";
}

async function countSide(street: CountyStreet, block: { from: number; to: number }, get: Ask): Promise<BlockLots | null> {
  const hundreds = Array.from(new Set(Array.from({ length: block.to - block.from + 1 }, (_, i) => Math.floor((block.from + i) / 100))));
  const starts = hundreds.flatMap((h) => countyStreetNames(street.name).map((name) => `prop_address_full like '${h || ""}__ ${street.direction} ${name.replace(/'/g, "''")}%'`));
  const thisYear = new Date().getFullYear();
  const listed = await get(COUNTY, ADDRESSES, {
    $select: "pin,year,prop_address_full", $limit: "5000", $where: `year in('${thisYear}','${thisYear - 1}') AND (${starts.join(" OR ")})`,
  });
  const year = listed.map((r) => String(r.year)).sort().pop();
  if (!year) return null;
  const pins = Array.from(new Set(listed.filter((r) => {
    if (String(r.year) !== year) return false;
    const recorded = countyStreet(String(r.prop_address_full));
    const number = Number(recorded?.houseNumber);
    return !!recorded && recorded.direction === street.direction && (!recorded.suffix || !street.suffix || recorded.suffix === street.suffix)
      && number % 2 === block.from % 2 && number >= block.from && number <= block.to;
  }).map((r) => String(r.pin)))).sort();
  if (!pins.length || pins.length > 900) return null;
  const batches = Array.from({ length: Math.ceil(pins.length / 150) }, (_, i) => pins.slice(i * 150, i * 150 + 150));
  const read = (dataset: string, fields: string) => Promise.all(batches.map((some) => get(COUNTY, dataset, {
    $select: fields, $limit: "5000", $where: `year='${year}' AND pin in(${quoted(some)})`,
  }))).then((all) => all.flat());
  const [parcels, cards] = await Promise.all([read(PARCELS, "pin,class"), read(HOMES, "pin,class,char_apts")]);
  const lots: Record<string, { classes: string[]; apartments: string[] }> = {};
  for (const pin of pins) lots[pin.slice(0, 10)] ??= { classes: [], apartments: [] };
  for (const p of parcels) if (p.class) lots[String(p.pin).slice(0, 10)]?.classes.push(String(p.class));
  for (const c of cards) if (c.char_apts) lots[String(c.pin).slice(0, 10)]?.apartments.push(String(c.char_apts));
  const side: BlockLots = { lots: Object.keys(lots).length, oneHome: 0, twoHomes: 0, threePlus: 0, severalHomes: 0, vacant: 0, noHomes: 0, unclear: 0, year };
  for (const lot of Object.values(lots)) side[lotKind(lot.classes, lot.apartments)]++;
  return side;
}

/** Extra homes pre-approved this calendar year. The file also names applicants, so only these columns are ever asked for. */
export function countAdus(rows: any[], ranges: ([number, number] | null)[], year: number): NonNullable<BlockFacts["adu"]> {
  const adu = { year, approved: 0, waiting: 0 };
  for (const r of rows) {
    const number = Number(r.street_number);
    if (!ranges.some((s) => s && number >= s[0] && number <= s[1] && number % 2 === s[0] % 2)) continue;
    const homes = Number(r.adu_applying_for) || 1;
    if (/^pre-certified/i.test(r.status)) { if (String(r.action_date).startsWith(String(year))) adu.approved += homes; }
    else if (!/^(cancel|denied|withdrawn|expired)/i.test(r.status)) adu.waiting += homes;
  }
  return adu;
}

async function findFacts(street: CountyStreet, countLots: boolean, get: Ask): Promise<BlockFacts | null> {
  const names = countyStreetNames(street.name);
  const pieces = await remember("street-pieces", [street.direction, street.name, street.suffix], MONTHLY_DAYS, () => get(CITY, STREETS, {
    $select: "l_f_add,l_t_add,r_f_add,r_t_add,f_cross,t_cross", $limit: "2000",
    $where: `pre_dir='${street.direction}' AND street_nam in(${quoted(names)})${street.suffix ? ` AND street_typ='${street.suffix}'` : ""} AND class in('2','3','4')`,
  }), (rows) => rows.length > 0);
  const block = findBlock(pieces, Number(street.houseNumber));
  if (!block) return null;
  const year = Number(new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago", year: "numeric" }));
  const key = [street.direction, street.name, street.suffix, block.from, block.to];
  const failed = (what: string) => (err: any) => { console.warn(`[block-facts] ${what}:`, err.message); return null; };
  const [side, adu] = await Promise.all([
    countLots ? remember("block-side", key, MONTHLY_DAYS, () => countSide(street, block, get)).catch(failed("county lots")) : null,
    remember("block-adus", [...key, year], 1, async () => countAdus(await get(CITY, ADUS, {
      $select: "street_number,status,adu_applying_for,action_date", $limit: "5000",
      $where: `street_direction='${street.direction}' AND (${names.map((name) => `upper(street_name) like '${name.replace(/'/g, "''")}%'`).join(" OR ")})`,
    }), [[block.from, block.to], block.other], year)).catch(failed("ADU applications")),
  ]);
  return { street: title([street.direction, street.name, street.suffix].filter(Boolean).join(" ")), from: block.from, to: block.to, crossStreets: block.crossStreets, side, adu };
}

/** Facts about the block an address is on. null when the City's street file does not place it. */
export function getBlockFacts(address: string, countLots: boolean, get: Ask = ask): Promise<BlockFacts | null> {
  const street = countyStreet(address);
  return street?.direction ? findFacts(street, countLots, get) : Promise.resolve(null);
}
