/** "J14 Jeffery Jump" → "J14", "49B North Western" → "49B". Null when the name has no route number. */
export function busRouteNumber(name: string | null | undefined): string | null {
  return name?.trim().match(/^([A-Z]?\d+[A-Z]?)\b/i)?.[1].toUpperCase() ?? null;
}

const COMPASS: Record<string, string> = {
  NB: "Northbound", SB: "Southbound", EB: "Eastbound", WB: "Westbound",
  Northeast: "Northeast-bound", Northwest: "Northwest-bound", Southeast: "Southeast-bound", Southwest: "Southwest-bound",
};
export const directionName = (d: string | null | undefined) => (d && COMPASS[d]) || d || "One direction";

/** "2026-10" → "October 2026". */
export const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Percent change in average weekday riders: the latest 12 months against the same
 * months two years earlier. Only months counted in both years are used, so a station
 * that was closed or a route that is new is never compared across different seasons.
 * Null when fewer than nine months can be compared.
 */
export const changeFromTwoYearsAgo = (months: Record<string, { weekday: number }>, latest: string) => change(months, latest, (year) => year - 2);
/** The same, against the same months of 2019, the last full year before COVID. */
export const changeFrom2019 = (months: Record<string, { weekday: number }>, latest: string) => change(months, latest, () => 2019);
function change(months: Record<string, { weekday: number }>, latest: string, against: (year: number) => number): number | null {
  const [year, month] = latest.split("-").map(Number);
  let now = 0, then = 0, n = 0;
  for (let back = 0; back < 12; back++) {
    const d = new Date(Date.UTC(year, month - 1 - back, 1));
    const key = (y: number) => `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const a = months[key(d.getUTCFullYear())]?.weekday, b = months[key(against(d.getUTCFullYear()))]?.weekday;
    if (a && b) { now += a; then += b; n++; }
  }
  return n >= 9 ? Math.round(((now - then) / then) * 1000) / 10 : null;
}
