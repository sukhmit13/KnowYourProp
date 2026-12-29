/** What the crime endpoints answer. See server/crime.ts for how each figure is made. */
export type CrimeGroup = "violent" | "property" | "other";
export interface CrimeTally { total: number; violent: number; property: number; other: number; types: { type: string; group: CrimeGroup; count: number }[] }
/** Reports the City marks as in a station, on its platform or on a train there. Riders are people entering, so the rate is per million of them. */
export interface StationCrime { name: string; lines: string[]; miles: number; total: number; onTrains: number; violent: number; property: number; riders: number | null; perMillion: number | null; lowerThanPercent?: number | null }
export interface CtaCrime {
  stations: StationCrime[];
  city: { perMillion: number; stations: number } | null;
  ridersTo: string | null;
  /** Already part of the quarter-mile count. */
  busStops: number;
  /** Reports saved before this was added don't have it. */
  bus?: BusCrime | null;
}
export interface BusCount { total: number; violent: number; property: number }
/** Within a quarter mile. The City names the block, never the stop or the route, so the blocks are listed as given. The comparison counts the same way around every CTA bus stop in Chicago. */
export interface BusCrime { atStops: BusCount; onBuses: BusCount; blocks: { block: string; atStops: number; onBuses: number }[]; compared: { stops: number; morePercent: number; typical: number } | null }
export interface NearbyCrime { from: string; to: string; quarterMile: CrimeTally; block: (CrimeTally & { name: string }) | null; cta?: CtaCrime | null }
export interface AreaRate { count: number; per1000: number; cityPer1000: number; lowerThanPercent: number; sinceLastYear: number | null; since2019: number | null }
export interface AreaCrime {
  communityArea: string; from: string; to: string; population: number; populationYear: number; areas: number;
  violent: AreaRate; property: AreaRate; years: { to: string; count: number }[];
}
/** Share of the other stations with a higher rate. Reports saved before this was added don't have it. */
export const comparedWithStations = (s: Pick<StationCrime, "lowerThanPercent">) =>
  s.lowerThanPercent == null ? null : s.lowerThanPercent === 0 ? "highest of all stations" : s.lowerThanPercent === 100 ? "lowest of all stations" : `lower than ${s.lowerThanPercent}% of stations`;
export const comparedWithBusStops = (b: BusCrime) =>
  b.compared && `${b.compared.morePercent < 1 ? "Fewer than 1" : b.compared.morePercent}% of Chicago’s ${b.compared.stops.toLocaleString("en-US")} bus stops have more within a quarter mile, and half have ${b.compared.typical ? `${b.compared.typical} or fewer` : "none"}`;
export const comparedWithAreas = (rate: Pick<AreaRate, "lowerThanPercent">) =>
  rate.lowerThanPercent === 0 ? "highest of all community areas" : `lower than ${rate.lowerThanPercent}% of community areas`;
