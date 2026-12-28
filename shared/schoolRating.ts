/** The State's five levels, highest first, and the label it gives a school it rates twice. */
export const STATE_LEVELS = ["Exemplary", "Approaching Exemplary", "Commendable", "Developing", "Comprehensive"] as const;
export type StateRating = (typeof STATE_LEVELS)[number] | "Two ratings";
export const STATE_LABELS: Record<string, StateRating> = {
  ...Object.fromEntries(STATE_LEVELS.map((l) => [l, l])) as Record<string, StateRating>,
  // Every Chicago school with this label spans lower and high school grades.
  "Dually Designated": "Two ratings",
};
export const RATING_SOURCE = "https://www.illinoisreportcard.com/";

/** undefined = not matched to the State's list; null = on the list, with no rating this year. */
export function ratingText(rating: StateRating | null | undefined): string {
  if (rating === undefined) return "State rating not matched";
  if (rating === null) return "Not rated by the State";
  if (rating === "Two ratings") return "Rated separately for lower and high school grades";
  return `State rating: ${rating}`;
}
export const ratingNote = (year: number) =>
  `State ratings are from the ${year} Illinois Report Card. The five levels, highest first, are ${STATE_LEVELS.join(", ")}. They weigh test scores, growth and graduation most.`;
