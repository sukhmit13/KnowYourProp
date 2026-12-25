/**
 * Appeals decided by the Cook County Assessor: the stage before the Board of Review.
 * Read from 2021 on. The county says its earlier years are sparse and lack the filer,
 * type and reason.
 */
export const ASSESSOR_APPEALS_SINCE = 2021;
export const ASSESSOR_APPEALS_URL = "https://datacatalog.cookcountyil.gov/d/y282-6ig3";

export interface AssessorAppeal {
  taxYear: number;
  caseNumber: string;
  appealType: string;
  /** The county's word: open, pending, closed, closed pending c of e. */
  caseStatus: string;
  /** The county's word: "change" or "no change". Empty until decided. */
  decision: string;
  mailedLand: number | null;
  mailedBuilding: number | null;
  mailedTotal: number | null;
  certifiedLand: number | null;
  certifiedBuilding: number | null;
  certifiedTotal: number | null;
  reasons: string[];
  /** Whoever the county lists as filing: an attorney, another agent or the taxpayer. */
  filedBy: string | null;
}

const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const amount = (value: unknown) => value === undefined || value === null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);

/** One entry per case, newest first. */
export function readAssessorAppeals(rows: Record<string, unknown>[]): AssessorAppeal[] {
  return rows.map(row => ({
    taxYear: Number(row.year), // The county writes some years as "2026.0".
    caseNumber: text(row.case_no),
    appealType: text(row.appeal_type),
    caseStatus: text(row.status).toLowerCase(),
    decision: text(row.change).toLowerCase(),
    mailedLand: amount(row.mailed_land), mailedBuilding: amount(row.mailed_bldg), mailedTotal: amount(row.mailed_tot),
    certifiedLand: amount(row.certified_land), certifiedBuilding: amount(row.certified_bldg), certifiedTotal: amount(row.certified_tot),
    reasons: Array.from(new Set([row.reason_desc1, row.reason_desc2, row.reason_desc3].map(text).filter(Boolean))),
    filedBy: text(row.agent_name) || null,
  })).filter(appeal => appeal.taxYear >= ASSESSOR_APPEALS_SINCE)
    .sort((a, b) => b.taxYear - a.taxYear || b.caseNumber.localeCompare(a.caseNumber));
}

export type AssessorOutcome = { kind: "reduced" | "increase" | "none" | "open" | "unknown"; label: string };

/** Says "Reduced" only when the county recorded a change and its two values show it. */
export function assessorOutcome(appeal: AssessorAppeal): AssessorOutcome {
  if (appeal.caseStatus === "open" || appeal.caseStatus === "pending") return { kind: "open", label: "Open" };
  if (appeal.decision === "no change") return { kind: "none", label: "No change" };
  if (appeal.decision !== "change") return { kind: "unknown", label: "Decision not recorded" };
  const difference = appeal.mailedTotal === null || appeal.certifiedTotal === null ? 0 : appeal.mailedTotal - appeal.certifiedTotal;
  const money = `$${Math.abs(Math.round(difference)).toLocaleString("en-US")}`;
  if (difference > 0) return { kind: "reduced", label: `Reduced ${money}` };
  if (difference < 0) return { kind: "increase", label: `Increased ${money}` };
  return { kind: "unknown", label: "Change recorded, amount not shown" };
}

/** Tax years with a reduction. Several cases in one year repeat the same reduction, so years are counted. */
export const assessorReducedYears = (appeals: AssessorAppeal[]) =>
  Array.from(new Set(appeals.filter(appeal => assessorOutcome(appeal).kind === "reduced").map(appeal => appeal.taxYear)));
