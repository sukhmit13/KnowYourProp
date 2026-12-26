/**
 * The one published line for calling a place a childcare desert.
 *
 * Center for American Progress, "America's Child Care Deserts in 2018": more than three children
 * under 5 for every licensed slot, in places with more than 50 such children, leaving out
 * before- and after-school slots. No publisher sets a line for "underserved" or "adequate", so
 * neither word is used.
 */
export const DESERT_RATIO = 3;
export const DESERT_MIN_CHILDREN = 50;
export const DESERT_URL = "https://www.americanprogress.org/article/americas-child-care-deserts-2018/";
export type ChildcareStatus = "desert" | "not_desert" | "unknown";

export function classifyChildcare(childrenUnder5: number, licensedSlots: number): { childrenPerSlot: number | null; status: ChildcareStatus; statusLabel: string } {
  const ratio = licensedSlots > 0 ? childrenUnder5 / licensedSlots : null;
  const childrenPerSlot = ratio == null ? null : Math.round(ratio * 100) / 100;
  if (childrenUnder5 <= DESERT_MIN_CHILDREN) return { childrenPerSlot, status: "unknown", statusLabel: "Too few children under 5 to classify" };
  if (ratio == null) return { childrenPerSlot, status: "desert", statusLabel: "Childcare desert (no licensed slots)" };
  return ratio > DESERT_RATIO
    ? { childrenPerSlot, status: "desert", statusLabel: "Childcare desert" }
    : { childrenPerSlot, status: "not_desert", statusLabel: "Not a childcare desert" };
}

/** One decimal, or two when one would hide which side of the line it is on. */
export const ratioText = (ratio: number) => (ratio > DESERT_RATIO && ratio.toFixed(1) === "3.0" ? ratio.toFixed(2) : ratio.toFixed(1));

/** New centers it would take to reach a target number of children per slot. */
export function centersNeeded(children: number, slots: number, childrenPerSlot: number, slotsPerCenter: number) {
  const targetSlots = Math.ceil(children / childrenPerSlot), slotGap = Math.max(0, targetSlots - slots);
  return { targetSlots, slotGap, centers: Math.ceil(slotGap / slotsPerCenter) };
}

/** "6W TO 12Y" as the State writes it becomes "6 weeks to 12 years". */
export function agesText(ages: string): string {
  const unit: Record<string, string> = { W: "week", M: "month", Y: "year" };
  return ages.replace(/(\d+)\s*([WMY])\b/g, (_, n, u) => `${n} ${unit[u]}${n === "1" ? "" : "s"}`).replace(/\s+TO\s+/, " to ");
}
