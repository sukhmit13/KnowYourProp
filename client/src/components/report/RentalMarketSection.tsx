import { DEPOSIT_RULE_URL, SHORT_STAY_ADJUSTMENT_URL, SHORT_STAY_EXCEPTIONS, SHORT_STAY_LIMITS, SHORT_STAY_OPTIONS, SHORT_STAY_RULES_URL } from "@shared/ruleBook";
import { listingSearch, mapsSearch } from "@shared/mapLink";
import React from "react";
import { ALWAYS, byUnit, checkText, depositInMonths, monthlyCost, moveInCost, newerAd, priceCheck, rentalState, said, STATE_LABEL, TOPICS, type RentalAd, type RentalAds } from "@shared/rentalAds";
import type { LocationFacts } from "@shared/schema";
import type { AreaCheck } from "@shared/officialAreas";
import type { ShortTermRentalRules } from "@shared/shortTermRental";
import type { FairMarketRentData } from "@/hooks/use-runs";
import { buildSubsectionNumbers, KypSubhead } from "./AccordionSection";
import { RuleNotice, useRuleFlags } from "./RuleNotice";
import { ownerException, PROPOSALS_CHECKED, RENTAL_PROPOSALS, RENTAL_RULES, SHORT_STAY_TAX_URL, STATE_FEE_LAW_URL } from "@shared/rentalRules";
import { Out } from "./ZoningBlocks";
import { RENT_LIMIT, apartmentRents, bathLabel, byBath, bathGap, rentWhere, sameBaths, usualBaths, type RentGroup, type RentRow, type TooFew } from "@shared/rentByType";
import { CommercialLeases, readableLeases } from "./CommercialLeases";

const money = (value: unknown) => {
  const n = value == null || value === "" ? NaN : Number(value);
  return Number.isFinite(n) ? `$${Math.round(n).toLocaleString("en-US")}` : "—";
};
const rate = (value: number) => `$${Number(value).toFixed(2).replace(/\.00$/, "")}`;
const date = (value: string | number | null | undefined, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
  // Date-only values are calendar days, not moments in the reader's time zone.
  value ? new Date(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value).toLocaleDateString("en-US", options) : "—";
const beds = (n: number) => (n === 0 ? "Studio" : `${n} bedroom${n === 1 ? "" : "s"}`);
const count = (n: number | null | undefined, noun: string) => (n == null ? null : `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`);

const listedOn = (item: any) => item.listedDate || item.removedDate || null;

/** Each unit's newest listing, in unit order. A unit RentCast has never seen listed is simply not here. */
export function lastByUnit(items: any[]): any[] {
  const newest = new Map<string, any>();
  for (const item of items) {
    const unit = item.unit ?? "", held = newest.get(unit);
    if (!held || (Date.parse(listedOn(item)) || 0) > (Date.parse(listedOn(held)) || 0)) newest.set(unit, item);
  }
  // A listing with no unit number goes last: it cannot be tied to any one unit.
  return Array.from(newest.values()).sort((a, b) => Number(!a.unit) - Number(!b.unit) || String(a.unit).localeCompare(String(b.unit), "en-US", { numeric: true }));
}

/** The other units' newest rents from the past two years: the closest comps there are. Units of the size asked about first, then newest first. */
export function buildingComps(items: any[], now: number): any[] {
  const own = items.find((item) => item.matchScope === "unit"), size = own?.bedrooms ?? null;
  return lastByUnit(items).filter((item) => item.unit && item.formattedAddress && item.matchScope !== "unit" && now - Date.parse(listedOn(item) ?? "") <= 730 * 86_400_000)
    .sort((a, b) => Number(b.bedrooms === size) - Number(a.bedrooms === size) || (a.bedrooms ?? 99) - (b.bedrooms ?? 99) || Date.parse(listedOn(b)) - Date.parse(listedOn(a)));
}

const STATE_TONE = { up: "Ask if it's still available", again: "Another ad followed", rented: "Down 30 days, no new ad", recent: null, stale: null, off: null } as const;

function ListingTable({ items, all, ads, asOf, sales, unitRequested, testId }: { items: any[]; all: any[]; ads: RentalAd[]; asOf?: number; sales?: Array<string | null | undefined>; unitRequested?: string | null; testId: string }) {
  return <div className="kyp-tscroll"><table className="kyp-dtab" data-testid={testId}>
    <thead><tr><th>Unit</th><th>Layout</th><th>Asking rent</th><th>Status</th><th>Listed</th><th>Removed</th></tr></thead>
    <tbody>{items.map((item, i) => {
      const state = rentalState(item, all, { now: asOf, sales, ads }), check = priceCheck(item, ads, asOf);
      return <tr key={`${item.unit}-${item.listedDate}-${item.price}-${i}`}>
        <td>{item.unit ? `Unit ${item.unit}` : "Unit not given"}{unitRequested && item.unit && <span className="why">{item.matchScope === "unit" ? "This unit" : "Same building"}</span>}</td>
        <td>{[item.bedrooms != null ? (item.bedrooms === 0 ? "Studio" : `${item.bedrooms} bd`) : null, item.bathrooms != null ? `${item.bathrooms} ba` : null, item.squareFootage ? `${item.squareFootage.toLocaleString("en-US")} sf` : null].filter(Boolean).join(" · ") || "—"}</td>
        <td className="hero">{money(item.price)}/mo{check && <span className="why">{checkText(check)}</span>}</td>
        <td>{STATE_LABEL[state]}{STATE_TONE[state] && <span className="why">{STATE_TONE[state]}</span>}</td>
        <td>{date(item.listedDate)}</td>
        <td>{date(item.removedDate)}{item.daysOnMarket != null && <span className="why">{count(item.daysOnMarket, "day")} listed</span>}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}

const EVENT = { listed: "Listed", changed: "Price changed", removed: "Ad removed" } as const;
const isoDay = (value: string) => date(value);
/** What the ads for this home say, and each site's own dates and prices. */
export function RentalAdBlock({ ads, failed, onRetry }: { ads?: RentalAds | null; failed?: boolean; onRetry?: () => void }) {
  if (failed || ads?.status === "failed") return <div className="kyp-status-empty unknown">The rental ads couldn't be read.{onRetry && <> <button type="button" className="kyp-hlmore" onClick={onRetry}>Try again</button></>}</div>;
  if (ads?.status === "working") return <div className="kyp-status-empty unknown">Reading the rental ads for this address.</div>;
  if (!ads || ads.status !== "ready") return null;
  if (!ads.ads.length) return <div className="kyp-status-empty">No rental ad for this address was found on Zillow or Realtor.com. It may still be for rent somewhere else.</div>;
  return <div data-testid="rental-ads" style={{ marginTop: 14 }}>
    {byUnit(ads.ads).map((group) => {
      const read = group.some((ad) => ad.facts.length || ad.unclear.length), name = group[0].unit ? `Unit ${group[0].unit}` : "This home";
      return <React.Fragment key={group[0].unit ?? "home"}>
        <table className="kyp-dtab" data-testid="rental-ad" style={{ marginBottom: 14 }}>
          <thead><tr><th style={{ width: "32%" }}>{name}</th><th style={{ textAlign: "left" }}>What the ad says</th></tr></thead>
          <tbody>
            {group.map((ad) => <tr key={ad.site}><td><Out href={ad.url}>{ad.site} ↗</Out></td><td style={{ textAlign: "left" }}>{ad.rent != null ? `Last asking ${money(ad.rent)}/mo` : "No rent given"}<span className="why">{[ad.listed && `Listed ${isoDay(ad.listed)}`, ad.removed ? `ad removed ${isoDay(ad.removed)}` : "no removal shown"].filter(Boolean).join(", ")}</span></td></tr>)}
            {read && monthlyCost(group) && <tr data-testid="ad-monthly"><td>Monthly Cost</td><td style={{ textAlign: "left" }}>{monthlyCost(group)}</td></tr>}
            {read && moveInCost(group) && <tr data-testid="ad-move-in"><td>Cost to Move In</td><td style={{ textAlign: "left" }}>{moveInCost(group)}</td></tr>}
            {read ? (Object.keys(TOPICS) as (keyof typeof TOPICS)[]).map((topic) => {
              const text = said(group, topic);
              return text || ALWAYS.includes(topic) ? <tr key={topic}><td>{TOPICS[topic]}</td><td style={{ textAlign: "left" }}>{text ?? "Not mentioned, so ask"}{topic === "deposit" && depositInMonths(group) && <span className="why">{depositInMonths(group)}</span>}</td></tr> : null;
            }) : <tr><td>Details</td><td style={{ textAlign: "left" }}>No parking, laundry, pet or utility details from the past year</td></tr>}
          </tbody>
        </table>
        <details className="kyp-disclose" data-print-open><summary><span className="lbl">Prices and dates on each site</span><span className="chv" aria-hidden="true">▾</span></summary>
          <table className="kyp-dtab" data-testid="rental-ad-history"><thead><tr><th>Site</th><th>What happened</th><th>Date</th><th>Asking rent</th></tr></thead>
            <tbody>{group.flatMap((ad) => ad.history.map((e, i) => <tr key={`${ad.site}${i}`}><td>{ad.site}</td><td>{EVENT[e.event]}</td><td>{isoDay(e.date)}</td><td>{e.price != null ? `${money(e.price)}/mo` : "—"}</td></tr>))}</tbody></table>
        </details>
      </React.Fragment>;
    })}
    {ads.ads.some((ad) => ad.facts.some((f) => f.topic === "deposit" || f.topic === "fees" || f.topic === "prepaid")) && <p className="kyp-hsum" data-testid="deposit-note">
      A security deposit gets returned, less unpaid rent and damage. A move-in fee usually doesn't. The City gives most landlords 45 days after move-out to return a deposit, but not in owner-occupied buildings with six or fewer homes. <Out href={DEPOSIT_RULE_URL}>City summary ↗</Out>
    </p>}
    {ads.ads.some((ad) => ad.facts.some((f) => f.topic === "fees" && /\bapplication fees?\b/i.test(f.quote))) && <p className="kyp-hsum" data-testid="application-fee-note">
      State law caps most application fees at $50 for leases signed from January 1, 2027. <Out href={STATE_FEE_LAW_URL}>765 ILCS 705/35 ↗</Out>
    </p>}
    <p className="kyp-hsum">Read from Zillow and Realtor.com{ads.checkedAt && ` on ${date(ads.checkedAt)}`}. They're the landlord's claims, so get what matters in the lease.</p>
  </div>;
}

/** What a tenant can expect and what a landlord has to do, rule by rule, then what City Council has not voted on yet. */
export function LeaseRules({ homes }: { homes?: number | null }) {
  const passed = new Set(useRuleFlags().map((flag) => flag.record)), waiting = RENTAL_PROPOSALS.filter((p) => !passed.has(p.record)), exception = ownerException(homes);
  return <>
    <RuleNotice rules={/^rent-/} />
    <table className="kyp-dtab" data-testid="lease-rules">
      <thead><tr><th style={{ width: "30%" }}>Rule</th><th style={{ textAlign: "left" }}>What It Means</th></tr></thead>
      <tbody>{RENTAL_RULES.map((r) => <tr key={r.key}>
        <td>{r.rule}<span className="why">{r.since && <>{r.since}. </>}<Out href={r.source.url}>{r.source.label} ↗</Out></span></td>
        <td style={{ textAlign: "left" }}><b>Tenant:</b> {r.tenant}<br /><b>Landlord:</b> {r.landlord}</td>
      </tr>)}</tbody>
    </table>
    {exception && <p className="kyp-hsum" data-testid="lease-rules-exception">{exception}</p>}
    {waiting.length > 0 && <table className="kyp-dtab" data-testid="lease-proposals" style={{ marginTop: 14 }}>
      <thead><tr><th style={{ width: "30%" }}>Not Law Yet</th><th style={{ textAlign: "left" }}>What It Would Do</th></tr></thead>
      <tbody>{waiting.map((p) => <tr key={p.record}><td>{p.name}<span className="why"><Out href={p.url}>{p.record} ↗</Out></span></td><td style={{ textAlign: "left" }}>{p.would}</td></tr>)}</tbody>
    </table>}
    <p className="kyp-hsum">{waiting.length > 0 && <>City Council had not voted on {waiting.length === 1 ? "this" : "these"} as of {date(PROPOSALS_CHECKED)}. </>}This is a summary of public rules, not legal advice.</p>
  </>;
}

/** The usual bath count under the usual size, so a one-bath home is not read against two-bath rents. */
function UsualBaths({ row }: { row: RentRow }) {
  const baths = usualBaths(row);
  return baths ? <span className="why">usually {baths} ba</span> : null;
}
/** One size's rents again, by bath count. `gap` is how many columns, such as HUD's, say nothing about baths. */
function BathRows({ row, noun, gap = 0 }: { row: RentRow; noun: string; gap?: number }) {
  return <>{byBath(row).map((b) => <tr key={b.baths} data-testid={`rent-${noun}-${b.bedrooms}-${b.baths}ba`}>
    <td style={{ fontWeight: 400, paddingLeft: 14 }}>{bathLabel(b.baths!)}</td>
    <td>{money(b.medianRent)}<span className="why">{count(b.totalListings, noun)}</span></td>
    {gap > 0 && <td colSpan={gap} />}
    <td>{b.medianSqft ? `${b.medianSqft.toLocaleString("en-US")} sf` : "—"}</td>
  </tr>)}</>;
}
function FewRows({ few, noun, gap }: { few?: TooFew[]; noun: string; gap: number }) {
  return <>{(few ?? []).map((f) => <tr key={`few-${f.bedrooms}`}><td>{beds(f.bedrooms)}</td><td>Too few to say<span className="why">{count(f.listings.length, noun)} found</span></td><td colSpan={gap} /></tr>)}</>;
}

/** Each address behind the medians, so a reader can judge how alike the homes and their blocks are. */
function RentListings({ rows, noun, open }: { rows: Array<RentRow | TooFew>; noun: string; open?: number }) {
  return <>{rows.filter((row) => row.listings?.some((r) => r.address)).sort((a, b) => a.bedrooms - b.bedrooms).map((row) => <details key={row.bedrooms} className="kyp-disclose" data-testid={`rent-listings-${noun}-${row.bedrooms}`} {...(row.bedrooms === open ? { "data-print-open": true } : {})}>
    <summary><span className="lbl">{beds(row.bedrooms)}: the {count(row.listings!.length, noun)}</span><span className="chv" aria-hidden="true">▾</span></summary>
    <div className="kyp-tscroll"><table className="kyp-dtab">
      <thead><tr><th>Address</th><th>Asking rent</th><th>Baths & size</th></tr></thead>
      <tbody>{row.listings!.map((r, i) => <tr key={`${r.address}-${i}`}>
        <td><Out href={mapsSearch(r.address)}>{r.address!.replace(/, Chicago, IL.*$/i, "")}</Out>
          <span className="why">{[r.neighborhood, r.distanceMiles != null ? `${r.distanceMiles.toFixed(1)} mi` : null].filter(Boolean).join(", ")}</span><a className="kyp-findad" href={listingSearch(r.address!, "for rent")} target="_blank" rel="noopener noreferrer">Find the listing ↗</a></td>
        <td className="hero">{money(r.price)}<span className="why">{r.active === false ? "Past listing" : "For rent now"}{r.listedDate && `, listed ${date(r.listedDate.slice(0, 10), { month: "short", year: "numeric" })}`}</span></td>
        <td>{r.bathrooms ? `${r.bathrooms} ba` : "—"}<span className="why">{r.squareFeet ? `${r.squareFeet.toLocaleString("en-US")} sf` : "Size not given"}</span></td>
      </tr>)}</tbody>
    </table></div>
  </details>)}</>;
}

/** `null` means RentCast answered and has none; `undefined` means it has not answered. */
export function rentGap(zip: any, nearby: any): string | null {
  if (zip === undefined && nearby === undefined) return "RentCast did not answer, so asking rents could not be checked.";
  if (nearby === undefined) return "RentCast did not answer for listings within 0.75 mi.";
  return zip === undefined ? "RentCast did not answer for the whole ZIP." : null;
}

/** HUD publishes studio through four bedrooms. Larger homes have no figure of their own. */
export function hudRent(fmr: Pick<FairMarketRentData, "rents"> | null | undefined, bedrooms: number): number | null {
  return fmr ? [fmr.rents.efficiency, fmr.rents.oneBed, fmr.rents.twoBed, fmr.rents.threeBed, fmr.rents.fourBed][bedrooms] ?? null : null;
}

export function rentRows(zip: any, nearby: any, fmr: FairMarketRentData | null | undefined) {
  const find = (data: any, b: number) => data?.byBedroom?.find((row: any) => row.bedrooms === b) ?? null;
  return [0, 1, 2, 3, 4, 5].map((b) => {
    const near = find(nearby, b), wide = find(zip, b), hud = hudRent(fmr, b);
    const rent: number | null = near?.medianRent ?? wide?.medianRent ?? null;
    return { bedrooms: b, near, wide, hud, vsHud: hud && rent ? Math.round(((rent - hud) / hud) * 100) : null, sqft: near?.medianSqft ?? wide?.medianSqft ?? null };
  }).filter((row) => row.near || row.wide);
}

export function shortTermAnswer(rules: ShortTermRentalRules | null | undefined): { big: string; note: string; tone: string } {
  if (rules?.building.status === "yes") return { big: "Not allowed", note: "This building is on the City's prohibited list", tone: "orange" };
  if (rules?.precinct.status === "yes") return { big: "No new ones", note: `${rules.precinct.name ?? "This precinct"} bars new short-term rentals`, tone: "orange" };
  if (!rules || rules.building.status === "unknown" || rules.precinct.status === "unknown") return { big: "Not verified", note: "A City list could not settle this address", tone: "slate" };
  return { big: "Limits apply", note: "Not on either City list. Most homes need a host who lives there", tone: "slate" };
}

function RuleRow({ label, applies, check, no }: { label: string; applies: string; check?: AreaCheck; no: string }) {
  const answer = !check || check.status === "unknown" ? "Could not be confirmed" : check.status === "yes" ? "Yes" : "No";
  const why = check?.status === "no" ? no : [check?.name, check?.detail].filter(Boolean).join(". ").replace(/\.\. /g, ". ");
  return <tr><td>{label}{why && <span className="why">{why}</span>}</td><td style={{ textAlign: "left" }}>{applies}</td><td>{check ? <Out href={check.sourceUrl}>{answer} ↗</Out> : answer}</td></tr>;
}

export function RentalMarketSection({ facts, history, historyLoading, sales, ads, adsFailed, onRetryAds, zip, nearby, rentsLoading, house, showHouses = false, houses, housesLoading, fmr, fmrLoading, buildingHomes, hostLivesIn, airbnb, airbnbLoading, rules, rulesLoading, showCommercial, commercial, commercialLoading }: {
  facts: LocationFacts;
  history: any; historyLoading?: boolean;
  /** Sale dates from the County: a sale can explain why a rental ad came down. */
  sales?: Array<string | null | undefined>;
  ads?: RentalAds | null; adsFailed?: boolean; onRetryAds?: () => void;
  zip: any; nearby: any; rentsLoading?: boolean;
  /** This property is a detached house, and the bedrooms and full baths the County records. */
  house?: { beds: number | null; baths?: number | null } | null;
  showHouses?: boolean; houses?: RentGroup | null; housesLoading?: boolean;
  fmr?: FairMarketRentData | null; fmrLoading?: boolean;
  /** Homes in the building. Null for a condo unit or when the count is not settled. */
  buildingHomes?: number | null;
  /** True with one to four homes, where only the home the host lives in can be listed; false with five or more; null when the count is not settled. */
  hostLivesIn?: boolean | null;
  airbnb: any; airbnbLoading?: boolean;
  rules?: ShortTermRentalRules | null; rulesLoading?: boolean;
  showCommercial: boolean; commercial: any; commercialLoading?: boolean;
}) {
  const zipCode = facts.zipCode ?? "this ZIP";
  const inChicago = facts.city !== "philadelphia";
  const sub = buildSubsectionNumbers([["history", true], ["rents", true], ["houses", showHouses], ["rules", inChicago], ["short", true], ["commercial", showCommercial]]);
  // Without single listings to sort, the only medians mix every kind of home, and the table says so.
  const units = apartmentRents(nearby), mixed = !units?.byBedroom.length;
  const rows = mixed ? rentRows(zip, nearby, fmr) : rentRows(null, units, fmr);
  const two = rows.find((row) => row.bedrooms === 2);
  const sized = house ? houses?.byBedroom.find((row) => row.bedrooms === (house.beds ?? 3)) : null, alike = sized && sameBaths(sized, house!.baths);
  const hudBeds = alike && alike.bedrooms <= 4 ? alike.bedrooms : 2;
  const items: any[] = history?.items ?? [];
  const newer = newerAd(items, ads?.ads);
  // A newer ad on another site is the last listed rent, whatever RentCast has.
  const latest = newer ? { ...(items.find((item) => (item.unit ?? null) === newer.unit) ?? { unit: newer.unit }), price: newer.rent, listedDate: newer.listed } : items[0];
  const lastRents = lastByUnit(items), earlier = items.filter((item) => !lastRents.includes(item));
  const inBuilding = buildingComps(items, history?.fetchedAt ?? Date.now());
  const told = { all: items, ads: ads?.ads ?? [], asOf: history?.fetchedAt, sales };
  const numbered = lastRents.filter((item) => item.unit), rents = numbered.map((item) => Number(item.price));
  // Someone who typed a unit wants that unit; a whole building shows every unit's last rent.
  const severalUnits = numbered.length > 1 && latest?.matchScope !== "unit";
  const [low, high] = [Math.min(...rents), Math.max(...rents)];
  const short = shortTermAnswer(rules);
  const homes = airbnb?.entireHome;
  // Someone who lives there mostly rents a room, so whole-home income would overstate it.
  const lead = hostLivesIn ? airbnb?.privateRoom : homes, leadName = hostLivesIn ? "private room" : "entire home";
  const roomRows = [
    ...(homes?.bedroomBreakdown ?? []).map((row: any) => ({ ...row, label: /not stated/i.test(row.label) ? "Entire home, bedrooms not stated" : `Entire home, ${row.label.toLowerCase()}` })),
    ...[airbnb?.privateRoom, airbnb?.sharedRoom, airbnb?.hotelRoom].filter(Boolean),
  ];
  // Someone who cannot rent short-term here has no use for what others earn.
  const barred = rules?.building.status === "yes" || rules?.precinct.status === "yes";
  const estimates = !barred && !rulesLoading && roomRows.some((row: any) => row.medianIncome != null || row.medianNights != null);
  const gap = rentsLoading ? null : rentGap(zip, nearby);
  const leases = readableLeases(commercial);
  const lateHud = fmr?.currentFiscalYear && fmr.fiscalYear < fmr.currentFiscalYear;
  const stale = zip?.refreshError || nearby?.refreshError || history?.refreshError || houses?.refreshError;

  return (
    <div data-testid="rental-market">
      <div className={`kyp-blocks ${latest ? "four" : ""}`} data-testid="rental-market-blocks">
        {alike ? <div className="kyp-block ind">
          <div className="bv">{money(alike.medianRent)}<u>/mo</u></div>
          <div><div className="bl">Median asking rent, {alike.bedrooms}-bedroom{alike.baths && `, ${alike.baths >= 3 ? "3+" : alike.baths}-bath`} house</div><div className="bd">{count(alike.totalListings, "house")} {rentWhere(alike)}{alike.pastYear && ", past year"}{bathGap(alike, house!.baths) && `. ${bathGap(alike, house!.baths)}`}</div></div>
        </div> : <div className="kyp-block ind">
          <div className="bv">{money(two?.near?.medianRent ?? two?.wide?.medianRent)}{two && <u>/mo</u>}</div>
          <div><div className="bl">{mixed ? "Median 2-bedroom asking rent" : "Median 2-bedroom apartment rent"}</div><div className="bd">{two?.near ? `${count(two.near.totalListings, "listing")} ${mixed ? "within 0.75 mi" : rentWhere(two.near, 0.75)}` : two?.wide ? `Across ZIP ${zipCode} · ${count(two.wide.totalListings, "listing")}` : rentsLoading ? "Loading" : gap ? "RentCast did not answer" : "Too few 2-bedroom listings"}</div></div>
        </div>}
        <div className="kyp-block dark">
          <div className="bv">{money(hudRent(fmr, hudBeds))}{fmr && <u>/mo</u>}</div>
          <div><div className="bl">HUD {hudBeds}-bedroom rent</div><div className="bd">{fmr ? `ZIP ${fmr.zipCode} · FY${fmr.fiscalYear}` : fmrLoading ? "Loading" : "Not available"}</div></div>
        </div>
        {latest && <div className="kyp-block slate" data-testid="latest-location-rental-card">
          {severalUnits ? <>
            <div className="bv">{money(low)}{high > low && ` to ${money(high)}`}<u>/mo</u></div>
            <div><div className="bl">Last listed rents here</div><div className="bd">{numbered.length} units, each unit's newest listing</div></div>
          </> : <>
            <div className="bv">{money(latest.price)}<u>/mo</u></div>
            <div><div className="bl">Last listed rent here</div><div className="bd">{[latest.unit ? `Unit ${latest.unit}` : null, latest.bedrooms != null ? beds(latest.bedrooms) : null, listedOn(latest) ? date(listedOn(latest), { month: "short", year: "numeric" }) : null].filter(Boolean).join(" · ") || "At this address"}</div></div>
          </>}
        </div>}
        <div className={`kyp-block ${short.tone}`} data-testid="short-term-answer">
          <div className="bv">{rulesLoading ? "…" : short.big}</div>
          <div><div className="bl">Short-term rental</div><div className="bd">{rulesLoading ? "Checking the City's lists" : short.note}</div></div>
        </div>
      </div>

      <p className="kyp-hsum" data-testid="rent-limit">{RENT_LIMIT}</p>

      <div id="print-section-rentcast-market">
        <section id="section-rentcast" data-testid="rental-history">
          <KypSubhead subsection={sub.history}><span className="lbl" style={{ whiteSpace: "nowrap" }}>Rental history here</span><span className="ct">{items.length ? "last listed rent for each unit found" : "listings at this address"}</span><span className="rule" /></KypSubhead>
          <div>
            {historyLoading ? <div className="kyp-status-empty unknown">Checking past rental listings here.</div>
              : !history ? <div className="kyp-status-empty unknown">Rental history could not be checked.</div>
              : !items.length ? <div className="kyp-status-empty" data-testid="property-rent-history-empty">RentCast has no rental listings at this address.</div>
              : <>
                <ListingTable items={lastRents} {...told} unitRequested={history.unitRequested} testId="property-rent-history-table" />
                {earlier.length > 0 && <details className="kyp-disclose" data-print-open><summary><span className="lbl">Earlier listings ({earlier.length})</span><span className="chv" aria-hidden="true">▾</span></summary>
                  <ListingTable items={earlier} {...told} unitRequested={history.unitRequested} testId="property-rent-history-earlier" /></details>}
                <p className="kyp-hsum">"Likely rented" means the ad was up at least a week, came down, and no new one followed within 30 days. It isn't confirmed by a lease.</p>
              </>}
            {newer && <p className="kyp-hsum" data-testid="newer-ad"><Out href={newer.url}>{newer.site} ↗</Out> has a newer ad that RentCast doesn't: {money(newer.rent)}/mo, listed {date(newer.listed)}{newer.removed && `, removed ${date(newer.removed)}`}.</p>}
            <RentalAdBlock ads={ads} failed={adsFailed} onRetry={onRetryAds} />
          </div>
        </section>

        <section data-testid="rental-asking-rents">
          <KypSubhead subsection={sub.rents}><span className="lbl" style={{ whiteSpace: "nowrap" }}>{mixed ? "Asking rents nearby" : "Apartment rents nearby"}</span><span className="ct">{mixed ? "all home types, median per month" : "apartments & condos, median per month"}</span><span className="rule" /></KypSubhead>
          <div>
            {inBuilding.length > 0 && <div className="kyp-tscroll" style={{ marginBottom: 14 }}><table className="kyp-dtab" data-testid="building-rent-comps">
              <thead><tr><th>In This Building</th><th>Asking rent</th><th>Layout</th></tr></thead>
              <tbody>{inBuilding.map((item) => <tr key={item.unit}>
                <td><Out href={mapsSearch(item.formattedAddress)}>Unit {item.unit}</Out><a className="kyp-findad" href={listingSearch(item.formattedAddress, "for rent")} target="_blank" rel="noopener noreferrer">Find the listing ↗</a></td>
                <td className="hero">{money(item.price)}/mo<span className="why">Listed {date(listedOn(item), { month: "short", year: "numeric" })}</span></td>
                <td>{[item.bedrooms != null ? (item.bedrooms === 0 ? "Studio" : `${item.bedrooms} bd`) : null, item.bathrooms != null ? `${item.bathrooms} ba` : null, item.squareFootage ? `${item.squareFootage.toLocaleString("en-US")} sf` : null].filter(Boolean).join(" · ") || "—"}</td>
              </tr>)}</tbody></table></div>}
            {rentsLoading && !rows.length ? <div className="kyp-status-empty unknown">Asking rents are loading.</div>
              : !rows.length ? <div className={`kyp-status-empty ${gap ? "unknown" : ""}`}>{gap ?? (zip || nearby ? "Too few listings to give a median rent." : "RentCast has no current rental listings here.")}</div>
              : <><div className="kyp-tscroll"><table className="kyp-dtab" data-testid="rental-rents-table">
                <thead><tr><th>Home size</th>{mixed ? <><th>Within 0.75 mi</th><th>ZIP {zipCode}</th></> : <th>Asking rent</th>}<th>HUD{fmr && ` FY${fmr.fiscalYear}`}</th><th>Asking vs. HUD</th><th>Median size</th></tr></thead>
                <tbody>{rows.map((row) => <React.Fragment key={row.bedrooms}><tr>
                  <td>{beds(row.bedrooms)}</td>
                  <td className="hero">{money(row.near?.medianRent)}{row.near && <span className="why">{count(row.near.totalListings, "listing")}{!mixed && ` ${rentWhere(row.near, 0.75)}`}</span>}</td>
                  {mixed && <td>{money(row.wide?.medianRent)}{row.wide && <span className="why">{count(row.wide.totalListings, "listing")}</span>}</td>}
                  <td>{money(row.hud)}</td>
                  <td>{row.vsHud == null ? "—" : `${row.vsHud > 0 ? "+" : ""}${row.vsHud}%`}</td>
                  <td>{row.sqft ? `${Math.round(row.sqft).toLocaleString("en-US")} sf` : "—"}{!mixed && row.near && <UsualBaths row={row.near} />}</td>
                </tr>{!mixed && row.near && <BathRows row={row.near} noun="listing" gap={2} />}</React.Fragment>)}{!mixed && <FewRows few={units!.tooFew} noun="listing" gap={3} />}</tbody>
              </table></div>{units && !mixed && <RentListings rows={[...units.byBedroom, ...(units.tooFew ?? [])]} noun="listing" />}{gap && <div className="kyp-status-empty unknown" style={{ marginTop: 14 }}>{gap}</div>}</>}
            {zip?.overall?.medianDaysOnMarket != null && Number.isFinite(zip.overall.medianDaysOnMarket) && <div className="kyp-recgrid inline" style={{ gridTemplateColumns: "1fr" }}>
              <div><span className="k">Median days listed, ZIP {zipCode}</span><span className="v">{zip.overall.medianDaysOnMarket}<u>days</u></span></div>
            </div>}
          </div>
        </section>

        {showHouses && <section data-testid="rental-house-rents">
          <KypSubhead subsection={sub.houses}><span className="lbl">Single-family rents nearby</span><span className="ct">detached houses, median per month</span><span className="rule" /></KypSubhead>
          <div>
            {housesLoading ? <div className="kyp-status-empty unknown">House rents are loading.</div>
              : !houses ? <div className="kyp-status-empty unknown">House rents could not be checked.</div>
              : !houses.byBedroom.length && !houses.tooFew?.length ? <div className="kyp-status-empty">Too few houses for rent within 3 mi to give a median rent.</div>
              : <><div className="kyp-tscroll"><table className="kyp-dtab" data-testid="house-rents-table">
                <thead><tr><th>Home size</th><th>Asking rent</th><th>Median size</th></tr></thead>
                <tbody>{houses.byBedroom.map((row) => <React.Fragment key={row.bedrooms}><tr>
                  <td>{beds(row.bedrooms)}</td>
                  <td className="hero">{money(row.medianRent)}<span className="why">{count(row.totalListings, "house")} {rentWhere(row)}, {row.pastYear ? "past year" : "for rent now"}</span></td>
                  <td>{row.medianSqft ? `${row.medianSqft.toLocaleString("en-US")} sf` : "—"}<UsualBaths row={row} /></td>
                </tr><BathRows row={row} noun="house" /></React.Fragment>)}<FewRows few={houses.tooFew} noun="house" gap={1} /></tbody>
              </table></div><RentListings rows={[...houses.byBedroom, ...(houses.tooFew ?? [])]} noun="house" open={alike?.bedrooms} /></>}
          </div>
        </section>}
      </div>

      {inChicago && <section data-testid="rental-rules">
        <KypSubhead subsection={sub.rules}><span className="lbl">Lease Rules & Fees</span><span className="ct">for tenants & landlords</span><span className="rule" /></KypSubhead>
        <div><LeaseRules homes={buildingHomes} /></div>
      </section>}

      <section id="section-airbnb" data-testid="rental-short-term">
        <div id="print-section-airbnb-market">
          <KypSubhead subsection={sub.short}><span className="lbl">Short-term rental</span><span className="ct">stays under 30 nights</span><span className="rule" /></KypSubhead>
          <div>
            {rulesLoading ? <div className="kyp-status-empty unknown">Checking the City's lists.</div> : <table className="kyp-dtab" data-testid="short-term-rules">
              <thead><tr><th>City restriction</th><th>Applies to</th><th>This address</th></tr></thead>
              <tbody>
                <tr><td>Host has to live in the home<span className="why">Another house won't change this. A building with 5 or more homes can.</span></td><td style={{ textAlign: "left" }}>Every building with 1 to 4 homes, citywide</td><td>{hostLivesIn == null ? "Depends on how many homes the building has" : hostLivesIn ? "Yes" : "No"}</td></tr>
                <RuleRow label="Building on the prohibited list" applies="Listed buildings only" check={rules?.building} no="Owners and associations can ask the City to bar short-term rentals." />
                <RuleRow label="Precinct bars new short-term rentals" applies="Listed precincts only" check={rules?.precinct} no="Voters can petition to bar them in their precinct." />
              </tbody>
            </table>}
            <table className="kyp-dtab" data-testid="short-term-hosts" style={{ marginTop: 14 }}>
              <thead><tr><th>Building</th><th>Who can list it, citywide</th></tr></thead>
              <tbody>{SHORT_STAY_LIMITS.map((row) => <tr key={row.building}><td>{row.building}</td><td style={{ textAlign: "left" }}>{row.limit}</td></tr>)}</tbody>
            </table>
            <table className="kyp-dtab" data-testid="short-term-options" style={{ marginTop: 14 }}>
              <thead><tr><th>What to list</th><th>Allowed with 1 to 4 homes?</th></tr></thead>
              <tbody>{SHORT_STAY_OPTIONS.map((row) => <tr key={row.name}><td>{row.name}</td><td style={{ textAlign: "left" }}>{row.answer}</td></tr>)}</tbody>
            </table>
            <table className="kyp-dtab" data-testid="short-term-exceptions" style={{ marginTop: 14 }}>
              <thead><tr><th>Exception</th><th>When it applies, 1 to 4 homes</th></tr></thead>
              <tbody>{SHORT_STAY_EXCEPTIONS.map((row) => <tr key={row.name}><td>{row.name}</td><td style={{ textAlign: "left" }}>{row.when}</td></tr>)}</tbody>
            </table>
            {inChicago && <p className="kyp-hsum" data-testid="short-term-tax">From January 1, 2027, the City adds another 2% tax to every short-term stay, on top of its 4% and 2% surcharges and its hotel tax. <Out href={SHORT_STAY_TAX_URL}>2027 budget ordinance ↗</Out></p>}
            {airbnbLoading ? <div className="kyp-status-empty unknown" style={{ marginTop: 14 }}>Airbnb figures are loading.</div>
              : !airbnb ? <div className="kyp-status-empty unknown" style={{ marginTop: 14 }}>Airbnb figures are not available for {facts.communityArea || "this area"}.</div>
              : <>
              {estimates && lead?.medianIncome != null && <div className="kyp-blocks" style={{ marginTop: 18 }} data-testid="airbnb-estimates">
                <div className="kyp-block ind"><div className="bv">{money(lead.medianIncome)}<u>/yr</u></div><div><div className="bl">Estimated income, {leadName}</div><div className="bd">Median in {airbnb.neighbourhood}, before expenses</div></div></div>
                <div className="kyp-block dark"><div className="bv">{lead.medianNights == null ? "—" : Math.round((lead.medianNights / 365) * 100)}{lead.medianNights != null && <u>%</u>}</div><div><div className="bl">Estimated occupancy</div><div className="bd">{lead.medianNights == null ? "Not available" : `${lead.medianNights} nights a year`}</div></div></div>
                <div className="kyp-block slate"><div className="bv">{lead.reviewed.toLocaleString("en-US")}</div><div><div className="bl">{hostLivesIn ? "Rooms" : "Homes"} in the estimate</div><div className="bd">Of {lead.count.toLocaleString("en-US")} listed; the rest had no guest review in a year</div></div></div>
              </div>}
              <div className="kyp-tscroll" style={{ marginTop: 18 }}><table className="kyp-dtab" data-testid="airbnb-rates-table">
                <thead><tr><th>Airbnb in {airbnb.neighbourhood}</th><th>Listings</th><th>Median asking rate</th>{estimates && <><th>Est. nights booked</th><th>Est. income</th></>}</tr></thead>
                <tbody>{roomRows.map((row: any) => <tr key={row.label}>
                  <td>{row.label}</td><td>{row.count.toLocaleString("en-US")}</td>
                  <td>{row.medianListedPrice == null ? "No price listed" : `${money(row.medianListedPrice)}/night`}{row.medianListedPrice != null && row.priced < row.count && <span className="why">from {row.priced} with a price</span>}</td>
                  {estimates && <><td>{row.medianNights == null ? "—" : `${row.medianNights}/yr`}</td>
                  <td>{row.medianIncome == null ? "—" : `${money(row.medianIncome)}/yr`}{row.reviewed > 0 && row.medianIncome == null && <span className="why">too few to estimate</span>}</td></>}
                </tr>)}</tbody>
              </table></div></>}
            {airbnb?.peakMonths?.length > 0 && <div className="kyp-recgrid inline" style={{ gridTemplateColumns: "1fr" }} data-testid="airbnb-seasonal">
              <div><span className="k">Most guest reviews</span><span className="v">{airbnb.peakMonths.join(", ")}</span></div>
              {airbnb.slowMonths?.length > 0 && <div><span className="k">Fewest guest reviews</span><span className="v">{airbnb.slowMonths.join(", ")}</span></div>}
            </div>}
          </div>
        </div>
      </section>

      {showCommercial && <section id="section-loopnet" data-testid="rental-commercial">
        <div id="print-section-commercial-leases">
          <KypSubhead subsection={sub.commercial}><span className="lbl">Commercial leases</span><span className="ct">for lease within {leases?.radiusMiles ?? 0.75} mi</span><span className="rule" /></KypSubhead>
          <CommercialLeases market={leases} loading={commercialLoading} />
        </div>
      </section>}

      <p className="kyp-src flow">
        Rental listings: <Out href="https://www.rentcast.io">RentCast</Out>
        {nearby?.fetchedAt && <>, within 0.75 mi as of {date(nearby.fetchedAt)}</>}{zip?.fetchedAt && <>, ZIP {zipCode} as of {date(zip.fetchedAt)}</>}.{!mixed && " Ads first posted more than a year ago are left out."}{houses?.fetchedAt && <> House rents as of {date(houses.fetchedAt)}, counting only addresses the <Out href="https://datacatalog.cookcountyil.gov/d/pabr-t5kh">Cook County Assessor</Out> records as a detached house with one home. Townhouses are in neither table.</>}{stale && " The latest refresh failed, so these are the last figures retrieved."}{" "}
        {fmr && <>HUD rents: <Out href="https://www.huduser.gov/portal/datasets/fmr/smallarea/index.html">Small Area Fair Market Rents, FY{fmr.fiscalYear}</Out>; they include utilities.{lateHud && ` HUD's FY${fmr.currentFiscalYear} rents took effect October 1, ${fmr.currentFiscalYear! - 1} and are not in its public data feed yet.`} </>}
        {rules && <>City lists: <Out href={rules.building.sourceUrl}>prohibited buildings</Out> and <Out href={rules.precinct.sourceUrl}>restricted precincts</Out>. </>}Who can list a home: <Out href={SHORT_STAY_RULES_URL}>City of Chicago</Out>, Municipal Code 4-14-010 to 4-14-100, and its <Out href={SHORT_STAY_ADJUSTMENT_URL}>adjustment application</Out>. 
        {airbnb && <>Airbnb: <Out href={airbnb.sourceUrl ?? "https://insideairbnb.com/chicago/"}>Inside Airbnb</Out>, collected {date(airbnb.dataDate)}{airbnb.checkedAt && `, the newest release as of ${date(airbnb.checkedAt)}`}. Rates are what hosts ask. {estimates && <>Nights and income are <Out href="https://insideairbnb.com/data-assumptions/">its estimates</Out> from guest reviews: half of guests leave one, a stay is 3 nights or the listing's minimum if longer, and occupancy tops out at 70%. </>}</>}
{leases?.fetchedAt && <>Commercial: LoopNet, ZIP {leases.zips.join(", ")}, as of {date(leases.fetchedAt)}. Asking rents, not signed leases, and some may have leased since. Other spaces may be listed only elsewhere.</>}
      </p>
    </div>
  );
}
