import { MapLink } from "./MapLink";
import React from "react";
import { FILE_BEGINS, firstDay, lastDay, lastLicensedDay, monthYear, sinceText, type LicensedBusiness, type LicenseHistory } from "@shared/licenseHistory";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { REPORT_SECTION_TITLES } from "@/components/report/sectionRegistry";

const n = (value: number) => value.toLocaleString("en-US");
const yearsText = (years: number) => years < 1 ? "Under 1" : n(Math.round(years));
const ENDED: Record<LicensedBusiness["ending"], string> = { expires: "Expired", expired: "Expired", cancelled: "Cancelled", revoked: "Revoked", appealed: "Revocation appealed" };

function Business({ b }: { b: LicensedBusiness }) {
  const bad = !b.inForce && b.ending === "revoked";
  const from = (span: LicensedBusiness["spans"][number], i: number) => `${i === 0 && b.sinceBeforeRecords ? `${monthYear(span.from)} or earlier` : monthYear(span.from)}`;
  const tone = b.inForce ? "good" : bad ? "bad" : "";
  return <div className={`kyp-permit ${tone}`} data-testid="licensed-business">
    <div className="ph"><span className="pscope"><MapLink at={[b.name, b.addresses[0]]}>{b.name}</MapLink></span><span className="pcost">{yearsText(b.years)}<u>{b.years < 1.5 ? "yr" : "yrs"}</u></span></div>
    <div className="ptags">
      <span className={`ptag ${tone}`}>{b.inForce ? b.ending === "appealed" ? "Revocation appealed" : "Licensed now" : `${ENDED[b.ending]} ${monthYear(lastDay(b))}`}</span>
      {b.licenses.map((type) => <span className="kyp-liccat" key={type}>{type}</span>)}
    </div>
    <div className="pmeta">
      <div><div className="pml">Licensed</div>{b.spans.map((span, i) => <div className="pmv" key={span.from}>{from(span, i)} – {monthYear(span.to)}</div>)}</div>
      <div><div className="pml">Address on the license</div><div className="pmv dim">{b.addresses.slice(0, 3).join(" · ")}{b.addresses.length > 3 ? ` · ${b.addresses.length - 3} more` : ""}</div></div>
      {b.activities.length > 0 && <div><div className="pml">Business activity</div><div className="pmv dim">{b.activities.slice(0, 3).join(" · ")}{b.activities.length > 3 ? ` · ${b.activities.length - 3} more` : ""}</div></div>}
      {b.companies.length > 0 && <div><div className="pml">Licensed to</div><div className="pmv dim">{b.companies.join(" · ")}</div></div>}
      {b.otherNames.length > 0 && <div><div className="pml">Other names used here</div><div className="pmv dim">{b.otherNames.join(" · ")}</div></div>}
      {b.movedHere && <div><div className="pml">How it started here</div><div className="pmv dim">Moved from another address</div></div>}
    </div>
  </div>;
}

function Closed({ label, count, items, noun }: { label: string; count: string; items: LicensedBusiness[]; noun: string }) {
  return <details className="kyp-recorder-details" data-print-open>
    <summary><span className="kyp-recorder-label">{label}</span><span className="kyp-recorder-count">{count}</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
    <div className="kyp-recorder-content"><Long items={items} noun={noun}>{(b, i) => <Business key={`${b.name}-${i}`} b={b} />}</Long></div>
  </details>;
}

export function LicenseHistorySection({ data, isLoading, checkingMore }: { data?: LicenseHistory; isLoading: boolean; checkingMore: boolean }) {
  if (isLoading) return <div className="kyp-biz-loading" aria-live="polite" aria-label={REPORT_SECTION_TITLES.businessLicenses} data-testid="business-licenses-loading"><span /><span /><span /></div>;
  if (!data) return <p className="kyp-status-empty unknown" role="alert">City business licenses could not be checked.</p>;

  const { businesses, other, searched, missedAddresses } = data;
  const now = businesses.filter((b) => b.inForce), earlier = businesses.filter((b) => !b.inForce);
  const ended = lastLicensedDay(data);
  const longest = businesses.reduce<LicensedBusiness | null>((a, b) => !a || b.years > a.years ? b : a, null);
  return <div className="kyp-records" data-testid="license-history">
    {missedAddresses.length > 0 && <p className="kyp-status-empty unknown" role="alert">Could not check {missedAddresses.map((a) => a.split(",")[0]).join(", ")}. The list below may be missing businesses.</p>}
    {businesses.length > 0 && longest && <div className="kyp-blocks hero">
      <div className="kyp-block ind"><div className="bv">{n(businesses.length)}</div><div><div className="bl">{businesses.length === 1 ? "Business" : "Businesses"} licensed here</div><div className="bd">since {sinceText(businesses)}</div></div></div>
      <div className={`kyp-block ${now.length ? "grn" : "slate"}`}><div className="bv">{n(now.length)}</div><div><div className="bl">Licensed now</div>
        <div className="bd">{now.length === 1 ? `${now[0].name}, through ${monthYear(lastDay(now[0]))}` : now.length ? "with a license in force today" : `last license ended ${monthYear(ended!)}`}</div></div></div>
      <div className="kyp-block ind"><div className="bv">{yearsText(longest.years)}</div><div><div className="bl">Years, the longest</div><div className="bd">{longest.name}, {firstDay(longest).slice(0, 4)}{longest.sinceBeforeRecords ? " or earlier" : ""} to {longest.inForce ? "today" : lastDay(longest).slice(0, 4)}</div></div></div>
    </div>}

    <KypSubhead subsection={1}><span className="lbl">Licensed Now</span><span className="ct">{n(now.length)}</span><span className="rule" /></KypSubhead>
    {now.length ? <Long items={now} noun="businesses licensed now">{(b, i) => <Business key={`${b.name}-${i}`} b={b} />}</Long>
      : <p className="kyp-status-empty">{checkingMore ? "None found yet. Checking the parcel's other addresses…" : ended ? `No license for a place of business is in force. The last one ended ${monthYear(ended)}.` : `No license for a place of business found since ${FILE_BEGINS}.`}</p>}
    {earlier.length > 0 && <Closed label="Earlier businesses" count={`${n(earlier.length)} · last ended ${monthYear(earlier.map(lastDay).sort().pop()!)}`} items={earlier} noun="earlier businesses" />}
    {other.length > 0 && <Closed label="Home-based, event & other licenses" count={`${n(other.length)} · ${n(other.filter((b) => b.inForce).length)} in force`} items={other} noun="other license holders" />}

    <div className="kyp-src">Source: <a href="https://data.cityofchicago.org/Community-Economic-Development/Business-Licenses/r5kz-chrr" target="_blank" rel="noopener noreferrer">City of Chicago Business Licenses</a>, updated daily, records from {FILE_BEGINS} on. Searched {searched.map((a) => a.split(",")[0]).join(", ")}, and street-number ranges that include {searched.length === 1 ? "it" : "them"}. Dates come from each license's term, or the day the City cancelled or revoked it. Gaps of six months or less count as a late renewal. An expired license does not prove a space is empty, and some businesses need no City license.</div>
  </div>;
}
