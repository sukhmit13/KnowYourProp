/**
 * What the County record says about the building someone wants to add to, and what foundation work has cost.
 *
 * Shown only when the reader says they want an addition. No record says whether a building can carry another floor, so this
 * never does either. Basement type is stated as a fact and not used to rank the risk: of about 4,200 City permits for an added
 * floor on homes since 2010, about 1 in 100 mention underpinning, and it is no likelier under a crawl space than a full basement.
 * Costs are left as totals. Divided by the length of the building outline or its floor area they spread further apart (33 permits,
 * no link between cost and length), because the work is often on part of a foundation.
 */
export interface FoundationCosts { permits: number; typical: number; low: number; high: number; years: number; through: string }
export interface Structure { propertyClass?: string | null; basement?: string | null; exteriorWall?: string | null; yearBuilt?: number | string | null }

export const PERMITS_PAGE = "https://data.cityofchicago.org/Buildings/Building-Permits/ydr8-5enu";

export function wantsAddition(...said: (string | null | undefined)[]): boolean {
  const text = said.filter(Boolean).join(". ").replace(/\bin addition\b/gi, " ").replace(/\b(?:no|not|without)\b[^.,;]{0,25}\badditions?\b/gi, " ");
  return /\badditions?\b|\bdormers?\b|\bpop(?:ping)? the top\b|\badd(?:ing)?\b[^.,;]{0,25}\b(?:floor|story|storey|level)\b|\banother (?:floor|story|storey|level)\b|\bbuild(?:ing)? up\b/i.test(text);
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
export const costWords = (c: FoundationCosts) => `${costRange(c)}, typically ${money(c.typical)}`;
export const costBasis = (c: FoundationCosts) => `${c.permits} City permits for underpinning alone on houses and small residential buildings in the last ${c.years} years. Middle half of the costs applicants reported. The permits rarely say how much of the foundation was done, so a whole house can cost more.`;

export const structureLines = (s: Structure): string[] => [
  ...(basementWords(s) ? [`  Basement on the county record: ${basementWords(s)}`] : []),
  ...(wallWords(s) ? [`  Exterior walls on the county record: ${wallWords(s)}`] : []),
];

export interface AdditionCheck { structure: Structure; costs: FoundationCosts | null; listingDisagrees: boolean }

export function additionEvidence(c: AdditionCheck): string {
  return `\nADDITION CHECK (the reader wants an addition; the site prints its own finding on this, so do not write one):\n`
    + `  County record: ${buildingWords(c.structure)}. It does not give foundation depth, foundation material or wall thickness, so never say the building can or cannot carry an addition.\n`
    + (c.listingDisagrees ? "  The listing mentions a basement and the county records none.\n" : "")
    + (c.costs ? `  Underpinning, only if an engineer calls for it: ${costWords(c.costs)}. ${costBasis(c.costs)}` : "  What underpinning costs could not be checked.");
}

export function additionFinding(c: AdditionCheck) {
  return {
    status: "yellow" as const,
    title: "Get a Structural Engineer In Before You Price the Addition",
    body: `The County records ${buildingWords(c.structure)}, but not how deep the foundation goes or what it's made of. `
      + (c.listingDisagrees ? "The listing mentions a basement and the County shows none, so settle that first. " : "")
      + "An engineer has to see whether it can carry the extra weight. "
      + (c.costs ? `If it needs underpinning, which means extending the foundation deeper, that work alone has run about ${costWords(c.costs)}, on recent City permits. Many don't say how much of the foundation was done, so a whole house can cost more.` : "Ask whether it needs underpinning, which means extending the foundation deeper, because that is an added cost."),
    sources: ["Parcel & Building", ...(c.costs ? ["Development Potential"] : []), ...(c.listingDisagrees ? ["Active Listing"] : [])],
  };
}
