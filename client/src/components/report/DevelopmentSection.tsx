import React, { useState } from "react";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { buildingByYear, isProposed, isResidential, isUnderWay, projectCounts, type NearbyProject, type NearbyProjects, type YearOfBuilding } from "@shared/nearbyProjects";

type Props = {
  data?: NearbyProjects;
  loading: boolean;
  error: boolean;
  newsData?: any;
  newsLoading: boolean;
  newsError: boolean;
  renderLogo: (item: any) => React.ReactNode;
};

const day = (date?: string | null) => {
  if (!date) return "";
  const parsed = new Date(date.length === 10 ? `${date}T12:00:00` : date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const n = (value: number) => value.toLocaleString("en-US");
const some = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const gmaps = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, Chicago, IL`)}`;
const titleCase = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, (s) => s.toUpperCase());
const safeUrl = (value?: string | null) => {
  try { return value && /^https?:$/.test(new URL(value).protocol) ? value : undefined; } catch { return undefined; }
};
const Loading = () => <div className="kyp-biz-loading" aria-live="polite"><span /><span /><span /></div>;

/** What it is, in the City's own numbers: "New building · 3 homes · 3 stories". */
export function describeProject(p: NearbyProject): string {
  const homes = p.homes
    ? p.homes.before != null && p.homes.after != null ? `${some(p.homes.before, "home")} to ${n(p.homes.after)}`
      : `${some(Math.abs(p.homes.change), "home")} ${p.homes.change > 0 ? "added" : "removed"}`
    : p.units ? `${p.unitsAmbiguous ? "up to " : ""}${some(p.units, "home")}` : null;
  return [
    p.kind === "mixed" && "Mixed use",
    p.work === "new" ? p.singleHome ? "New single-family home" : "New building" : p.work === "renovation" ? p.homes ? "Conversion" : "Major renovation" : p.work === "demolition" ? "Teardown" : null,
    p.singleHome ? null : homes,
    p.stories ? some(p.stories, "story", "stories") : null,
  ].filter(Boolean).join(" · ") || "Project details not stated";
}

function Project({ p }: { p: NearbyProject }) {
  return <article className="kyp-biz-card" data-testid="nearby-project">
    <div><a className="nm" href={gmaps(p.address)} target="_blank" rel="noopener noreferrer"><b>{p.address}</b><span className="ext" aria-hidden="true">↗</span></a><span>{describeProject(p)}</span></div>
    <span className="kyp-biz-distance">{p.distanceMi.toFixed(2)} mi</span>
    <div className="kyp-biz-cardmeta">
      <span className="kyp-pill ind">{p.status}</span>{p.date && <span>{day(p.date)}</span>}
      {p.mainStreet && <span className="kyp-corridor">On {p.mainStreet}</span>}
      {p.zoning && <span>{p.zoning}</span>}{p.applicant && <span>{p.applicant}</span>}{p.cost ? <span>${n(Math.round(p.cost))}</span> : null}
    </div>
    {(p.contractor || p.architect) && <div className="kyp-biz-cardmeta">
      {p.contractor && <span className="kyp-pro"><i>GC</i><a href={`/discovery?view=gc-rankings&search=${encodeURIComponent(p.contractor)}`}>{p.contractor}</a></span>}
      {p.architect && <span className="kyp-pro"><i>Architect</i><a href={`/discovery?view=architect-rankings&search=${encodeURIComponent(p.architect)}`}>{p.architect}</a></span>}
    </div>}
    <details className="kyp-disclose">
      <summary><span className="lbl">{some(p.records.length, "City record")}</span><span className="chv" aria-hidden="true">▾</span></summary>
      {p.records.map((r, i) => <p key={`${r.id}-${i}`}>
        <b>{r.source}</b> · {r.status}{r.date ? ` · ${day(r.date)}` : ""}{r.id ? <> · {safeUrl(r.url) ? <a href={safeUrl(r.url)} target="_blank" rel="noopener noreferrer">{r.id}</a> : r.id}</> : safeUrl(r.url) && <> · <a href={safeUrl(r.url)} target="_blank" rel="noopener noreferrer">City page</a></>}
        {r.text && <><br />{r.text}</>}
      </p>)}
    </details>
  </article>;
}

const List = ({ items, noun }: { items: NearbyProject[]; noun: string }) => <div className="kyp-biz-list"><Long items={items} noun={noun}>{(p, i) => <Project p={p} key={`${p.id}-${i}`} />}</Long></div>;
const Closed = ({ items, label }: { items: NearbyProject[]; label: string }) => items.length === 0 ? null :
  <details className="kyp-disclose"><summary><span className="lbl">{label} ({n(items.length)})</span><span className="chv" aria-hidden="true">▾</span></summary><List items={items} noun="projects" /></details>;

const ROWS: [keyof YearOfBuilding, string][] = [
  ["one", "New single-family homes"], ["small", "New buildings, 2 to 4 homes"], ["mid", "New buildings, 5 to 19 homes"], ["large", "New buildings, 20 or more homes"],
  ["commercial", "New commercial and other buildings"], ["toSingle", "Converted to a single-family home"], ["added", "Homes added inside standing buildings"], ["removed", "Homes removed by conversion"], ["teardowns", "Teardowns"],
];

export function DevelopmentSection({ data, loading, error, newsData, newsLoading, newsError, renderLogo }: Props) {
  const [radius, setRadius] = useState<0.5 | 1>(1);
  const near = (data?.projects ?? []).filter((p) => p.distanceMi <= radius);
  const counts = projectCounts(near);
  const permitted = near.filter((p) => p.stage === "permit" && p.work !== "demolition");
  const scope = radius === 1 ? "1 mile" : "½ mile";
  const s = data?.sources;
  const unknown = error || !data;
  const permitsUnknown = unknown || s?.permits === "failed";
  const plansUnknown = unknown || (s?.council === "failed" && s?.plan === "failed" && s?.board === "failed");
  const missing = s ? [["the City Clerk's zoning filings", s.council], ["Plan Commission agendas", s.plan], ["Zoning Board records", s.board]].filter(([, state]) => state !== "ok") : [];
  const failed = missing.filter(([, state]) => state === "failed").map(([name]) => name), partial = missing.filter(([, state]) => state === "partial").map(([name]) => name);
  const years = data ? buildingByYear(near, new Date(data.checkedAt).getFullYear()) : [];
  const built = (y: YearOfBuilding) => y.one + y.small + y.mid + y.large + y.commercial;
  const most = Math.max(1, ...years.map(built));
  const block = (value: number, bad: boolean) => loading ? "…" : bad ? "—" : n(value);

  const permitList = (residential: boolean) => {
    const items = permitted.filter((p) => isResidential(p) === residential);
    const open = items.filter(isUnderWay);
    if (loading) return <Loading />;
    if (permitsUnknown) return <p className="kyp-status-empty unknown" role="alert">Building permits could not be checked.</p>;
    return <>
      {open.length ? <List items={open} noun="projects" /> : <p className="kyp-emptypanel">None with an active permit within {scope}.</p>}
      <Closed items={items.filter((p) => p.permitState === "stalled")} label="Permit suspended or expired" />
      <Closed items={items.filter((p) => p.permitState === "complete")} label="Finished" />
    </>;
  };
  const count = (residential: boolean) => loading || permitsUnknown ? scope : `${n(permitted.filter((p) => isUnderWay(p) && isResidential(p) === residential).length)} under way · ${scope}`;
  const proposed = near.filter(isProposed);

  const news = (newsData?.developments || []).filter((item: any) => item.stage === 2 || item.source === "blockclub" || item.source === "yimby");
  const newsCoverage = newsData?.pipeline?.sourceCoverage?.developmentNews;
  const newsUnavailable = newsError || newsCoverage?.status === "unavailable" || (!Array.isArray(newsData?.developments) && !newsLoading);
  const publishers = Array.from(new Set(news.map((item: any) => item.publisher || item.sourceName || item.source).filter(Boolean))).join(", ");

  return <div id="print-section-upcoming-developments">
    <div className="kyp-segrow"><div className="kyp-seg" role="group" aria-label="Distance from this property">
      {([0.5, 1] as const).map((r) => <button key={r} type="button" className={radius === r ? "on" : ""} aria-pressed={radius === r} onClick={() => setRadius(r)}>{r === 1 ? "1 mile" : "½ mile"}</button>)}
    </div></div>
    <div className="kyp-blocks" data-testid="nearby-construction-counts" aria-live="polite">
      <div className="kyp-block ind"><div className="bv">{block(counts.homesUnderWay, permitsUnknown)}</div><div><div className="bl">Homes under way</div><div className="bd">{permitsUnknown && !loading ? "Permits could not be checked" : `${some(counts.residentialUnderWay, "residential project")} with an active permit${counts.homesNotStated ? ` · ${n(counts.homesNotStated)} with no home count` : ""}`}</div></div></div>
      <div className="kyp-block slate"><div className="bv">{block(counts.commercialUnderWay, permitsUnknown)}</div><div><div className="bl">Commercial projects under way</div><div className="bd">with an active permit</div></div></div>
      <div className="kyp-block slate"><div className="bv">{block(counts.homesProposed, plansUnknown || (counts.proposed > 0 && counts.proposalsWithHomes === 0))}</div><div><div className="bl">Homes in proposals</div><div className="bd">{plansUnknown && !loading ? "Filings could not be checked" : counts.proposed ? `${some(counts.proposed, "proposal")} with no permit yet · ${counts.proposalsWithHomes === 0 ? "none states" : `${n(counts.proposalsWithHomes)} ${counts.proposalsWithHomes === 1 ? "states" : "state"}`} a home count` : "No proposals found"}</div></div></div>
    </div>

    <section id="development-residential" aria-label="Residential">
      <KypSubhead subsection={1}><span className="lbl">Residential</span><span className="ct">{count(true)}</span></KypSubhead>
      {permitList(true)}
    </section>
    <section id="development-commercial" aria-label="Commercial">
      <KypSubhead subsection={2}><span className="lbl">Commercial</span><span className="ct">{count(false)}</span></KypSubhead>
      {permitList(false)}
    </section>
    <section id="development-proposed" aria-label="Proposed">
      <KypSubhead subsection={3}><span className="lbl">Proposed</span><span className="ct">{loading || plansUnknown ? scope : `${n(proposed.length)} with no permit yet · ${scope}`}</span></KypSubhead>
      {loading ? <Loading /> : plansUnknown ? <p className="kyp-status-empty unknown" role="alert">Zoning filings and hearings could not be checked.</p> : <>
        {proposed.length ? <List items={proposed} noun="proposals" /> : <p className="kyp-emptypanel">None found within {scope}.</p>}
        <Closed items={near.filter((p) => p.work === "plan" && p.turnedDown)} label="Denied or withdrawn" />
        <Closed items={near.filter((p) => p.work === "plan" && p.sponsored && !p.turnedDown)} label="Zoning changes filed by an alderperson" />
        {failed.length > 0 && <p className="kyp-status-empty unknown">Could not be checked: {failed.join(", ")}.</p>}
        {partial.length > 0 && <p className="kyp-status-empty unknown">Some records may be missing from {partial.join(" and ")}.</p>}
      </>}
    </section>
    <section id="development-years" aria-label="Building by year">
      <KypSubhead subsection={4}><span className="lbl">Building by Year</span><span className="ct">{years.length ? `${years[0].year} to ${years[3].year} · ` : ""}{scope}</span></KypSubhead>
      {loading ? <Loading /> : permitsUnknown ? <p className="kyp-status-empty unknown" role="alert">Building permits could not be checked.</p> : <>
        <div className="kyp-charttitle">New buildings permitted</div>
        <div className="kyp-biz-mix">{years.map((y) => <div className="kyp-hbar yr" key={y.year}><span className="hl">{y.year}</span><span className="htrack"><i className="ind" style={{ width: `${built(y) / most * 100}%` }}><b className="hbar-count">{n(built(y))}</b></i></span></div>)}</div>
        <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="building-by-year">
          <thead><tr><th>What</th>{years.map((y) => <th key={y.year} style={{ paddingLeft: 10 }}>{y.year}</th>)}</tr></thead>
          <tbody>{ROWS.map(([key, label]) => <tr key={key}><td>{label}</td>{years.map((y) => <td key={y.year}>{n(y[key])}</td>)}</tr>)}</tbody>
        </table></div>
        <Closed items={near.filter((p) => p.work === "demolition")} label="Teardowns with no new plan on record" />
      </>}
    </section>
    <div className="kyp-src">
      <p>Describes records within {scope}, not this address. Each address is listed once, at its furthest stage. Major renovations are jobs with a reported cost of $1 million or more. A permit's status is the City's own.{data?.councilCheckedAt ? ` Clerk filings last checked ${day(data.councilCheckedAt)}.` : ""}</p>
      <p>Homes are the City's own count where it has entered one, otherwise read from the permit or filing. The City started that count in 2024 and fills in the newest months late, so conversions in 2023 and the latest months can be low.</p>
      <p>Sources: Chicago Building Permits, City Clerk (rezoning applications), Plan Commission, Zoning Board of Appeals, and the City's street map for main streets.</p>
    </div>

    <section id="development-news" aria-label="Development news">
      <KypSubhead subsection={5}><span className="lbl">Development News</span><span className="ct">coverage, not records</span></KypSubhead>
      {newsLoading ? <Loading /> : newsUnavailable ? <p className="kyp-status-empty unknown" role="alert">Development news could not be loaded.</p> : news.length === 0 ? <p className="kyp-emptypanel">No nearby development coverage found.</p> :
        <Long items={news} noun="articles">{(item: any) => <article className="kyp-archrow" key={item.id || item.url || item.title}>
          {renderLogo(item)}
          <div className="kyp-archbody">
            <div className="kyp-archkick"><span className="kyp-pill ind">{titleCase(item.status || "Coverage")}</span></div>
            {safeUrl(item.url) ? <a className="kyp-archtitle" href={safeUrl(item.url)} target="_blank" rel="noopener noreferrer">{item.title}</a> : <span className="kyp-archtitle">{item.title}</span>}
            <div className="kyp-biz-cardmeta">{item.address && <span>{item.address}</span>}{item.units && <span>{item.units} units</span>}{item.stories && <span>{item.stories} stories</span>}{item.developer && <span>{item.developer}</span>}{item.publishDate && <span>{day(item.publishDate)}</span>}</div>
          </div>
        </article>}</Long>}
      {newsCoverage?.status === "partial" && <p className="kyp-status-empty unknown">News coverage may be incomplete.</p>}
      <div className="kyp-src"><p>Sources: {publishers || "development news publishers"}. Units, stories and developer are read from the article.</p></div>
    </section>
  </div>;
}
