import * as turf from "@turf/turf";
import { compareMailing } from "../shared/taxMailing";
import { boardStatus, type BoardStatus, type OpenFilings } from "../shared/appealFiling";
import { classCode } from "../shared/assessorClasses";
import { boardDates, openFilings } from "./appealFiling";
import { askCounty } from "./askCounty";
import { countyRows, quoted } from "./countySales";
import { countyStreet } from "./countyStreet";
import { servesHouse } from "./lotLayout";
import { isFinished, ReportRecord, type RecordParams } from "./reportRecord";
import { dashedPin, digits, stateRows } from "./stateSales";
import { remember } from "./sharedCache";

/**
 * Everything a property tax appeal needs to look up. Facts only: nothing here picks a comp, sets a value or says who should appeal.
 *
 * Not shown to anyone and not reachable from the web. Product owner's rule (Jan 2, 2027): none of this runs until someone has decided to
 * appeal and paid. Until the appeal is its own product, only scripts/appeal_records.ts calls it.
 *
 * With a report, the report's saved sections are used as they are, so the two can't disagree. Without one, only the sections an appeal
 * uses are looked up, never the full report. Appeal-only records are never written into the report's record.
 */
export type Part<T> = { collected: string; source: string } & (
  | { status: "from the report" | "looked up"; data: T }
  /** The source didn't answer. Never the same as finding nothing. */
  | { status: "not checked"; why: string }
  | { status: "not needed"; why: string });

const PARCELS = "pabr-t5kh", CARDS = "x54s-btds", VALUES = "uzyt-m557", BOARD = "7pny-nedm", ASSESSOR = "y282-6ig3", SALES = "wvhk-k5uv", ADDRESSES = "3723-97qp";
const COUNTY = "Cook County open data", CITY = "City of Chicago open data";
const CITY_LOTS = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1/query";
const GIS = "https://gis.cookcountyil.gov", PAST_LOTS = `${GIS}/traditional/rest/services/parcelHistorical/MapServer`, PHOTOS = `${GIS}/imagery/rest/services`;
/** One-home to six-home buildings. Condos are another kind of appeal. */
const HOMES = ["202", "203", "204", "205", "206", "207", "208", "209", "210", "211", "212", "234", "278", "295"];
const VACANT = ["100", "241"], GARAGE = "201";
const MILES = 0.5, YEARS_BACK = 5;
/** Kept a day, so a second try the same day is quick and a filing never rests on old values. */
const DAYS = 1;

export type Read = (dataset: string, params: Record<string, string>) => Promise<any[]>;
export interface Asks { county: Read; city: Read; state: Read; map: (url: string, params: Record<string, string>) => Promise<any> }
const answer = async (url: string) => {
  const res = await askCounty(url, 12_000);
  const body = res.ok ? await res.json() : null;
  if (!body || body.error) throw new Error(`${new URL(url).hostname} did not answer`);
  return body;
};
const MOST = 50_000;
export const ASKS: Asks = {
  county: (dataset, params) => countyRows(dataset, params, MOST),
  city: async (dataset, params) => {
    const rows = await answer(`https://data.cityofchicago.org/resource/${dataset}.json?${new URLSearchParams({ ...params, $limit: String(MOST) })}`);
    if (!Array.isArray(rows) || rows.length >= MOST) throw new Error(`City list ${dataset} was not read in full`);
    return rows;
  },
  state: (dataset, params) => stateRows(dataset, params),
  map: (url, params) => answer(`${url}?${new URLSearchParams(params)}`),
};

const num = (value: unknown) => (Number(value) > 0 ? Number(value) : 0);
const text = (value: unknown) => String(value ?? "").trim() || null;
const chunks = <T,>(list: T[], size = 250) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
async function inTurn<T, R>(list: T[], work: (item: T) => Promise<R>, atOnce = 6): Promise<R[]> {
  const out: R[] = new Array(list.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await work(list[i]); } }));
  return out;
}
const forPins = async (get: Read, dataset: string, pins: string[], $select: string, also: string) =>
  (await inTurn(chunks(pins), (some) => get(dataset, { $select, $where: `pin in(${quoted(some)}) AND ${also}` }))).flat();
const milesBetween = (a: Place, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 69, (a.lon - b.lon) * 69 * Math.cos((a.lat * Math.PI) / 180));
const box = (at: Place, miles: number) => { const up = miles / 69, across = up / Math.cos((at.lat * Math.PI) / 180); return { s: at.lat - up, n: at.lat + up, w: at.lon - across, e: at.lon + across }; };

export interface Place { pin: string; year: number; class: string; township: string; townshipCode: string; neighborhood: string; lat: number; lon: number }
export async function placeOf(pin: string, get: Read): Promise<Place> {
  const [row] = await get(PARCELS, { $select: "pin,year,class,lat,lon,nbhd_code,township_code,township_name", $where: `pin='${pin}'`, $order: "year DESC" });
  if (!row?.lat) throw new Error("The County's parcel file has no location for this PIN");
  return { pin, year: Number(row.year), class: classCode(row.class), township: String(row.township_name ?? "").trim(), townshipCode: String(row.township_code), neighborhood: String(row.nbhd_code), lat: Number(row.lat), lon: Number(row.lon) };
}

/** One building as the Assessor lists it. Condition and the rest are the County's words, not ours. */
export interface Building { card: string; class: string; sqft: number; yearBuilt: number | null; condition: string | null; walls: string | null; basement: string | null; garage: string | null; air: string | null; beds: number; baths: number; halfBaths: number;
  /** The share of a building that sits on this lot, when it crosses lots. */
  share: number | null }
export interface Step { land: number; building: number; total: number }
export interface YearValue { year: number; class: string; mailed: Step | null; certified: Step | null; board: Step | null }
export interface Lowered { year: number; office: "Assessor" | "Board of Review"; before: number; after: number; reason: string | null }
export interface CountySale { date: string; price: number; parcels: number; document: string | null;
  /** The County's own marks: a price under $10,000, a deed that is usually not a sale, or a repeat of the same sale. */
  under10k: boolean; notASaleDeed: boolean; repeat: boolean }
export interface Lot {
  pin: string; class: string; neighborhood: string; miles: number; address: string | null; lotSqft: number | null;
  /** By tax year, newest first. */
  buildings: { year: number; cards: Building[] }[]; values: YearValue[]; lowered: Lowered[]; sales: CountySale[];
  zoning?: string | null; street?: string | null; mapSqft?: number | null;
}

const CARD_FIELDS = "pin,year,card,class,char_land_sf,char_bldg_sf,char_yrblt,tieback_proration_rate,char_ext_wall,char_bsmt,char_gar1_size,char_repair_cnd,char_air,char_beds,char_fbath,char_hbath";
const VALUE_FIELDS = `pin,year,class,${["mailed", "certified", "board"].map((s) => `${s}_land,${s}_bldg,${s}_tot`).join(",")}`;
const building = (r: any): Building => ({
  card: String(r.card ?? ""), class: classCode(r.class), sqft: num(r.char_bldg_sf), yearBuilt: num(r.char_yrblt) || null, condition: text(r.char_repair_cnd), walls: text(r.char_ext_wall), basement: text(r.char_bsmt),
  garage: text(r.char_gar1_size), air: text(r.char_air), beds: num(r.char_beds), baths: num(r.char_fbath), halfBaths: num(r.char_hbath),
  share: num(r.tieback_proration_rate) && num(r.tieback_proration_rate) < 0.999 ? num(r.tieback_proration_rate) : null,
});
const step = (r: any, at: string): Step | null => num(r[`${at}_tot`]) ? { land: num(r[`${at}_land`]), building: num(r[`${at}_bldg`]), total: num(r[`${at}_tot`]) } : null;
const group = (rows: any[]) => { const map = new Map<string, any[]>(); for (const r of rows) map.set(String(r.pin), [...(map.get(String(r.pin)) ?? []), r]); return map; };

/** Each lot's buildings, values, reductions, sales and address. A source that fails fails the whole part, so a gap never looks like a zero. */
export async function lotsFor(pins: { pin: string; class: string; neighborhood: string; miles: number }[], since: number, get: Read): Promise<Lot[]> {
  const ids = pins.map((p) => p.pin);
  const [cards, values, board, assessor, sales, names] = await Promise.all([
    forPins(get, CARDS, ids, CARD_FIELDS, `year>=${since}`),
    forPins(get, VALUES, ids, VALUE_FIELDS, `year>=${since}`),
    // Never the appellant or the attorney: these are other people's appeals.
    forPins(get, BOARD, ids, "pin,tax_year,assessor_totalvalue,bor_totalvalue,changereasondescription", `tax_year>=${since} AND result='Decrease'`),
    forPins(get, ASSESSOR, ids, "pin,year,mailed_tot,certified_tot", `year>=${since} AND change='change'`),
    forPins(get, SALES, ids, "pin,sale_date,sale_price,num_parcels_sale,doc_no,sale_filter_less_than_10k,sale_filter_deed_type,sale_filter_same_sale_within_365", `sale_date>='${since - 1}-01-01'`),
    forPins(get, ADDRESSES, ids, "pin,year,prop_address_full", `year>=${since}`),
  ]);
  const by = { cards: group(cards), values: group(values), board: group(board), assessor: group(assessor), sales: group(sales), names: group(names) };
  const newest = (rows: any[], key = "year") => [...rows].sort((a, b) => Number(b[key]) - Number(a[key]));
  return pins.map((p) => {
    const own = newest(by.cards.get(p.pin) ?? []), years = Array.from(new Set(own.map((r) => Number(r.year))));
    // A case can be filed twice in a year with the same outcome. It is one reduction.
    const lowered = new Map<string, Lowered>();
    const add = (one: Lowered) => { if (one.before && one.after && one.after < one.before) lowered.set(`${one.office} ${one.year} ${one.after}`, one); };
    for (const r of by.board.get(p.pin) ?? []) add({ year: Number(r.tax_year), office: "Board of Review", before: num(r.assessor_totalvalue), after: num(r.bor_totalvalue), reason: text(r.changereasondescription) });
    for (const r of by.assessor.get(p.pin) ?? []) add({ year: Number(r.year), office: "Assessor", before: num(r.mailed_tot), after: num(r.certified_tot), reason: null });
    return {
      ...p, address: text(newest(by.names.get(p.pin) ?? []).find((r) => r.prop_address_full)?.prop_address_full), lotSqft: num(own[0]?.char_land_sf) || null,
      buildings: years.map((year) => ({ year, cards: own.filter((r) => Number(r.year) === year).map(building) })),
      values: newest(by.values.get(p.pin) ?? []).map((r) => ({ year: Number(r.year), class: classCode(r.class), mailed: step(r, "mailed"), certified: step(r, "certified"), board: step(r, "board") })),
      lowered: Array.from(lowered.values()).sort((a, b) => b.year - a.year),
      sales: [...(by.sales.get(p.pin) ?? [])].sort((a, b) => String(b.sale_date).localeCompare(String(a.sale_date))).map((r) => ({
        date: String(r.sale_date).slice(0, 10), price: num(r.sale_price), parcels: num(r.num_parcels_sale) || 1, document: text(r.doc_no),
        under10k: r.sale_filter_less_than_10k === true, notASaleDeed: r.sale_filter_deed_type === true, repeat: r.sale_filter_same_sale_within_365 === true,
      })),
    };
  });
}

async function around(at: Place, classes: string[], get: Read) {
  const b = box(at, MILES);
  const rows = await get(PARCELS, { $select: "pin,class,lat,lon,nbhd_code", $where: `year=${at.year} AND township_code='${at.townshipCode}' AND class in(${quoted(classes)}) AND lat between ${b.s} and ${b.n} AND lon between ${b.w} and ${b.e}` });
  return rows.filter((r) => r.lat && String(r.pin) !== at.pin)
    .map((r) => ({ pin: String(r.pin), class: classCode(r.class), neighborhood: String(r.nbhd_code), miles: milesBetween(at, { lat: Number(r.lat), lon: Number(r.lon) }), lat: Number(r.lat), lon: Number(r.lon) }))
    .filter((r) => r.miles <= MILES).sort((a, c) => a.miles - c.miles || a.pin.localeCompare(c.pin));
}

/** Lot size from the City's map, for vacant lots, which have no Assessor card. A lot drawn in several pieces is left without a size. */
async function mapSizes(pins: string[], ask: Asks): Promise<Map<string, number>> {
  const found = new Map<string, number[]>();
  for (const body of await inTurn(chunks(Array.from(new Set(pins.map((p) => p.slice(0, 10)))), 80), (some) => ask.map(CITY_LOTS, { where: `PIN10 IN (${quoted(some)})`, outFields: "PIN10,SHAPE.AREA", returnGeometry: "false", f: "json" }), 4)) {
    if (!Array.isArray(body.features) || body.exceededTransferLimit) throw new Error("The City's lot map was not read in full");
    for (const { attributes: a } of body.features) { const size = num(a["SHAPE.AREA"] ?? a["SHAPE.STArea()"]); if (size) found.set(String(a.PIN10), [...(found.get(String(a.PIN10)) ?? []), size]); }
  }
  const out = new Map<string, number>();
  found.forEach((sizes, pin10) => { const all = Array.from(new Set(sizes.map(Math.round))); if (all.length === 1) out.set(pin10, all[0]); });
  return out;
}

const STREET: Record<string, string> = { "1": "expressway", "2": "major street", "3": "connecting street", "4": "side street" };
/** The zoning and the kind of street for every lot, each from one pull of the City's maps. */
async function landFacts(at: Place, lots: { pin: string; lat: number; lon: number; address: string | null }[], ask: Asks) {
  const b = box(at, MILES), edge = `intersects(the_geom,'POLYGON((${b.w} ${b.s},${b.e} ${b.s},${b.e} ${b.n},${b.w} ${b.n},${b.w} ${b.s}))')`;
  const [zones, streets] = await Promise.all([
    ask.city("dj47-wfun", { $select: "zone_class,the_geom", $where: edge }),
    ask.city("pr57-gg9e", { $select: "pre_dir,street_nam,l_f_add,l_t_add,r_f_add,r_t_add,class", $where: edge }),
  ]);
  const shapes = zones.filter((z) => z.zone_class && z.the_geom).map((z) => ({ zone: String(z.zone_class), shape: z.the_geom, box: turf.bbox(z.the_geom) }));
  const named = new Map<string, any[]>();
  for (const s of streets) { const key = `${s.pre_dir} ${s.street_nam}`.toUpperCase(); named.set(key, [...(named.get(key) ?? []), s]); }
  return new Map(lots.map((lot) => {
    const zoning = shapes.find((z) => lot.lon >= z.box[0] && lot.lon <= z.box[2] && lot.lat >= z.box[1] && lot.lat <= z.box[3] && turf.booleanPointInPolygon([lot.lon, lot.lat], z.shape))?.zone ?? null;
    const s = lot.address ? countyStreet(lot.address) : null;
    const part = s && (named.get(`${s.direction} ${s.name}`.toUpperCase()) ?? []).find((r) => servesHouse(r, Number(s.houseNumber)));
    return [lot.pin, { zoning, street: part ? STREET[String(part.class)] ?? null : null }] as const;
  }));
}

export interface SoldThenLowered { pin: string; address: string | null; year: number; office: Lowered["office"]; before: number; after: number; sold: string; price: number;
  /** What the buyer and seller told the State. null when that sale isn't in the State's file. */
  state: { advertised: boolean; related: boolean; bankOwned: boolean } | null }
/** Homes in the township that sold for a price near this one and were then lowered. Only an appeal built on a purchase price needs it. */
export async function soldThenLowered(at: Place, price: number, years: number[], ask: Asks): Promise<SoldThenLowered[]> {
  const [first, last] = [Math.min(...years), Math.max(...years)];
  const sales = (await ask.county(SALES, { $select: "pin,sale_date,sale_price,num_parcels_sale",
    $where: `township_code='${at.townshipCode}' AND class in(${quoted(HOMES)}) AND sale_date>='${first - 1}-01-01' AND sale_date<='${last}-12-31' AND sale_price>=${Math.round(price * 0.6)} AND sale_price<=${Math.round(price * 1.5)}`
      + " AND sale_filter_less_than_10k=false AND sale_filter_deed_type=false AND sale_filter_same_sale_within_365=false" })).filter((s) => (num(s.num_parcels_sale) || 1) <= 1 && String(s.pin) !== at.pin);
  const sold = group(sales), pins = Array.from(sold.keys());
  const [board, assessor] = await Promise.all([
    forPins(ask.county, BOARD, pins, "pin,tax_year,assessor_totalvalue,bor_totalvalue", `result='Decrease' AND tax_year>=${first} AND tax_year<=${last}`),
    forPins(ask.county, ASSESSOR, pins, "pin,year,mailed_tot,certified_tot", `change='change' AND year>=${first} AND year<=${last}`),
  ]);
  const cuts = [...board.map((r) => ({ pin: String(r.pin), year: Number(r.tax_year), office: "Board of Review" as const, before: num(r.assessor_totalvalue), after: num(r.bor_totalvalue) })),
    ...assessor.map((r) => ({ pin: String(r.pin), year: Number(r.year), office: "Assessor" as const, before: num(r.mailed_tot), after: num(r.certified_tot) }))].filter((c) => c.before && c.after && c.after < c.before);
  const found = cuts.flatMap((c) => (sold.get(c.pin) ?? []).filter((s) => { const y = Number(String(s.sale_date).slice(0, 4)); return y >= c.year - 1 && y <= c.year; })
    .map((s) => ({ ...c, sold: String(s.sale_date).slice(0, 10), price: num(s.sale_price) })));
  const ids = Array.from(new Set(found.map((f) => f.pin)));
  const [names, filings] = await Promise.all([
    forPins(ask.county, ADDRESSES, ids, "pin,year,prop_address_full", `year>=${last - 1}`),
    inTurn(chunks(ids, 150), (some) => ask.state("it54-y4c6", { $select: "line_1_primary_pin,line_4_instrument_date,line_7_property_advertised,line_10b_sale_between_related,line_10h_bank_reo,line_11_full_consideration", $where: `line_1_primary_pin in(${quoted(some.map(dashedPin))})` })),
  ]);
  const name = new Map(names.sort((a, b) => Number(a.year) - Number(b.year)).map((r) => [String(r.pin), text(r.prop_address_full)]));
  const filed = group(filings.flat().map((r) => ({ ...r, pin: digits(r.line_1_primary_pin) })));
  return found.map((f) => {
    const deed = (filed.get(f.pin) ?? []).find((r) => num(r.line_11_full_consideration) === f.price && Math.abs(Number(String(r.line_4_instrument_date).slice(0, 4)) - Number(f.sold.slice(0, 4))) <= 1);
    return { ...f, address: name.get(f.pin) ?? null, state: deed ? { advertised: deed.line_7_property_advertised === true, related: deed.line_10b_sale_between_related === true, bankOwned: deed.line_10h_bank_reo === true } : null };
  }).sort((a, b) => b.year - a.year || a.pin.localeCompare(b.pin));
}

/** County aerial photos of past years, each with the lot lines drawn for that year. Links only: the picture is fetched when a packet needs it. */
export async function pastPhotos(pin: string, ask: Asks): Promise<{ year: number; url: string; lot: [number, number][] }[]> {
  const [{ services }, { layers }] = await Promise.all([ask.map(PHOTOS, { f: "json" }), ask.map(PAST_LOTS, { f: "json" })]);
  const years = Array.from(new Set<number>((services ?? []).map((s: any) => Number(/CookOrtho(20\d\d)$/.exec(s.name)?.[1])).filter((y: number) => y >= new Date().getFullYear() - 8))).sort((a, b) => b - a);
  const layer = (year: number) => (layers ?? []).find((l: any) => new RegExp(`^Parcels? ${year}$`).test(l.name))?.id;
  if (!years.length) throw new Error("The County's list of photos has changed");
  const all = await inTurn(years.filter((y) => layer(y) != null), async (year) => {
    const { features } = await ask.map(`${PAST_LOTS}/${layer(year)}/query`, { where: `PIN10='${pin.slice(0, 10)}'`, outFields: "PIN10", returnGeometry: "true", outSR: "3435", f: "json" });
    const ring: [number, number][] | undefined = features?.[0]?.geometry?.rings?.[0];
    if (!ring || features.length > 1) return [];
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2, half = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 40;
    return [{ year, lot: ring, url: `${PHOTOS}/CookOrtho${year}/ImageServer/exportImage?${new URLSearchParams({ bbox: [x - half, y - half, x + half, y + half].map((n) => n.toFixed(1)).join(","), bboxSR: "3435", imageSR: "3435", size: "1200,1200", format: "png", f: "image" })}` }];
  }, 3);
  return all.flat();
}

/** Wrecking permits nearby. A building can stay on the tax roll after it is gone, and a home bought to tear down sold for its land. */
export async function demolitions(at: Place, since: number, ask: Asks): Promise<{ date: string; address: string; pins: string[] }[]> {
  const b = box(at, MILES);
  const rows = await ask.city("ydr8-5enu", { $select: "issue_date,street_number,street_direction,street_name,pin_list", $order: "issue_date DESC",
    $where: `permit_type like '%WRECK%' AND issue_date>='${since}-01-01' AND latitude between ${b.s} and ${b.n} AND longitude between ${b.w} and ${b.e}` });
  return rows.map((r) => ({ date: String(r.issue_date).slice(0, 10), address: [r.street_number, r.street_direction, r.street_name].filter(Boolean).join(" "), pins: Array.from(String(r.pin_list ?? "").matchAll(/\d[\d-]{9,}/g), (m) => digits(m[0])) }));
}

/** Who the County has on file for the owner's own property. For the owner's private copy only, so it is never kept in the shared cache. */
export const ownerOnFile = async (pin: string, since: number, get: Read) =>
  (await get(ADDRESSES, { $select: "year,owner_address_name,mail_address_name,mail_address_full,mail_address_city_name,mail_address_state,mail_address_zipcode_1", $where: `pin='${pin}' AND year>=${since}`, $order: "year DESC" }))
    .map((r) => ({ year: Number(r.year), owner: text(r.owner_address_name), mailTo: text(r.mail_address_name), mailAddress: [r.mail_address_full, r.mail_address_city_name, r.mail_address_state, r.mail_address_zipcode_1].filter(Boolean).join(", ") || null }));

/** The report sections an appeal uses, and no others. Bodies are the same as the report's own. */
export interface Sections { location: any; parcel: any; taxes: any; title: any; firstLookComps: any; layout: any; lotArea: any; permits: any; listing: any; zoningHistory: any; survey: any }
const TITLES: Record<keyof Sections, string> = {
  location: "Zoning & Allowed Uses", parcel: "Parcel, Building & Historic Status, with Assessed Value, Exemptions and Appeal History", taxes: "Property Taxes: The Bill and Tax Sale History", title: "Ownership & Title",
  firstLookComps: "Property Taxes: Appeal Comps", layout: "Lot and building layout", lotArea: "Lot size", permits: "Permits & Violations", listing: "Active Listing", zoningHistory: "Zoning History", survey: "Filed survey or site plan",
};
export type Ask = <T = any>(path: string, body?: unknown) => Promise<T | null>;
export interface AppealOptions {
  /** The saved report, when there is one. */
  record?: ReportRecord | null;
  /** The listing saved with the report. */
  listing?: unknown;
  /** What the owner paid, when the request will rest on it. */
  purchasePrice?: number | null;
  /** A class the owner says is right, when the County has the wrong kind of building. */
  rightClass?: string | null;
  /** The County's size and another record really disagree, so a filed survey matters. Reading one costs money. */
  sizeInDoubt?: boolean;
  /** Tax years asked for. */
  years?: number[];
}
export interface AppealRecords {
  address: string; pin: string; started: string;
  sections: Record<keyof Sections, Part<any>>;
  place: Place;
  subject: Part<Lot>; nearbyHomes: Part<Lot[]>; nearbyVacantLots: Part<Lot[]>;
  soldThenLowered: Part<SoldThenLowered[]>; photos: Part<Awaited<ReturnType<typeof pastPhotos>>>; demolitions: Part<Awaited<ReturnType<typeof demolitions>>>; ownerOnFile: Part<Awaited<ReturnType<typeof ownerOnFile>>>;
  /** The tax bill's mailing name and address beside the County's. For the owner's private copy only. */
  mailing: ReturnType<typeof compareMailing>;
  /** Parts of the property's own history whose source didn't answer. */
  missingHistory: string[];
  boardOfReview: BoardStatus; assessorOnline: OpenFilings | null;
}

const now = () => new Date().toISOString();
async function part<T>(source: string, work: () => Promise<T>): Promise<Part<T>> {
  try { return { status: "looked up", source, data: await work(), collected: now() }; }
  catch (err: any) { return { status: "not checked", source, why: err?.message ?? "no answer", collected: now() }; }
}
const skip = (source: string, why: string): Part<any> => ({ status: "not needed", source, why, collected: now() });

/** Bills and recorded deeds are read in the background. Asked again until they are in, then given up on and said so. */
export async function section(name: keyof Sections, path: string, wanted: RecordParams, method: "GET" | "POST", record: ReportRecord | null | undefined, ask: Ask, waits = [5, 10, 15, 30, 30], match = wanted, done: (body: any) => boolean = isFinished): Promise<Part<any>> {
  const source = TITLES[name], body = record?.find(path, match), saved = body !== undefined && done(body) ? record!.entries.find((e) => e.body === body) : undefined;
  if (saved) return { status: "from the report", source, data: saved.body, collected: saved.fetchedAt };
  const query = new URLSearchParams(Object.entries(wanted).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
  for (let i = 0; ; i++) {
    const body = await (method === "POST" ? ask(path, wanted) : ask(`${path}?${query}`)).catch(() => null);
    if (done(body)) return { status: "looked up", source, data: body, collected: now() };
    if (i >= waits.length || (!body && i >= 1)) return { status: "not checked", source, why: body ? "still being read" : "no answer", collected: now() };
    await new Promise((done) => setTimeout(done, waits[i] * 1000));
  }
}

/** Recorded documents are read in full before an appeal relies on them: a list still waiting for its details can be missing the sale itself. */
export const titleRead = (body: any) => isFinished(body) && !!body.scrapedAt && !body.detailsPending && !body.searchFailed;
/** The web address for recorded documents only reads saved ones for a visitor. Someone who has paid gets a real search, of the property only: liens under the owner's own name have no part in an appeal. */
const askTitle: Ask = async (_path, body: any) => (await import("./lienSearch")).getLienData(body.pin, { ownerSearch: false }) as any;

/** The report's parcel answer leaves a history empty when its source was down. Each is asked for once more, and named if it still isn't there. */
export async function fillHistories(parcel: any, pin: string, ask?: Record<string, (pin: string) => Promise<unknown>>): Promise<{ data: any; missing: string[] }> {
  const from: Record<string, (pin: string) => Promise<unknown>> = ask ?? await import("./pinResolver").then((m) => ({ appealHistory: m.fetchAppealHistory, assessorAppeals: m.fetchAssessorAppeals, exemptionHistory: m.fetchExemptionHistory }));
  const data = { ...parcel }, missing: string[] = [];
  await Promise.all(Object.entries(from).map(async ([name, get]) => { data[name] ??= await get(pin).catch(() => null); if (data[name] == null) missing.push(name); }));
  return { data, missing };
}

const year = () => new Date().getFullYear();
export async function getAppealRecords(address: string, options: AppealOptions, ask: Ask, asks: Asks = ASKS, waits?: number[], direct = { title: askTitle, histories: undefined as Parameters<typeof fillHistories>[2] }): Promise<AppealRecords> {
  const { record, purchasePrice, rightClass } = options, started = now(), since = year() - YEARS_BACK, years = options.years ?? [year() - 3, year() - 2, year() - 1];
  const get = (name: keyof Sections, path: string, wanted: RecordParams, method: "GET" | "POST" = "GET", match?: RecordParams) => section(name, path, wanted, method, record, ask, waits, match);
  const location = await get("location", "/api/geocoding/lookup", { address }, "POST");
  const at: any = "data" in location ? location.data : {};
  const parcel = await get("parcel", "/api/pins/resolve", { address, lat: at.lat == null ? undefined : Number(at.lat), lon: at.lon == null ? undefined : Number(at.lon) }, "POST", { address });
  const pin = "data" in parcel ? digits(parcel.data.pin) : "";
  // Everything below rests on the PIN. The wrong one would put another owner's values in a filing.
  if (pin.length !== 14 || ("data" in parcel && parcel.data.confidence && parcel.data.confidence !== "high")) throw new Error("The PIN for this address could not be confirmed");
  const place = await placeOf(pin, asks.county);
  const filled = await fillHistories((parcel as { data: any }).data, pin, direct.histories);
  const vacant = [...VACANT, GARAGE].includes(place.class);
  const key = (kind: string, more: unknown[] = []) => [kind, pin, ...more];
  const keep = <T,>(kind: string, more: unknown[], work: () => Promise<T>) => remember<T>("appeal-records-1", key(kind, more), DAYS, work);

  const [taxes, title, firstLookComps, layout, lotArea, permits] = await Promise.all([
    get("taxes", "/api/property-tax", { pin, address }, "POST", { pin }),
    section("title", "/api/lien-search", { pin }, "POST", record, direct.title, waits, { pin }, titleRead),
    get("firstLookComps", "/api/appeal-comps", { pin }),
    get("layout", "/api/lot-layout", { pin, address }),
    get("lotArea", "/api/lot-area", { pin }),
    get("permits", "/api/permits-violations-combined", { primaryAddress: address, associatedPins: [pin] }, "POST", { primaryAddress: address }),
  ]);
  const subject = await part(COUNTY, async () => (await keep("subject", [since], () => lotsFor([{ pin, class: place.class, neighborhood: place.neighborhood, miles: 0 }], since - 3, asks.county)))[0]);
  const own = "data" in subject ? subject.data : null;
  const oldest = `${Math.min(...years) - 2}-01-01`, bought = own?.sales.some((s) => s.date >= oldest && !s.under10k && !s.notASaleDeed) || !!purchasePrice;
  const two = (own?.buildings[0]?.cards.length ?? 0) > 1;
  const classes = Array.from(new Set(two ? HOMES : [place.class, ...(rightClass ? [classCode(rightClass)] : [])])).filter((c) => HOMES.includes(c)).sort();

  const withLand = async (found: Awaited<ReturnType<typeof around>>, sizes: boolean): Promise<Lot[]> => {
    const lots = await lotsFor(found.map(({ pin: p, class: c, neighborhood, miles }) => ({ pin: p, class: c, neighborhood, miles })), since, asks.county);
    const [facts, map] = await Promise.all([landFacts(place, lots.map((l, i) => ({ pin: l.pin, lat: found[i].lat, lon: found[i].lon, address: l.address })), asks), sizes ? mapSizes(lots.map((l) => l.pin), asks) : null]);
    return lots.map((l) => ({ ...l, ...facts.get(l.pin), ...(map ? { mapSqft: map.get(l.pin.slice(0, 10)) ?? null } : {}) }));
  };
  const [nearbyHomes, nearbyVacantLots, sold, photos, torn, owner, listing, zoningHistory, survey] = await Promise.all([
    classes.length ? part(COUNTY, () => keep("homes", [classes, since], async () => withLand(await around(place, classes, asks.county), false))) : skip(COUNTY, "No home on this lot"),
    vacant ? part(`${COUNTY} and the City's maps`, () => keep("vacant", [since], async () => withLand([{ pin, class: place.class, neighborhood: place.neighborhood, miles: 0, lat: place.lat, lon: place.lon }, ...await around(place, VACANT, asks.county)], true))) : skip(COUNTY, "Only for a vacant or garage-only lot"),
    purchasePrice ? part(`${COUNTY} and State sale filings`, () => keep("sold", [purchasePrice, years], () => soldThenLowered(place, purchasePrice, years, asks))) : skip(COUNTY, "Only when the request rests on a purchase price"),
    part("Cook County aerial photos and lot lines", () => keep("photos", [], () => pastPhotos(pin, asks))),
    part(CITY, () => keep("demolitions", [since], () => demolitions(place, since - 3, asks))),
    part(COUNTY, () => ownerOnFile(pin, since, asks.county)),
    options.listing ? { status: "from the report" as const, source: TITLES.listing, data: options.listing, collected: started }
      : bought ? part(TITLES.listing, async () => (await import("./listingLookup")).listingForAddress(address)) : skip(TITLES.listing, "Not bought within two years of a year asked for"),
    options.sizeInDoubt ? get("zoningHistory", "/api/zoning-history", { address, lat: at.lat, lon: at.lon }, "GET", { address }) : skip(TITLES.zoningHistory, "The lot and building sizes aren't in doubt"),
    options.sizeInDoubt ? get("survey", "/api/filed-plans", { address }) : skip(TITLES.survey, "The lot and building sizes aren't in doubt"),
  ]);
  return {
    address, pin, started, place, missingHistory: filled.missing, subject, nearbyHomes, nearbyVacantLots, soldThenLowered: sold, photos, demolitions: torn, ownerOnFile: owner,
    mailing: compareMailing((taxes as any).data?.taxMailing, "data" in owner ? owner.data[0] : null),
    sections: { location, parcel: { ...parcel, data: filled.data } as Part<any>, taxes, title, firstLookComps, layout, lotArea, permits, listing, zoningHistory, survey },
    boardOfReview: boardStatus(place.township, boardDates()), assessorOnline: openFilings(),
  };
}
