import { MapLink } from "./MapLink";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CommercialZoningNearby, Filer, SimilarCases, WardFilings } from "@shared/zoningFilings";
import { KypSubhead } from "./AccordionSection";

const get = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error("Zoning records are not available right now.");
  return res.json();
};
const HOUR = 3_600_000;

export function useWardFilings(ward: number | null | undefined) {
  return useQuery<WardFilings>({
    queryKey: ["/api/zoning-cases/ward", ward], enabled: !!ward, staleTime: HOUR, refetchOnWindowFocus: false,
    queryFn: () => get(`/api/zoning-cases/ward?ward=${ward}`),
  });
}
/** Asked only when a use is not allowed: commercial zoning next door is what makes a rezoning realistic. */
export function useCommercialZoningNearby(enabled: boolean, address?: string | null, lat?: number | null, lon?: number | null) {
  return useQuery<CommercialZoningNearby>({
    queryKey: ["/api/commercial-zoning-nearby", address, lat, lon], enabled: enabled && !!address && lat != null && lon != null, staleTime: HOUR, refetchOnWindowFocus: false,
    queryFn: () => get(`/api/commercial-zoning-nearby?${new URLSearchParams({ address: address!, lat: String(lat), lon: String(lon) })}`),
  });
}
export function useSimilarCases(use: string | null | undefined, lat?: number | null, lon?: number | null) {
  return useQuery<SimilarCases | null>({
    queryKey: ["/api/zoning-cases/similar", use, lat, lon], enabled: !!use && lat != null && lon != null, staleTime: HOUR, refetchOnWindowFocus: false,
    queryFn: () => get(`/api/zoning-cases/similar?${new URLSearchParams({ use: use!, lat: String(lat), lon: String(lon) })}`),
  });
}

const Ardc = () => <a href="https://www.iardc.org/Lawyer/Search" target="_blank" rel="noopener noreferrer">Check ARDC ↗</a>;
const lastFiled = (value: string) => value.length === 4 ? value
  : new Date(`${value}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
const show = (n: number) => n || "—";

function FilerTable({ people, kind, testId }: { people: Filer[]; kind: "zba" | "rezoning"; testId: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="kyp-dtab kyp-zba-table" data-testid={testId}>
        <thead><tr>
          <th>Attorney or firm</th><th>{kind === "zba" ? "Cases" : "Rezonings"}</th>
          {kind === "zba" && <><th>Granted</th><th>Denied</th><th>Withdrawn</th><th>Continued</th></>}
          <th>{kind === "zba" ? "Latest" : "Last filed"}</th>
        </tr></thead>
        <tbody>{people.map((p) => (
          <tr key={p.name}>
            <td><b>{p.name}</b> <Ardc />{p.firm && <span className="sm">{p.firm}</span>}</td>
            <td>{p.cases}</td>
            {kind === "zba" && <><td>{show(p.granted)}</td><td>{show(p.denied)}</td><td>{show(p.withdrawn)}</td><td>{show(p.continued)}</td></>}
            <td>{lastFiled(p.last)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Who has filed in the ward. Counts only: no win rates, because nearly every case is granted. */
export function WardFilers({ subsection, kind, data, isError }: {
  subsection: number; kind: "zba" | "rezoning"; data?: WardFilings; isError?: boolean;
}) {
  const [recent, setRecent] = useState(false);
  const part = kind === "zba" ? data?.zba : data?.rezonings;
  const city = kind === "zba" ? data?.city?.zba : data?.city?.rezonings;
  const order = (people: Filer[]) => (recent ? [...people].sort((a, b) => b.last.localeCompare(a.last) || b.cases - a.cases) : people).slice(0, 10);
  const facts: [string, number][] = !data ? [] : kind === "zba"
    ? [["Cases", data.zba.total], ["Granted", data.zba.granted], ["Denied", data.zba.denied], ["Withdrawn", data.zba.withdrawn], ["Continued", data.zba.continued]]
    : [["Rezonings", data.rezonings.total], ["Passed", data.rezonings.passed], ["By an attorney", data.rezonings.named], ["By the alderperson", data.rezonings.alderman]];
  return (
    <>
      <KypSubhead subsection={subsection}>
        <span className="lbl">Attorneys who have filed in {data ? `Ward ${data.ward}` : "this ward"}</span>
        <span className="ct">{kind === "zba" ? "Zoning Board cases" : "rezonings"}{data && ` filed since January ${data.since}`}</span>
      </KypSubhead>
      <div data-testid={`ward-filers-${kind}`}>
        {!data || !part ? (
          <div className="kyp-status-empty unknown">{isError ? "The ward's filing records are not available right now. This does not mean that there are none." : "Loading the ward's filing records…"}</div>
        ) : (
          <>
            <div className="kyp-recgrid inline" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(120px, 1fr))` }}>
              {facts.map(([label, value], i) => <div key={label} className={i === 0 ? "hi" : ""}><span className="k">{label}</span><span className="v">{value}</span></div>)}
            </div>
            {part.people.length > 1 && (
              <div className="flex justify-end items-center gap-1 no-print mb-2">
                <span className="text-xs text-muted-foreground mr-1">Sort by</span>
                {([["Case volume", false], ["Most recent", true]] as const).map(([label, value]) => (
                  <button key={label} type="button" aria-pressed={recent === value} onClick={() => setRecent(value)}
                    className={`text-xs px-2.5 py-1 rounded-md border ${recent === value ? "bg-[#232d6e] text-white border-[#232d6e] font-semibold" : "bg-white text-[#54544f] border-[#e7e5df] hover:bg-muted"}`}>{label}</button>
                ))}
              </div>
            )}
            {part.people.length > 0 ? <FilerTable people={order(part.people)} kind={kind} testId={`ward-filers-table-${kind}`} />
              : <p className="kyp-tax-muted">No attorney is named on this ward's filings in this period.</p>}
            {city && city.length > 0 && (
              <>
                <div className="kyp-cxlbl">Citywide · few cases in this ward</div>
                <FilerTable people={order(city)} kind={kind} testId={`city-filers-table-${kind}`} />
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** The coverage sentence for the section's one source line. */
export function FilingsSource({ data, kind }: { data?: WardFilings; kind: "zba" | "rezoning" }) {
  if (!data) return null;
  const checked = new Date(data.updatedAt).toLocaleDateString("en-US", { dateStyle: "medium" });
  return kind === "zba" ? (
    <>
      Results: the city's <a href="https://gisapps.chicago.gov/ZoningMapWeb/?liab=1&config=zoning" target="_blank" rel="noopener noreferrer">Zoning Board docket</a>.
      Names: signed Zoning Board resolutions, which name an attorney on {data.zba.named} of these {data.zba.total} cases; {data.zba.self} were self-represented and the rest have no name on file.
      Cases are counted by today's ward map. Updated {checked}. Public records, not endorsements.{" "}
    </>
  ) : (
    <>
      Rezonings: <a href="https://chicityclerkelms.chicago.gov/" target="_blank" rel="noopener noreferrer">Office of the City Clerk</a>. Names: the filed applications, which name an attorney on {data.rezonings.named} of these {data.rezonings.total};
      {" "}{data.rezonings.alderman} were filed by the alderperson{data.rezonings.self > 0 && `, ${data.rezonings.self} without an attorney`}{data.rezonings.unread > 0 && `, and ${data.rezonings.unread} could not be read`}.
      Counted by the ward named on the application. Updated {checked}. Public records, not endorsements.{" "}
    </>
  );
}

const TONE: Record<string, string> = { granted: "good", denied: "bad" };
export const outcomeLabel = (outcome: string) => outcome === "pending" ? "No final action recorded" : outcome[0].toUpperCase() + outcome.slice(1);

export function SimilarDecisions({ subsection, use, data }: { subsection: number; use: string; data: SimilarCases }) {
  return (
    <>
      <KypSubhead subsection={subsection}>
        <span className="lbl">{use} requests decided by the Board</span>
        <span className="ct">citywide since {data.since} · {data.total} {data.total === 1 ? "case" : "cases"}, {data.granted} granted</span>
      </KypSubhead>
      <div><table className="kyp-dtab" data-testid="similar-decisions">
        <thead><tr><th>Nearest cases</th><th>Distance</th><th>Result</th></tr></thead>
        <tbody>{data.nearest.map((c) => (
          <tr key={c.record}>
            <td><MapLink at={[c.address]}>{c.address}</MapLink><span className="why">{c.description} · Case {c.record}</span></td>
            <td>{c.miles.toFixed(1)} mi</td>
            <td><span className={`kyp-pill ${TONE[c.outcome] ?? "ctx"}`}>{outcomeLabel(c.outcome)}</span></td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
