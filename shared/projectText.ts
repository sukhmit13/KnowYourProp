/** Reads homes, stories and building type from the wording of permits and zoning filings. Only what the words say. */
const WORDS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12 };
const COUNT = `(\\d{1,2},\\d{3}|\\d{1,4}|${Object.keys(WORDS).join("|")})`;
const number = (text: string) => WORDS[text] ?? Number(text.replace(/,/g, ""));
const upper = (text: string | null | undefined) => String(text ?? "").toUpperCase()
  .replace(/\bD\.?\s?U\.?(?:'?S)?(?![A-Z])/g, "DU").replace(/[–—]/g, "-").replace(/\s+/g, " ");

const HOMES = new RegExp(`(?<![\\d.,#-])\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?\\)?[\\s-]*(?:(?:NEW|TOTAL|STANDARD|RESIDENTIAL|DWELLING|APARTMENT|EFFICIENCY|CONDO(?:MINIUM)?|RENTAL|\\d[- ]STORY)[\\s-]*){0,2}(?:DU|UNITS?|FLATS?|APARTMENTS?|TOWN ?HOMES?|TOWNHOUSES|CONDOMINIUMS|DWELLINGS|SINGLE[- ]FAMILY (?:HOMES|RESIDENCES))\\b(?!\\s*(?:BY|RETAIL|COMMERCIAL|HVAC|ROOFTOP))`, "g");

/** The number of homes stated. When the text states several counts, the largest, marked as uncertain. */
export function homesIn(text: string | null | undefined): { units: number | null; ambiguous: boolean } {
  const found = Array.from(upper(text).matchAll(HOMES), (m) => ({ n: number(m[1]), words: m[0] })).filter(({ n }) => n >= 1 && n <= 9_999);
  const total = found.filter((f) => /TOTAL/.test(f.words));
  if (total.length) return { units: Math.max(...total.map((f) => f.n)), ambiguous: new Set(total.map((f) => f.n)).size > 1 };
  // "339 dwelling units and 154 efficiency units" are two parts of one building.
  const efficiency = found.filter((f) => /EFFICIENCY/.test(f.words)).map((f) => f.n), rest = found.filter((f) => !/EFFICIENCY/.test(f.words)).map((f) => f.n);
  if (efficiency.length && rest.length) return { units: Math.max(...efficiency) + Math.max(...rest), ambiguous: new Set(rest).size > 1 };
  const counts = new Set(found.map((f) => f.n));
  return { units: counts.size ? Math.max(...Array.from(counts)) : null, ambiguous: counts.size > 1 };
}

export function storiesIn(text: string | null | undefined): number | null {
  const found = upper(text).match(new RegExp(`\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?\\)?[\\s-]*STOR(?:Y|IES)\\b`));
  const n = found ? number(found[1]) : NaN;
  return n >= 1 && n <= 150 ? n : null;
}

const SINGLE = /\bSINGLE[- ]FAMILY\b|\bS\.?F\.?R\b/;
const HOME = /\bSINGLE[- ]FAMILY\b|\bS\.?F\.?R\b|\bRESIDEN(?:CE|CES|TIAL)\b|\bDWELLINGS?\b|\bDU\b|\bAPARTMENTS?\b|\bTOWN ?HO(?:ME|USE)S?\b|\bCONDO(?:MINIUM)?S?\b|\bCOACH HOUSE\b|\bADU\b|\b(?:TWO|THREE|FOUR|SIX|[2-9])[- ]FLAT\b|\bMULTI[- ]?(?:FAMILY|UNIT)\b|\bHOUSING\b|\bR-[25]\b/;
const TRADE = /\b(?:RETAIL|COMMERCIAL|MIXED[- ]USE|OFFICES?|RESTAURANTS?|STORES?|STOREFRONT|MART|HOTELS?|MOTEL|WAREHOUSE|INDUSTRIAL|MANUFACTURING|FACTORY|STADIUM|SCHOOL|CHURCH|RELIGIOUS|DAY ?CARE|CHILD ?CARE|HOSPITAL|CLINIC|MEDICAL|GYM|FITNESS|ATHLETIC|SALON|BARBER|SPA|NAILS?|MASSAGE|TATTOO|TAVERN|BAR|CANNABIS|DISPENSARY|GAS STATION|CAR WASH|DRIVE[- ]THROUGH|BANQUET|VENUE|PARKING (?:LOT|GARAGE FACILITY)|SHOP|BUSINESS)\b/;

export type BuildingKind = "residential" | "mixed" | "commercial";
/** Null when the words do not say. */
export function kindIn(text: string | null | undefined): BuildingKind | null {
  const words = upper(text)
    .replace(/\b(?:NO|WITHOUT(?: ANY)?|NOR ANY)\s+(?:COMMERCIAL|RETAIL|OFFICE|BUSINESS)[^.;,]*/g, " ")
    // What a building is being changed from is not what it will be.
    .replace(/\bCONVER(?:T|SION OF)\b[^.;]{0,120}?\b(?:INTO|TO)\b/g, " ");
  const home = HOME.test(words) || homesIn(words).units !== null, trade = TRADE.test(words);
  return home && trade ? "mixed" : home ? "residential" : trade ? "commercial" : null;
}
export const isSingleHome = (text: string | null | undefined) => {
  const words = upper(text), { units } = homesIn(words);
  return SINGLE.test(words) || units === 1 || (units === null && /\bRESIDENCE\b|\bR-5\b/.test(words) && !/\bMULTI|\bAPARTMENTS?\b|\bTOWN ?HO|\bCONDO|\bR-2\b/.test(words));
};

const TO_COUNT = `(?:\\(?${COUNT}\\)?(?:\\s*\\(\\s*\\d+\\s*\\))?[\\s-]*(?:EXISTING|NEW|PROPOSED|LEGAL|RESIDENTIAL|DWELLING|APARTMENT|FAMILY|STORY|\\s)*[\\s-]*(?:DU|UNITS?|FLATS?|APARTMENTS?|DWELLINGS?|DWELLING UNITS?|FAMILY|RESIDENCES?|HOMES?)\\b|(SINGLE[- ]FAMILY|\\bS\\.?F\\.?R\\b))`;
const CHANGE = new RegExp(`(?:CONVER\\w*|DECONVER\\w*|CHANGE|FROM|REDUCE|INCREASE)[^.;]{0,60}?${TO_COUNT}[^.;]{0,60}?\\b(?:IN)?TO\\b[^.;\\d]{0,30}?${TO_COUNT}`);
/** Homes in the building before and after, where the permit says both: "convert 2 D.U. to 3 D.U.". */
export function homesBeforeAfter(text: string | null | undefined): { before: number; after: number } | null {
  const m = upper(text).match(CHANGE);
  if (!m) return null;
  const before = m[2] ? 1 : number(m[1]), after = m[4] ? 1 : number(m[3]);
  return before >= 1 && after >= 1 && before !== after && before <= 999 && after <= 999 ? { before, after } : null;
}
