export type AppealKind = "residential" | "multifamily" | "commercial";
/** Parcels lowered, and the assessed value taken off them. */
export type AppealTally = { parcels: number; reduction: number };
export interface AppealAttorney {
  /** The Board's own number for the attorney. */
  id: string;
  name: string;
  firm: string;
  lastYear: number;
  by: Partial<Record<AppealKind, AppealTally>>;
}
export interface AppealAttorneyList {
  generatedAt: string;
  firstYear: number;
  lastYear: number;
  /** Lowered parcels where the Board lists an attorney number but no name. */
  unnamedParcels: number;
  attorneys: AppealAttorney[];
}

export interface RankedAppealAttorney extends AppealTally { rank: number; id: string; name: string; firm: string }

/** Below this, one large building decides the average. */
export const MIN_FOR_AVERAGE = 100;

export function rankAppealAttorneys(list: AppealAttorney[], kind: AppealKind | "all", by: "parcels" | "average"): RankedAppealAttorney[] {
  const min = by === "average" ? MIN_FOR_AVERAGE : 1;
  return list
    .map(({ id, name, firm, by: tallies }) => {
      const used = kind === "all" ? Object.values(tallies) : [tallies[kind]].filter((t): t is AppealTally => !!t);
      return { id, name, firm, parcels: used.reduce((n, t) => n + t.parcels, 0), reduction: used.reduce((n, t) => n + t.reduction, 0) };
    })
    .filter((a) => a.parcels >= min)
    .sort((a, b) => by === "average" ? b.reduction / b.parcels - a.reduction / a.parcels : b.parcels - a.parcels)
    .map((a, i) => ({ rank: i + 1, ...a }));
}
