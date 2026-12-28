import { useQuery } from "@tanstack/react-query";
import { yearRuns } from "@shared/taxSaleHistory";

interface Listed { pin: string; address: string | null; pastDueYears: number[]; pastDue: number; soldYears: number[]; checkedAt: string | null; url: string }

/** Owner-only: properties people searched whose saved Treasurer record shows past-due or sold taxes. */
export function SearchedTaxesView() {
  const { data, isLoading, isError } = useQuery<{ checked: number; properties: Listed[]; addressesMissing: boolean }>({ queryKey: ["/api/discovery/searched-taxes"] });
  if (isLoading) return <p className="py-6 text-sm">Loading the list…</p>;
  if (isError || !data) return <p className="py-6 text-sm">The list could not be loaded. Try again.</p>;
  return (
    <div className="space-y-4" data-testid="searched-taxes">
      <p className="text-sm">
        {data.properties.length} of the {data.checked} properties checked so far had past-due or sold taxes. Each balance is from the date shown, so confirm it with the Treasurer before using it.
      </p>
      {data.addressesMissing && <p className="text-sm">The County address list did not answer, so some addresses are missing.</p>}
      {data.properties.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th className="py-2 pr-4">Property</th><th className="py-2 pr-4">Past due</th><th className="py-2 pr-4">Taxes sold</th><th className="py-2">Last checked</th></tr></thead>
            <tbody>
              {data.properties.map((row) => (
                <tr key={row.pin} className="border-b align-top">
                  <td className="py-2 pr-4"><a className="underline" href={row.url} target="_blank" rel="noopener noreferrer">{row.address ?? "Address not found"}</a><small className="block">{row.pin}</small></td>
                  <td className="py-2 pr-4">{row.pastDue > 0 ? <>{row.pastDue.toLocaleString("en-US", { style: "currency", currency: "USD" })}<small className="block">{yearRuns(row.pastDueYears)} taxes</small></> : "None shown"}</td>
                  <td className="py-2 pr-4">{row.soldYears.length ? `${yearRuns(row.soldYears)} taxes` : "None shown"}</td>
                  <td className="py-2">{row.checkedAt ? new Date(row.checkedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Unknown"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
