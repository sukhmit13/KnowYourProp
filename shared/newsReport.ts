import type { NearbyProject } from "./nearbyProjects";
import { atSame } from "./recordAddress";
/** In the News, and the articles attached to projects in Nearby Construction: what the server sends. */
/** "food" is anything about a restaurant, bar or cafe, openings and closings included; "opening" and "closing" are every other business. */
export type StoryKind = "food" | "culture" | "development" | "opening" | "closing" | "street" | "other";
/** The scene: where people eat, drink and go out, and the area's art, music and design. */
export const isScene = (s: { kind: StoryKind }) => s.kind === "food" || s.kind === "culture";
export interface ReportStory {
  headline: string; summary: string; kind: StoryKind; status: string;
  /** YYYY-MM-DD, or YYYY-MM when only the month is known. */
  date: string; address: string | null; homes: number | null;
  sources: { name: string; url: string; title: string }[];
  /** False when no source is a newsroom or a public body. */
  newsroom: boolean;
  miles: number | null; mainStreet: string | null;
  /** The neighborhood whose search found it. */
  place: string | null;
  /** What the City has on file for the same address. */
  cityRecord: { status: string; date: string | null } | null;
  /** The article's own home count, where the City has another. Plans often shrink before a permit. `homes` is always the City's when it has one. */
  saidHomes?: number | null;
}
/** Articles about the largest projects close by. */
export interface ProjectNews {
  status: "off" | "working" | "ready"; done: number; of: number; checkedAt: string;
  stories: ReportStory[]; searches: NewsSearch[]; missedRecords: string[];
}
/** One search, so the reader can see what was looked for and what came back. */
export interface NewsSearch { part: "property" | "scene" | "change" | "development"; label: string; why: string; stories: number; checked: boolean }
export interface NewsSummaryPart { label: string; text: string; stories: { headline: string; url: string }[] }
export interface NewsReport {
  /** "off": nobody has opened the section yet, so nothing was searched. */
  status: "off" | "working" | "ready";
  /** Searches finished so far, and how many there are. */
  done: number; of: number;
  checkedAt: string; address: string;
  /** The City's name for the neighborhood, and the larger community area when that was searched too. */
  neighborhood: string | null; wider: string | null; use: string;
  property: ReportStory[]; neighborhoodNews: ReportStory[]; development: ReportStory[];
  searches: NewsSearch[];
  /** City records that could not be read, so fewer places were searched. */
  missedRecords: string[];
  takeaway: { headline: string } | null;
  /** A sentence or two for each kind of news, with the stories behind it. Opens the section. */
  summary: NewsSummaryPart[];
  /** The takeaway or the summary could not be written this time, so the report is not kept as finished. */
  takeawayMissed?: boolean;
}
/** Stories In the News shows. Development stories with an address close by are shown with their project in Nearby Construction. */
export const storiesIn = (n: Pick<NewsReport, "property" | "neighborhoodNews">) => n.property.length + n.neighborhoodNews.length;
export const failedSearches = (n: Pick<NewsReport, "searches">) => n.searches.filter((s) => !s.checked);
/** Every search and City record answered, so "none found" may be said. */
export const fullyChecked = (n: Pick<NewsReport, "status" | "searches" | "missedRecords" | "takeawayMissed">) => n.status === "ready" && n.searches.length > 0 && !failedSearches(n).length && !n.missedRecords.length && !n.takeawayMissed;

/** Every address the City uses for a project, so an article under the zoning case's number finds the building's permit. */
const namesOf = (p: Pick<NearbyProject, "address" | "alsoAt">) => [p.address, ...(p.alsoAt ?? [])];
export const isAbout = (story: Pick<ReportStory, "address">, p: Pick<NearbyProject, "address" | "alsoAt">) => !!story.address && namesOf(p).some((a) => atSame(a, story.address!));
export interface NewsOnlyProject { address: string; miles: number; homes: number | null; mainStreet: string | null; stories: ReportStory[] }
/**
 * Puts each development story with the City project it is about. The rest are projects only the news reports. They never join
 * a total: an article can be wrong or out of date, and the City may have the same project under another address.
 */
export function matchNews(projects: NearbyProject[], lists: ReportStory[][], within: number): { byProject: Map<string, ReportStory[]>; newsOnly: NewsOnlyProject[] } {
  const byProject = new Map<string, ReportStory[]>(), newsOnly: NewsOnlyProject[] = [], seen = new Set<string>();
  for (const s of lists.flat()) {
    const link = s.sources[0]?.url;
    if (!link || seen.has(link) || s.kind !== "development" || !s.address) continue;
    seen.add(link);
    const about = projects.filter((p) => isAbout(s, p));
    // One address can hold an old finished job and a new plan. The story goes with the newest.
    const p = about.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
    if (p) { byProject.set(p.id, [...(byProject.get(p.id) ?? []), s]); continue; }
    if (s.miles == null || s.miles > within || !s.newsroom || /withdrawn|rejected|cancel|denied/i.test(s.status)) continue;
    const known = newsOnly.find((n) => atSame(n.address, s.address!));
    if (known) { known.stories.push(s); known.homes ??= s.homes; } else newsOnly.push({ address: s.address, miles: s.miles, homes: s.homes, mainStreet: s.mainStreet ?? null, stories: [s] });
  }
  return { byProject, newsOnly: newsOnly.sort((a, b) => a.miles - b.miles) };
}
