/** In the News: what the server sends the section. */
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
}
/** One search, so the reader can see what was looked for and what came back. */
export interface NewsSearch { part: "property" | "scene" | "change" | "development"; label: string; why: string; stories: number; checked: boolean }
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
  takeaway: { headline: string; text: string } | null;
  /** The takeaway could not be written this time, so the report is not kept as finished. */
  takeawayMissed?: boolean;
}
export const storiesIn = (n: Pick<NewsReport, "property" | "neighborhoodNews" | "development">) => n.property.length + n.neighborhoodNews.length + n.development.length;
export const failedSearches = (n: Pick<NewsReport, "searches">) => n.searches.filter((s) => !s.checked);
/** Every search and City record answered, so "none found" may be said. */
export const fullyChecked = (n: NewsReport) => n.status === "ready" && n.searches.length > 0 && !failedSearches(n).length && !n.missedRecords.length && !n.takeawayMissed;
