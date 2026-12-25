/** One plain reading of a saved listing lookup, used by the report page, PDF, Insight Report and chat. */
export type MarketState = "for_sale" | "for_lease" | "under_contract" | "sold" | "not_listed";

export interface MarketStatus {
  state: MarketState;
  label: string;
  /** What the label rests on: price, and whether county records show the sale yet. */
  detail: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  checkedAt: string | null;
}

const DAY = 24 * 60 * 60 * 1000;
/** A sale older than this is history, not the property's current status. */
const RECENT_SALE_DAYS = 365;
/** Sites often show the closing some days either side of the deed date. */
const DEED_SLACK_DAYS = 45;
/** A for-sale or under-contract answer this old is looked up again when the owner opens the report. */
export const LISTING_RECHECK_DAYS = 14;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Listing sites give a day, or only a month. Returns the first and last day it could mean. */
function dateRange(text: string | null | undefined): { from: number; to: number } | null {
  const value = String(text ?? "").trim();
  const range = (year: number, month: number, day?: number) => {
    if (month < 0 || month > 11 || (day !== undefined && (day < 1 || day > 31))) return null;
    return day === undefined
      ? { from: Date.UTC(year, month, 1), to: Date.UTC(year, month + 1, 0) }
      : { from: Date.UTC(year, month, day), to: Date.UTC(year, month, day) };
  };
  let m = value.match(/\b(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/);
  if (m) return range(+m[1], +m[2] - 1, m[3] ? +m[3] : undefined);
  m = value.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return range(+m[3], +m[1] - 1, +m[2]);
  m = value.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})\b/i);
  return m ? range(+m[3], MONTHS.indexOf(m[1].toLowerCase()), m[2] ? +m[2] : undefined) : null;
}

const money = (value: unknown) => typeof value === "number" && value > 0 ? `$${Math.round(value).toLocaleString("en-US")}` : null;
const join = (...parts: Array<string | null | false>) => parts.filter(Boolean).join(" · ") || null;

/**
 * `countySales` is the parcel's recorded sale history. Leave it undefined when that
 * lookup did not answer: "not recorded yet" is only said when the records were read.
 */
export function marketStatus(snapshot: any, countySales?: Array<{ saleDate?: string | null }> | null, now = Date.now()): MarketStatus | null {
  if (!snapshot?.status) return null;
  const text = String(snapshot.statusLabel ?? "");
  const asking = money(snapshot.listPrice);
  const base = { sourceName: snapshot.sourceName ?? null, sourceUrl: snapshot.sourceUrl ?? null, checkedAt: snapshot.checkedAt ?? null };

  if (snapshot.status === "active") {
    const lease = /\b(lease|rent)/i.test(text) && !/\bsale\b/i.test(text);
    return { ...base, state: lease ? "for_lease" : "for_sale", label: lease ? "For lease" : "For sale", detail: asking && `asking ${asking}` };
  }
  if (snapshot.status === "pending") {
    return { ...base, state: "under_contract", label: "Under contract", detail: join(/contingent/i.test(text) && "contingent", asking && `asking ${asking}`) };
  }

  const sold = snapshot.status === "off_market" ? dateRange(snapshot.soldDate) ?? (/\bsold\b/i.test(text) ? dateRange(text) : null) : null;
  // Judged from the day it was looked up, so a saved report keeps the status it was given.
  const asOf = Date.parse(snapshot.checkedAt ?? "") || now;
  if (sold && sold.from <= asOf && asOf - sold.to <= RECENT_SALE_DAYS * DAY) {
    const recorded = countySales?.some((sale) => {
      const deed = Date.parse(String(sale.saleDate ?? ""));
      return deed >= sold.from - DEED_SLACK_DAYS * DAY && deed <= sold.to + DEED_SLACK_DAYS * DAY;
    });
    const when = new Date(sold.from).toLocaleDateString("en-US", { month: "short", day: sold.from === sold.to ? "numeric" : undefined, year: "numeric", timeZone: "UTC" });
    return {
      ...base, state: "sold", label: `Sold ${when}`,
      detail: join(money(snapshot.soldPrice), !!countySales && (recorded ? "also in county sale records" : "not in county sale records yet")),
    };
  }
  return { ...base, state: "not_listed", label: "No current listing found", detail: null };
}

/** Only a property that was on the market can have moved since; a sold or unlisted one is left alone. */
export function listingNeedsRecheck(snapshot: any, now = Date.now()): boolean {
  if (snapshot?.status !== "active" && snapshot?.status !== "pending") return false;
  return !(now - Date.parse(snapshot.checkedAt ?? "") < LISTING_RECHECK_DAYS * DAY);
}
