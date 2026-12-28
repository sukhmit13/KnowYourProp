import { mapsSearch } from "@shared/mapLink";
import { titleCaseNearbyText } from "@/components/report/ProjectUseAnalysisSpine";
import React from "react";
import { centerKey, notStarted, pricesByGroup, type CenterPrices, type DaycarePosted } from "@shared/daycarePosted";

export const postedFor = (posted: DaycarePosted | undefined, center: { name: string; address: string }) => posted?.centers.find((c) => centerKey(c) === centerKey(center));
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });

/** What one center posts on its own website. A center that was not looked up says nothing. */
export function PostedPrice({ center }: { center?: CenterPrices }) {
  if (!center || center.status === "unchecked") return null;
  if (center.status === "posted" && center.prices.length && center.url) return (
    <span className="kyp-posted" data-testid="posted-price"><b>{notStarted(center.asOf) ? "Upcoming price, not in effect yet:" : "Posted price:"}</b> {pricesByGroup(center.prices).map((g) => `${g.group} ${g.text}`).join(" · ")}
      {" "}({center.asOf ? `page says ${center.asOf}` : "the page gives no date for it"}, read {center.checkedAt && day(center.checkedAt)}) <a href={center.url} target="_blank" rel="noopener noreferrer">See its page ↗</a></span>
  );
  return <span className="kyp-posted">{center.status === "checking" ? <><span className="no-print">Checking its website for prices.</span><span className="print-only">Its website was still being checked when this was printed.</span></> : center.status === "failed" ? "Its website could not be checked for prices." : "No posted price found"}</span>;
}

/** The prices centers post, together in one place, ahead of the average for a whole side of the city. */
export function PostedPrices({ posted, failed }: { posted?: DaycarePosted; failed?: boolean }) {
  const centers = posted?.centers ?? [], found = centers.filter((c) => c.status === "posted" && c.prices.length && c.url);
  const checking = centers.some((c) => c.status === "checking"), checked = centers.filter((c) => c.status === "posted" || c.status === "none").length;
  if (posted && !centers.length) return null;
  return (
    <div data-testid="posted-prices">
      <div className="kyp-near"><b>Posted by daycares near this address</b></div>
      {found.map((c) => (
        <div key={centerKey(c)} className="srow step23-list-row">
          <a className="step23-name" href={mapsSearch(c.name, c.address)} target="_blank" rel="noopener noreferrer">{titleCaseNearbyText(c.name)}</a>
          <span className="step23-meta">{titleCaseNearbyText(c.address, true)}</span>
          <PostedPrice center={c} />
        </div>
      ))}
      {checking ? <div className="kyp-status-empty" role="status">Checking the closest centers' websites for prices.</div>
        : failed ? <div className="kyp-status-empty" role="alert">The closest centers' websites could not be checked for prices.</div>
        : !checked ? <div className="kyp-status-empty">The closest centers' websites have not been checked for prices.</div>
        : !found.length && <div className="kyp-status-empty">None of the {checked} closest centers checked has a price on its website that we could confirm. Call them for a quote.</div>}
    </div>
  );
}

/** How the prices were found. Shown once under the list. */
export function PostedNote({ posted, failed, onRetry }: { posted?: DaycarePosted; failed?: boolean; onRetry?: () => void }) {
  const looked = posted?.centers.filter((c) => c.status === "posted" || c.status === "none").length ?? 0, found = posted?.centers.filter((c) => c.status === "posted").length ?? 0;
  const missed = failed || posted?.centers.some((c) => c.status === "failed");
  if (!looked && !missed) return null;
  return (
    <div className="kyp-src" data-testid="posted-note">
      {looked > 0 && <><b>Posted prices:</b> found for {found} of the {looked} closest {looked === 1 ? "center" : "centers"} checked, up to {posted!.most} within {posted!.miles} mile. AI finds the page. A price is shown only when it is on the center's own website with this address and a second AI check reads the same price and dates. Prices from before last year are left out. "No posted price found" does not mean that none exists. Confirm with the center.</>}
      {missed && <> {failed ? "Posted prices could not be checked." : "Some websites could not be checked."}{onRetry && <button type="button" className="kyp-morelink no-print" onClick={onRetry}>Try again →</button>}</>}
    </div>
  );
}
