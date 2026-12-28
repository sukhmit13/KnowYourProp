import { MapLink } from "./MapLink";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { KypSubhead } from "@/components/report/AccordionSection";
import { NotChecked } from "@/components/report/BuildingViolations";
import { Long } from "@/components/report/Long";
import { away, isHere, letterStatus, NOTICE_TEXT, stateStatus, tankStatus, tankWords, USE_NAME, years, type EnvironmentHistory } from "@shared/environmentHistory";

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const DATA = "https://data.cityofchicago.org/d/";
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
interface Line { key: string; feet: number; address: string; what: string; detail: ReactNode; when: string }

function linesOf(h: EnvironmentHistory): Line[] {
  return [
    ...(h.state ?? []).map((r) => ({ feet: 0, address: "", key: `s${r.id}`, what: "Underground tanks, State record", when: "",
      detail: <>{stateStatus(r)}{r.violations && " An open notice of violation is listed."}{r.tanks.filter((t) => t.status !== "removed").map((t, i) => <span key={i} className="block">{cap(tankWords(t))}</span>)}<a href={`https://webapps.sfm.illinois.gov/USTSearch/Facility.aspx?ID=${r.id}`} target="_blank" rel="noopener noreferrer">See the State's record</a></> })),
    ...h.tanks.map((t, i) => ({ ...t, key: `t${i}`, what: "Underground tanks", detail: `${t.products.length ? `${cap(t.products.join(", "))}. ` : ""}${tankStatus(t)}`, when: years(t.first, t.last) })),
    ...h.letters.map((l, i) => ({ ...l, key: `l${i}`, what: "Leaking tank cleanup", detail: `${letterStatus(l)}${l.incident ? ` State incident ${l.incident}.` : ""}`, when: l.date ? day(l.date) : "" })),
    ...h.notices.map((n, i) => ({ ...n, key: `n${i}`, what: n.kind === "street" ? "Street contamination agreement" : "Thorium review", detail: NOTICE_TEXT[n.kind], when: n.date ? day(n.date) : "" })),
    ...h.uses.map((u, i) => ({ ...u, key: `u${i}`, what: USE_NAME[u.kind], detail: "City inspections or permits on file.", when: years(u.first, u.last) })),
  ];
}
const Row = ({ line, where }: { line: Line; where?: boolean }) => (
  <div className="kyp-viol" data-testid={where ? "environment-nearby" : "environment-here"}>
    <div className="vbody">
      <div className="vsc">{line.what}{line.when ? ` · ${line.when}` : ""}</div>
      <div className="vnote">{line.detail}</div>
      {where && <div className="vmeta">{line.address && <MapLink at={[line.address]}>{line.address}</MapLink>} · {away(line.feet)}</div>}
    </div>
  </div>
);

export function EnvironmentHistoryPanel({ data, isLoading, subsection, children }: { data?: EnvironmentHistory | null; isLoading: boolean; subsection?: number; children?: ReactNode }) {
  const all = data ? linesOf(data) : [], here = all.filter(isHere), near = all.filter((l) => !isHere(l)).sort((a, b) => a.feet - b.feet);
  return (
    <div id="dob-environment">
      <KypSubhead subsection={subsection}>
        <span className="lbl">Environmental History</span>
        {data && <span className="ct">{here.length + data.tickets.length ? `${here.length + data.tickets.length} on this property` : "none found on this property"}{near.length ? ` · ${near.length} within ${data.feet} ft` : ""}</span>}
        <span className="rule" />
      </KypSubhead>
      {isLoading ? <Skeleton className="h-4 w-2/3" /> : !data ? <NotChecked>The City's environmental records could not be checked.</NotChecked> : <>
        {here.map((line) => <Row key={line.key} line={line} />)}
        {data.tickets.length > 0 && <Long items={data.tickets} noun="tickets">{(t, i) => (
          <div className="kyp-viol" key={i} data-testid="environment-ticket">
            <div className="vbody">
              <div className="vsc">Environmental ticket{t.count > 1 ? `s (${t.count})` : ""}{t.date ? ` · ${day(t.date)}` : ""}</div>
              <div className="vnote">{t.what}{t.outcome ? `. ${t.outcome}` : ""}{t.fine ? `. $${t.fine.toLocaleString("en-US")} fine listed` : ""}.</div>
              {t.code && <div className="vmeta">City Code {t.code}</div>}
            </div>
          </div>
        )}</Long>}
        {here.length + data.tickets.length === 0 && <p className="text-sm text-muted-foreground" data-testid="environment-none">No environmental records were found at this address{data.missed.length ? " in the lists that answered" : ""}. That does not mean the ground is clean.</p>}
        {data.missed.length > 0 && <NotChecked>Could not be checked: {data.missed.join(", ")}.</NotChecked>}
        {near.length > 0 && <details className="kyp-disclose" data-print-open><summary><span className="lbl">Next door and nearby, within {data.feet} ft ({near.length})</span><span className="chv" aria-hidden="true">▾</span></summary>
          <Long items={near} noun="records">{(line) => <Row key={line.key} line={line} where />}</Long>
        </details>}
        {children}
        <p className="kyp-src flow">
          A record shows what was reported to the City, not what is in the ground today. Older tank permits run from the 1940s, and the same tank can appear twice. For this property, tanks come from the State Fire Marshal's current list. Nearby tanks come from the City's list, which it no longer updates. Distances are straight lines from the building. Source: City of Chicago <a href={`${DATA}ug5u-hxnx`} target="_blank" rel="noopener noreferrer">storage tanks</a>, <a href={`${DATA}6gqn-e2ij`} target="_blank" rel="noopener noreferrer">cleanup letters and holds</a>, <a href={`${DATA}i9rk-duva`} target="_blank" rel="noopener noreferrer">inspections</a>, <a href={`${DATA}ir7v-8mc8`} target="_blank" rel="noopener noreferrer">permits</a> and <a href={`${DATA}yqn4-3th2`} target="_blank" rel="noopener noreferrer">tickets</a>, and the <a href="https://webapps.sfm.illinois.gov/USTSearch/" target="_blank" rel="noopener noreferrer">State Fire Marshal's tank search</a>.
        </p>
      </>}
    </div>
  );
}
