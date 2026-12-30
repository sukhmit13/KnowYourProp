import { genuineSales, parseFlexDate, type SaleRowLike } from "./lienDistress";
import { saleFinancing } from "./recorderFilingDetails";

/** City permit statuses that mean the work stopped without being finished. */
export const STOPPED_PERMIT = /EXPIRED|SUSPENDED|REVOKED|CANCELL?ED/i;

/** The City's own status for a permit. It publishes none for easy permits, signs, scaffolding and a few others. */
export function permitStatus(permit: { status?: string | null; milestone?: string | null }) {
  const word = (text: string) => text.toLowerCase().replace(/^./, c => c.toUpperCase());
  let status = (permit.status ?? "").trim(), milestone = (permit.milestone ?? "").trim();
  // The City files a few hundred cancelled and expired permits under "complete". The milestone says what happened.
  if (/^complete/i.test(status) && STOPPED_PERMIT.test(milestone)) status = milestone;
  if (!status) return { label: "Status not published", tone: "none" as const, step: null };
  return {
    label: word(status),
    tone: STOPPED_PERMIT.test(status) ? "stopped" as const : /complete/i.test(status) ? "complete" as const : "active" as const,
    // "Suspended, suspended" adds nothing; "certificate of occupancy issued" does.
    step: milestone && milestone.toUpperCase() !== status.toUpperCase() ? word(milestone) : null,
  };
}

export type ViolationReading = "complied" | "likely_resolved" | "open" | "no_entry";
export interface ReadViolation { reading: ViolationReading; note: string | null; [field: string]: any }

/**
 * What a sale says about an older violation: the reading liens get. A sale with a
 * mortgage after it means it was likely taken care of. A cash sale, or no sale, says
 * nothing, however old it is. The City's own status is always kept beside this.
 */
export function readViolations(data: any, { sales, index, snap, isCondo = false, loansChecked }: {
  sales?: SaleRowLike[] | null; index?: any; snap?: any; isCondo?: boolean;
  /** False while, or if, the county mortgage search has not finished. */
  loansChecked: boolean;
}): ReadViolation[] {
  // Reports saved before December 2026 kept the older ones in a second list.
  const rows: any[] = [...(data?.violations ?? []), ...(data?.olderViolations ?? [])];
  const financing = saleFinancing(index, snap, sales);
  const lastSale = genuineSales(sales)[0] ?? null;
  return rows.map(row => {
    const status = String(row.violationStatus ?? "").toUpperCase();
    if (/^(COMPLIED|CLOSED)$/.test(status)) return { ...row, reading: "complied", note: null };
    const reading = status === "NO ENTRY" ? "no_entry" as const : "open" as const;
    const cited = parseFlexDate(String(row.violationDate ?? "").slice(0, 10));
    if (cited === null || !lastSale || lastSale.time <= cited) return { ...row, reading, note: null };
    // A condo unit's sale says nothing about a violation on the building.
    if (isCondo) return { ...row, reading, note: "On the building. A sale of this unit does not resolve it" };
    const financed = financing.find(sale => sale.time > cited && sale.financed);
    if (financed) return { ...row, reading: "likely_resolved", note: `Sold with a mortgage in ${financed.year}${financed.financed!.doc ? ` (document #${financed.financed!.doc})` : ""}` };
    return { ...row, reading, note: loansChecked ? `Sold in ${lastSale.year} with no mortgage found` : `Sold in ${lastSale.year}; mortgage search not finished` };
  });
}

export const countReadings = (rows: ReadViolation[]) => {
  const count = { complied: 0, likely_resolved: 0, open: 0, no_entry: 0 };
  for (const row of rows) count[row.reading]++;
  return count;
};

/* ── Whether permitted work began, stopped or finished ─────────────────────────────────────────── */

/** Violations written on a visit for a permit. Elevator visits are yearly checks of standing equipment, so they say nothing about new work. */
const isPermitVisit = (row: any) => /^permit$/i.test(row.inspectionCategory ?? "") && !/elevator/i.test(row.bureau ?? "")
  && !/^no entry$/i.test(row.violationStatus ?? "")
  // "Arrange for entry to inspect construction work": nobody got in.
  && row.violationCode !== "CN190020";
const STOP_ORDER_CODES = ["NC2051", "VT1080", "IR0061", "EV1010"];
const isStopOrder = (row: any) => STOP_ORDER_CODES.includes(row.violationCode) || /\bSTOP(?:PED)? (?:ALL )?(?:UNAUTHORIZED )?WORK\b/i.test(`${row.violationDescription ?? ""} ${row.comments ?? ""}`);
/** Easy permits, signs and scaffolding get no inspection of their own, and a visit years later was for something else. */
const VISIT_YEARS = 4;
const DAY = 86_400_000;
const isMajor = (p: any) => /RENOVATION|NEW CONSTRUCTION|WRECKING|DEMOLITION/i.test(p.permitType ?? "");
/** Tents and stages carry their own end date, so "suspended" or "expired" says nothing about them. */
const isTemporary = (p: any) => /\b(ERECTION STARTS|TENTS?|MOBILE STAGE)\b/i.test(p.workDescription ?? "");
const dayOf = (iso?: string | null) => String(iso ?? "").slice(0, 10);
export const inWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const closed = (row: any) => /^(complied|closed)$/i.test(row.violationStatus ?? "");
const list = (words: string[]) => Array.from(new Set(words.filter(Boolean).map(w => w.toLowerCase()))).join(" and ");

export interface StopOrder { date: string; closed: boolean; closedOn: string | null }
/** Stop work orders the City wrote up as violations, one per day, newest first. The City publishes no list of the orders themselves. */
export function stopOrders(violations: any[] | null | undefined): StopOrder[] {
  const days = new Map<string, any[]>();
  for (const row of violations ?? []) if (isStopOrder(row) && dayOf(row.violationDate)) days.set(dayOf(row.violationDate), [...(days.get(dayOf(row.violationDate)) ?? []), row]);
  return Array.from(days.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([date, rows]) => {
    const done = rows.every(closed);
    return { date, closed: done, closedOn: done ? rows.map(r => dayOf(r.statusDate)).sort().pop() || null : null };
  });
}
/** The City never writes down that an order was lifted. A permit issued later and marked complete is the nearest thing to it. */
export function stopOrderWords(order: StopOrder, permits?: any[] | null): string {
  const after = order.closed ? undefined : (permits ?? []).filter(p => dayOf(p.issueDate) > order.date && isMajor(p) && permitStatus(p).tone === "complete").sort((a, b) => dayOf(a.issueDate).localeCompare(dayOf(b.issueDate)))[0];
  return `Stop work order written up ${inWords(order.date)}. ${order.closed ? `The City marked it complied${order.closedOn ? ` ${inWords(order.closedOn)}` : ""}.`
    : `The City still lists it as open${after ? `, but it marks work under a later permit from ${inWords(dayOf(after.issueDate))} complete` : ""}.`}`;
}

export type WorkStage = "finished" | "stopped" | "began" | "unconfirmed" | "unpublished";
/**
 * What the records show about the work under one permit. An issued permit is never read as work done. The City publishes
 * a permit's status and the visits where an inspector wrote something up, but not the visits that passed.
 */
export function workDone(permit: any, permits: any[] | null | undefined, violations: any[] | null | undefined): { stage: WorkStage; note: string | null } {
  const issued = dayOf(permit.issueDate), city = permitStatus(permit), raw = String(permit.status ?? "").toUpperCase(), milestone = String(permit.milestone ?? "").toUpperCase();
  const inspected = (p: any) => !!String(p.status ?? "").trim() || !!p.fromCounty;
  if (isTemporary(permit)) return { stage: "unpublished", note: null };
  // The City doesn't say which permit a visit was for, so it goes with the newest one issued before it.
  const visits = !issued || !inspected(permit) ? [] : (violations ?? []).filter(row => {
    const on = dayOf(row.violationDate);
    if (!isPermitVisit(row) || on < issued || Date.parse(on) - Date.parse(issued) > VISIT_YEARS * 365 * DAY) return false;
    return !(permits ?? []).some(p => p !== permit && inspected(p) && dayOf(p.issueDate) > issued && dayOf(p.issueDate) <= on);
  }).sort((a, b) => dayOf(b.violationDate).localeCompare(dayOf(a.violationDate)));
  const last = visits[0], seen = last ? `A City inspector visited for permitted work on ${inWords(dayOf(last.violationDate))}` : null;
  const left = visits.filter(row => !closed(row));
  const leftWords = left.length ? `The City still lists ${left.length === 1 ? "an item" : `${left.length} items`} from its ${list(left.map(r => r.bureau ?? ""))} inspection as open.` : null;
  if (city.tone === "complete") return { stage: "finished", note: [/OCCUPANCY ISSUED/.test(milestone) ? "The City issued the certificate of occupancy." : "The City marks this work complete.", leftWords].filter(Boolean).join(" ") };
  if (city.tone === "stopped") {
    const why = /REVOKED/.test(raw) ? "The City took this permit back." : /CANCEL/.test(`${raw} ${milestone}`) ? "This permit was cancelled."
      : /SUSPENDED/.test(raw) ? (last ? "Then the permit was suspended, which happens when no inspection is requested, or work stops, for a year." : "A permit is suspended when no inspection is requested within 180 days, or when work stops for a year.")
      : last ? "Then the permit expired, which happens when work stops for two years." : "A permit expires when work doesn't start within 540 days, or stops for two years.";
    // Some owners finish and never ask for the last inspection, so a lapsed permit is not proof that nothing was built.
    const lapsed = /SUSPENDED|EXPIRED/.test(`${raw} ${milestone}`) && !/CANCEL|REVOKED/.test(`${raw} ${milestone}`) ? " This record alone doesn't show how much was built." : "";
    return { stage: "stopped", note: `${seen ? `${seen}. ` : ""}${why}${lapsed}` };
  }
  if (/OCCUPANCY PENDING|FINAL INSPECTION|PROGRESS INSPECTIONS|POST CONSTRUCTION/.test(milestone)) return { stage: "began", note: `Work has begun. ${seen ? `${seen}. ` : ""}The City does not mark it complete.` };
  if (seen) return { stage: "began", note: `Work has begun. ${seen}, and the City does not mark it complete.` };
  if (city.tone === "none") return { stage: "unpublished", note: null };
  return { stage: "unconfirmed", note: /FEE DUE/.test(milestone) ? "Permit approved, fee still due. Work can't start until it is paid." : "Permit issued, construction not confirmed." };
}

/** The same facts for the assistant and the Insight Report. */
export function workLines(permitData: any, violationData: any): string[] {
  const permits = [...(permitData?.permits ?? []), ...(permitData?.olderPermits ?? [])].filter(p => dayOf(p.issueDate)).sort((a, b) => dayOf(b.issueDate).localeCompare(dayOf(a.issueDate)));
  const violations = [...(violationData?.violations ?? []), ...(violationData?.olderViolations ?? [])];
  const orders = stopOrders(violations), big = permits.filter(p => isMajor(p) && !isTemporary(p));
  if (!orders.length && !big.length) return [];
  return ["\nWAS THE PERMITTED WORK DONE (City permit status and inspections; an issued permit is not proof of work. Never say work was done, or not done, beyond what is written here. The City does not publish inspections that passed):",
    ...big.slice(0, 8).map(p => `  ${dayOf(p.issueDate)}, permit ${p.permitNumber}: ${String(p.workDescription ?? "").replace(/\s+/g, " ").slice(0, 160)}. City status: ${permitStatus(p).label}. ${workDone(p, permits, violations).note ?? ""}`.trimEnd()),
    ...orders.slice(0, 5).map(o => `  ${stopOrderWords(o, permits)}`)];
}
