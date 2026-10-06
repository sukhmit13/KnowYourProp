export interface CompetitorHistoryInput {
  name: string;
  address: string;
  projectUse: string;
  licenseNumber?: string;
}

export type CompetitorHistoryReason =
  | "none"
  | "incomplete"
  | "useUnsupported"
  | "noUniqueMatch"
  | "noStartDate"
  | "ambiguousUnit"
  | "undatedRecords"
  | "overlappingDates";

export interface CompetitorHistoryResult {
  classification: "additional" | "replacement" | "unknown";
  reason: CompetitorHistoryReason;
  firstLicenseDate: string | null;
  previousBusinesses: string[];
  detail: string;
  sourceUrl: string;
  checkedAt: string;
}
