/**
 * Does the county value this home higher than similar homes nearby, and which nearby homes show it?
 *
 * The rule was tested on Cook County appeal results for Chicago houses and two-to-six-unit buildings,
 * tax years 2024 and 2025. The report never prints a chance of winning.
 */
export type CompKind = "lower" | "won" | "sold";
export interface AppealComp {
  pin: string;
  address: string | null;
  miles: number;
  sameBlock: boolean;
  sqft: number;
  yearBuilt: number | null;
  /** The county's building value per square foot, at market level. */
  perSqft: number;
  marketValue: number;
  kinds: CompKind[];
  won: { year: number; at: "Board of Review" | "Assessor"; before: number; after: number } | null;
  sale: { date: string; price: number } | null;
}
export type AppealAnswer = "case" | "work" | "none" | "few";
export interface AppealComps {
  /** Why this property cannot be compared this way. Everything else is then empty. */
  skipped: "condo" | "class" | "two-buildings" | "no-size" | "no-value" | null;
  answer: AppealAnswer | null;
  taxYear: number | null;
  stage: "Board of Review" | "Assessor, after appeals" | "Assessor, as mailed" | null;
  subject: { sqft: number; yearBuilt: number | null; perSqft: number; marketValue: number } | null;
  /** Homes compared, and the middle one of each group. */
  similar: { homes: number; perSqft: number | null; sameAge: number; sameAgePerSqft: number | null; lower: number } | null;
  /** Renovation and new-construction permits in the past ten years. Null when they could not be checked. */
  permitWork: number | null;
  /** Share of the total value that would go if the building were valued like the middle home of its age. */
  cutShare: number | null;
  /** The County class every comp shares. The Assessor's appeal form asks for it beside each PIN. */
  propertyClass?: string | null;
  /** This home's own latest sale since the earliest date an appeal form asks about. */
  purchase?: { date: string; price: number } | null;
  /** The County township whose dates decide when an appeal can be filed. */
  township?: string | null;
  comps: AppealComp[];
}

/** Appeal dates change every year and are posted township by township, so readers are sent to the live calendars. */
export const APPEAL_CALENDARS = {
  assessor: "https://www.cookcountyassessoril.gov/assessment-calendar-and-deadlines",
  board: "https://www.cookcountyboardofreview.com/dates/dates-and-deadlines",
  pastYears: "https://www.cookcountyassessoril.gov/valuation/certificates-error-valuations",
};

/** Class 2 homes the rule was tested on: houses and buildings of two to six units. */
export const COMPARED_CLASS = /^2(0[2-9]|1[0-2]|34|78|95)$/;
/** About two Chicago blocks, and never outside the Assessor neighborhood. The Board of Review asks for the same block, or one or two away. */
export const RADIUS = 0.25;
export const COMPS_GUIDE = "https://www.cookcountyboardofreview.com/how-present-case-based-lack-uniformity";
export const ENOUGH_HOMES = 8, SIZE = 0.15, AGE = 15, GAP = 1.1, LOWER = 0.95, BIG_WORK = 100_000, LEAST_COMPS = 3;
/** The county assesses homes at a tenth of market value. */
export const MARKET = 10;

export interface Neighbor { pin: string; miles: number; sqft: number; yearBuilt: number | null; building: number; total: number }
export const middle = (list: number[]): number | null => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), at = s.length >> 1;
  return s.length % 2 ? s[at] : (s[at - 1] + s[at]) / 2;
};
export const perSqft = (home: Pick<Neighbor, "building" | "sqft">) => (home.building * MARKET) / home.sqft;
export const similarSize = (sqft: number, home: Pick<Neighbor, "sqft">) => home.sqft >= sqft * (1 - SIZE) && home.sqft <= sqft * (1 + SIZE);
export const similarAge = (built: number | null, home: Pick<Neighbor, "yearBuilt">) => !!built && !!home.yearBuilt && Math.abs(home.yearBuilt - built) <= AGE;

export function groupsAround(subject: Neighbor, homes: Neighbor[]) {
  const similar = homes.filter((h) => similarSize(subject.sqft, h));
  return { similar, sameAge: similar.filter((h) => similarAge(subject.yearBuilt, h)) };
}

/** High against both groups, with homes to show for it, and no big project that would explain it. */
export function appealAnswer(subject: Neighbor, similar: Neighbor[], sameAge: Neighbor[], permitWork: number | null): AppealAnswer {
  if (similar.length < ENOUGH_HOMES || sameAge.length < ENOUGH_HOMES) return "few";
  const own = perSqft(subject);
  const high = [similar, sameAge].every((group) => own / middle(group.map(perSqft))! >= GAP - 1e-9);
  if (!high || sameAge.filter((h) => perSqft(h) < own * LOWER).length < LEAST_COMPS) return "none";
  return permitWork != null && permitWork >= BIG_WORK ? "work" : "case";
}

/** Homes bought for more than the County's value still win, but less often. */
export const paidMore = (found: AppealComps) => !!found.purchase && !!found.subject && found.purchase.price > found.subject.marketValue;

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** What the check found, in plain lines for the Insight Report and the chat. */
export function appealLines(found: AppealComps): string[] {
  if (found.skipped || !found.subject || !found.similar) return ["Nearby homes were not compared for this property. Do not suggest an appeal."];
  const { subject, similar } = found;
  const head = {
    case: "The county values this building at least 10% above similar homes nearby. The records support an appeal.",
    work: `The county value is high for the area, but City permits show ${money(found.permitWork ?? 0)} of work in the past ten years that may explain it. Do not suggest an appeal.`,
    none: "The county value is not high enough next to similar homes nearby to support an appeal. Do not suggest one.",
    few: "Too few similar homes nearby to compare. Do not suggest an appeal.",
  }[found.answer!];
  const lines = [head, `County building value per sq ft: ${money(subject.perSqft)} here; the middle of ${similar.homes} similar homes within a quarter mile is ${similar.perSqft == null ? "unknown" : money(similar.perSqft)}; the middle of ${similar.sameAge} of similar age is ${similar.sameAgePerSqft == null ? "unknown" : money(similar.sameAgePerSqft)}. Tax year ${found.taxYear}.`];
  if (found.answer === "case") lines.push(paidMore(found)
    ? `The latest sale was ${money(found.purchase!.price)} on ${found.purchase!.date}, above the County's ${money(subject.marketValue)}. Appeal forms ask for that price, and it weakens the case. Say so with any mention of an appeal.`
    : `Appeal forms ask for the price of a recent purchase. Paying more than the County's ${money(subject.marketValue)} weakens the case for the new owner. Tell a buyer this with any mention of an appeal.`);
  if (found.answer === "case") for (const c of found.comps.slice(0, 5)) lines.push(`Comp: ${c.address ?? `PIN ${c.pin}`}, ${c.sameBlock ? "same block" : `${c.miles} mi`}, ${c.sqft.toLocaleString("en-US")} sq ft, ${money(c.perSqft)} per sq ft${c.won ? `, won a reduction at the ${c.won.at} for ${c.won.year}` : ""}${c.sale ? `, sold ${c.sale.date} for ${money(c.sale.price)}` : ""}`);
  return lines;
}
