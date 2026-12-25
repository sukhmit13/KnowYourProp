export type ProfessionKey =
  | "contractors"
  | "design"
  | "expediters"
  | "zoningAttorneys"
  | "taxAttorneys"
  | "lenders";

/** One dated record that names the person: a permit, a zoning case or a tax appeal. */
export interface ProfessionalJob {
  date: string;
  datePrecision: "day" | "month" | "year";
  /** What was done, in the record's words. */
  what: string;
  ref?: string;
  /** What the City, Board or Assessor decided or lists for this one record. */
  result?: string;
  url?: string;
}

export interface ProfessionalEntry {
  /** Display name, in the spelling of the most recent record. */
  name: string;
  /** Normalized key used for grouping. Never shown. */
  key: string;
  /** Role or professional classification recorded by the source. */
  role: string;
  firm?: string;
  /** ISO date of the most recent record here. */
  lastSeen: string;
  /** Granularity of lastSeen — tax appeals are year-only. */
  lastSeenPrecision: "day" | "month" | "year";
  recordCount: number;
  /** Newest first. Lenders have none: their loans are in Ownership & Title. */
  jobs: ProfessionalJob[];
  /** The person's own city, as the permit gives it. */
  city?: string;
  /** Up to two short facts, for lenders. */
  facts: string[];
  /** This property's tax appeals only, in the deciding body's terms. */
  outcome?: string;
  tag?: string;
  position?: "Current" | "Prior";
  discoveryUrl?: string;
}

export interface ProfessionalRecord {
  groups: Array<{
    key: ProfessionKey;
    label: string;
    note?: string;
    entries: ProfessionalEntry[];
  }>;
  totalNames: number;
  groupCount: number;
  firstYear: number | null;
  lastYear: number | null;
  /** Retrieval status: successful empty results are available, not partial. Pending ones are still being looked up. */
  sourceCoverage: Record<string, { status: "available" | "partial" | "unavailable" | "pending" }>;
}