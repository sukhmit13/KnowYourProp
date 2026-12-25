import { genuineSales, parseFlexDate, type SaleRowLike } from "./lienDistress";
import { saleFinancing } from "./recorderFilingDetails";

/** City permit statuses that mean the work stopped without being finished. */
export const STOPPED_PERMIT = /EXPIRED|SUSPENDED|REVOKED|CANCELL?ED/i;

/** The City's own status for a permit. It publishes none for easy permits, signs, scaffolding and a few others. */
export function permitStatus(permit: { status?: string | null; milestone?: string | null }) {
  const word = (text: string) => text.toLowerCase().replace(/^./, c => c.toUpperCase());
  const status = (permit.status ?? "").trim(), milestone = (permit.milestone ?? "").trim();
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
