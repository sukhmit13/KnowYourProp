/** What underpinning alone has cost on houses and small residential buildings, from City permits that cover nothing else. */
import type { FoundationCosts } from "../shared/additionCheck";
import { askCounty } from "./askCounty";
import { MONTHLY_DAYS, remember } from "./sharedCache";

const PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
const YEARS = 5, FEWEST = 10;
/** A few applicants write $1. */
const REAL_COST = 2_000;

/** The permit is for underpinning a house or small residential building and nothing more, so its cost is the cost of that work. */
export function underpinningOnly(row: { work_description?: string; permit_type?: string }): boolean {
  const work = String(row.work_description ?? "").toUpperCase();
  return /RENOVATION/i.test(row.permit_type ?? "") && /UNDER[ -]?PIN/.test(work)
    && /(UNDER[ -]?PIN\w*|FOUNDATION)[^.]{0,40}\bONLY\b|\bONLY\b[^.]{0,60}(UNDER[ -]?PIN|FOUNDATION)/.test(work)
    && /SINGLE[- ]FAMILY|RESIDEN|R-?5\b|DWELLING/.test(work)
    && !/R-2\b|TOWN ?-?HO|MULTI|APARTMENT|COMMERCIAL|CHURCH|GARAGE|PORCH|BUILD ?-?OUT|LOWER|DIG|REVISION|ADDITIONAL ADDRESS|\bUNITS? \d|\b([4-9]|FOUR|FIVE|SIX)\)?\s*(\(\d\)\s*)?-?\s*STOR/.test(work);
}

export function summarize(rows: any[], now: Date): FoundationCosts | null {
  const costs = rows.filter(underpinningOnly).map((r) => Number(r.reported_cost)).filter((c) => c > REAL_COST).sort((a, b) => a - b);
  if (costs.length < FEWEST) return null;
  const at = (share: number) => { const i = (costs.length - 1) * share, lo = Math.floor(i); return Math.round(costs[lo] + (costs[Math.ceil(i)] - costs[lo]) * (i - lo)); };
  return { permits: costs.length, typical: at(0.5), low: at(0.25), high: at(0.75), years: YEARS, through: now.toISOString().slice(0, 10) };
}

/** One lookup for the whole site each month. */
export function getFoundationCosts(): Promise<FoundationCosts | null> {
  return remember("foundation-costs", ["chicago"], MONTHLY_DAYS, async () => {
    const now = new Date(), since = new Date(now);
    since.setFullYear(since.getFullYear() - YEARS);
    const text = "upper(work_description)";
    const response = await askCounty(`${PERMITS}?${new URLSearchParams({
      $select: "permit_type,work_description,reported_cost", $limit: "5000",
      $where: `issue_date>='${since.toISOString().slice(0, 10)}' AND (${text} like '%UNDERPIN%' OR ${text} like '%UNDER PIN%' OR ${text} like '%UNDER-PIN%')`,
    })}`);
    const rows = response.ok ? await response.json() : null;
    if (!Array.isArray(rows)) throw new Error(`City permits answered ${response.status}`);
    return summarize(rows, now);
  });
}
