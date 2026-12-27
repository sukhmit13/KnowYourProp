/**
 * What the County record says about the building someone wants to add to, and what foundation work has cost.
 *
 * Shown only when the reader may add a floor or a roof deck. No record says whether a building can carry another floor, so this
 * never does either. Basement type is stated as a fact and not used to rank the risk: of about 4,200 City permits for an added
 * floor on homes since 2010, about 1 in 100 mention underpinning, and it is no likelier under a crawl space than a full basement.
 * Costs are left as totals. Divided by the length of the building outline or its floor area they spread further apart (33 permits,
 * no link between cost and length), because the work is often on part of a foundation.
 */
export interface FoundationCosts { permits: number; typical: number; low: number; high: number; years: number; through: string }
export interface Structure { propertyClass?: string | null; basement?: string | null; exteriorWall?: string | null; yearBuilt?: number | string | null }

export const PERMITS_PAGE = "https://data.cityofchicago.org/Buildings/Building-Permits/ydr8-5enu";

const UP = /\bdormers?\b|\bpop(?:ping)? the top\b|\badd(?:ing)?\b[^.,;]{0,25}\b(?:floor|story|storey|level)\b(?! (?:rear|back|side|addition (?:in|at|on|off|to) the (?:rear|back|side)))|\banother (?:floor|story|storey|level)\b|\b(?:second|third|fourth|2nd|3rd|4th|extra|additional|top|upper)[- ](?:floor|story|storey|level) additions?\b|\bbuild(?:ing)? up\b|\b(?:vertical|rooftop) additions?\b|\broof[- ]?(?:top)? ?(?:deck|terrace|patio)s?\b/i;
const OUT = /\b(?:rear|back|backyard|side|garage|deck|porch|sunroom|ground[- ]floor|first[- ]floor|horizontal)\b[^.,;]{0,25}\badditions?\b|\badditions?\b[^.,;]{0,25}\b(?:rear|back|backyard|side)\b/i;
/**
 * Whether the reader may build up, with another floor or a roof deck, which puts new weight on the old foundation. Building out at the back or side gets its own
 * new foundation, so that alone is left out. "An addition" with no direction counts, and the wording says it is about building up.
 * A deck already there, or on the garage, does not.
 */
export function mayAddFloor(...said: (string | null | undefined)[]): boolean {
  const text = said.filter(Boolean).join(". ").replace(/\bin addition\b/gi, " ").replace(/\b(?:no|not|without)\b[^.,;]{0,25}\badditions?\b/gi, " ")
    .replace(/\b(?:has|have|existing|garage|current)\b[^.,;]{0,15}\broof[- ]?(?:top)? ?(?:deck|terrace|patio)s?\b/gi, " ");
  return UP.test(text) || (/\badditions?\b/i.test(text) && !OUT.test(text));
}

/** The County describes the building on homes and buildings of up to six apartments. A condo owner cannot add to the building alone. */
export const describesBuilding = (s: Structure) => /^2/.test(String(s.propertyClass ?? "")) && !/^299/.test(String(s.propertyClass)) && !!(s.basement || s.exteriorWall);

const BASEMENT: Record<string, string> = { full: "a full basement", partial: "a partial basement", slab: "a concrete slab and no basement", crawl: "a crawl space and no basement" };
const WALL: Record<string, string> = { masonry: "masonry", frame: "wood-frame", "frame + masonry": "part wood-frame, part masonry", stucco: "stucco" };
export const basementWords = (s: Structure) => BASEMENT[String(s.basement ?? "").toLowerCase()] ?? null;
export const wallWords = (s: Structure) => WALL[String(s.exteriorWall ?? "").toLowerCase()] ?? null;

/** "a 1908 masonry building with a full basement" */
export function buildingWords(s: Structure): string {
  const kind = [Number(s.yearBuilt) || null, wallWords(s), "building"].filter(Boolean).join(" ");
  return `${/^(?:8|11|18)/.test(kind) ? "an" : "a"} ${kind}${basementWords(s) ? ` with ${basementWords(s)}` : ""}`;
}

/** The listing claims a basement and the County records none. */
export const basementDisagrees = (s: Structure, listing: string | null | undefined) => /^(slab|crawl)$/i.test(s.basement ?? "")
  && /\b(?:finished|full|partial|unfinished|walk-?out|english|garden)?\s*basement\b/i.test((listing ?? "").replace(/\b(?:no|without(?: a)?|not a) (?:\w+ )?basement\b/gi, " "));

const money = (n: number) => `$${(Math.round(n / 1000) * 1000).toLocaleString("en-US")}`;
export const costRange = (c: FoundationCosts) => `${money(c.low)} to ${money(c.high)}`;
export const costBasis = (c: FoundationCosts) => `${c.permits} City permits for underpinning alone on houses and small residential buildings in the last ${c.years} years. Middle half of the costs applicants reported. The permits rarely say how much of the foundation was done, so a whole house can cost more.`;

export const structureLines = (s: Structure): string[] => [
  ...(basementWords(s) ? [`  Basement on the county record: ${basementWords(s)}`] : []),
  ...(wallWords(s) ? [`  Exterior walls on the county record: ${wallWords(s)}`] : []),
];

export interface AdditionCheck { structure: Structure; costs: FoundationCosts | null; listingDisagrees: boolean }

export function additionEvidence(c: AdditionCheck): string {
  return `\nADDITION CHECK (only about building up, with another floor or a roof deck; building out at the back or side gets its own new foundation; the site prints its own finding on this, so do not write one):\n`
    + `  County record: ${buildingWords(c.structure)}. It does not give foundation depth, foundation material or wall thickness, so never say the building can or cannot carry either.\n`
    + (c.listingDisagrees ? "  The listing mentions a basement and the county records none.\n" : "")
    + (c.costs ? `  Underpinning, only if an engineer calls for it: ${costRange(c.costs)}. This is a range from past permits, not a price for this property. ${costBasis(c.costs)}` : "  What underpinning costs could not be checked.");
}

export function additionFinding(c: AdditionCheck) {
  return {
    status: "yellow" as const,
    title: "Building Up? Get a Structural Engineer In First",
    body: `The County records ${buildingWords(c.structure)}, but not how deep the foundation goes or what it's made of. `
      + (c.listingDisagrees ? "The listing mentions a basement and the County shows none, so settle that first. " : "")
      + "An engineer has to see whether the building can carry another floor or a roof deck. "
      + (c.costs ? `If it needs underpinning, which means extending the foundation deeper, the middle half of ${c.costs.permits} recent City permits for that work alone reported ${costRange(c.costs)}. That's a range from other homes, not a price for this one.` : "Ask whether it needs underpinning, which means extending the foundation deeper, because that is an added cost."),
    sources: ["Parcel & Building", ...(c.costs ? ["Development Potential"] : []), ...(c.listingDisagrees ? ["Active Listing"] : [])],
  };
}
