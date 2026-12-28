import type { TaxSaleHistory } from "@shared/taxSaleHistory";
import { saleEnding, saleName, yearRuns } from "@shared/taxSaleHistory";

const CLERK = "https://www.cookcountyclerkil.gov/property-taxes/delinquent-property-tax-search";
const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export function TaxSaleHistoryPanel({ history, treasurerSold }: { history: TaxSaleHistory; treasurerSold?: number[] | null }) {
  const { sales, unpaid, asOf, covers } = history;
  // The Treasurer is checked live, so it can report a sale the Clerk's dated list does not have.
  const newer = (treasurerSold ?? []).filter((year) => !sales.some((s) => s.kind === "annual" ? s.year === year : !!s.from && s.from <= year && year <= s.to!)).sort((a, b) => a - b);
  return (
    <div data-testid="tax-sale-history">
      {sales.length > 0 ? (
        <>
          <div className="overflow-x-auto">
            <table className="kyp-dtab">
              <thead><tr><th>Taxes sold</th><th>How it ended</th></tr></thead>
              <tbody>
                {sales.map((sale) => (
                  <tr key={`${sale.kind}-${sale.year}`}>
                    <td>{saleName(sale)}{sale.kind === "scavenger" && <small style={{ display: "block", fontWeight: 400 }}>Scavenger sale</small>}</td>
                    <td className="hero">{saleEnding(sale, asOf)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="kyp-note">At a tax sale, a buyer pays the overdue taxes. The buyer does not get the property unless the owner fails to pay them back and a court orders a tax deed.</p>
        </>
      ) : (
        <p className="kyp-note" data-testid="tax-sale-none">No tax sale is on the Clerk's list for {covers[0]} to {covers[1]} taxes.</p>
      )}
      {newer.length > 0 && (
        <p className="kyp-note kyp-tax-alert" data-testid="tax-sale-treasurer">The Treasurer reports taxes sold for {yearRuns(newer)}, which the Clerk's list does not show. Ask the Clerk whether they were paid back.</p>
      )}
      {unpaid && (
        <p className="kyp-note kyp-tax-alert" data-testid="tax-sale-unpaid">
          The Clerk's list also showed {unpaid.total.toLocaleString("en-US", { style: "currency", currency: "USD" })} in unpaid taxes for {yearRuns(unpaid.years)}. It may have been paid since.
        </p>
      )}
      <p className="kyp-tax-muted">
        <a href={CLERK} target="_blank" rel="noopener noreferrer">Cook County Clerk</a>, list dated {day(asOf)}. Later tax sales are not included. Ask the Clerk for today's status.
      </p>
    </div>
  );
}
