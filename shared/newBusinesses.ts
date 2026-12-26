/** Businesses licensed at an address for the first time, and what the City's license history says was there before. */
export type OpeningKind = "newLocation" | "replaced" | "unclear";
export const OPENING_LABEL: Record<OpeningKind, string> = { newLocation: "New location", replaced: "Replaced another business", unclear: "Shared address" };
/** A space counts as recently occupied when another business was licensed there within this long before. */
export const RECENT_YEARS = 2;

export interface NewBusiness {
  name: string; address: string; lat: number; lon: number; distanceMi: number;
  category: string; does: string[]; licenses: string[];
  licensed: string; kind: OpeningKind;
  /** Ended is null when that license has not run out yet. The business that held the last license there, when kind is "replaced". */
  before: { name: string; ended: string | null } | null;
  /** Other businesses still licensed at the same address when this one arrived. */
  sharedWith: number;
  movedHere: boolean; mainStreet: string | null;
}
export interface YearOfBusinesses { year: number; newLocation: number; replaced: number; unclear: number; ended: number | null; licensed: number | null;
  /** Every newly licensed business of the year, by type. */
  types: Record<string, number> }
export interface AreaOfBusinesses { name: string; years: YearOfBusinesses[] }
export interface NewBusinesses {
  radiusMi: number; checkedAt: string; from: string; to: string;
  businesses: NewBusiness[];
  /** Businesses that were already here and took out another license in the same 12 months. */
  existing: { name: string; address: string; distanceMi: number; licenses: string[]; licensed: string }[];
  years: { half: YearOfBusinesses[]; mile: YearOfBusinesses[] };
  /** The part of each main street inside the radius, busiest first. */
  streets: { half: AreaOfBusinesses[]; mile: AreaOfBusinesses[] };
  /** The City's community area the property is in, the neighborhoods that make it up (the property's own first), and the others the radius reaches. Null when the list is not there. */
  neighborhoods: { checkedAt: string; community: AreaOfBusinesses; parts: (AreaOfBusinesses & { here: boolean })[]; nearby: (AreaOfBusinesses & { half: boolean })[] } | null;
}

/** 2019 against the last year whose endings are settled. */
export function beforeAndAfter(years: YearOfBusinesses[]) {
  const settled = years.filter((y) => y.licensed !== null), before = years.find((y) => y.year === 2019), after = settled[settled.length - 1];
  if (!before?.licensed || !after || after.year === 2019) return null;
  return { before: before.licensed, after: after.licensed!, year: after.year, changePct: Math.round((after.licensed! - before.licensed) / before.licensed * 100) };
}

/** What has been arriving over these years, most first. */
export function typesArriving(years: YearOfBusinesses[]): [string, number][] {
  const total: Record<string, number> = {};
  for (const y of years) for (const [type, count] of Object.entries(y.types)) total[type] = (total[type] ?? 0) + count;
  return Object.entries(total).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function openingCounts(businesses: Pick<NewBusiness, "kind">[]) {
  const of = (kind: OpeningKind) => businesses.filter((b) => b.kind === kind).length;
  return { total: businesses.length, newLocation: of("newLocation"), replaced: of("replaced"), unclear: of("unclear") };
}

const TYPES: [string, RegExp][] = [
  ["Daycare & kids", /care for,? children|after school|children under 18|children's birthday|children's services/i],
  ["Hotels", /hotel|bed and breakfast/i],
  ["Bars & nightlife", /^tavern|late hour|music and dance/i],
  ["Restaurants & cafes", /dining|prepared onsite|preparation of food|coffee|expedited restaurant|on-premises consumption/i],
  ["Grocery & food shops", /(?<!non-)perishable food|fruits|vegetables|deli, butcher|offsite consumption|package goods|retail food/i],
  ["Salons & personal care", /hair|nail|skin ?care|waxing|massage|tattoo|piercing|tanning|microblading|cupping|personal services/i],
  ["Fitness & health", /fitness|health club|yoga|combat|gymnastics|dance for|instruction in dance|home health|diagnostic|medical|long term care|assisted living/i],
  ["Pets", /animal|veterinary|pet shop/i],
  ["Auto", /motor vehicle|motorized|automobile|tires|car wash|oil change|filling station|spray booth|auto detailing|vehicle parts|transmission|car batteries|window tinting/i],
  ["Arts & entertainment", /sale of art|instruction in|theatrical|amusement|entertainment|event space/i],
  ["Making & wholesale", /manufactur|wholesale|storage|warehouse/i],
  ["Laundry & repair", /laundr|dry clean|alterations|repair/i],
  ["Shops", /retail sale|sale of|sales of|secondhand|reselling|pawn|rental of|tobacco|selling/i],
  ["Offices & services", /./],
];
/** One plain type per business. The first match wins, so a restaurant with a bar is a restaurant only when no tavern license leads. */
export function businessType(activities: string[], licenses: string[]): string {
  const said = [...licenses.filter((l) => /^(tavern|late hour|filling station)/i.test(l)), ...activities];
  const texts = said.length ? said : licenses;
  return TYPES.find(([, test]) => texts.some((t) => test.test(t)))?.[0] ?? "Offices & services";
}
