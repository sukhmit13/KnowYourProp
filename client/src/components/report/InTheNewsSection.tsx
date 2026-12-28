import React, { useState } from "react";
import { CorridorFilter, CorridorTag, corridorWords, CORRIDOR_SOURCE, isOn, type CorridorPick } from "@/components/report/CorridorFilter";
import { KypSubhead } from "@/components/report/AccordionSection";
import { LogoTile, publisherName } from "@/components/report/LogoTile";
import { Long } from "@/components/report/Long";
import type { projectCounts } from "@shared/nearbyProjects";
import { failedSearches, isScene, type NewsReport, type NewsSearch, type ReportStory } from "@shared/newsReport";

type Props = {
  news?: NewsReport; failed: boolean; shared: boolean; onRetry: () => void;
  /** The one count of building close by, from Nearby Construction. Left out when the City's records could not be read. */
  construction?: ReturnType<typeof projectCounts>; onOpenConstruction?: () => void;
};

const KIND: Record<ReportStory["kind"], string> = { food: "Food & Drink", culture: "Arts & Design", development: "Development", opening: "Opening", closing: "Closing", street: "Streets & Transit", other: "Neighborhood" };
export const when = (date: string) => {
  const parsed = new Date(`${date.length === 7 ? `${date}-15` : date.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString("en-US", { month: "short", ...(date.length === 7 ? {} : { day: "numeric" as const }), year: "numeric", timeZone: "UTC" });
};
const some = (n: number) => `${n} ${n === 1 ? "story" : "stories"}`;
export const linkable = (url: string) => /^https?:\/\//i.test(url);

function Story({ story: s, here }: { story: ReportStory; here?: boolean }) {
  const [first, ...more] = s.sources.filter((p) => linkable(p.url));
  if (!first) return null;
  const place = [s.address, here ? null : s.miles == null ? s.place : `${s.miles < 0.1 ? "under 0.1" : s.miles.toFixed(1)} mi`, s.homes ? `${s.homes} homes` : null].filter(Boolean).join(" · ");
  return <article className="kyp-archrow" data-testid="news-story">
    <LogoTile url={first.url} source={publisherName(first.url)} />
    <div className="kyp-archbody">
      <div className="kyp-archkick">
        <span className="kyp-archdate">{when(s.date)}</span><span className="kyp-archtag">{KIND[s.kind]}</span>
        {s.status && s.status !== "other" && <span className="kyp-archtag adj">{s.status}</span>}
        {!s.newsroom && <span className="kyp-archtag adj">Not from a newsroom</span>}
      </div>
      <a className="kyp-archtitle" href={first.url} target="_blank" rel="noopener noreferrer">{s.headline}</a>
      <div className="kyp-archsum">{s.summary}</div>
      {(place || s.mainStreet) && <div className="kyp-biz-cardmeta">{place && <span>{place}</span>}<CorridorTag street={s.mainStreet} /></div>}
      {s.cityRecord && <div className="kyp-archrec"><b>City record:</b> {s.cityRecord.status}{s.cityRecord.date ? `, ${when(s.cityRecord.date)}` : ""}</div>}
      <div className="kyp-archfoot">{[first, ...more.slice(0, 2)].map((p) => <a key={p.url} className="kyp-archread" href={p.url} target="_blank" rel="noopener noreferrer">Read at {publisherName(p.url)} ↗</a>)}</div>
    </div>
  </article>;
}

/** The stories behind a sentence, by publisher: "Block Club Chicago 1 2, WTTW". */
function Sources({ stories }: { stories: { headline: string; url: string }[] }) {
  const by = new Map<string, typeof stories>();
  for (const s of stories) if (linkable(s.url)) by.set(publisherName(s.url), [...(by.get(publisherName(s.url)) ?? []), s]);
  return <span className="src">{Array.from(by.entries()).map(([name, own]) => <span key={name}>{own.map((s, i) =>
    <a key={s.url} href={s.url} title={s.headline} aria-label={`${s.headline}, at ${name}`} target="_blank" rel="noopener noreferrer">{i ? i + 1 : own.length > 1 ? `${name} 1` : name}</a>)}</span>)}</span>;
}

export function InTheNewsSection({ news, failed, shared, onRetry, construction, onOpenConstruction }: Props) {
  const [corridor, setCorridor] = useState<CorridorPick>(null);
  const retry = !shared && <button type="button" className="kyp-morelink no-print" onClick={onRetry}>Try again →</button>;
  const wrap = (body: React.ReactNode) => <div id="print-section-news" aria-live="polite">{body}</div>;
  if (failed) return wrap(<><p className="kyp-status-empty unknown" role="alert">The news could not be searched.</p>{retry}</>);
  if (!news) return wrap(<div className="kyp-biz-loading"><span /><span /><span /></div>);
  if (news.status === "off") return wrap(<p className="kyp-emptypanel">{shared ? "The news was not searched for this report." : "The news is searched when you open this section."}</p>);
  if (news.status === "working") return wrap(<><div className="kyp-biz-loading"><span /><span /><span /></div>
    <p className="kyp-emptypanel" role="status">Searching the news{news.of > 1 ? `: ${news.done} of ${news.of} searches done` : ""}. The first search in a neighborhood can take a few minutes. You can keep reading and come back.</p></>);

  const missed = failedSearches(news), area = news.neighborhood ?? "the Neighborhood";
  const around = news.neighborhoodNews.filter((s) => isOn(s, corridor));
  const scene = around.filter(isScene), change = around.filter((s) => !isScene(s));
  const none = corridor ? "None of the stories found is on that corridor." : "This search found no stories.";
  const part = (n: number, name: string, scope: string, key: NewsSearch["part"], stories: ReportStory[], none: string, here = false) => {
    const mine = news.searches.filter((s) => s.part === key), down = mine.filter((s) => !s.checked);
    return <section id={`news-${key}`} aria-label={name}>
      <KypSubhead subsection={n}><span className="lbl">{name}</span><span className="ct">{[stories.length ? some(stories.length) : null, scope].filter(Boolean).join(" · ")}</span></KypSubhead>
      {stories.length > 0 && <div className="kyp-arch"><Long items={stories} noun="stories">{(s) => <Story key={`${s.sources[0]?.url}${s.headline}`} story={s} here={here} />}</Long></div>}
      {down.length > 0 ? <p className="kyp-status-empty unknown">Could not be checked: {down.map((s) => s.label).join(", ")}.</p> : !stories.length && <p className="kyp-emptypanel">{none}</p>}
    </section>;
  };
  const areaScope = news.wider ? `${area}, filled in from ${news.wider}` : area;
  return wrap(<>
    {/* The one-line takeaway stays in the section header. The summary says what the stories say, so nobody has to open each one. */}
    {(news.summary ?? []).length > 0 && <div className="kyp-newssum" data-testid="news-summary">
      {news.summary.map((p) => <p key={p.label}><b>{p.label}</b><span>{p.text} <Sources stories={p.stories} /></span></p>)}
    </div>}
    {part(1, "This Property", "past 20 years", "property", news.property, "No story about this exact address was found in the past 20 years.", true)}
    <CorridorFilter items={news.neighborhoodNews} pick={corridor} onPick={setCorridor} />
    {part(2, "Restaurants, Bars & Culture", `${areaScope}${corridorWords(corridor)}`, "scene", scene, none)}
    {part(3, "What's Changing", `${areaScope}${corridorWords(corridor)}`, "change", change, none)}
    <section id="news-development" aria-label="Development Close By">
      <KypSubhead subsection={4}><span className="lbl">Development Close By</span><span className="ct">within 1 mile</span></KypSubhead>
      <p className="kyp-emptypanel">{construction && <>City records show <b>{construction.homesUnderWay.toLocaleString("en-US")} units</b> under way and <b>{construction.homesProposed.toLocaleString("en-US")}</b> in proposals. </>}Articles about projects close by are shown with each project in Nearby Construction, so no building is counted twice.</p>
      {onOpenConstruction && <button type="button" className="kyp-morelink no-print" onClick={onOpenConstruction}>Open Nearby Construction →</button>}
    </section>
    {missed.length > 0 && retry}
    <details className="kyp-disclose" data-testid="news-searches">
      <summary><span className="lbl">What was searched ({news.searches.length})</span><span className="chv" aria-hidden="true">▾</span></summary>
      <ul>{news.searches.map((s) => <li key={`${s.part}${s.label}`}><b>{s.label}</b> · {s.why} · {s.checked ? some(s.stories) : "could not be checked"}</li>)}</ul>
    </details>
    <div className="kyp-src">
      <p>Web search, checked {when(news.checkedAt)}. This property is searched back 20 years and the neighborhood one year. Homes are never added up from articles. Summaries are ours; each headline links to the original report. A search does not find every story, so a short list does not mean little is happening. Where an article and a City record disagree on a home count or permit date, the City record is shown. {CORRIDOR_SOURCE}</p>
      {news.missedRecords.length > 0 && <p>Could not be read, so fewer places were searched: {news.missedRecords.join(", ")}.</p>}
    </div>
  </>);
}
