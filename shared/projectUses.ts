import { BUSINESS_USES } from "./businessUses";

/**
 * The intake form offers everyday names. The zoning tables and incentive rules use the City's use
 * names. This says which is which, by hand, because guessing by shared words turned "Law Office"
 * into "Post Office". `use` is the City use; an entry with only a `category` has no single match.
 */
const INTAKE_USES: Record<string, { use: string } | { category: string } | null> = {
  "Not Applicable / Unknown": null,
  "Restaurant / Bar": { use: "Restaurant (With Liquor)" },
  "Bar / Tavern": { use: "Tavern / Bar" },
  "Fast Food / Quick Service": { use: "Restaurant (No Liquor)" },
  "Bakery": { use: "Bakery (Retail)" },
  "Grocery Store": { use: "Grocery Store / Supermarket" },
  "Liquor Store": { use: "Liquor Store (Package Goods)" },
  "Daycare / Child Care Center": { use: "Day Care Center" },
  // The zoning code's day care definition (17-17-0103-C) names nursery schools.
  "Preschool / Pre-K": { use: "Day Care Center" },
  "After-School Program": { category: "Public and Civic" },
  "Private School / Tutoring Center": { use: "School (Private K-12)" },
  "Urgent Care Clinic": { use: "Urgent Care / Walk-In Clinic" },
  "Mental Health / Counseling": { use: "Medical / Dental Office" },
  "Physical Therapy / Rehab": { use: "Medical / Dental Office" },
  "Veterinary Clinic": { use: "Animal Hospital / Veterinary" },
  "Gym / Fitness Center": { use: "Health Club / Gym" },
  "Yoga / Pilates Studio": { use: "Health Club / Gym" },
  "Martial Arts Studio": { use: "Health Club / Gym" },
  "Nail Salon / Spa": { use: "Nail Salon" },
  "Tattoo / Piercing Studio": { use: "Body Art Services (Tattoo, Piercing)" },
  "Retail Store (general)": { use: "Retail Store (General)" },
  "Clothing / Apparel": { use: "Clothing / Apparel Store" },
  "Footwear": { use: "Clothing / Apparel Store" },
  "Bookstore / Gift Shop": { use: "Retail Store (General)" },
  "Hardware / Home Goods": { use: "Hardware Store" },
  "Auto Parts / Accessories": { use: "Retail Store (General)" },
  "Cannabis Cultivation / Processing": { use: "Cannabis Cultivation Center" },
  "Bed & Breakfast": { use: "Bed and Breakfast" },
  "Extended Stay / Hostel": { use: "Hotel / Motel" },
  "Office / Professional Services": { use: "Office (Professional / Business)" },
  "Co-Working Space": { use: "Coworking Space" },
  "Financial Services / Bank": { use: "Bank / Credit Union" },
  "Insurance Office": { use: "Office (Professional / Business)" },
  "Law Office": { use: "Office (Professional / Business)" },
  "Accounting / Consulting": { use: "Office (Professional / Business)" },
  "Tech / Startup Office": { use: "Office (Professional / Business)" },
  "Creative Agency / Design Studio": { use: "Office (Professional / Business)" },
  "Recording Studio": { use: "Communications Services (Broadcasting Studio)" },
  "Art Gallery / Studio": { use: "Artist Work or Sales Space" },
  "Photography / Film Studio": { category: "Commercial - Media" },
  "Theater / Performance Space": { use: "Performing Arts Venue / Live Theater" },
  "Event Space / Banquet Hall": { category: "Commercial - Entertainment" },
  "Nightclub / Entertainment Venue": { category: "Commercial - Entertainment" },
  "Escape Room / Entertainment": { category: "Commercial - Recreation" },
  "Bowling / Arcade": { use: "Bowling Alley" },
  "Light Industrial / Manufacturing": { use: "Manufacturing (Light)" },
  "Self-Storage": { use: "Self-Storage Facility" },
  "Auto Repair / Body Shop": { use: "Auto Repair (Major) / Body Shop" },
  "Auto Sales / Rental": { use: "Vehicle Sales / Rental (Indoor)" },
  "Parking / Garage": { use: "Parking Garage (Non-Accessory)" },
  "Multifamily / Apartment Building": { use: "Multi-Unit Residential" },
  "Mixed-Use (residential + commercial)": { category: "Mixed-Use" },
  "Single-Family Residential": { use: "Detached House" },
  "Senior / Assisted Living": { use: "Assisted Living (Elderly Custodial Care)" },
  "Social Services / Non-Profit": { category: "Public and Civic" },
  "Church / Religious Organization": { use: "Religious Assembly (Church, Temple, Mosque)" },
  "Community Center": { use: "Community Center / Recreation Building" },
  "Government / Municipal": { category: "Public and Civic" },
  "Laundromat / Dry Cleaner": { use: "Laundromat / Dry Cleaner (Drop-off)" },
  "Printing / Copy Shop": { use: "Business Support Services (Copy, Print, Mail)" },
  "Shipping / Logistics": { use: "Warehouse / Distribution" },
  "Something Else": null,
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const CITY_USES = new Map(BUSINESS_USES.map((u) => [norm(u.name), u]));
const INTAKE = new Map(Object.entries(INTAKE_USES).map(([name, match]) => [norm(name), match]));

/** Everyday words people type that the intake does not offer as a choice. They only help a search; nothing is saved under them. */
const SEARCH_WORDS: Record<string, string[]> = {
  "Detached House": ["House"],
  "Two-Flat": ["Duplex", "2-Flat"],
  "Townhouse": ["Townhome", "Row House"],
  "Multi-Unit Residential": ["Condo Building", "Three-Flat", "Apartments"],
  "Accessory Dwelling Unit (ADU)": ["Coach House", "Basement Apartment", "Granny Flat"],
  "Day Care Center": ["Daycare"],
  "Medical / Dental Office": ["Doctor's Office", "Dentist"],
  "Hair Salon / Barbershop": ["Barber"],
  "Pharmacy / Drug Store": ["Drugstore"],
};
const EVERYDAY = new Map<string, string[]>();
for (const [name, match] of Object.entries(INTAKE_USES)) if (match && "use" in match) EVERYDAY.set(match.use, [...(EVERYDAY.get(match.use) ?? []), name]);
for (const [use, names] of Object.entries(SEARCH_WORDS)) EVERYDAY.set(use, [...(EVERYDAY.get(use) ?? []), ...names]);

/** The name to show first for a use: the everyday one for homes, where the City's own name is one nobody searches for. */
const SHOWN_AS: Record<string, string> = { "Detached House": "Single-Family Home", "Multi-Unit Residential": "Apartment or Condo Building", "Accessory Dwelling Unit (ADU)": "Coach House or Extra Unit (ADU)" };
export const shownUse = (use: string): string => SHOWN_AS[use] ?? use;

/**
 * Uses that match what was typed, by the City's name or an everyday one, best first. `as` is the everyday name that
 * matched, so the picker can say why a use is listed. Every word typed must be in one name: matching any single word
 * listed "Family" uses for "single family".
 */
export function searchUses<T extends { name: string }>(uses: T[], typed: string): { use: T; as: string | null }[] {
  const wanted = norm(typed);
  if (!wanted) return uses.map((use) => ({ use, as: null }));
  const words = wanted.split(" "), score = (name: string) => {
    const n = norm(name), parts = n.split(" ");
    if (n === wanted) return 4;
    if (n.startsWith(wanted)) return 3;
    return !words.every((w) => parts.some((part) => part.startsWith(w))) ? 0 : n.includes(wanted) ? 2 : 1;
  };
  return uses.map((use, at) => {
    const own = Math.max(score(use.name), score(shownUse(use.name)));
    const [as, best] = (EVERYDAY.get(use.name) ?? []).reduce<[string | null, number]>((top, name) => score(name) > top[1] ? [name, score(name)] : top, [null, 0]);
    return { use, as: best > own ? as : null, score: Math.max(own, best), at };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.at - b.at).map(({ use, as }) => ({ use, as }));
}

/** The concept a picked everyday name stands for, when the City's name is broader than it: "Law Office" under offices. */
export const conceptFor = (as: string | null): string | null => as && BROADER.has(norm(as)) ? as : null;

/** The City's name for a use. A name with no sure match comes back unchanged, never guessed. */
export function officialUse(name: string | null | undefined): string | null {
  const key = norm(name ?? "");
  if (!key) return null;
  const city = CITY_USES.get(key);
  if (city) return city.name;
  const match = INTAKE.get(key);
  if (match === null) return null;
  return match && "use" in match ? match.use : name!;
}

export function useCategory(name: string | null | undefined): string | null {
  const use = officialUse(name);
  if (!use) return null;
  const match = INTAKE.get(norm(use));
  return CITY_USES.get(norm(use))?.category ?? (match && "category" in match ? match.category : null);
}

/**
 * What to save from the intake. When the City's name is broader than the one picked, the picked
 * name is kept as the concept, so "Yoga / Pilates Studio" still shapes the competitor search.
 */
export function savedUse(name: string | null | undefined, concept: string | null | undefined): { projectType: string | null; freeformDescription: string | null } {
  const use = officialUse(name);
  const broader = !!use && !!name && use !== name && BROADER.has(norm(name));
  return { projectType: use, freeformDescription: concept?.trim() || (broader ? name! : null) };
}
const BROADER = new Set([
  "Preschool / Pre-K", "Mental Health / Counseling", "Physical Therapy / Rehab", "Yoga / Pilates Studio", "Martial Arts Studio", "Footwear",
  "Bookstore / Gift Shop", "Auto Parts / Accessories", "Extended Stay / Hostel", "Insurance Office", "Law Office", "Accounting / Consulting",
  "Tech / Startup Office", "Creative Agency / Design Studio", "Recording Studio", "Shipping / Logistics", "Fast Food / Quick Service",
].map(norm));

/**
 * Which project uses open which nearby-business panel. Pages must ask here, never compare names
 * themselves: they had their own spellings ("Hotel", "Grocery Store") that the use list does not
 * contain, so those panels could never open.
 */
export const USE_PANELS = {
  childcare: ["Day Care Center", "School (Private K-12)"],
  grocery: ["Grocery Store / Supermarket"],
  gasStation: ["Gas Station"],
  evStation: ["EV Charging Station"],
  autoRepair: ["Auto Repair (Minor)", "Auto Repair (Major) / Body Shop"],
  hotel: ["Hotel / Motel"],
  restaurant: ["Restaurant (No Liquor)", "Restaurant (With Liquor)"],
  coffee: ["Coffee Shop / Cafe"],
  bar: ["Tavern / Bar"],
  liquor: ["Liquor Store (Package Goods)"],
  spa: ["Spa / Massage"],
  petStore: ["Animal Grooming / Pet Store"],
  vet: ["Animal Hospital / Veterinary"],
  nightclub: ["Nightclub / Entertainment Venue"],
  eventVenue: ["Event Space / Banquet Hall"],
  brewery: ["Brewery / Distillery / Winery (Production)", "Brewpub / Winery (Tasting Room)"],
  cannabis: ["Cannabis Dispensary"],
  senior: ["Assisted Living (Elderly Custodial Care)", "Nursing Home / Skilled Nursing Care", "Elderly Housing"],
} as const;
export type UsePanel = keyof typeof USE_PANELS;

export function hasUsePanel(name: string | null | undefined, ...panels: UsePanel[]): boolean {
  const use = officialUse(name);
  return !!use && panels.some((panel) => (USE_PANELS[panel] as readonly string[]).includes(use));
}

/** Homes people live in. Senior housing is left out: it is run as a business and has its own panel. */
const HOME_USES = new Set([
  "Detached House", "Two-Flat", "Townhouse", "Multi-Unit Residential", "Single-Room Occupancy (SRO)", "Artist Live/Work Space",
  "Accessory Dwelling Unit (ADU)", "Additional Dwelling Unit",
]);

export type UseScan = "none" | "run" | "home" | "not_allowed";

/**
 * Whether to look up competitors for a use. The page and the Insight Report both ask here, because
 * each search costs money. Special uses and conditions can still be approved, so they run. A null
 * ruling means zoning is unknown, never "not allowed".
 */
export function useScanDecision(name: string | null | undefined, ruling: { permission: string } | null | undefined): UseScan {
  if (!name) return "none";
  if (ruling?.permission === "not_allowed") return "not_allowed";
  return HOME_USES.has(officialUse(name) ?? "") ? "home" : "run";
}
