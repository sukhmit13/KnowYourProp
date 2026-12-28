import type { BuildingKind } from "./projectText";

/** permit: issued. approved: zoning passed, no permit found. hearing: before a City board. requested: filed with the City Council. */
export type ProjectStage = "permit" | "approved" | "hearing" | "requested";
export type PermitState = "active" | "complete" | "stalled" | "canceled" | "unknown";
export interface ProjectRecord { source: "Building permit" | "City Council" | "Plan Commission" | "Zoning Board"; status: string; date: string | null; id: string | null; url: string | null; text: string | null }
export interface NearbyProject {
  id: string; address: string;
  /** Other addresses the City has used for the same project: a new building often gets a new number. */
  alsoAt: string[];
  distanceMi: number; mainStreet: string | null;
  /** new: a new building. renovation: homes added, or a large job, inside a standing one. plan: no permit yet. demolition: a teardown and nothing else on record. */
  work: "new" | "renovation" | "plan" | "demolition";
  kind: BuildingKind | null; singleHome: boolean; units: number | null; unitsAmbiguous: boolean; stories: number | null;
  stage: ProjectStage; permitState: PermitState | null; status: string; date: string | null;
  /** A conversion that changes how many homes a standing building has. Before and after only where the permit states them. */
  homes: { before: number | null; after: number | null; change: number } | null;
  firstPermit: string | null; teardown: string | null;
  /** Homes already in a building that the filing keeps. They are not new, so no total counts them. */
  standingHomes: number | null;
  /** Homes of the same plan that already have permits, counted there and not here. */
  permittedHomes: number;
  /** The Board or Council said no, or it was withdrawn. */
  turnedDown: boolean;
  /** Filed by an alderperson, so not a builder's project. */
  sponsored: boolean;
  zoning: string | null; applicant: string | null; cost: number | null; contractor: string | null; architect: string | null;
  records: ProjectRecord[];
}
export type SourceState = "ok" | "partial" | "failed";
export interface NearbyProjects {
  radiusMi: number; checkedAt: string; projects: NearbyProject[];
  sources: { permits: SourceState; council: SourceState; plan: SourceState; board: SourceState };
  /** When the City Clerk's list was last checked. */
  councilCheckedAt: string | null;
}

export interface YearOfBuilding { year: number; one: number; small: number; mid: number; large: number; commercial: number; toSingle: number; added: number; removed: number; teardowns: number }
/** New buildings by size, conversions and teardowns, counted once per address in the year of the first permit. */
export function buildingByYear(projects: NearbyProject[], thisYear: number): YearOfBuilding[] {
  const years = [3, 2, 1, 0].map((n) => ({ year: thisYear - n, one: 0, small: 0, mid: 0, large: 0, commercial: 0, toSingle: 0, added: 0, removed: 0, teardowns: 0 }));
  const of = (date: string | null) => years.find((y) => date?.startsWith(String(y.year)));
  for (const p of projects) {
    const torn = of(p.teardown), y = of(p.firstPermit);
    if (torn) torn.teardowns++;
    if (!y || p.stage !== "permit") continue;
    if (p.work === "new") {
      if (p.units === 1 || (p.units == null && p.singleHome)) y.one++;
      else if (p.units != null) y[p.units < 5 ? "small" : p.units < 20 ? "mid" : "large"]++;
      else if (p.kind !== "residential") y.commercial++;
    }
    if (p.homes) {
      if (p.homes.change > 0) y.added += p.homes.change; else y.removed -= p.homes.change;
      if (p.homes.after === 1) y.toSingle++;
    }
  }
  return years;
}

export const isUnderWay = (p: NearbyProject) => p.stage === "permit" && (p.permitState === "active" || p.permitState === "unknown");
export const isProposed = (p: NearbyProject) => p.work === "plan" && !p.turnedDown && !p.sponsored;
/** Mixed-use buildings sit with the homes, because they add them. */
export const isResidential = (p: NearbyProject) => p.kind === "residential" || (p.kind === "mixed" && (!!p.units || !!p.homes));
export const homesOf = (projects: NearbyProject[]) => projects.reduce((sum, p) => sum + (p.units ?? (p.singleHome ? 1 : 0)), 0);
const isNewHouse = (p: NearbyProject) => p.work === "new" && (p.units === 1 || (p.units == null && p.singleHome));
export function projectCounts(projects: NearbyProject[]) {
  const underWay = projects.filter((p) => isUnderWay(p) && p.work !== "demolition"), proposed = projects.filter(isProposed);
  const homes = underWay.filter(isResidential);
  return { residentialUnderWay: homes.length, homesNotStated: homes.filter((p) => !p.units && !p.singleHome && !p.homes && p.work === "new").length, underWay: underWay.length, homesUnderWay: homesOf(underWay),
    houses: homesOf(underWay.filter(isNewHouse)), inNewBuildings: homesOf(underWay.filter((p) => p.work === "new" && !isNewHouse(p))), addedInside: homesOf(underWay.filter((p) => p.work !== "new")),
     proposed: proposed.length, homesProposed: homesOf(proposed), proposalsWithHomes: proposed.filter((p) => p.units || p.singleHome).length, commercialUnderWay: underWay.filter((p) => !isResidential(p)).length };
}
