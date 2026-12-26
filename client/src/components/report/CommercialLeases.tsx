import { useState } from "react";
import { medianRent, priced, spanText, type LeaseListing, type LeaseMarket } from "@shared/leaseMarket";

const FIRST = 5;
const rate = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;
const feet = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, noun: string) => `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;
const list = (zips: string[]) => `ZIP ${zips.join(", ")}`;

/** A report saved before listings were tied to their distance held places from all over the city. Those are not shown. */
export const readableLeases = (market: any): LeaseMarket | null => (market?.version === 2 ? market : null);

/** Whole days from LoopNet's date on market to the day it was checked. */
export function daysListed(onMarket: string | null, checked: string | null): number | null {
  if (!onMarket || !checked) return null;
  const days = Math.round((Date.parse(checked.slice(0, 10)) - Date.parse(onMarket)) / 86_400_000);
  return days >= 0 ? days : null;
}

function Row({ l, checked, hidden }: { l: LeaseListing; checked: string | null; hidden: boolean }) {
  const days = daysListed(l.onMarket, checked);
  const terms = Array.from(new Set(l.spaces.map((s) => s.term).filter(Boolean)));
  return <tr className={hidden ? "hidden print:table-row" : undefined}>
    <td>{l.address}{(l.here || l.sameStreet) && <span className="why">{l.here ? "This address" : "Same street"}</span>}
      {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer">LoopNet ↗</a>}</td>
    <td>{l.use ?? "—"}</td>
    <td>{l.size ? `${spanText(l.size, feet)} sf` : "Not given"}{l.spaces.length > 1 && <span className="why">{plural(l.spaces.length, "space")}</span>}</td>
    <td>{l.rent ? `${spanText(l.rent, rate)}/sf/yr` : l.rentText && !/request|negotiable/i.test(l.rentText) ? l.rentText : "Price not listed"}{terms.length === 1 && !/negotiable/i.test(terms[0]!) && <span className="why">{terms[0]!.replace(/years/i, "year").toLowerCase()} lease</span>}</td>
    <td>{days == null ? "—" : plural(days, "day")}{days != null && <span className="why">since {new Date(`${l.onMarket}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}</td>
    <td>{l.distanceMiles} mi</td>
  </tr>;
}

export function CommercialLeases({ market, loading }: { market: LeaseMarket | null; loading?: boolean }) {
  const [all, setAll] = useState(false);
  if (!market) return <div className="kyp-status-empty unknown">{loading ? "Commercial listings are loading." : "Commercial listings could not be checked."}</div>;
  const { listings, zips, pendingZips, missingZips, radiusMiles } = market;
  if (!zips.length) return <div className="kyp-status-empty unknown">{pendingZips.length ? "Commercial listings are loading." : "Commercial listings could not be checked."}</div>;

  const rent = medianRent(listings), nearest = listings.reduce<LeaseListing | null>((best, l) => (!best || l.distanceMiles < best.distanceMiles ? l : best), null);
  const notes = [
    missingZips.length > 0 && `${list(missingZips)} also comes within ${radiusMiles} mi and could not be checked.`,
    // A ZIP already shown and only being refreshed is not missing anything.
    pendingZips.some((z) => !zips.includes(z)) && `Still checking ${list(pendingZips.filter((z) => !zips.includes(z)))}.`,
    market.unplaced > 0 && `${plural(market.unplaced, "listing")} in ${list(zips)} had no map location, so the distance is unknown.`,
    market.notReturned > 0 && `LoopNet counts ${market.notReturned} more in ${list(zips)} than came through.`,
  ].filter(Boolean);
  return <div>
    {!listings.length ? <div className="kyp-status-empty">No space for lease on LoopNet within {radiusMiles} mi.</div> : <>
      <div className="kyp-blocks">
        <div className="kyp-block ind"><div className="bv">{rent == null ? "—" : rate(rent)}{rent != null && <u>/sf/yr</u>}</div><div><div className="bl">Median asking rent</div><div className="bd">{rent == null ? "None states a price" : `From ${priced(listings)} of ${listings.length} with a price`}</div></div></div>
        <div className="kyp-block dark"><div className="bv">{listings.length}</div><div><div className="bl">Listings for lease</div><div className="bd">Within {radiusMiles} mi</div></div></div>
        <div className="kyp-block slate"><div className="bv">{nearest!.distanceMiles}<u>mi</u></div><div><div className="bl">Nearest listing</div><div className="bd">{nearest!.address}</div></div></div>
      </div>
      <div className="kyp-tscroll"><table className="kyp-dtab" data-testid="commercial-leases-table">
        <thead><tr><th>Listing, closest first</th><th>Use</th><th>Available</th><th>Asking rent</th><th>On market</th><th>Distance</th></tr></thead>
        <tbody>{listings.map((l, i) => <Row key={l.id} l={l} checked={market.fetchedAt} hidden={!all && i >= FIRST} />)}</tbody>
      </table></div>
      {listings.length > FIRST && <button type="button" className="kyp-morelink no-print" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show first ${FIRST} ↑` : `Show all ${listings.length} listings →`}</button>}
    </>}
    {notes.length > 0 && <div className="kyp-status-empty unknown" style={{ marginTop: 14 }} data-testid="commercial-leases-notes">{notes.join(" ")}</div>}
  </div>;
}
