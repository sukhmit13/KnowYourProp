/** Rents a listing publishes: a rented house, each flat, or a storefront. Seller claims: shown as listed, never estimated. */
export type RentBasis = "current" | "projected" | "asking" | "vacant";
export interface ListedRent {
  unit: string | null; beds: number | null; baths: number | null; monthlyRent: number | null;
  /** Missing on listings read before this was asked for, and null when the listing does not say. */
  basis?: RentBasis | null;
  leaseEnds?: string | null;
  /** The listing's own words when rent is not one monthly figure, such as "$25/SF/yr NNN". Never converted. */
  rentAsListed?: string | null;
}

const within = (value: unknown, low: number, high: number) => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : null;
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;

export function readRentRoll(raw: unknown): ListedRent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((row) => row && typeof row === "object").map((row) => ({
    unit: text(row.unit), beds: within(row.beds, 0, 20), baths: within(row.baths, 0, 20), monthlyRent: within(row.monthlyRent, 1, 999_999),
    basis: ["current", "projected", "asking", "vacant"].includes(row.basis) ? row.basis as RentBasis : null, leaseEnds: text(row.leaseEnds),
    ...(text(row.rentAsListed) ? { rentAsListed: text(row.rentAsListed) } : {}),
  })).filter((row) => row.unit !== null || row.beds !== null || row.baths !== null || row.monthlyRent !== null || row.rentAsListed);
}

export const rentBasisLabel = (row: ListedRent) =>
  row.basis === "current" ? "Current" : row.basis === "projected" ? "Projected" : row.basis === "asking" ? "Asking" : row.basis === "vacant" ? "Vacant" : "Not stated";

export const rentShown = (row: ListedRent) => row.monthlyRent !== null ? `$${row.monthlyRent.toLocaleString("en-US")}` : row.rentAsListed ?? "—";

/** A total only when every listed unit has a rent of one kind, so projected rent is never added to rent being paid. */
export function rentRollSummary(rows: ListedRent[] | null | undefined): { monthlyTotal: number | null; allCurrent: boolean } {
  const roll = rows ?? [], kinds = new Set(roll.map((row) => row.basis ?? null));
  return {
    monthlyTotal: roll.length > 1 && kinds.size === 1 && roll.every((row) => row.monthlyRent !== null) ? roll.reduce((sum, row) => sum + row.monthlyRent!, 0) : null,
    allCurrent: roll.length > 0 && kinds.size === 1 && kinds.has("current"),
  };
}

/** A later read of the same listing can miss the unit table. The rents read before stay, with the day they were read. */
export function keepListedRents<T extends { rentRoll: ListedRent[]; rentRollReadAt?: string }>(
  saved: { rentRoll?: ListedRent[]; rentRollReadAt?: string; detailsCheckedAt?: string; checkedAt: string }, fresh: T,
): T {
  if (fresh.rentRoll.length || !saved.rentRoll?.length) return fresh;
  return { ...fresh, rentRoll: saved.rentRoll, rentRollReadAt: saved.rentRollReadAt ?? saved.detailsCheckedAt ?? saved.checkedAt };
}
