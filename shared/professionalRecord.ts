export type ProfessionKey =
  | "contractors"
  | "design"
  | "surveyors"
  | "expediters"
  | "zoningAttorneys"
  | "taxAttorneys"
  | "titleCompanies"
  | "lenders";

/** One dated record that names the person: a permit, a zoning case or a tax appeal. */
export interface ProfessionalJob {
  date: string;
  datePrecision: "day" | "month" | "year";
  /** What was done, in the record's words. */
  what: string;
  /** The kind of record in words that never hold a name, for the list shown before names are. */
  kind?: string;
  /** For an owner who ran the job: that they held the deed then, and who else the permit lists. */
  note?: string;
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
  /** The newest sale, when the State's filing for it was read and does not say who handled the closing. */
  unnamedClosing?: { date: string; escrow?: string };
  /** Retrieval status: successful empty results are available, not partial. Pending ones are still being looked up. */
  sourceCoverage: Record<string, { status: "available" | "partial" | "unavailable" | "pending" }>;
}

/** What may be shown before the names are: the trade, the kind of work and the year. */
export interface ProfessionalPreview {
  found: number;
  firstYear: number | null;
  lastYear: number | null;
  groups: Array<{ label: string; rows: Array<{ role: string; work: string[]; year: string; records: number }> }>;
  /** Sources that did not fully answer. With nothing found, these mean "not checked", never "none". */
  unchecked: string[];
}
const SOURCES: Record<string, string> = { permits: "building permits", zoning: "City Council zoning records", zba: "Zoning Board decisions", taxAppeals: "Board of Review appeals", assessorAppeals: "Assessor appeals", surveys: "filed surveys" };

/** Built field by field, so a name, firm, city, permit number or work description can never slip through. */
export function previewOf(record: ProfessionalRecord): ProfessionalPreview {
  const groups = record.groups.filter((group) => group.key !== "lenders").map((group) => ({
    label: group.label,
    rows: group.entries.map((entry) => ({
      role: entry.role, work: Array.from(new Set(entry.jobs.map((job) => job.kind ?? "Public record"))).slice(0, 3),
      year: entry.lastSeen.slice(0, 4), records: entry.recordCount,
    })),
  }));
  return {
    found: groups.reduce((sum, group) => sum + group.rows.length, 0), firstYear: record.firstYear, lastYear: record.lastYear, groups,
    unchecked: Object.entries(record.sourceCoverage).flatMap(([key, source]) => SOURCES[key] && source.status !== "available" ? [SOURCES[key]] : []),
  };
}
