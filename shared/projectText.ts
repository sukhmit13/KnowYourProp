/** Reads homes, stories and building type from the wording of permits and zoning filings. Only what the words say. */
const WORDS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16, SEVENTEEN: 17, EIGHTEEN: 18, NINETEEN: 19, TWENTY: 20 };
const COUNT = `(\\d{1,2},\\d{3}|\\d{1,4}|${Object.keys(WORDS).join("|")})`;
const number = (text: string) => WORDS[text] ?? Number(text.replace(/,/g, ""));
const upper = (text: string | null | undefined) => String(text ?? "").toUpperCase()
  .replace(/\bD\.?\s?U\.?(?:'?S)?(?![A-Z])/g, "DU")
  // The accessibility rule known as Section 504 is not 504 homes.
  .replace(/\bSECTION 504\b/g, "ACCESSIBLE").replace(/[–—]/g, "-").replace(/\s+/g, " ");

const HOMES = new RegExp(`(?<![\\d.,#-])\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?\\)?[\\s-]*(?:(?:NEW|TOTAL|STANDARD|RESIDENTIAL|DWELLING|APARTMENT|EFFICIENCY|CONDO(?:MINIUM)?|RENTAL|\\d[- ]STORY)[\\s-]*){0,2}(?:DU|UNITS?|FLATS?|APARTMENTS?|TOWN ?HOMES?|TOWNHOUSES|CONDOMINIUMS|DWELLINGS|SINGLE[- ]FAMILY (?:HOMES|RESIDENCES))\\b(?!\\s*(?:BY|RETAIL|COMMERCIAL|HVAC|ROOFTOP))`, "g");

/** "A total of 11 units", said once. A revision that says this has the last word on its building. */
export function statedTotal(text: string | null | undefined): number | null {
  const said = Array.from(upper(text).matchAll(/\bTOTAL(?:ING)?(?: OF)? /g), (m) => { HOMES.lastIndex = 0; const h = HOMES.exec(upper(text).slice(m.index! + m[0].length)); return h?.index === 0 ? number(h[1]) : null; }).filter((n): n is number => !!n && n <= 9_999);
  HOMES.lastIndex = 0;
  return new Set(said).size === 1 ? said[0] : null;
}
/** The number of homes stated. When the text states several counts, the largest, marked as uncertain. */
export function homesIn(text: string | null | undefined): { units: number | null; ambiguous: boolean } {
  const found = Array.from(upper(text).matchAll(HOMES), (m) => ({ n: number(m[1]), words: m[0] })).filter(({ n }) => n >= 1 && n <= 9_999);
  const total = found.filter((f) => /TOTAL/.test(f.words));
  const summed = statedTotal(text);
  if (summed) return { units: summed, ambiguous: false };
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

const HOME_NOUN = "(?:DU|UNITS?|APARTMENTS?|DWELLINGS?|FLATS?|HOMES?|RESIDENCES?)\\b";
const ADDED = [
  new RegExp(`(?<![\\d.,#-])\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?\\s+(?:NEW ADDITIONAL|NEW|ADDITIONAL) (?:[A-Z-]+ ){0,3}?${HOME_NOUN}`),
  new RegExp(`\\bADDITIONAL ${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?[\\s-]+(?:[A-Z-]+ ){0,3}?${HOME_NOUN}`),
  new RegExp(`\\b(?:ADD|ADDING|ADDITION OF|ESTABLISH|ESTABLISHING)\\b (?:(?!TOTAL)[A-Z]+ ){0,4}?${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?[\\s-]+(?:[A-Z-]+ ){0,3}?${HOME_NOUN}`),
  new RegExp(`\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?[\\s-]+(?:[A-Z-]+ ){0,2}?${HOME_NOUN} ADDITION\\b`),
  // Space that was not a home turned into homes.
  new RegExp(`\\bCON?VER\\w+\\b[^.;]{0,90}?\\b(?:COMMERCIAL|OFFICE|RETAIL|STOREFRONT|BASEMENT|CHURCH|WAREHOUSE|SPACE)\\b[^.;\\d]{0,90}?\\b(?:IN)?TO\\b(?:(?!TOTAL)[^.;\\d]){0,70}?\\b${COUNT}(?:\\s*\\(\\s*\\d+\\s*\\))?[\\s-]+(?:[A-Z\\d-]+ ){0,3}?${HOME_NOUN}`),
];
const ONE_MORE = /\b(?:2ND|3RD|\d*[4-9]TH|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|AN ADDITIONAL|ADDITIONAL|SPACE INTO A(?: RESIDENTIAL)?) (?:RESIDENTIAL |DWELLING )?(?:DWELLING|DU|UNIT|APARTMENT)\b/;
const STANDS = /\bEXISTI|\bREMAINS?\b|\bCONTINUES?\b|\bUNCHANGED\b|\bLEGALI[SZ]|\bCON?VER[ST]|\bREUSE\b|\bMAINTAINS?\b|\bNO CHANGES?\b|\bCURRENT(?:LY)?\b|\bSTILL BE\b|\bRENOVAT|\bREHAB|\bINCREASE THE DENSITY\b/;
const BUILDS = /\bNEW(?:LY)?\b(?! (?:RESIDENTIAL )?(?:ZONING |PARKING |LOT\b|ROOF|DECK|GARAGE|WINDOW|2-CAR|PORCH))[^.;]{0,90}\b(?:BUILDING|BUI?LDG|RESIDENCES?|HOMES?|HOUSES?|STRUCTURE)\b|\bCONSTRUCT(?:ING|ED|ION OF)?\b(?! A (?:PARTIAL |REAR |ROOF|\w+ FLOOR))|\bERECT(?:ION)?\b|\bIMPROVE THE (?:RESULTING )?LOT\b|\bBUILD\b|\b(?:RE)?DEVELOP(?:ED)?\b|\bPROPOSED \d+-(?:STORY|DU|UNIT)/;
/**
 * The homes a zoning filing would add. A filing also describes what already stands: "maintain the existing ten-unit building" adds none.
 * `standing` is what stands or would stand there when the filing does not say how many are new.
 */
export function plannedHomes(text: string | null | undefined): { units: number | null; ambiguous: boolean; standing: number | null } {
  const all = homesIn(text);
  const words = upper(text).replace(/\b(?:DEMOLISH|RAZE|WRECK|REMOVE)\b[^.;]*?\b(?:BUILDINGS?|STRUCTURES?|IMPROVEMENTS?|RESIDENCE|HOUSE)\b/g, " ").replace(/\bEXISTING (?:VACANT|IMPROVEMENTS?)\b/g, " ");
  if (all.units == null || !STANDS.test(words)) return { ...all, standing: null };
  const change = homesBeforeAfter(words) ?? (() => { const m = words.match(new RegExp(`\\bFROM (?:AN? )?${COUNT} (?:DU |UNITS? )?TO (?:AN? )?${COUNT}[\\s-]+(?:DWELLING |RESIDENTIAL )?${HOME_NOUN}`)); return m ? { before: number(m[1]), after: number(m[2]) } : null; })();
  const back = words.match(new RegExp(`\\bTO ${COUNT} UNITS? FROM ${COUNT} UNITS?\\b`));
  if (back && number(back[1]) > number(back[2])) return { units: number(back[1]) - number(back[2]), ambiguous: false, standing: null };
  // A planned development that lowers or raises its limit has not built those homes yet.
  if (change && /\bMAXIMUM (?:NUMBER|UNITS|DWELLING|RESIDENTIAL)/.test(words)) return { units: change.after, ambiguous: false, standing: null };
  if (change) return change.after > change.before ? { units: change.after - change.before, ambiguous: false, standing: null } : { units: null, ambiguous: false, standing: change.after };
  if (/\bLEGALI[SZ]/.test(words) && !BUILDS.test(words)) return { units: null, ambiguous: false, standing: all.units };
  for (const added of ADDED) { const m = words.match(added); if (m) return { units: number(m[1]), ambiguous: false, standing: null }; }
  if (BUILDS.test(words)) {
    const fresh = words.split(/[;,]\s|(?<!\b(?:FT|SQ|APPROX|N|S|E|W|AVE|ST))\.\s|\bWHILE\b|\bAND (?=CONSTRUCT|BUILD|ERECT|DEVELOP)/).filter((c) => BUILDS.test(c) || !STANDS.test(c)).join(". "), homes = homesIn(fresh);
    return homes.units != null ? { ...homes, standing: null } : { units: null, ambiguous: false, standing: all.units };
  }
  if (ONE_MORE.test(words)) return { units: 1, ambiguous: false, standing: null };
  // A whole building put to a new use: the filing gives the homes it would hold, and none are said to be there now.
  if (/\bREUSE\b|\bADAPTIVE\b|\bADDITION ABOVE\b|\bCON?VER/.test(words) && !/\bCONTINUE TO CONTAIN\b|\bIMPROVED WITH\b/.test(words) && !/\bEXISTING (?:(?!BUILDING|FOR\b|TO\b|INTO\b|OFFICE|COMMERCIAL|CHURCH)[\w'()-]+ ){0,7}(?:RESIDENTIAL|DU|DWELLING|UNIT|FLAT)/.test(words)) return { units: all.units, ambiguous: true, standing: null };
  return { units: null, ambiguous: false, standing: all.units };
}
