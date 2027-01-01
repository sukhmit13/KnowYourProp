/**
 * How past Chicago appeals ended, by how many of the ten nearest similar homes were assessed lower at the time.
 * Counted from every house and small-building appeal in the County's records for tax years 2024 and 2025 that had
 * ten matches, using the site's own matching rules. Rebuild with scripts/appeal_outcomes.py when a tax year closes.
 * This is a record of what happened. The County's data does not show what proof each owner sent.
 */
export interface Office { appeals: number; cut: number; typicalCut: number }
export interface PastAppeals { from: number; to: number; assessor: Office; board: Office }
/**
 * "About half" of owners turned down by the Assessor who then filed at the Board won there: 55% of 55,372 for 2024
 * and 43% of 28,714 for 2025, following each parcel from one office to the other. Recheck it with the table below.
 */
export const PAST_APPEAL_YEARS = "2024 and 2025";

const OUTCOMES: Record<"one" | "two", PastAppeals[]> = {
  one: [
    { from: 0, to: 0, assessor: { appeals: 9000, cut: 334, typicalCut: 9 }, board: { appeals: 14783, cut: 2102, typicalCut: 6 } },
    { from: 1, to: 2, assessor: { appeals: 19478, cut: 889, typicalCut: 6 }, board: { appeals: 31085, cut: 8291, typicalCut: 6 } },
    { from: 3, to: 5, assessor: { appeals: 31339, cut: 3365, typicalCut: 6 }, board: { appeals: 46429, cut: 23569, typicalCut: 6 } },
    { from: 6, to: 8, assessor: { appeals: 28455, cut: 7855, typicalCut: 6 }, board: { appeals: 37447, cut: 28410, typicalCut: 7 } },
    { from: 9, to: 10, assessor: { appeals: 16595, cut: 8559, typicalCut: 7 }, board: { appeals: 18436, cut: 15819, typicalCut: 9 } },
  ],
  two: [
    { from: 0, to: 0, assessor: { appeals: 73, cut: 11, typicalCut: 28 }, board: { appeals: 130, cut: 13, typicalCut: 33 } },
    { from: 1, to: 2, assessor: { appeals: 79, cut: 12, typicalCut: 30 }, board: { appeals: 137, cut: 38, typicalCut: 6 } },
    { from: 3, to: 5, assessor: { appeals: 216, cut: 68, typicalCut: 8 }, board: { appeals: 345, cut: 147, typicalCut: 7 } },
    { from: 6, to: 8, assessor: { appeals: 845, cut: 419, typicalCut: 8 }, board: { appeals: 1145, cut: 614, typicalCut: 8 } },
    { from: 9, to: 10, assessor: { appeals: 1872, cut: 1266, typicalCut: 11 }, board: { appeals: 2216, cut: 1326, typicalCut: 13 } },
  ],
};

/** Fewer appeals than this at either office is too few to give a share. */
const LEAST_APPEALS = 100;

/** Past appeals like this one. Only for a full ten homes, which is how the past ones were counted. */
export function pastAppeals(lower: number, of: number, buildings = 1): PastAppeals | null {
  if (of !== 10) return null;
  const row = OUTCOMES[buildings === 2 ? "two" : "one"].find((r) => lower >= r.from && lower <= r.to);
  return row && Math.min(row.assessor.appeals, row.board.appeals) >= LEAST_APPEALS ? row : null;
}
export const wonShare = (o: Office) => Math.round((o.cut / o.appeals) * 100);
export const lowerRange = (r: PastAppeals) => r.from === r.to ? "none" : `${r.from} ${r.to - r.from === 1 ? "or" : "to"} ${r.to}`;

/**
 * How much winners at the Board got off the assessed value, by how far above the median of the ten homes they were (percent).
 * Low and high are the 10th and 90th percentiles, so eight in ten wins fall between them. The gap decides the size of a cut
 * far more than the count of lower homes does.
 */
export interface CutRange { gap: number; wins: number; low: number; high: number }
const CUTS: Record<"one" | "two", CutRange[]> = {
  one: [
    { gap: -Infinity, wins: 56095, low: 3, high: 11 },
    { gap: 10, wins: 12656, low: 5, high: 15 },
    { gap: 25, wins: 3359, low: 6, high: 22 },
    { gap: 50, wins: 1136, low: 10, high: 35 },
    { gap: 100, wins: 518, low: 11, high: 47 },
  ],
  two: [
    { gap: -Infinity, wins: 297, low: 3, high: 15 },
    { gap: 10, wins: 523, low: 4, high: 16 },
    { gap: 25, wins: 692, low: 5, high: 20 },
    { gap: 50, wins: 470, low: 7, high: 27 },
    { gap: 100, wins: 96, low: 11, high: 42 },
  ],
};
/** The range for one property, never above the cut that would bring it to the median. Null when it isn't above the median. */
export function cappedCuts(cuts: CutRange | null | undefined, most: number): { low: number; high: number } | null {
  return cuts && most > 0 ? { low: Math.min(cuts.low, most), high: Math.min(cuts.high, most) } : null;
}
export function pastCuts(gap: number, of: number, buildings = 1): CutRange | null {
  return of !== 10 ? null : [...CUTS[buildings === 2 ? "two" : "one"]].reverse().find((r) => gap >= r.gap) ?? null;
}
