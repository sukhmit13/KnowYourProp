/** What the crime endpoints answer. See server/crime.ts for how each figure is made. */
export type CrimeGroup = "violent" | "property" | "other";
export interface CrimeTally { total: number; violent: number; property: number; other: number; types: { type: string; group: CrimeGroup; count: number }[] }
export interface NearbyCrime { from: string; to: string; quarterMile: CrimeTally; block: (CrimeTally & { name: string }) | null }
export interface AreaRate { count: number; per1000: number; cityPer1000: number; lowerThanPercent: number; sinceLastYear: number | null; since2019: number | null }
export interface AreaCrime {
  communityArea: string; from: string; to: string; population: number; populationYear: number; areas: number;
  violent: AreaRate; property: AreaRate; years: { to: string; count: number }[];
}
export const comparedWithAreas = (rate: Pick<AreaRate, "lowerThanPercent">) =>
  rate.lowerThanPercent === 0 ? "highest of all community areas" : `lower than ${rate.lowerThanPercent}% of community areas`;
