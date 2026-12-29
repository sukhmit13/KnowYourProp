import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { claimTarget, hearingTarget, revealRecord, violationTarget } from "@/lib/revealRecord";
import { countReadings, type ReadViolation } from "@shared/buildingRecords";

const day = (iso?: string | null) => {
  const d = new Date(`${(iso ?? "").slice(0, 10)}T12:00:00`);
  return isNaN(d.getTime()) ? "date not given" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
/** The City writes in capitals. Only the letter case changes. */
const readable = (text?: string | null) => {
  const t = (text ?? "").trim();
  return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, c => c.toUpperCase()) : t;
};

/** Could not be checked is never shown as none found. */
export const NotChecked = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground flex items-center gap-1" data-testid="not-checked"><AlertTriangle className="w-4 h-4" />{children}</p>
);
export const MissedAddresses = ({ data, what }: { data: any; what: string }) =>
  data?.missedAddresses?.length && !data.apiError && !data.parseError
    ? <NotChecked>{what} could not be checked for {data.missedAddresses.join("; ")}. More may exist.</NotChecked> : null;

const CHIP = { open: ["open", "Open"], no_entry: ["stale", "No entry"], likely_resolved: ["stale", "Likely resolved"], complied: ["complied", "Complied"] } as const;

function ViolationRow({ row }: { row: ReadViolation }) {
  const [tone, label] = CHIP[row.reading];
  const comments = readable(row.comments);
  return (
    <div className="kyp-viol" id={row.id ? violationTarget(row.id) : undefined} data-testid={`violation-${row.reading}`}>
      <span className={`vchip ${tone}`}>{label}</span>
      <div className="vbody">
        <div className="vsc">{readable(row.violationDescription) || "Description not given"}</div>
        {comments && <div className="vnote">Inspector: {comments}</div>}
        <div className="vmeta">
          {row.filedAt ? `${row.filedAt} · ` : ""}Cited {day(row.violationDate)}{row.violationCode ? ` · ${row.violationCode}` : ""}
          {row.reading === "complied" && row.statusDate ? ` · complied ${day(row.statusDate)}` : ""}
          {row.reading === "likely_resolved" ? ` · City still lists it as ${String(row.violationStatus).toLowerCase()}` : ""}
          {row.reading !== "complied" && /passed|closed/i.test(row.inspectionStatus ?? "") ? ` · inspection ${row.inspectionStatus.toLowerCase()}` : ""}
        </div>
        {row.note && <div className="vmeta">{row.note}</div>}
      </div>
    </div>
  );
}

export function BuildingViolations({ data, rows, isLoading, checkingMore, subsection }: {
  data: any; rows: ReadViolation[]; isLoading: boolean; checkingMore: boolean; subsection?: number;
}) {
  const known = !!data && !data.apiError && !data.parseError;
  const count = countReadings(rows);
  const unresolved = rows.filter(row => row.reading === "open" || row.reading === "no_entry");
  const settled = rows.filter(row => row.reading === "likely_resolved" || row.reading === "complied");
  const partly = checkingMore || !!data?.missedAddresses?.length;
  const settledKinds = [count.likely_resolved && `${count.likely_resolved.toLocaleString()} likely resolved`, count.complied && `${count.complied.toLocaleString()} complied`].filter(Boolean).join(" · ");
  return (
    <div id="dob-violations">
      <KypSubhead subsection={subsection}>
        <span className="lbl">Building Violations</span>
        {known && <span className="ct">{rows.length.toLocaleString()} on file</span>}
        <span className="rule" />
      </KypSubhead>
      {isLoading ? <div className="space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-2/3" /></div>
        : !known ? <NotChecked>{data?.parseError ? "This address could not be read, so violations were not checked." : "City violation records could not be checked."}</NotChecked>
        : <>
          <MissedAddresses data={data} what="Violations" />
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">{checkingMore ? "None found yet. Checking the parcel's other addresses…" : `No violations on file since 2006${partly ? " for the addresses checked" : ""}.`}</p> : <>
            <div className="kyp-blocks" data-testid="dob-violations-hero" style={{ gridTemplateColumns: `repeat(${1 + +!!count.likely_resolved + +!!count.complied},1fr)` }}>
              <div className={`kyp-block ${count.open ? "bad" : partly ? "slate" : "grn"}`}>
                <div className="bv">{count.open.toLocaleString()}</div>
                <div><div className="bl">Open</div><div className="bd">{count.open ? "no fix or later financed sale on record" : partly ? "so far" : "none unresolved"}</div></div>
              </div>
              {count.likely_resolved > 0 && <div className="kyp-block slate">
                <div className="bv">{count.likely_resolved.toLocaleString()}</div>
                <div><div className="bl">Likely resolved</div><div className="bd">sold with a mortgage since</div></div>
              </div>}
              {count.complied > 0 && <div className="kyp-block slate">
                <div className="bv">{count.complied.toLocaleString()}</div>
                <div><div className="bl">Complied</div><div className="bd">closed by the City</div></div>
              </div>}
            </div>
            <Long items={unresolved} noun="unresolved violations">{(row, i) => <ViolationRow key={row.id || i} row={row} />}</Long>
            {settled.length > 0 && <details className="kyp-recorder-details" data-print-open data-testid="violations-settled">
              <summary><span className="kyp-recorder-label">Earlier violations</span><span className="kyp-recorder-count">{settledKinds}</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
              <div className="kyp-recorder-content"><Long items={settled} noun="earlier violations">{(row, i) => <ViolationRow key={row.id || i} row={row} />}</Long></div>
            </details>}
          </>}
        </>}
    </div>
  );
}

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** What the City's words mean, for the outcomes on this list only. Municipal Code 2-14-078 and 2-14-108. */
const OUTCOMES: [RegExp, string][] = [
  [/^default$/i, "the owner didn't appear and the case was decided without them. They can ask to reopen it within 21 days for good cause, or at any time if they were never properly notified"],
  [/^continuance$/i, "the hearing was moved to a later date"],
  [/^liable$/i, "the hearing officer found the violation proven"],
  [/^not liable$/i, "the hearing officer found it not proven"],
  [/^non-suit$/i, "the case ended without a decision. The City can do this once repairs are shown, and it can file again"],
];

export function CityHearings({ hearings, scofflaw, isLoading, subsection, recordedAs }: {
  hearings: any[] | null | undefined; scofflaw: any; isLoading: boolean; subsection?: number;
  /** County document numbers of the filings that carry each case's number. */
  recordedAs?: Map<string, string[]>;
}) {
  const onLatest = !!scofflaw?.lists?.includes(scofflaw.latestList);
  return (
    <div id="dob-hearings">
      <KypSubhead subsection={subsection}>
        <span className="lbl">City Hearings</span>
        {hearings && <span className="ct">{plural(hearings.length, "case")}</span>}
        <span className="rule" />
      </KypSubhead>
      {isLoading ? <Skeleton className="h-4 w-2/3" /> : <>
        {!hearings ? <NotChecked>City building hearings could not be checked.</NotChecked>
          : hearings.length === 0 ? <p className="text-sm text-muted-foreground">No building cases found at the City's hearings department.</p>
          : <Long items={hearings} noun="cases">{(c: any) => (
            <div className="kyp-viol" id={hearingTarget(c.id)} key={c.id} data-testid="hearing-case">
              <span className="vchip stale">{c.disposition ?? "No decision"}</span>
              <div className="vbody">
                <div className="vsc">{plural(c.violations.length, "violation")}{c.fine ? ` · ${c.fine.low === c.fine.high ? `${money(c.fine.high)} fine` : `fines of ${money(c.fine.low)} to ${money(c.fine.high)}`} listed` : ""}</div>
                <div className="vnote">{c.violations.slice(0, 2).map(readable).join(" · ")}{c.violations.length > 2 ? ` · ${c.violations.length - 2} more` : ""}</div>
                <div className="vmeta">Case {c.id}{c.violationDate ? ` · cited ${day(c.violationDate)}` : ""}{c.hearingDate ? ` · ${c.hearingDate > new Date().toISOString().slice(0, 10) ? "next" : "last"} hearing ${day(c.hearingDate)}` : ""}</div>
                {recordedAs?.get(c.id)?.map(doc => <div className="vmeta" key={doc}>Recorded with the county as document #{doc} · <button type="button" className="kyp-reclink no-print" onClick={() => revealRecord(claimTarget(doc))}>See the filing</button></div>)}
              </div>
            </div>
          )}</Long>}
        {!!hearings?.length && <p className="kyp-caveat" data-testid="hearing-meanings">
          {OUTCOMES.filter(([word]) => hearings.some((c: any) => String(c.disposition ?? "").split(" and ").some((d: string) => word.test(d.trim())))).map(([word, means]) => {
            const name = String(word.source).slice(1, -1);
            return <span key={name}><b>{name[0].toUpperCase() + name.slice(1)}:</b> {means}. </span>;
          })}
          Building cases in Cook County Circuit Court aren't in the City's hearing records. Sources: <a href="https://data.cityofchicago.org/d/awqx-tuwv" target="_blank" rel="noopener noreferrer">City hearings</a>, the City's{" "}
          <a href="https://www.chicago.gov/city/en/depts/ah/supp_info/glossary_of_terms.html" target="_blank" rel="noopener noreferrer">hearing terms</a> and{" "}
          <a href="https://codelibrary.amlegal.com/codes/chicago/latest/overview" target="_blank" rel="noopener noreferrer">Municipal Code</a> 2-14.
        </p>}
        {!scofflaw ? <NotChecked>The City's Building Code Scofflaw List could not be checked.</NotChecked>
          : <p className="kyp-caveat" id="dob-scofflaw" data-testid="scofflaw">
            <b>Building Code Scofflaw List:</b>{" "}
            {onLatest ? `on the latest list (${day(scofflaw.latestList)})` : scofflaw.lists.length ? `not on the latest list (${day(scofflaw.latestList)}). Last listed ${day(scofflaw.lists[0])}` : `not listed (checked through ${day(scofflaw.latestList)})`}
            {scofflaw.caseNumber ? `. Circuit Court case ${scofflaw.caseNumber}` : ""}.
          </p>}
      </>}
    </div>
  );
}
