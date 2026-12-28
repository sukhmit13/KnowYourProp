import React from "react";
import { perMonth, REGIONS, type ChildcarePrices } from "@shared/childcarePrices";

// School-age care does not run all year, so it gets no monthly figure.
const Price = ({ weekly, age }: { weekly: number; age: string }) => (
  <td className="whitespace-nowrap">${Math.round(weekly).toLocaleString()}/week{!age.startsWith("School age") && <span className="sm">≈ ${perMonth(weekly).toLocaleString()}/month</span>}</td>
);

/** What families pay on average, by age. An average for a large part of the city, never a nearby daycare's own price. */
export function ChildcarePricesTable({ prices, loading }: { prices?: ChildcarePrices | null; loading?: boolean }) {
  if (!prices) return loading
    ? <div className="kyp-status-empty" role="status">Daycare prices are loading.</div>
    : <div className="kyp-status-empty" role="alert">Daycare prices could not be checked.</div>;
  return (
    <div data-testid="childcare-prices">
      <div className="kyp-near"><b>Average across {prices.region}, for comparison</b></div>
      <p className="kyp-note">{REGIONS[prices.region] ? <>This average covers {REGIONS[prices.region].length} community areas, so a daycare near this address can cost much more or less. </> : null}It is the smallest area the publisher gives prices for.</p>
      <div className="overflow-x-auto"><table className="kyp-dtab">
        <thead><tr><th>Age</th><th>Daycare center</th><th>Home daycare</th></tr></thead>
        <tbody>{prices.ages.map((row) => (
          <tr key={row.age}><td>{row.age}</td><Price weekly={row.center} age={row.age} /><Price weekly={row.home} age={row.age} /></tr>
        ))}</tbody>
      </table></div>
      <div className="kyp-src">
        Average full-time prices across {prices.region}, as of {prices.asOf}, not the prices of the daycares listed here.{REGIONS[prices.region] && <> The area: {REGIONS[prices.region].join(", ")}.</>}
        {" "}Months are the weekly price × 52 ÷ 12. Prices are what licensed providers report. Source: <a href={prices.url} target="_blank" rel="noopener noreferrer">{prices.source}</a>
      </div>
    </div>
  );
}
