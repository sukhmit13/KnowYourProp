import React, { useState } from "react";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { useOwnerTools } from "@/contexts/AuthContext";
import { CorridorFilter, CorridorTag, corridorWords, CORRIDOR_SOURCE, isOn, type CorridorPick } from "@/components/report/CorridorFilter";
import { linkable, when } from "@/components/report/InTheNewsSection";
import { LogoTile, publisherName } from "@/components/report/LogoTile";
import { matchNews, type NewsOnlyProject, type ProjectNews, type ReportStory } from "@shared/newsReport";
import { buildingByYear, isProposed, isResidential, isUnderWay, projectCounts, type NearbyProject, type NearbyProjects, type YearOfBuilding } from "@shared/nearbyProjects";

type Props = {
  data?: NearbyProjects;
  loading: boolean;
  error: boolean;
  /** Articles about the largest projects close by, searched when this section is opened. */
  news?: ProjectNews; newsFailed?: boolean;
  /** Development stories In the News came across, at no extra cost. */
  otherStories?: ReportStory[];
  shared?: boolean; onRetryNews?: () => void;
};

const day = (date?: string | null) => {
  if (!date) return "";
  const parsed = new Date(date.length === 10 ? `${date}T12:00:00` : date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const n = (value: number) => value.toLocaleString("en-US");
const some = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const gmaps = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, Chicago, IL`)}`;
const safeUrl = (value?: string | null) => {
  try { return value && /^https?:$/.test(new URL(value).protocol) ? value : undefined; } catch { return undefined; }
};
const Loading = () => <div className="kyp-biz-loading" aria-live="polite"><span /><span /><span /></div>;

/** The total split three ways, because "units" alone hides how few are houses. */
export const unitMix = (c: { houses: number; inNewBuildings: number; addedInside: number }) => {
  const parts = [c.houses && some(c.houses, "single-family house"), c.inNewBuildings && `${n(c.inNewBuildings)} in new multi-unit buildings`, c.addedInside && `${n(c.addedInside)} added inside standing buildings`].filter(Boolean);
  return parts.length ? `: ${parts.join(", ")}` : "";
};
/** What it is, in the City's own numbers: "New building · 3 units · 3 stories". */
export function describeProject(p: NearbyProject): string {
  const homes = p.homes
    ? p.homes.before != null && p.homes.after != null ? `${some(p.homes.before, "unit")} to ${n(p.homes.after)}`
      : `${some(Math.abs(p.homes.change), "unit")} ${p.homes.change > 0 ? "added" : "removed"}`
    : p.units ? `${p.unitsAmbiguous ? "up to " : ""}${some(p.units, "unit")}` : null;
  return [
    p.kind === "mixed" && "Mixed use",
    p.work === "new" ? p.singleHome ? "New single-family home" : "New building" : p.work === "renovation" ? p.homes ? "Conversion" : "Major renovation" : p.work === "demolition" ? "Teardown" : null,
    p.singleHome ? null : homes,
    p.stories ? some(p.stories, "story", "stories") : null,
  ].filter(Boolean).join(" · ") || "Project details not stated";
}

/** Where an article's home count is not the City's, both are shown. The City's is the one that counts. */
export function countNote(s: ReportStory, p: NearbyProject): string | null {
  const said = s.saidHomes ?? s.homes, ours = p.units ?? (p.homes && p.homes.change > 0 ? p.homes.change : null);
  if (!said || p.unitsAmbiguous || said === ours) return null;
  const permit = p.stage === "permit";
  // One plan for several houses gets a permit for each house, so nothing shrank.
  if (p.singleHome && said > 1) return `The article is about ${some(said, "unit")}; this ${permit ? "permit" : "City filing"} is for 1.`;
  if (!ours) return `The article says ${some(said, "unit")}. The ${permit ? "permit" : "City filing"} does not state a count.`;
  return `${permit && p.date && s.date.slice(0, 7) < p.date.slice(0, 7) ? "First reported as" : "The article says"} ${some(said, "unit")}; the ${permit ? "permit" : "City filing"} says ${n(ours)}.`;
}
const Articles = ({ stories, p }: { stories: ReportStory[]; p?: NearbyProject }) => <div className="kyp-archrec kyp-projnews" data-testid="project-news">
  {stories.map((s) => { const at = s.sources.find((x) => linkable(x.url)); const note = p && countNote(s, p); return at && <div className="row" key={at.url}><LogoTile url={at.url} source={publisherName(at.url)} /><p>
    <a href={at.url} target="_blank" rel="noopener noreferrer">{s.headline}</a> · {publisherName(at.url)}, {when(s.date)}{!s.newsroom && " · not from a newsroom"}{note && <><br /><b>{note}</b></>}
  </p></div>; })}
</div>;

function Project({ p, stories }: { p: NearbyProject; stories?: ReportStory[] }) {
  const owner = useOwnerTools();
  return <article className="kyp-biz-card" data-testid="nearby-project">
    <div><a className="nm" href={gmaps(p.address)} target="_blank" rel="noopener noreferrer"><b>{p.address}</b><span className="ext" aria-hidden="true">↗</span></a><span>{describeProject(p)}</span></div>
    <span className="kyp-biz-distance">{p.distanceMi.toFixed(2)} mi</span>
    <div className="kyp-biz-cardmeta">
      <span className="kyp-pill ind">{p.status}</span>{p.date && <span>{day(p.date)}</span>}
      {stories && <span className="kyp-pill ctx">In the news</span>}
      <CorridorTag street={p.mainStreet} />
      {p.zoning && <span>{p.zoning}</span>}{p.applicant && <span>{p.applicant}</span>}{p.cost ? <span>${n(Math.round(p.cost))}</span> : null}
    </div>
    {(p.alsoAt?.length > 0 || p.permittedHomes > 0 || !!p.standingHomes) && <div className="kyp-biz-cardmeta">
      {p.alsoAt?.length > 0 && <span>Also filed as {p.alsoAt.join("; ")}</span>}
      {p.permittedHomes > 0 && <span>{some(p.permittedHomes, "more unit")} in this plan already {p.permittedHomes === 1 ? "has a permit" : "have permits"}, listed under Residential</span>}
      {p.standingHomes ? <span>{some(p.standingHomes, "unit")} already in the building, not counted as new</span> : null}
    </div>}
    {stories && <Articles stories={stories} p={p} />}
    {(p.contractor || p.architect) && <div className="kyp-biz-cardmeta">
      {p.contractor && <span className="kyp-pro"><i>GC</i>{owner ? <a href={`/discovery?view=gc-rankings&search=${encodeURIComponent(p.contractor)}`}>{p.contractor}</a> : p.contractor}</span>}
      {p.architect && <span className="kyp-pro"><i>Architect</i>{owner ? <a href={`/discovery?view=architect-rankings&search=${encodeURIComponent(p.architect)}`}>{p.architect}</a> : p.architect}</span>}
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

type About = Map<string, ReportStory[]>;
/** Projects in the news come first, then the nearest. */
const List = ({ items, noun, about }: { items: NearbyProject[]; noun: string; about: About }) => <div className="kyp-biz-list"><Long items={[...items.filter((p) => about.has(p.id)), ...items.filter((p) => !about.has(p.id))]} noun={noun}>{(p, i) => <Project p={p} stories={about.get(p.id)} key={`${p.id}-${i}`} />}</Long></div>;
const NewsOnly = ({ x }: { x: NewsOnlyProject }) => <article className="kyp-biz-card" data-testid="news-only-project">
  <div><a className="nm" href={gmaps(x.address)} target="_blank" rel="noopener noreferrer"><b>{x.address}</b><span className="ext" aria-hidden="true">↗</span></a><span>{x.homes ? `${some(x.homes, "unit")}, as reported` : "Unit count not reported"}</span></div>
  <span className="kyp-biz-distance">{x.miles.toFixed(2)} mi</span>
  {x.mainStreet && <div className="kyp-biz-cardmeta"><CorridorTag street={x.mainStreet} /></div>}
  <Articles stories={x.stories} />
</article>;
const Closed = ({ items, label, about }: { items: NearbyProject[]; label: string; about: About }) => items.length === 0 ? null :
  <details className="kyp-disclose"><summary><span className="lbl">{label} ({n(items.length)})</span><span className="chv" aria-hidden="true">▾</span></summary><List items={items} noun="projects" about={about} /></details>;

const ROWS: [keyof YearOfBuilding, string][] = [
  ["one", "New single-family homes"], ["small", "New buildings, 2 to 4 units"], ["mid", "New buildings, 5 to 19 units"], ["large", "New buildings, 20 or more units"],
  ["commercial", "New commercial and other buildings"], ["toSingle", "Converted to a single-family home"], ["added", "Units added inside standing buildings"], ["removed", "Units removed by conversion"], ["teardowns", "Teardowns"],
];

export function DevelopmentSection({ data, loading, error, news, newsFailed = false, otherStories = [], shared = false, onRetryNews }: Props) {
  const [radius, setRadius] = useState<0.5 | 1>(1);
  const [corridor, setCorridor] = useState<CorridorPick>(null);
  const within = (data?.projects ?? []).filter((p) => p.distanceMi <= radius);
  const near = within.filter((p) => isOn(p, corridor));
  const counts = projectCounts(near);
  const permitted = near.filter((p) => p.stage === "permit" && p.work !== "demolition");
  const scope = `${radius === 1 ? "1 mile" : "½ mile"}${corridorWords(corridor)}`;
  const s = data?.sources;
  const unknown = error || !data;
  const permitsUnknown = unknown || s?.permits === "failed";
  const plansUnknown = unknown || (s?.council === "failed" && s?.plan === "failed" && s?.board === "failed");
  const missing = s ? [["the City Clerk's zoning filings", s.council], ["Plan Commission agendas", s.plan], ["Zoning Board records", s.board]].filter(([, state]) => state !== "ok") : [];
  const failed = missing.filter(([, state]) => state === "failed").map(([name]) => name), partial = missing.filter(([, state]) => state === "partial").map(([name]) => name);
  const years = data ? buildingByYear(near, new Date(data.checkedAt).getFullYear()) : [];
  const built = (y: YearOfBuilding) => y.one + y.small + y.mid + y.large + y.commercial;
  const most = Math.max(1, ...years.map(built));
  // Matched against every project close by, so a story about one the filter hides never looks like a project the City has no record of.
  const { byProject: about, newsOnly: allNewsOnly } = matchNews(within, [news?.stories ?? [], otherStories], radius);
  const newsOnly = allNewsOnly.filter((x) => isOn(x, corridor));
  // A project can look missing only because the record holding it could not be read, so the wording says which it is.
  const cityRead = !!s && Object.values(s).every((state) => state === "ok");
  const inNews = near.filter((p) => about.has(p.id)).length;
  const newsDown = newsFailed || (news?.status === "ready" && (news.missedRecords.length > 0 || news.searches.some((x) => !x.checked)));
  const newsLine = loading || unknown ? null : [
    news?.status === "working" ? `Searching the news about the largest projects here${news.of ? `: ${news.done} of ${news.of} done` : ""}.` : null,
    inNews ? `${some(inNews, "project")} below ${inNews === 1 ? "is" : "are"} in the news, listed first and counted once.` : null,
    newsOnly.length ? `News reports ${some(newsOnly.length, "more project")}, not found in ${cityRead ? "City records yet" : "the City records that could be read"} and not in these counts.` : null,
    newsDown ? newsFailed ? "The news could not be checked." : "Some of the news could not be checked." : null,
    news?.status === "off" && !inNews && !newsOnly.length ? shared ? "The news about these projects was not searched for this report." : null : null,
    news?.status === "ready" && news.searches.length > 0 && !newsDown && !inNews && !newsOnly.length ? "No article was found about the largest projects here." : null,
  ].filter(Boolean).join(" ");
  const block = (value: number, bad: boolean) => loading ? "…" : bad ? "—" : n(value);

  const permitList = (residential: boolean) => {
    const items = permitted.filter((p) => isResidential(p) === residential);
    const open = items.filter(isUnderWay);
    if (loading) return <Loading />;
    if (permitsUnknown) return <p className="kyp-status-empty unknown" role="alert">Building permits could not be checked.</p>;
    return <>
      {open.length ? <List items={open} noun="projects" about={about} /> : <p className="kyp-emptypanel">None with an active permit within {scope}.</p>}
      <Closed items={items.filter((p) => p.permitState === "stalled")} label="Permit suspended or expired" about={about} />
      <Closed items={items.filter((p) => p.permitState === "complete")} label="Finished" about={about} />
    </>;
  };
  const count = (residential: boolean) => loading || permitsUnknown ? scope : `${n(permitted.filter((p) => isUnderWay(p) && isResidential(p) === residential).length)} under way · ${scope}`;
  const proposed = near.filter(isProposed);

  return <div id="print-section-upcoming-developments">
    <div className="kyp-segrow"><div className="kyp-seg" role="group" aria-label="Distance from this property">
      {([0.5, 1] as const).map((r) => <button key={r} type="button" className={radius === r ? "on" : ""} aria-pressed={radius === r} onClick={() => setRadius(r)}>{r === 1 ? "1 mile" : "½ mile"}</button>)}
    </div></div>
    {!loading && !unknown && <CorridorFilter items={[...within, ...allNewsOnly]} pick={corridor} onPick={setCorridor} />}
    <div className="kyp-blocks" data-testid="nearby-construction-counts" aria-live="polite">
      <div className="kyp-block ind"><div className="bv">{block(counts.homesUnderWay, permitsUnknown)}</div><div><div className="bl">Units under way</div><div className="bd">{permitsUnknown && !loading ? "Permits could not be checked" : `${some(counts.residentialUnderWay, "residential project")} with an active permit${unitMix(counts)}${counts.homesNotStated ? ` · ${n(counts.homesNotStated)} with no unit count` : ""}`}</div></div></div>
      <div className="kyp-block slate"><div className="bv">{block(counts.commercialUnderWay, permitsUnknown)}</div><div><div className="bl">Commercial projects under way</div><div className="bd">with an active permit</div></div></div>
      <div className="kyp-block slate"><div className="bv">{block(counts.homesProposed, plansUnknown || (counts.proposed > 0 && counts.proposalsWithHomes === 0))}</div><div><div className="bl">Units in proposals</div><div className="bd">{plansUnknown && !loading ? "Filings could not be checked" : counts.proposed ? `${some(counts.proposed, "proposal")} with no permit yet · ${counts.proposalsWithHomes === 0 ? "none states" : `${n(counts.proposalsWithHomes)} ${counts.proposalsWithHomes === 1 ? "states" : "state"}`} a unit count` : "No proposals found"}</div></div></div>
    </div>

    {newsLine && <div className="kyp-note tight" data-testid="construction-news" aria-live="polite"><p>{newsLine}</p>{newsDown && !shared && onRetryNews && <button type="button" className="kyp-morelink no-print" onClick={onRetryNews}>Try again →</button>}</div>}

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
        {proposed.length ? <List items={proposed} noun="proposals" about={about} /> : <p className="kyp-emptypanel">None found within {scope}.</p>}
        <Closed items={near.filter((p) => p.work === "plan" && p.turnedDown)} label="Denied or withdrawn" about={about} />
        <Closed items={near.filter((p) => p.work === "plan" && p.sponsored && !p.turnedDown)} label="Zoning changes filed by an alderperson" about={about} />
        {failed.length > 0 && <p className="kyp-status-empty unknown">Could not be checked: {failed.join(", ")}.</p>}
        {partial.length > 0 && <p className="kyp-status-empty unknown">Some records may be missing from {partial.join(" and ")}.</p>}
      </>}
    </section>
    {newsOnly.length > 0 && <section id="development-news" aria-label="Reported in the News Only">
      <KypSubhead subsection={4}><span className="lbl">Reported in the News Only</span><span className="ct">{n(newsOnly.length)} · not in the counts above</span></KypSubhead>
      <div className="kyp-biz-list"><Long items={newsOnly} noun="projects">{(x) => <NewsOnly x={x} key={x.address} />}</Long></div>
      {!cityRead && <p className="kyp-status-empty unknown">Some City records could not be read, so these may already be on file with the City.</p>}
    </section>}
    <section id="development-years" aria-label="Building by year">
      <KypSubhead subsection={newsOnly.length > 0 ? 5 : 4}><span className="lbl">Building by Year</span><span className="ct">{years.length ? `${years[0].year} to ${years[3].year} · ` : ""}{scope}</span></KypSubhead>
      {loading ? <Loading /> : permitsUnknown ? <p className="kyp-status-empty unknown" role="alert">Building permits could not be checked.</p> : <>
        <div className="kyp-charttitle">New buildings permitted</div>
        <div className="kyp-biz-mix">{years.map((y) => <div className="kyp-hbar yr" key={y.year}><span className="hl">{y.year}</span><span className="htrack"><i className="ind" style={{ width: `${built(y) / most * 100}%` }}><b className="hbar-count">{n(built(y))}</b></i></span></div>)}</div>
        <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="building-by-year">
          <thead><tr><th>What</th>{years.map((y) => <th key={y.year} style={{ paddingLeft: 10 }}>{y.year}</th>)}</tr></thead>
          <tbody>{ROWS.map(([key, label]) => <tr key={key}><td>{label}</td>{years.map((y) => <td key={y.year}>{n(y[key])}</td>)}</tr>)}</tbody>
        </table></div>
        <Closed items={near.filter((p) => p.work === "demolition")} label="Teardowns with no new plan on record" about={about} />
      </>}
    </section>
    <div className="kyp-src">
      <p>Describes records within {scope}, not this address. Each project is counted once, at its furthest stage, even when the City filed its zoning and its permit under different addresses. Homes already standing are not counted as new. Articles never change a count. Major renovations are jobs with a reported cost of $1 million or more. A permit's status is the City's own.{data?.councilCheckedAt ? ` Clerk filings last checked ${day(data.councilCheckedAt)}.` : ""}</p>
      <p>Homes are the City's own count where it has entered one, otherwise read from the permit or filing. The City started that count in 2024 and fills in the newest months late, so conversions in 2023 and the latest months can be low.</p>
      <p>Sources: Chicago Building Permits, City Clerk (rezoning applications), Plan Commission, Zoning Board of Appeals, and the City's street map. {CORRIDOR_SOURCE}</p>
    </div>

  </div>;
}
