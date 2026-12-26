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
/** How many days an answer holds before opening the report looks it up again. */
export const LISTING_FRESH_DAYS: Record<MarketState, number> = {
  for_sale: 1, for_lease: 1, under_contract: 1, // can change any day
  not_listed: 7, // could be listed
  sold: 30, // settled, unless it is put back on the market
};
/** How long an on-market answer stands while later lookups find no listing at all. */
const UNCONFIRMED_DAYS = 14;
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

type CountySales = Array<{ saleDate?: string | null }> | null | undefined;
const SALE_CLAIM = /\b(?:last )?sold\s+(?:on|in|for|date|price|:|\$|\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(?:last|closed|recent) sale\b|\bsale (?:date|price|closed)\b/i;
const withoutSaleSentences = (text: unknown) => typeof text !== "string" ? text ?? null
  : text.split(/(?<=[.;!?])\s+/).filter(sentence => !SALE_CLAIM.test(sentence)).join(" ") || null;

/**
 * A listing as the report may repeat it. Listing pages carry cards for nearby homes, and a web search can read a
 * neighbor's "Sold" as this property's. So a sale counts only when the county has a deed near that date, or when
 * earlier checks saw this property on the market. Anything else is left out of every report, PDF and AI answer.
 */
export function listingAsShown<T>(snapshot: T, countySales?: CountySales): T {
  const s = snapshot as any;
  if (!s?.status || s.status === "active") return snapshot;
  const text = String(s.statusLabel ?? ""), labelled = /\bsold\b/i.test(text);
  const claims = [s.whyHistorical, s.remarksSummary, ...(s.keyFacts ?? [])].some(line => SALE_CLAIM.test(String(line ?? "")));
  if (!s.soldDate && s.soldPrice == null && !labelled && !claims) return snapshot;
  const sold = dateRange(s.soldDate) ?? (labelled ? dateRange(text) : null);
  if (sold && (s.wasOnMarket || inCounty(sold, countySales))) return snapshot;
  return {
    ...s, soldDate: null, soldPrice: null, statusLabel: labelled ? "Off market" : s.statusLabel,
    whyHistorical: withoutSaleSentences(s.whyHistorical), remarksSummary: withoutSaleSentences(s.remarksSummary),
    keyFacts: (s.keyFacts ?? []).filter((fact: string) => !SALE_CLAIM.test(fact)),
  };
}

const inCounty = (sold: { from: number; to: number }, countySales: CountySales) => !!countySales?.some((sale) => {
  const deed = Date.parse(String(sale.saleDate ?? ""));
  return deed >= sold.from - DEED_SLACK_DAYS * DAY && deed <= sold.to + DEED_SLACK_DAYS * DAY;
});

/**
 * `countySales` is the parcel's recorded sale history. Leave it undefined when that
 * lookup did not answer: "not recorded yet" is only said when the records were read.
 */
export function marketStatus(listing: any, countySales?: CountySales, now = Date.now()): MarketStatus | null {
  if (!listing?.status) return null;
  const snapshot: any = listingAsShown(listing, countySales);
  const text = String(snapshot.statusLabel ?? "");
  const asking = money(snapshot.listPrice);
  const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });
  const unconfirmed = snapshot.unconfirmedAt && `not found again on ${shortDay(snapshot.unconfirmedAt)}`;
  const base = { sourceName: snapshot.sourceName ?? null, sourceUrl: snapshot.sourceUrl ?? null, checkedAt: snapshot.checkedAt ?? null };

  if (snapshot.status === "active") {
    const lease = /\b(lease|rent)/i.test(text) && !/\bsale\b/i.test(text);
    return { ...base, state: lease ? "for_lease" : "for_sale", label: lease ? "For lease" : "For sale", detail: join(asking && `asking ${asking}`, unconfirmed) };
  }
  if (snapshot.status === "pending") {
    return { ...base, state: "under_contract", label: "Under contract", detail: join(/contingent/i.test(text) && "contingent", asking && `asking ${asking}`, unconfirmed) };
  }

  const sold = snapshot.status === "off_market" ? dateRange(snapshot.soldDate) ?? (/\bsold\b/i.test(text) ? dateRange(text) : null) : null;
  // Judged from the day it was looked up, so a saved report keeps the status it was given.
  const asOf = Date.parse(snapshot.checkedAt ?? "") || now;
  if (sold && sold.from <= asOf && asOf - sold.to <= RECENT_SALE_DAYS * DAY) {
    const recorded = inCounty(sold, countySales);
    const when = new Date(sold.from).toLocaleDateString("en-US", { month: "short", day: sold.from === sold.to ? "numeric" : undefined, year: "numeric", timeZone: "UTC" });
    return {
      ...base, state: "sold", label: `${recorded ? "Sold" : "Reported sold"} ${when}`,
      detail: join(money(snapshot.soldPrice), !!countySales && (recorded ? "also in county sale records" : "not in county sale records yet")),
    };
  }
  return { ...base, state: "not_listed", label: snapshot.unverifiedUrl ? "Listing not confirmed" : "No current listing found", detail: null };
}

export const isOnMarket = (status: MarketStatus | null) => !!status && ["for_sale", "for_lease", "under_contract"].includes(status.state);

const lastLooked = (snapshot: any) => Math.max(Date.parse(snapshot?.checkedAt ?? "") || 0, Date.parse(snapshot?.unconfirmedAt ?? "") || 0);

export function listingNeedsRecheck(snapshot: any, now = Date.now()): boolean {
  const status = marketStatus(snapshot);
  return !status || now - lastLooked(snapshot) >= (snapshot.unverifiedUrl ? 1 : LISTING_FRESH_DAYS[status.state]) * DAY;
}

/** The most recently looked-up answer among reports on one address. */
export const newestListing = (snapshots: any[]) => snapshots.filter(Boolean).sort((x, y) => lastLooked(y) - lastLooked(x))[0] ?? null;

/**
 * A web search can simply miss a page. One empty search does not erase "Under contract":
 * the last real answer stays, says it was not found again, and lapses after two weeks.
 */
export function reconcileListing<T extends { status: string; checkedAt: string }>(previous: T | null, found: T): T & { unconfirmedAt?: string } {
  const wasOnMarket = previous?.status === "active" || previous?.status === "pending";
  if (!previous || !wasOnMarket || found.status !== "not_found") return found;
  const age = Date.parse(found.checkedAt) - Date.parse(previous.checkedAt);
  return age < UNCONFIRMED_DAYS * DAY ? { ...previous, unconfirmedAt: found.checkedAt } : found;
}
