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

interface RecordedSale {
  saleDate?: string | null; salePrice?: number | null; docNo?: string | null; dateIsExact?: boolean; parcelsInSale?: number; multiParcelSale?: boolean;
  nonMarketDeed?: boolean; relatedParties?: boolean; saleKind?: string; deedType?: string | null; fromState?: boolean; recordUrl?: string;
}
type CountySales = RecordedSale[] | null | undefined;

/** Still seen for sale this long after a deed, the property is on the market again, or the deed was not that sale. */
const RELISTED_DAYS = 60;
/** A deed that does not end a listing: a gift, a family transfer, or a foreclosure moving the property to a lender. */
const notTheSale = (sale: RecordedSale) => !((sale.salePrice ?? 0) >= 10_000) || !!sale.nonMarketDeed || !!sale.relatedParties || sale.dateIsExact === false
  || /foreclosure|court/i.test(sale.saleKind ?? "") || /quit\s*-?claim|judicial|sheriff|selling officer|in lieu/i.test(sale.deedType ?? "");

/**
 * The recorded sale that ended a listing: on the same parcel, dated on or after the day the property was listed
 * (or, with no listing date, the day it was seen listed). The records settle it, whatever the listing sites still say.
 */
function saleSinceListed(s: any, sales: CountySales): RecordedSale | null {
  const onMarket = s.status === "active" || s.status === "pending";
  if (!(onMarket || s.wasOnMarket) || s.soldDate || isLease(s.statusLabel)) return null;
  const listed = dateRange(s.listedDate)?.to ?? Date.parse(String(s.detailsCheckedAt ?? s.checkedAt ?? "").slice(0, 10));
  const seen = onMarket ? Date.parse(s.checkedAt ?? "") : NaN;
  return (sales ?? []).filter((sale) => {
    const deed = Date.parse(String(sale.saleDate ?? "").slice(0, 10));
    return !notTheSale(sale) && deed >= listed && !(seen > deed + RELISTED_DAYS * DAY);
  }).sort((a, b) => String(b.saleDate).localeCompare(String(a.saleDate)))[0] ?? null;
}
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
  if (!s?.status) return snapshot;
  const ended = saleSinceListed(s, countySales);
  if (ended) {
    const { unconfirmedAt: _settled, ...rest } = s;
    const parcels = ended.parcelsInSale && ended.parcelsInSale > 1 ? ended.parcelsInSale : ended.multiParcelSale ? 2 : 1;
    return {
      ...rest, status: "off_market", statusLabel: "Sold", wasOnMarket: true, soldDate: String(ended.saleDate).slice(0, 10), soldPrice: ended.salePrice,
      soldRecord: { doc: ended.docNo ?? null, url: ended.recordUrl ?? null, state: !!ended.fromState, severalParcels: parcels > 1 },
    };
  }
  if (s.status === "active") return snapshot;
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
  const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });
  // A price the latest check did not see keeps the day it was last seen.
  const asking = money(snapshot.listPrice) && `${money(snapshot.listPrice)}${snapshot.priceSeenAt && snapshot.priceSeenAt !== snapshot.checkedAt ? ` when last seen on ${shortDay(snapshot.priceSeenAt)}` : ""}`;
  const unconfirmed = snapshot.unconfirmedAt && `not found again on ${shortDay(snapshot.unconfirmedAt)}`;
  const base = { sourceName: snapshot.sourceName ?? null, sourceUrl: snapshot.sourceUrl ?? null, checkedAt: snapshot.checkedAt ?? null };

  if (snapshot.status === "active") {
    const lease = isLease(text);
    return { ...base, state: lease ? "for_lease" : "for_sale", label: lease ? "For lease" : "For sale", detail: join(asking && `asking ${asking}`, unconfirmed) };
  }
  if (snapshot.status === "pending") {
    return { ...base, state: "under_contract", label: "Under contract", detail: join(/contingent/i.test(text) && "contingent", asking && `asking ${asking}`, unconfirmed) };
  }

  const sold = snapshot.status === "off_market" ? dateRange(snapshot.soldDate) ?? (/\bsold\b/i.test(text) ? dateRange(text) : null) : null;
  // Judged from the day it was looked up, so a saved report keeps the status it was given.
  const asOf = snapshot.soldRecord ? now : Date.parse(snapshot.checkedAt ?? "") || now;
  if (sold && sold.from <= asOf && asOf - sold.to <= RECENT_SALE_DAYS * DAY) {
    const recorded = inCounty(sold, countySales), record = snapshot.soldRecord;
    const when = new Date(sold.from).toLocaleDateString("en-US", { month: "short", day: sold.from === sold.to ? "numeric" : undefined, year: "numeric", timeZone: "UTC" });
    return {
      ...base, ...(record ? { sourceName: record.url ? "Illinois transfer filing" : "Cook County sale records", sourceUrl: record.url } : {}),
      state: "sold", label: `${recorded ? "Sold" : "Reported sold"} ${when}`,
      detail: join(money(snapshot.soldPrice), record?.severalParcels && "one price for several parcels", record?.state ? "from the state's transfer filing" : !!countySales && (recorded ? "also in county sale records" : "not in county sale records yet")),
    };
  }
  return { ...base, state: "not_listed", label: snapshot.unverifiedUrl ? "Listing not confirmed" : "No current listing found", detail: null };
}

/** What a second, independent source says about a listing the web search found. */
export interface SecondSource {
  name: "RentCast";
  kind: "sale" | "lease";
  /** "none": it has no listing for this address. "unavailable": it did not answer. */
  state: "active" | "inactive" | "none" | "unavailable";
  price: number | null;
  listedDate: string | null;
  /** The last day it saw the listing on the market. It looks at every listing daily. */
  lastSeenAt: string | null;
  checkedAt: string;
  /** What the listing says about the home. Never the agent's or office's name or contact details. */
  home?: { mls: string | null; propertyType: string | null; beds: number | null; baths: number | null; squareFeet: number | null; lotSquareFeet: number | null; yearBuilt: number | null; hoaMonthly?: number | null; daysOnMarket: number | null };
}
export const isLease = (label: unknown) => /\b(lease|rent)/i.test(String(label ?? "")) && !/\bsale\b/i.test(String(label ?? ""));

/** Older than this, a listing status is not repeated at the top of a report. */
const HEADER_FRESH_MS = DAY;
/** RentCast reads each listing daily; two days allows for the hour of its run. */
const SEEN_DAYS = 2;
/** With no listing date to compare, a deed this recent could be the listing's own closing. */
const RECENT_DEED_DAYS = 90;

export interface HeaderListing { label: string; price: string | null; checkedAt: string | null }

/**
 * The top of a report states a listing status only when it is proven; otherwise it says nothing and `why` tells the
 * Active Listing section what was missing. For sale or for lease: checked within a day, two sources agree, and no deed
 * was recorded since it was listed. Sold: the county has the deed. The price: both sources give the same one.
 */
export function headerListing(saved: any, countySales?: CountySales, now = Date.now()): { shown: HeaderListing | null; why: string | null } {
  const listing: any = listingAsShown(saved, countySales);
  const status = marketStatus(listing, countySales, now);
  const no = (why: string | null) => ({ shown: null, why });
  if (!status || status.state === "not_listed") return no(null);
  if (status.state === "sold") {
    const sold = dateRange(listing.soldDate) ?? dateRange(listing.statusLabel);
    if (!sold || !inCounty(sold, countySales)) return no("County records do not show this sale.");
    return now - sold.to > RECENT_SALE_DAYS * DAY ? no(null) : { shown: { label: status.label, price: listing.soldRecord && !listing.soldRecord.severalParcels ? money(listing.soldPrice) : null, checkedAt: null }, why: null };
  }
  const age = now - (Date.parse(listing.checkedAt ?? "") || 0);
  if (listing.unconfirmedAt) return no("The latest search did not find this listing again.");
  if (age > HEADER_FRESH_MS) return no("This was last checked more than a day ago.");
  if (status.state === "under_contract") return no("Only one source reports contracts.");

  const second: SecondSource | undefined = listing.secondSource;
  const kind = status.state === "for_lease" ? "lease" : "sale";
  if (listing.onlySecondSource) return no("RentCast, which rereads listings daily, shows it for sale. Our web search did not confirm it.");
  if (!second || second.kind !== kind || second.state === "unavailable" || now - Date.parse(second.checkedAt) > HEADER_FRESH_MS)
    return no("A second source could not be checked.");
  if (second.state !== "active" || !seenLately(second, now))
    return no(second.state === "none" ? "A second source has no listing for this address."
      : "A second source no longer shows it on the market.");
  if (kind === "sale") {
    if (!countySales) return no("County sale records could not be checked.");
    const listed = [listing.listedDate, second.listedDate].map((d) => dateRange(d)?.from ?? NaN).filter((d) => !Number.isNaN(d));
    const since = listed.length ? Math.min(...listed) : now - RECENT_DEED_DAYS * DAY;
    if (countySales.some((sale) => Date.parse(String(sale.saleDate ?? "")) >= since))
      return no("County records show a sale since it was listed.");
  }
  const priceNow = (listing.priceSeenAt ?? listing.checkedAt) === listing.checkedAt;
  return { shown: { label: status.label, price: priceNow && second.price === listing.listPrice ? money(listing.listPrice) : null, checkedAt: listing.checkedAt }, why: null };
}

export const isOnMarket = (status: MarketStatus | null) => !!status && ["for_sale", "for_lease", "under_contract"].includes(status.state);

const lastLooked = (snapshot: any) => Math.max(Date.parse(snapshot?.checkedAt ?? "") || 0, Date.parse(snapshot?.unconfirmedAt ?? "") || 0);

const HIDDEN_ADDRESSES_SINCE = Date.parse("2026-12-28T02:51:00Z");

export function listingNeedsRecheck(snapshot: any, now = Date.now()): boolean {
  const status = marketStatus(snapshot);
  // Said before the check could recognize a listing whose address is hidden: looked up once more, not held for the week.
  if (status?.state === "not_listed" && snapshot.sourceUrl && lastLooked(snapshot) < HIDDEN_ADDRESSES_SINCE && now >= HIDDEN_ADDRESSES_SINCE) return true;
  return !status || now - lastLooked(snapshot) >= (snapshot.unverifiedUrl ? 1 : LISTING_FRESH_DAYS[status.state]) * DAY;
}

/** "Not listed", a listing the latest search did not find again, or one only the second source has: that source is asked before it is repeated. */
export const secondSourceDoubts = (snapshot: any, now = Date.now()) =>
  snapshot?.status === "active" && (!!snapshot.unconfirmedAt || !!snapshot.onlySecondSource) && !isLease(snapshot.statusLabel) || ["off_market", "not_found"].includes(snapshot?.status) && marketStatus(snapshot, undefined, now)?.state === "not_listed";
export const seenLately = (second: SecondSource, now: number) => now - Date.parse(second.lastSeenAt ?? "") <= SEEN_DAYS * DAY;
/** The sale a page reports closed this very listing; the second source just has not caught up. */
export const saleInListing = (soldDate: unknown, second: SecondSource) => {
  const sold = dateRange(soldDate as string);
  return !!sold && (!second.listedDate || sold.to >= Date.parse(second.listedDate));
};

/** A sold home whose page did not say how long it was listed: the second source is asked once, since it keeps past listings. */
export const wantsTimeListed = (snapshot: any) => snapshot?.status === "off_market" && !!snapshot.soldDate && snapshot.daysOnMarket == null && !isLease(snapshot.statusLabel);

/** Days from the listing date to the sale, only when that date comes before the sale and within two years of it. */
export function daysToSale(soldDate: unknown, second: SecondSource | null | undefined): number | null {
  const sold = dateRange(soldDate as string), listed = Date.parse(second?.listedDate ?? "");
  // A sale known only by its month has no day to count to.
  if (!sold || sold.from !== sold.to || !(listed <= sold.to) || second?.kind !== "sale") return null;
  const days = Math.round((sold.to - listed) / DAY);
  return days <= 730 ? days : null;
}

/** A listing saved before second sources were asked, or whose second source did not answer, asks only that again. */
export function needsSecondSource(snapshot: any, now = Date.now()): boolean {
  if (!secondSourceDoubts(snapshot, now) && !wantsTimeListed(snapshot) && (snapshot?.status !== "active" || snapshot.unconfirmedAt)) return false;
  const second = snapshot.secondSource;
  // Saved before the second source's facts about the home were kept.
  if (snapshot.onlySecondSource && second?.state === "active" && !second.home) return true;
  return !second || second.state === "unavailable" && now - (Date.parse(second.checkedAt) || 0) >= 10 * 60_000;
}

/** The most recently looked-up answer among reports on one address. */
export const newestListing = (snapshots: any[]) => snapshots.filter(Boolean).sort((x, y) => lastLooked(y) - lastLooked(x))[0] ?? null;

/**
 * A web search can simply miss a page. One empty search does not erase "Under contract":
 * the last real answer stays in the Active Listing section, says it was not found again, and lapses after two weeks.
 */
export function reconcileListing<T extends { status: string; checkedAt: string }>(previous: T | null, found: T): T & { unconfirmedAt?: string } {
  const wasOnMarket = previous?.status === "active" || previous?.status === "pending";
  if (!previous || !wasOnMarket || found.status !== "not_found") return found;
  const age = Date.parse(found.checkedAt) - Date.parse(previous.checkedAt);
  return age < UNCONFIRMED_DAYS * DAY ? { ...previous, unconfirmedAt: found.checkedAt } : found;
}
