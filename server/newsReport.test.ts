import assert from "node:assert/strict";
import { test } from "node:test";
import { fullyChecked } from "../shared/newsReport";
import { noCost, type Finding, type NewsStory } from "./newsSearch";
import type { Topic } from "./nearbyNews";
import type { NearbyProject } from "../shared/nearbyProjects";
import { buildNews, buildProjectNews, companyOnly, type Sources } from "./newsReport";

const place = { address: "1941 W Division St, Chicago, IL", lat: 41.902903, lon: -87.676463, use: null };
let n = 0;
const story = (over: Partial<NewsStory> = {}): NewsStory => ({ headline: `h${++n}`, summary: "s", kind: "food", status: "open", date: "2026-07-01", address: null, homes: null, sources: [{ name: "a.com", url: `https://a.com/${n}`, title: "" }], newsroom: true, ...over });
const found = (count: number, over: Partial<NewsStory> = {}): Finding => ({ checked: true, stories: Array.from({ length: count }, () => story(over)), dropped: [], cost: noCost() });
const down: Finding = { ...found(0), checked: false };
const today = new Date().toISOString().slice(0, 10);
const project = (over: Partial<NearbyProject> = {}) => ({ id: "p1", address: "1819 W Division St", alsoAt: ["1823 W Division St"], distanceMi: 0.2, mainStreet: "Division St", work: "plan", kind: "mixed", singleHome: false, units: 24, unitsAmbiguous: false, stage: "approved", status: "Zoning change approved", date: today, homes: null, firstPermit: null, teardown: null, turnedDown: false, sponsored: false, records: [], ...over }) as NearbyProject;
function fake(over: Partial<Sources> = {}) {
  const asked: string[] = [];
  const sources: Sources = {
    areas: () => ({ neighborhood: "East Village", wider: "West Town" }), projects: async () => [project()], here: async () => ({ businesses: ["Cafe One"], proposals: [] }),
    property: async (address, clues) => { asked.push(`property ${address} ${clues.businesses}`); return found(0); },
    lead: async (l) => { asked.push(`lead ${l.address}`); return found(0); },
    area: async (name: string, topic: Topic) => { asked.push(`${name} ${topic}`); return found(5); },
    point: async () => null, takeaway: async () => ({ headline: "H" }), summary: async () => [{ label: "Opened", text: "S", stories: [] }], ...over,
  };
  return { asked, sources };
}

test("the neighborhood is searched for its scene and its changes, and then the building, never the projects close by", async () => {
  const { asked, sources } = fake(), steps: string[] = [], news = await buildNews(place, sources, (done, of) => steps.push(`${done}/${of}`));
  assert.deepEqual(asked.sort(), ["East Village change", "East Village scene", "property 1941 W Division St Cafe One"]);
  assert.deepEqual([news.wider, news.neighborhoodNews.length, news.takeaway?.headline, fullyChecked(news), steps.at(-1)], [null, 10, "H", true, "3/3"]);
});

test("the larger area fills in only the topic that came back thin, after the neighborhood's own stories", async () => {
  const { asked, sources } = fake();
  sources.area = async (name, topic) => { asked.push(`${name} ${topic}`); return found(name === "East Village" && topic === "scene" ? 1 : 5); };
  const news = await buildNews(place, sources);
  assert.ok(asked.includes("West Town scene") && !asked.includes("West Town change"));
  assert.equal(news.wider, "West Town");
  assert.deepEqual(news.neighborhoodNews.map((s) => s.place), [...Array(6).fill("East Village"), ...Array(5).fill("West Town")]);
});

test("a search, record or takeaway that failed is reported, and the report is not kept as finished", async () => {
  const failed = await buildNews(place, fake({ property: async () => { throw new Error("down"); }, area: async () => down }).sources);
  assert.deepEqual([failed.searches.filter((s) => !s.checked).map((s) => s.part).sort(), fullyChecked(failed), failed.takeaway], [["change", "change", "property", "scene", "scene"], false, null]);
  assert.equal(fullyChecked(await buildNews(place, fake({ projects: async (_, missed) => { missed.push("permits"); return []; } }).sources)), false);
  const quiet = await buildNews(place, fake({ takeaway: async () => { throw new Error("down"); } }).sources);
  assert.deepEqual([quiet.neighborhoodNews.length, quiet.takeaway, quiet.summary.length, fullyChecked(quiet)], [10, null, 1, false]);
  const bare = await buildNews(place, fake({ summary: async () => { throw new Error("down"); } }).sources);
  assert.deepEqual([bare.takeaway?.headline, bare.summary, fullyChecked(bare)], ["H", [], false]);
});

test("a site's old failed plans each stay their own story, newest first", async () => {
  const plan = (date: string, status: string) => story({ kind: "development", status, date, address: "1941 W Division St" });
  const news = await buildNews(place, fake({ property: async () => ({ ...found(0), stories: [plan("2011-04-02", "withdrawn"), plan("2024-09-10", "planned"), plan("2016-06", "rejected")] }) }).sources);
  assert.deepEqual(news.property.map((s) => [s.date, s.status]), [["2024-09-10", "planned"], ["2016-06", "rejected"], ["2011-04-02", "withdrawn"]]);
});

test("only a company's name is sent to a search, never a person's", () => {
  assert.deepEqual([companyOnly("2121 W Grand LLC"), companyOnly("Pat Example"), companyOnly("Pat Example Living Trust"), companyOnly(null)], ["2121 W Grand LLC", null, null, null]);
});

test("a neighborhood story that is elsewhere, or that no map can place, is left out; a map that is down removes nothing", async () => {
  const where: Record<string, { lat: number; lon: number } | null> = { "1 N Far St": { lat: 41.75, lon: -87.61 }, "2 W New Pl": null, "3 W Near St": { lat: 41.9031, lon: -87.677 } };
  const report = await buildNews(place, fake({
    areas: (p) => p.lat < 41.8 ? { neighborhood: "Chatham", wider: "Chatham" } : { neighborhood: "East Village", wider: "West Town" },
    area: async (_, topic) => ({ ...found(topic === "scene" ? 4 : 0), stories: topic === "scene" ? [...Object.keys(where), "4 W Down St"].map((address) => story({ address })) : [] }),
    point: async (a) => { if (!(a in where)) throw new Error("down"); return where[a]; },
  }).sources);
  assert.deepEqual(report.neighborhoodNews.map((s) => s.address).sort(), ["3 W Near St", "4 W Down St"]);
});

test("the largest projects are searched on their own; the City's home count stands and the article's is kept beside it", async () => {
  const { asked, sources } = fake({ lead: async (l) => { asked.push(`lead ${l.address} ${l.alsoAt}`); return { ...found(0), stories: [story({ kind: "development", address: "1823 W Division St", homes: 50 }), story({ kind: "food", address: "1819 W Division St" })] }; } });
  const news = await buildProjectNews(place, sources);
  assert.deepEqual(asked, ["lead 1819 W Division St 1823 W Division St"]);
  assert.deepEqual(news.stories.map((s) => [s.homes, s.saidHomes, s.miles]), [[24, 50, 0.2]]);
  const down = await buildProjectNews(place, { ...sources, lead: async () => { throw new Error("down"); } });
  assert.deepEqual([down.stories.length, down.searches[0].checked], [0, false]);
});
