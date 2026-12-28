import crypto from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { NearbyProject } from "../shared/nearbyProjects";
import { fullyChecked, type NewsReport, type NewsSearch, type NewsSummaryPart, type ProjectNews, type ReportStory } from "../shared/newsReport";
import { communityAreaAt } from "./incentiveFit";
import { getZoningHistory } from "./zoningHistory";
import { getLicenseHistory } from "./licenseHistory";
import { mainStreetAt } from "./mainStreets";
import { againstRecord, areaQuestion, arrange, asLead, NEWS_MILES, pickLeads, plainAddress, searchLead, takeawayFacts, TOPICS, usableStories, writeNearbyTakeaway, writeNewsSummary, type CheckedStory, type Lead, type NewsAround, type PlacedStory, type Topic } from "./nearbyNews";
import { getNearbyProjects } from "./nearbyProjects";
import { neighborhoodsNear, noCost, PROPERTY_YEARS, propertyQuestion, searchNews, tidy, type Cost, type Finding, type NewsStory, type PropertyClues } from "./newsSearch";
import { titleCase } from "../shared/professionalRollUp";
import { getShared, putShared, remember } from "./sharedCache";
import { milesBetween } from "./zoningCases/store";

/**
 * In the News for one property: the neighborhood's news, filled in from the larger community area when that is thin, and one
 * search on the building itself. Articles about the biggest development projects close by are searched apart, when Nearby
 * Construction is opened, and shown with the project they are about so no building is ever counted twice. Each search belongs
 * to a neighborhood or an address, not to a report, so the next property nearby reuses it. A failed search is never kept.
 */
const DAYS = 14, POINT_DAYS = 60;
const PROJECTS = 5;
/** With fewer reported stories than this on a topic, the larger community area is searched for it too. */
const ENOUGH = 4;
const MODEL = () => process.env.REPORT_MODEL || "claude-sonnet-5";

export interface Place { address: string; lat: number; lon: number; use: string | null }
/** Said to the AI when the reader has no business use in mind. */
const HOME_USE = "Living here, owning it or renting it out";

export interface Sources {
  /** What the City's map calls this place. */
  areas(place: Place): { neighborhood: string | null; wider: string | null };
  /** Every project close by on file with the City. Free. */
  projects(place: Place, missed: string[]): Promise<NearbyProject[]>;
  /** Businesses licensed and zoning cases filed at the address, so a story that only gives a name is still found. */
  here(place: Place, missed: string[]): Promise<PropertyClues>;
  property(address: string, clues: PropertyClues): Promise<Finding>;
  lead(lead: Lead): Promise<Finding>;
  area(name: string, topic: Topic): Promise<Finding>;
  point(address: string): Promise<{ lat: number; lon: number } | null>;
  takeaway(address: string, use: string, neighborhood: string | null, news: NewsAround): Promise<{ headline: string } | null>;
  summary(address: string, neighborhood: string | null, news: NewsAround): Promise<NewsSummaryPart[]>;
}

const street = (address: string) => plainAddress(address.split(",")[0].trim());
const story = (s: PlacedStory): ReportStory => ({
  headline: s.headline, summary: s.summary, kind: s.kind, status: s.status, date: s.date, address: s.address && plainAddress(s.address), homes: s.homes, sources: s.sources, newsroom: s.newsroom, place: s.place,
  miles: s.miles ?? null, mainStreet: s.lead?.mainStreet ?? (s.address ? mainStreetAt(s.address) : null), cityRecord: s.lead ? { status: s.lead.status, date: s.lead.date } : null, saidHomes: s.saidHomes ?? null,
});
const FAILED: Finding = { checked: false, stories: [], dropped: [], cost: noCost() };

export async function buildNews(place: Place, sources: Sources, progress: (done: number, of: number) => void = () => {}): Promise<NewsReport> {
  const address = street(place.address), use = place.use || HOME_USE, { neighborhood, wider } = sources.areas(place), missed: string[] = [];
  let done = 0, of = neighborhood ? 3 : 1;
  const ask = async (run: () => Promise<Finding>) => { const found = await run().catch(() => FAILED); progress(++done, of); return found; };
  progress(0, of);
  // Nothing waits for anything it does not need: the neighborhood starts at once, the rest as soon as the City's records are in.
  const [areas, own, projects] = await Promise.all([
    Promise.all((neighborhood ? Object.keys(TOPICS) as Topic[] : []).map(async (topic) => {
      const first = { name: neighborhood!, topic, found: await ask(() => sources.area(neighborhood!, topic)) };
      if (!wider || wider === neighborhood || (first.found.checked && first.found.stories.filter((s) => s.newsroom).length >= ENOUGH)) return [first];
      of++;
      return [first, { name: wider, topic, found: await ask(() => sources.area(wider, topic)) }];
    })).then((both) => both.flat().sort((a, b) => Number(a.name === wider) - Number(b.name === wider))),
    sources.here(place, missed).then(async (here) => ({ here, found: await ask(() => sources.property(address, here)) })),
    sources.projects(place, missed),
  ]);
  // Also corrects answers saved before a correction was added, at no cost.
  for (const f of [own.found, ...areas.map((a) => a.found)]) f.stories = f.stories.map(tidy);
  const points = new Map<string, { lat: number; lon: number }>(), nowhere = new Set<string>(), said = [own.found, ...areas.map((a) => a.found)].flatMap((f) => f.stories);
  await Promise.all(Array.from(new Set(said.map((s) => s.address).filter((a): a is string => !!a)))
    .map(async (a) => { const at = await sources.point(a).catch(() => undefined); if (at) points.set(a, at); else if (at === null) nowhere.add(a); }));
  const milesTo = (a: string) => { const at = points.get(a); return at ? milesBetween(place.lat, place.lon, at.lat, at.lon) : null; };
  // A neighborhood search can return the next neighborhood over. A story stays when it is within a mile or in the same community area; an address no map knows cannot be confirmed.
  const belongs = (s: NewsStory) => {
    if (!s.address) return true;
    if (nowhere.has(s.address)) return false;
    const at = points.get(s.address), miles = milesTo(s.address);
    return !at || miles! <= NEWS_MILES || sources.areas({ ...place, ...at }).wider === wider;
  };
  const news = arrange(address, own.found.stories, [], projects.map(asLead), areas.map((a) => ({ name: a.name, stories: a.found.stories.filter(belongs) })), milesTo);
  const search = (part: NewsSearch["part"], label: string, why: string, found: Finding) => ({ part, label, why, stories: found.stories.length, checked: found.checked });
  let takeawayMissed = false;
  const any = news.property.length + news.neighborhood.length > 0, missedLine = (what: string) => (err: any) => { console.warn(`[news] ${what}:`, err?.message); takeawayMissed = true; return null; };
  const [takeaway, summary] = any ? await Promise.all([
    sources.takeaway(address, use, neighborhood, news).catch(missedLine("takeaway")), sources.summary(address, neighborhood, news).catch(missedLine("summary"))]) : [null, null];
  return {
    status: "ready", done, of, checkedAt: new Date().toISOString(), address, neighborhood, wider: areas.find((a) => a.name !== neighborhood)?.name ?? null, use: place.use ?? "",
    property: news.property.map(story), neighborhoodNews: news.neighborhood.map(story), development: news.development.map(story),
    searches: [
      search("property", address, [`This property, past ${PROPERTY_YEARS} years`, ...own.here.businesses, own.here.proposals.length ? "plans filed with the City" : ""].filter(Boolean).join(", "), own.found),
      ...areas.map((a) => search(a.topic, a.name, `${TOPICS[a.topic]}${a.name === neighborhood ? "" : ", from the larger area"}`, a.found)),
    ], missedRecords: missed,
    takeaway, summary: summary ?? [], takeawayMissed,
  };
}

let client: Anthropic | null = null;
const ai = () => (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 }));
const kept = (f: Finding) => f.checked;

/** Dollars per million tokens, input and output. An unlisted model is priced at the highest, so the log never understates. */
const PRICES: Record<string, [number, number]> = { "claude-sonnet-5": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-sonnet-5-6": [2, 10], "claude-sonnet-4-6": [3, 15], "claude-opus-5-5": [4, 20], "claude-opus-5-6": [4, 20], "claude-haiku-5-5": [0.5, 2.5] };
export function dollarsFor(model: string, c: Cost): number {
  const [input, output] = PRICES[model] ?? [10, 50];
  return c.searches * 0.01 + ((c.input + c.cachedWrite * 1.25 + c.cachedRead * 0.1) * input + c.output * output) / 1e6;
}
/** What this server has spent on news since it started. */
export const spent = { dollars: 0 };
/** Every paid request is logged with its cost. A shared answer that is reused costs nothing and logs nothing. */
async function paid<T extends { cost: Cost }>(label: string, run: () => Promise<T>): Promise<T> {
  const out = await run(), c = out.cost, dollars = dollarsFor(MODEL(), c);
  spent.dollars += dollars;
  console.log(`[news] ${label}: ${c.searches} web searches, ${Math.round(c.ms / 1000)}s, about $${dollars.toFixed(2)}`);
  return out;
}

/** The Census Bureau's free address finder. The answer must be in Chicago. */
export async function locate(address: string): Promise<{ lat: number; lon: number } | null> {
  const single = address.replace(/[–—]/g, "-").replace(/^(\d+)-\d+/, "$1");
  const res = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(`${single}, Chicago, IL`)}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`Census address finder answered ${res.status}`);
  const match = (await res.json())?.result?.addressMatches?.find((m: any) => /, CHICAGO, IL/i.test(m.matchedAddress));
  return match ? { lat: match.coordinates.y, lon: match.coordinates.x } : null;
}

/** A private person's name is never sent to a web search; a company's is. */
export const companyOnly = (name?: string | null) => name && /\b(LLC|L\.L\.C|LLP|LP|Inc|Corp|Corporation|Co|Company|Partners|Properties|Development|Developers|Holdings|Group|Associates|Ventures|Realty|Church|University|Foundation)\b/i.test(name) && !/trust/i.test(name) ? name.trim() : null;

/** The City writes its community areas in capitals. */
const AREA_NAMES: Record<string, string> = { OHARE: "O'Hare", "MCKINLEY PARK": "McKinley Park" };
export const liveSources: Sources = {
  areas: ({ lat, lon }) => { const area = communityAreaAt(lat, lon)?.name, wider = area ? AREA_NAMES[area] ?? titleCase(area) : null; return { neighborhood: neighborhoodsNear(lat, lon, 1)[0] ?? wider, wider }; },
  async projects({ lat, lon }, missed) {
    const found = await getNearbyProjects(lat, lon).catch((err) => { console.warn("[news] nearby projects:", err?.message); return null; });
    if (!found || Object.values(found.sources).some((s) => s === "failed")) missed.push("some building permits or zoning filings");
    return found?.projects ?? [];
  },
  async here({ address, lat, lon }, missed) {
    const [licenses, zoning] = await Promise.all([
      getLicenseHistory(address).catch((err) => { console.warn("[news] licenses:", err?.message); return null; }),
      getZoningHistory({ address: street(address), lat, lon }).catch((err) => { console.warn("[news] zoning history:", err?.message); return null; }),
    ]);
    if (!licenses || licenses.missedAddresses.length) missed.push("businesses licensed at this address");
    if (!zoning) missed.push("zoning cases at this address");
    return {
      // Home businesses are kept apart in the license history and never searched by name.
      businesses: (licenses?.businesses ?? []).filter((b) => b.inForce).map((b) => b.name).slice(0, 5),
      proposals: (zoning?.items ?? []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((z) => ({
        year: (z.introducedDate ?? z.date).slice(0, 4), outcome: z.status ?? "filed", applicant: companyOnly(z.applicant), plan: z.proposedUse?.slice(0, 160) ?? null,
      })),
    };
  },
  property: (address, clues) => remember("news-property", [address.toLowerCase(), clues], DAYS, () => paid(address, () => searchNews(ai(), MODEL(), propertyQuestion(address, clues), 5, new Date(), PROPERTY_YEARS)), kept),
  lead: (lead) => remember("news-lead", [lead.address, ...(lead.alsoAt ?? [])].map((a) => plainAddress(a).toLowerCase()).join("|"), DAYS, () => paid(lead.address, () => searchLead(ai(), MODEL(), lead)), kept),
  area: (name, topic) => remember("news-area", [name, topic], DAYS, () => paid(`${name}, ${topic}`, () => searchNews(ai(), MODEL(), areaQuestion(name, topic), 4)), kept),
  point: (address) => remember("news-point", address.toLowerCase(), POINT_DAYS, () => locate(address)),
  async takeaway(address, use, neighborhood, news) {
    const facts = takeawayFacts(address, use, neighborhood, news, new Date().toISOString().slice(0, 10)), { today: _today, ...lasting } = facts;
    // A refused takeaway is kept too: the same facts would be refused, and paid for, again.
    const written = await remember("news-takeaway-2", lasting, DAYS, () => paid("takeaway", () => writeNearbyTakeaway(ai(), MODEL(), facts)), (w) => !!w.takeaway || w.cost.output > 0);
    if (!written.takeaway && facts.items.length && !written.cost.output) throw new Error(written.reason ?? "no answer");
    const { takeaway } = written;
    return takeaway && { headline: takeaway.headline };
  },
  async summary(address, neighborhood, news) {
    // The reader's plans never change what happened, so everyone at this address shares one summary.
    const facts = takeawayFacts(address, "", neighborhood, news, new Date().toISOString().slice(0, 10)), { today: _today, ...lasting } = facts, stories = usableStories(news);
    const written = await remember("news-summary-1", lasting, DAYS, () => paid("summary", () => writeNewsSummary(ai(), MODEL(), facts)), (w) => w.parts.length > 0);
    if (!written.parts.length && facts.items.length) throw new Error(written.reason ?? "no answer");
    return written.parts.map((p) => ({ label: p.label, text: p.text, stories: p.items.map((id) => stories[id - 1]).filter((s) => s?.sources[0]).map((s) => ({ headline: s.headline, url: s.sources[0].url })) }));
  },
};

/** Articles about the largest projects near a place. City records pick the projects and always give the home count. */
export async function buildProjectNews(place: Place, sources: Pick<Sources, "projects" | "lead">, progress: (done: number, of: number) => void = () => {}): Promise<ProjectNews> {
  const missed: string[] = [], since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const leads = pickLeads(await sources.projects(place, missed), since, PROJECTS);
  let done = 0; progress(0, leads.length);
  const all = await Promise.all(leads.map(async (lead) => { const found = await sources.lead(lead).catch(() => FAILED); progress(++done, leads.length); return { lead, found }; }));
  return {
    status: "ready", done, of: leads.length, checkedAt: new Date().toISOString(), missedRecords: missed,
    // A search is shared by every property near that address, so the distance and the City's count are always set again.
    stories: all.flatMap(({ lead, found }) => found.stories.map(tidy).filter((s) => s.kind === "development").map((s) => story({ ...againstRecord(s, lead), miles: lead.miles, place: null }))),
    searches: all.map(({ lead, found }) => ({ part: "development", label: plainAddress(lead.address), why: `${lead.status}${lead.homes ? `, ${lead.homes} homes` : ""}`, stories: found.stories.length, checked: found.checked })),
  };
}

const blank = (place: Place, status: NewsReport["status"], done = 0, of = 0): NewsReport => ({
  status, done, of, checkedAt: new Date().toISOString(), address: street(place.address), neighborhood: null, wider: null, use: place.use ?? "",
  property: [], neighborhoodNews: [], development: [], searches: [], missedRecords: [], takeaway: null, summary: [],
});

interface Job { done: number; of: number; result: unknown; error: string | null; at: number }
const jobs = new Map<string, Job>();
/** How long a partly failed answer stands before opening the section tries the failed searches again. */
const PARTIAL_MS = 30 * 60_000;
type Asked = { start: boolean; retry?: boolean };
/**
 * `start: false` only reads what is already saved and never costs anything. Otherwise the searches run in the background
 * and the page asks again until they are done, so a slow search never becomes a failed page.
 */
async function inBackground<T extends Pick<NewsReport, "status" | "searches" | "missedRecords">>(store: string, key: unknown, { start, retry = false }: Asked, empty: (status: T["status"], done?: number, of?: number) => T, build: (progress: (done: number, of: number) => void) => Promise<T>, whole: (t: T) => boolean, live: boolean): Promise<T> {
  const id = crypto.createHash("sha256").update(JSON.stringify([store, key])).digest("hex");
  const running = () => { const job = jobs.get(id); return job && !job.result && !job.error ? empty("working", job.done, job.of) : null; };
  const now = running();
  if (now) return now;
  const saved = await getShared<T>(store, key, DAYS);
  if (saved) return saved.body;
  const last = jobs.get(id), fresh = last && !retry && Date.now() - last.at < PARTIAL_MS;
  if (fresh && last.result) return last.result as T;
  if (!start) return empty("off");
  if (fresh && last.error) throw new Error(last.error);
  const joined = running(); // someone else may have started it while the saved copy was read
  if (joined) return joined;
  if (!process.env.ANTHROPIC_API_KEY && live) throw new Error("ANTHROPIC_API_KEY is not set");
  const run: Job = { done: 0, of: 0, result: null, error: null, at: Date.now() };
  jobs.set(id, run);
  if (jobs.size > 500) jobs.delete(jobs.keys().next().value!);
  build((done, of) => { run.done = done; run.of = of; }).then(async (news) => {
    run.result = news; run.at = Date.now();
    if (whole(news)) await putShared(store, key, news);
  }).catch((err) => { console.error("[news]", err?.message ?? err); run.error = String(err?.message ?? err); run.at = Date.now(); });
  return empty("working");
}
export const newsFor = (place: Place, asked: Asked, sources = liveSources): Promise<NewsReport> => inBackground<NewsReport>("news-report-8", [street(place.address).toLowerCase(), place.use ?? ""], asked,
  (status, done, of) => blank(place, status, done, of), (progress) => buildNews(place, sources, progress), fullyChecked, sources === liveSources);
export const projectNewsFor = (place: Place, asked: Asked, sources = liveSources): Promise<ProjectNews> => inBackground<ProjectNews>("news-projects", street(place.address).toLowerCase(), asked,
  (status, done = 0, of = 0) => ({ status, done, of, checkedAt: new Date().toISOString(), stories: [], searches: [], missedRecords: [] }),
  (progress) => buildProjectNews(place, sources, progress), (n) => !n.missedRecords.length && n.searches.every((s) => s.checked), sources === liveSources);
