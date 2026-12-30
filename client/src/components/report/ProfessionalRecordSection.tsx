import React from "react";
import type { ProfessionalEntry, ProfessionalJob, ProfessionalRecord, ProfessionKey } from "@shared/professionalRecord";
import { ASSESSOR_APPEALS_SINCE, ASSESSOR_APPEALS_URL } from "@shared/assessorAppeals";
import { KypSubhead } from "./AccordionSection";
import { Long } from "./Long";
import { useOwnerTools } from "@/contexts/AuthContext";

interface ProfessionalRecordSectionProps {
  data?: ProfessionalRecord;
  loading?: boolean;
  error?: boolean;
}

const GROUPS: Array<{ key: ProfessionKey; label: string; note?: string }> = [
  { key: "contractors", label: "Contractors", note: "latest in each trade first" },
  { key: "design", label: "Architects & Engineers" },
  { key: "surveyors", label: "Land Surveyors", note: "from surveys filed with the City" },
  { key: "expediters", label: "Permit Expediters" },
  { key: "zoningAttorneys", label: "Zoning Attorneys", note: "with the result of each case" },
  { key: "taxAttorneys", label: "Tax Appeal Attorneys", note: "results are for this property only" },
  { key: "titleCompanies", label: "Title Companies", note: "from past sales" },
  { key: "lenders", label: "Lenders", note: "parties with a claim, not hired work" },
];

function formatDate(raw: string, precision: ProfessionalEntry["lastSeenPrecision"]): string {
  const value = raw?.trim();
  if (!value) return "—";
  const year = value.match(/^(\d{4})/)?.[1];
  if (!year) return "—";
  if (precision === "year") return year;
  const month = value.match(/^\d{4}-(\d{2})/)?.[1];
  if (!month || Number(month) < 1 || Number(month) > 12) return "—";
  if (precision === "month") {
    return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(Date.UTC(Number(year), Number(month) - 1, 1)));
  }
  const day = value.match(/^\d{4}-\d{2}-(\d{2})/)?.[1];
  if (!day || Number(day) < 1 || Number(day) > 31) return "—";
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (parsed.getUTCDate() !== Number(day)) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(parsed);
}

function yearSpan(data: ProfessionalRecord): string {
  if (data.firstYear == null || data.lastYear == null) return "—";
  return data.firstYear === data.lastYear
    ? String(data.firstYear)
    : `${data.firstYear}–${data.lastYear}`;
}

/** The title industry's own answer: an update is a new survey, and the client may see a reduced fee or time. */
const SURVEY_UPDATES = "https://alta.org/news-and-publications/news/20160216-FAQs-for-the-New-2016-ALTANSPS-Land-Title-Survey-Standards";

const SOURCE_QUALIFICATIONS: Record<string, { partial: string; unavailable: string }> = {
  permits: {
    partial: "Chicago building-permit contact records were only partly retrieved.",
    unavailable: "Chicago building-permit contact records were unavailable; a no-record result is not confirmed.",
  },
  zoning: {
    partial: "Zoning history was only partly retrieved.",
    unavailable: "Zoning history was unavailable; a no-record result is not confirmed.",
  },
  zba: {
    partial: "Zoning Board of Appeals resolutions were only partly retrieved.",
    unavailable: "Zoning Board of Appeals resolutions were unavailable; a no-record result is not confirmed.",
  },
  taxAppeals: {
    partial: "Cook County Board of Review tax appeal records were only partly retrieved.",
    unavailable: "Cook County Board of Review tax appeal records were unavailable; a no-record result is not confirmed.",
  },
  assessorAppeals: {
    partial: "Cook County Assessor appeal records were only partly retrieved.",
    unavailable: "Cook County Assessor appeal records were unavailable; a no-record result is not confirmed.",
  },
  surveys: {
    partial: "Zoning filings were only partly checked for a survey.",
    unavailable: "Zoning filings could not be checked for a survey.",
  },
  recorder: {
    partial: "Cook County Recorder records were only partly retrieved.",
    unavailable: "Cook County Recorder records were unavailable; a no-record result is not confirmed.",
  },
};

const CHECKING: Record<string, string> = {
  permits: "building permits", zoning: "zoning history", taxAppeals: "tax appeals", surveys: "filed surveys", recorder: "recorded loans and liens",
};

/** The records carry no phone number, so the name is looked up. Lenders and owners are not somebody to hire. */
function contactSearch(entry: ProfessionalEntry): string {
  return `https://www.google.com/search?q=${encodeURIComponent([`"${entry.name}"`, entry.firm, entry.city ?? "Chicago, IL", entry.role.split(" · ")[0]].filter(Boolean).join(" "))}`;
}

/** The newest record's date already stands beside the name. */
function Job({ job, dated = true }: { job: ProfessionalJob; dated?: boolean }) {
  const notes = [dated ? formatDate(job.date, job.datePrecision) : undefined, job.ref].filter(note => note && note !== "—");
  return (
    <div className="kyp-projob">
      <span className="what">{job.what}</span>
      <span className="when">
        {notes.join(" · ")}
        {job.result && <>{notes.length > 0 && " · "}<b>{job.result}</b></>}
        {job.url && <> · <a href={job.url} target="_blank" rel="noopener noreferrer">Record ↗</a></>}
      </span>
      {job.note && <span className="what">{job.note}.</span>}
    </div>
  );
}

function Person({ entry, lender }: { entry: ProfessionalEntry; lender: boolean }) {
  const owner = useOwnerTools();
  const [latest, ...earlier] = entry.jobs ?? [];
  const years = earlier.map(job => job.date.slice(0, 4)).filter(Boolean).sort();
  const hire = !lender && !/^(Owner|Permit Applicant)/.test(entry.role);
  return (
    <div className="kyp-biz-card pro">
      <div className="kyp-professional-identity">
        {owner && entry.discoveryUrl
          ? <a className="nm" href={entry.discoveryUrl}><b>{entry.name}</b><span className="ext">↗</span></a>
          : <b>{entry.name}</b>}
        <span className="addr">{[entry.role, entry.firm, entry.city].filter(Boolean).join(" · ")}</span>
      </div>
      <span className="kyp-biz-distance">{formatDate(entry.lastSeen, entry.lastSeenPrecision)}</span>
      <div className="kyp-projobs">
        {latest && <Job job={latest} dated={latest.date !== entry.lastSeen} />}
        {earlier.length > 0 && <details className="kyp-recorder-details" data-print-open>
          <summary>
            <span className="kyp-recorder-label">{earlier.length} earlier record{earlier.length === 1 ? "" : "s"}</span>
            <span className="kyp-recorder-count">{years.length ? years[0] === years[years.length - 1] ? years[0] : `${years[0]}–${years[years.length - 1]}` : "dates not recorded"}</span>
            <span className="kyp-recorder-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div className="kyp-recorder-content">{earlier.map((job, index) => <Job job={job} key={index} />)}</div>
        </details>}
      </div>
      <div className="kyp-biz-cardmeta">
        {entry.position && <span className="kyp-pill ind">{entry.position}</span>}
        {entry.outcome && <span className="kyp-pill ind">{entry.outcome}</span>}
        {entry.tag && <span className="kyp-tag rec">{entry.tag}</span>}
        {entry.facts.slice(0, 2).map((fact, index) => <span className="f" key={`${fact}-${index}`}>{fact}</span>)}
        {hire && <a className="kyp-profind no-print" href={contactSearch(entry)} target="_blank" rel="noopener noreferrer">Find contact details ↗</a>}
      </div>
    </div>
  );
}

export function ProfessionalRecordSection({
  data,
  loading = false,
  error = false,
}: ProfessionalRecordSectionProps) {
  const groups = data
    ? GROUPS.map((group) => ({
      ...group,
      entries: (data.groups.find(({ key }) => key === group.key)?.entries ?? [])
        .slice()
      })).filter(({ entries }) => entries.length > 0)
    : [];
  const status = loading && !data
    ? "Professional records are loading."
    : error && !data
      ? "Professional records could not be loaded."
      : null;

  if (!data) {
    return (
      <div id="print-section-professional-record" className="kyp-professional-record kyp-records" aria-live="polite">
        {loading && !error ? (
          <div className="kyp-body" role="status">
            <div className="kyp-biz-loading" aria-hidden="true"><span /></div>
            {status}
          </div>
        ) : (
          <div className="kyp-body" role={error ? "alert" : "status"}>
            {status ?? "Professional records are not available."}
          </div>
        )}
      </div>
    );
  }

  const span = yearSpan(data);
  const checking = Object.keys(data.sourceCoverage ?? {}).filter(key => CHECKING[key] && data.sourceCoverage[key].status === "pending");
  const incompleteRetrieval = Object.values(data.sourceCoverage ?? {}).some(source => source.status !== "available");
  const qualifications = Object.entries(data.sourceCoverage ?? [])
    .flatMap(([key, coverage]) => {
      const source = SOURCE_QUALIFICATIONS[key];
      if (!source || coverage.status === "available" || coverage.status === "pending") return [];
      return [coverage.status === "partial" ? source.partial : source.unavailable];
    });
  if (error) qualifications.unshift("Refresh failed; showing the available record data.");
  if (groups.length === 0 && !checking.length) qualifications.push("No professional entries are available in this record.");
  if (groups.length > 0 && (data.firstYear == null || data.lastYear == null)) {
    qualifications.push("Filing-year bounds are incomplete; the earliest and latest filing years could not both be confirmed.");
  }
  if (data.unnamedClosing) qualifications.push(`The State's filing for the ${formatDate(data.unnamedClosing.date, "day")} sale does not name the title company${data.unnamedClosing.escrow ? `. Its escrow number is ${data.unnamedClosing.escrow}` : ""}.`);
  qualifications.push("A profession with no record is not shown.");
  qualifications.push("Zoning Board of Appeals entries reflect indexed published resolutions, not an exhaustive history across all years.");
  return (
    <div id="print-section-professional-record" className="kyp-professional-record kyp-records">
      <div className="kyp-blocks">
        <div className="kyp-block ind">
          <div className="bv">{incompleteRetrieval && data.totalNames === 0 ? "—" : data.totalNames}</div>
          <div className="bl">Name{data.totalNames === 1 ? "" : "s"} on record</div>
          <div className="bd">{data.sourceCoverage?.recorder ? "permits, zoning, tax appeals, sales and recorded documents" : "permits, zoning, tax appeals and sales"}</div>
        </div>
        <div className="kyp-block slate">
          <div className="bv">{incompleteRetrieval && data.groupCount === 0 ? "—" : data.groupCount}</div>
          <div className="bl">Profession{data.groupCount === 1 ? "" : "s"} represented</div>
          <div className="bd">distinct recorded professions</div>
        </div>
        <div className="kyp-block slate">
          <div className="bv txt">{span}</div>
          <div className="bl">Years covered</div>
          <div className="bd">earliest and latest filing</div>
        </div>
      </div>
      {checking.length > 0 && <p className="text-sm text-muted-foreground" role="status">Still checking {checking.map(key => CHECKING[key]).join(", ")}. More names may be added.</p>}
      {groups.map((group, index) => (
        <section key={group.key} aria-label={group.label}>
          <KypSubhead subsection={index + 1}>
            <span className="lbl">{group.label}</span>
            <span className="ct">
              {group.entries.length} name{group.entries.length === 1 ? "" : "s"} · {group.note ?? "most recent first"}
            </span>
          </KypSubhead>
          <div>
            <div className="kyp-biz-list pro">
              <Long items={group.entries} noun={group.label.toLowerCase()}>
                {(entry) => <Person entry={entry} lender={group.key === "lenders"} key={entry.key} />}
              </Long>
            </div>
            {group.key === "surveyors" && <p className="kyp-src flow" data-testid="survey-update-note">Need a current survey? Ask this surveyor about updating theirs. An update <a href={SURVEY_UPDATES} target="_blank" rel="noopener noreferrer">may cost less or take less time</a>, depending on how old the survey is and what has changed since. AI copied the names from the survey twice, and only matching ones are shown.</p>}
          </div>
        </section>
      ))}
      <div className="kyp-src">
        <p>{qualifications.length > 0 && <>{qualifications.join(" ")} </>}A name on a permit shows who was listed for the work, not who finished it. A permit can name a trade without saying which part of the job it did. Sources: <a href="https://data.cityofchicago.org/d/ydr8-5enu" target="_blank" rel="noopener noreferrer">City of Chicago building permits</a>, <a href="https://datacatalog.cookcountyil.gov/d/6yjf-dfxs" target="_blank" rel="noopener noreferrer">Cook County Assessor permits</a>, Chicago City Clerk and Zoning Board of Appeals records, <a href="https://datacatalog.cookcountyil.gov/d/7pny-nedm" target="_blank" rel="noopener noreferrer">Board of Review appeals</a>, <a href={ASSESSOR_APPEALS_URL} target="_blank" rel="noopener noreferrer">Assessor appeals since {ASSESSOR_APPEALS_SINCE}</a>, <a href="https://data.illinois.gov/d/it54-y4c6" target="_blank" rel="noopener noreferrer">Illinois sale filings</a>{data.sourceCoverage?.recorder && ", Cook County Recorder"}. Different spellings of one name are grouped.</p>
      </div>
    </div>
  );
}