import { ptabLines, type PtabCase } from "./ptabAppeals";
import { lowerRange, PAST_APPEAL_YEARS, pastAppeals, wonShare } from "./appealOutcomes";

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
/** One of the nearest similar homes, whether or not it helps an appeal. The pin is taken off before it leaves the server. */
export interface NearestHome { pin?: string; miles: number; sqft: number; yearBuilt: number | null; perSqft: number; lower: boolean; won?: boolean }
export type AppealAnswer = "case" | "work" | "none" | "few";
/** The same comparison for an earlier tax year, with every home's final value for that year. */
export interface PastYear {
  year: number;
  answer: AppealAnswer;
  perSqft: number;
  middlePerSqft: number | null;
  /** Neighbors of similar size and age that won a reduction for that year. */
  neighborsWon: number;
  /** Who already reviewed this property's value for that year. The same argument is unlikely to work twice. */
  reviewed: "Board of Review" | "Assessor" | null;
}
export interface AppealComps {
  /** Why this property cannot be compared this way. Everything else is then empty. */
  skipped: "condo" | "class" | "two-buildings" | "no-size" | "no-value" | null;
  answer: AppealAnswer | null;
  taxYear: number | null;
  stage: "Board of Review" | "Assessor, after appeals" | "Assessor, as mailed" | null;
  subject: { sqft: number; yearBuilt: number | null; perSqft: number; marketValue: number } | null;
  /** Two when this lot holds two buildings. Its size is then both added together, and so is every match's. */
  buildings?: number;
  /** Homes compared, and the middle one of each group. */
  similar: { homes: number; perSqft: number | null; sameAge: number; sameAgePerSqft: number | null; lower: number } | null;
  /** The nearest homes of similar size and age, up to ten. The search widens only when it finds fewer. */
  nearest?: NearestHome[] | null;
  /** Renovation and new-construction permits in the past ten years. Null when they could not be checked. */
  permitWork: number | null;
  /** Share of the total value that would go if the building were valued like the middle home of its age. */
  cutShare: number | null;
  /** The County class every comp shares. The Assessor's appeal form asks for it beside each PIN. */
  propertyClass?: string | null;
  /** This home's own latest sale since the earliest date an appeal form asks about. */
  purchase?: { date: string; price: number } | null;
  /** Similar-size homes that sold in the past two years, and how many went for more than this home's County value. */
  sold?: { homes: number; above: number } | null;
  /** The County township whose dates decide when an appeal can be filed. */
  township?: string | null;
  /** The Board of Review's filing window for that township, from the Board's own sheet. Null when it could not be read. */
  board?: import("./appealFiling").BoardWindowFor | null;
  comps: AppealComp[];
  /** Recent years a Certificate of Error may still cover, newest first. Null when they could not be checked. */
  past?: PastYear[] | null;
  /** Cases at the State's Property Tax Appeal Board. Null when they could not be checked. */
  ptab?: PtabCase[] | null;
}

/** The Board's dates are read from its own sheet and stated outright (`boardLine`). The Assessor posts no list a program can read, so its calendar is linked. */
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
export const ENOUGH_HOMES = 8, SIZE = 0.15, AGE = 15, GAP = 1.1, LOWER = 0.95, BIG_WORK = 100_000, LEAST_COMPS = 3, NEAREST = 10, LEAST_NEAREST = 3;
/** Tried in order, stopping at the first that finds ten. Class, Assessor neighborhood and size never loosen. */
export const SEARCHES = [{ miles: RADIUS, years: AGE }, { miles: RADIUS, years: 40 }, { miles: 0.5, years: 40 }];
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

/**
 * The nearest similar homes, nearest first. None is dropped for being valued higher.
 * "Lower" is judged on the whole dollars the reader sees, so a home shown at the same figure never counts.
 */
export function nearestHomes(subject: Neighbor, homes: Neighbor[]): NearestHome[] {
  const alike = SEARCHES.map((s) => homes.filter((h) => h.miles <= s.miles && similarSize(subject.sqft, h)
    && !!subject.yearBuilt && !!h.yearBuilt && Math.abs(h.yearBuilt - subject.yearBuilt) <= s.years));
  return [...(alike.find((found) => found.length >= NEAREST) ?? alike[alike.length - 1])]
    .sort((a, b) => a.miles - b.miles || a.pin.localeCompare(b.pin)).slice(0, NEAREST).map((h) => ({
      pin: h.pin, miles: Math.round(h.miles * 100) / 100, sqft: h.sqft, yearBuilt: h.yearBuilt, perSqft: perSqft(h),
      lower: Math.round(perSqft(h)) < Math.round(perSqft(subject)),
    }));
}

/** The count, the gap and how far the search went, all worked out from the same list. Null with too few homes to say anything. */
export function nearestFacts(found: Pick<AppealComps, "nearest" | "subject">) {
  const homes = found.nearest ?? [], lower = homes.filter((h) => h.lower).length, median = middle(homes.map((h) => h.perSqft));
  if (homes.length < LEAST_NEAREST || !found.subject || !median) return null;
  const of = homes.length, own = found.subject.perSqft;
  return {
    of, lower, median, gap: Math.round((own / median - 1) * 100), won: homes.filter((h) => h.lower && h.won).length,
    within: homes.every((h) => h.miles <= RADIUS) ? "a quarter mile" : "half a mile",
    headline: `${lower === of ? `All ${of}` : lower ? `${lower} of ${of}` : `None of ${of}`} Assessed Lower`,
  };
}

/**
 * What we tell the reader. The steps follow shared/appealOutcomes.ts: the more of the ten nearest homes are lower,
 * the more often values were cut, in every Chicago township.
 */
export type Advice = "recommend" | "try" | "other-proof";
export function appealAdvice(found: Pick<AppealComps, "nearest" | "subject" | "permitWork" | "purchase">): Advice | null {
  const facts = nearestFacts(found);
  if (!facts) return null;
  if (!facts.lower) return "other-proof";
  const doubt = (found.permitWork ?? 0) >= BIG_WORK || paidMore(found);
  return facts.of >= ENOUGH_HOMES && facts.lower / facts.of >= 0.6 && !doubt ? "recommend" : "try";
}
export const ADVICE: Record<Advice, string> = {
  recommend: "We recommend filing an appeal.",
  try: "An appeal is worth a shot.",
  "other-proof": "These homes don't help an appeal. You would need other proof, such as a wrong size on record.",
};

/** High against both groups, with homes to show for it, and no big project that would explain it. */
export function appealAnswer(subject: Neighbor, similar: Neighbor[], sameAge: Neighbor[], permitWork: number | null): AppealAnswer {
  if (similar.length < ENOUGH_HOMES || sameAge.length < ENOUGH_HOMES) return "few";
  const own = perSqft(subject);
  const high = [similar, sameAge].every((group) => own / middle(group.map(perSqft))! >= GAP - 1e-9);
  if (!high || sameAge.filter((h) => perSqft(h) < own * LOWER).length < LEAST_COMPS) return "none";
  return permitWork != null && permitWork >= BIG_WORK ? "work" : "case";
}

/** How many years back the Assessor's page listed when last checked: 2025 to 2022, during tax year 2026. */
export const PAST_YEARS = 4;
/** The Assessor generally turns down a Certificate of Error for a year that is or was at the State. */
export const atPtab = (found: Pick<AppealComps, "ptab">, year: number) => (found.ptab ?? []).find((c) => c.taxYear === year);
/** Past years where the records support a request and nobody has ruled on the value yet. */
export const openPastYears = (found: AppealComps) => (found.past ?? []).filter((y) => y.answer === "case" && !y.reviewed && !atPtab(found, y.year));

/** Up to two of each kind of comp, nearest first, so no kind crowds out another. */
export const compsOfKind = (found: AppealComps, kind: CompKind, most = 2) => found.comps.filter((c) => c.kinds.includes(kind)).slice(0, most);

/** Homes bought for more than the County's value still win, but less often. */
export const paidMore = (found: Pick<AppealComps, "purchase" | "subject">) => !!found.purchase && !!found.subject && found.purchase.price > found.subject.marketValue;

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** What the check found, in plain lines for the Insight Report and the chat. */
export const appealLines = (found: AppealComps): string[] => [...compLines(found), ...ptabLines(found.ptab)];
function compLines(found: AppealComps): string[] {
  if (found.skipped || !found.subject || !found.similar) return ["Nearby homes were not compared for this property. Do not suggest an appeal."];
  const { subject, similar } = found, facts = nearestFacts(found);
  const two = found.buildings === 2, advice = appealAdvice(found);
  const head = advice ? `${ADVICE[advice]} Filing is free. Use this advice as written, for an owner. The only shares you may give are the past results below, always as past results and never as this owner's chance.` : "Too few similar homes nearby to compare. Do not suggest an appeal.";
  const lines = [head, `County building value per sq ft: ${money(subject.perSqft)} here. Tax year ${found.taxYear}.`];
  if (facts) lines.push(`Of the ${facts.of} nearest similar homes, all within ${facts.within}, ${facts.lower} ${facts.lower === 1 ? "is" : "are"} assessed lower per sq ft. Their median is ${money(facts.median)}. Use these figures exactly or leave them out.${facts.won ? ` ${facts.won} of the lower ones won a reduction in the past three years.` : ""}`);
  const past = facts && pastAppeals(facts.lower, facts.of, found.buildings);
  if (past) lines.push(`Past results: in tax years ${PAST_APPEAL_YEARS}, of Chicago appeals ${two ? "for lots with two buildings " : ""}where ${lowerRange(past)} of the ten nearest similar homes were assessed lower, ${wonShare(past.assessor)}% won a cut at the Assessor and ${wonShare(past.board)}% at the Board of Review. The typical cut at the Board was ${past.board.typicalCut}% of the assessed value. An owner turned down by the Assessor can still file at the Board of Review; about half of the Chicago owners who did that won.`);
  if (two) lines.push("This lot has two buildings. Sizes are the total for each lot. Most lots have one building, so close matches are harder to find. Say so with any mention of an appeal.");
  if (advice && (found.permitWork ?? 0) >= BIG_WORK) lines.push(`City permits show ${money(found.permitWork!)} of work in the past ten years, which may explain a higher value. Say so with any mention of an appeal.`);
  if (advice === "recommend" || advice === "try") lines.push(paidMore(found)
    ? `The latest sale was ${money(found.purchase!.price)} on ${found.purchase!.date}, above the County's ${money(subject.marketValue)}. Appeal forms ask for that price, and it weakens the case. Say so with any mention of an appeal.`
    : `Appeal forms ask for the price of a recent purchase. Paying more than the County's ${money(subject.marketValue)} weakens the case for the new owner. Tell a buyer this with any mention of an appeal.`);
  if (found.sold?.homes) lines.push(`Both sides: ${found.sold.homes} similar-size ${found.sold.homes === 1 ? "home" : "homes"} nearby sold in the past two years, ${found.sold.above} for more than this home's County value. Give both numbers with any mention of sale prices.`);
  const open = openPastYears(found);
  if (open.length) lines.push(`Past years, for an owner only and never for a buyer: nearby homes also support asking the Assessor for a Certificate of Error for ${open.map((y) => `${y.year} (${money(y.perSqft)} per sq ft here, ${money(y.middlePerSqft!)} for the median home of similar age)`).join(", ")}. ${found.ptab ? "No appeal is on record for those years." : "No County appeal is on record for those years."} Which years are still open must be checked on the Assessor's page. Never say it will be approved.`);
  return lines;
}
