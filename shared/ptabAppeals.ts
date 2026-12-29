/** Appeals to the State's Property Tax Appeal Board (PTAB), the step after the County's Board of Review. */
export const PTAB_SEARCH = "https://www.ptab.illinois.gov/asi/";
export const PTAB_SINCE = 2000;

export interface PtabCase {
  taxYear: number;
  docket: string;
  /** Assessed values for this PIN alone. The state's is empty until it decides, and in cases closed without one. */
  boardTotal: number | null;
  stateTotal: number | null;
  closed: string | null;
  reason: string | null;
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const ptabCaseUrl = (docket: string) => `${PTAB_SEARCH}property.asp?docketno=${encodeURIComponent(docket.replace(/^(?:19|20)(?=\d\d-)/, ""))}`;

export function ptabOutcome(c: PtabCase): { kind: "open" | "reduced" | "increase" | "none" | "unknown"; label: string } {
  if (!c.closed) return { kind: "open", label: "Open" };
  if (c.stateTotal === null || c.boardTotal === null) return { kind: "unknown", label: "Closed, no value listed" };
  const cut = c.boardTotal - c.stateTotal;
  return cut > 0 ? { kind: "reduced", label: `Reduced ${money(cut)}` } : cut < 0 ? { kind: "increase", label: `Increased ${money(-cut)}` } : { kind: "none", label: "No change" };
}

/** Plain lines for the Insight Report and the chat. */
export function ptabLines(cases: PtabCase[] | null | undefined): string[] {
  if (!cases) return ["State Property Tax Appeal Board (PTAB) cases could not be checked. Do not say there are none."];
  if (!cases.length) return ["No State Property Tax Appeal Board (PTAB) case is on file for this property."];
  const said = cases.slice(0, 3).map((c) => `tax year ${c.taxYear}: ${ptabOutcome(c).label}${c.boardTotal !== null && c.stateTotal !== null ? ` (assessed value ${money(c.boardTotal)} to ${money(c.stateTotal)})` : ""}`);
  return [
    `State Property Tax Appeal Board (PTAB) cases on file: ${cases.length}. Latest: ${said.join("; ")}. The County values in this report do not include PTAB changes.`,
    ...(cases.some((c) => !c.closed) ? ["A PTAB case is still open. A buyer can ask the seller who keeps any refund."] : []),
  ];
}
