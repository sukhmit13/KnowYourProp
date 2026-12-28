import assert from "node:assert/strict";
import { test } from "node:test";
import type { NearbyProject } from "../shared/nearbyProjects";
import type { NewsStory } from "./newsSearch";
import { summaryGroups, writeNewsSummary, countedTakeaway, againstRecord, areaQuestion, arrange, leadQuestion, pickLeads, plainAddress, searchLead, takeawayFacts, takeawayProblems, writeNearbyTakeaway, type Lead } from "./nearbyNews";

const project = (over: Partial<NearbyProject>) => ({ id: "1", address: "2323 W Grand Ave", distanceMi: 0.05, mainStreet: "Grand Ave", work: "plan", kind: "mixed", singleHome: false, units: 52, unitsAmbiguous: false, stage: "approved", status: "Zoning change approved", date: "2026-06-17", homes: null, firstPermit: null, teardown: null, turnedDown: false, sponsored: false, records: [], ...over }) as NearbyProject;
const story = (over: Partial<NewsStory> = {}): NewsStory => ({ headline: "h", summary: "s", kind: "development", status: "permitted", date: "2026-07-01", address: "2323 W Grand Ave", homes: null, sources: [{ name: "a.com", url: "https://a.com/1", title: "" }], newsroom: true, ...over });
const SINCE = "2025-12-26";

test("a side street counts for half a mile; a main street or a large building for the whole mile", () => {
  const picked = (p: Partial<NearbyProject>) => pickLeads([project(p)], SINCE, 3).length;
  assert.equal(picked({ distanceMi: 0.9 }), 1);
  assert.equal(picked({ distanceMi: 0.9, mainStreet: null }), 1);
  assert.equal(picked({ distanceMi: 0.9, mainStreet: null, units: 3 }), 0);
  assert.equal(picked({ distanceMi: 0.4, mainStreet: null, units: 3 }), 1);
  assert.equal(picked({ distanceMi: 1.1 }), 0);
  for (const no of [{ turnedDown: true }, { sponsored: true }, { stage: "requested" as const }, { date: "2025-01-01" }, { work: "demolition" as const }, { units: 1, kind: "residential" as const }]) assert.equal(picked(no), 0, JSON.stringify(no));
});

test("the closest and largest come first, one search per place", () => {
  const many = Array.from({ length: 9 }, (_, i) => project({ address: `${100 + i * 2} W Grand Ave`, distanceMi: 0.1 * i, units: 6 }));
  assert.deepEqual(pickLeads([...many].reverse(), SINCE, 3).map((l) => l.address), ["100 W Grand Ave", "102 W Grand Ave", "104 W Grand Ave"]);
  assert.equal(pickLeads([project({ address: "931 N Halsted St" }), project({ address: "931 N. Halsted St" })], SINCE, 3).length, 1);
});

test("each main street close by gets its best project before one street gets a second", () => {
  const on = (address: string, mainStreet: string, units: number, distanceMi: number) => project({ address, mainStreet, units, distanceMi });
  const near = [on("2323 W Grand Ave", "Grand Ave", 52, 0.1), on("2315 W Grand Ave", "Grand Ave", 40, 0.1), on("2119 W Grand Ave", "Grand Ave", 48, 0.3), on("536 N Western Ave", "Western Ave", 9, 0.06), on("2345 W Chicago Ave", "Chicago Ave", 6, 0.29), on("2652 W Madison St", "Madison St", 8, 0.8)];
  assert.deepEqual(pickLeads(near, SINCE, 5).map((l) => l.address), ["2323 W Grand Ave", "536 N Western Ave", "2345 W Chicago Ave", "2315 W Grand Ave", "2119 W Grand Ave"]);
});

test("a search is asked for the street address, without the City's unit marks", () => {
  assert.equal(plainAddress("2109-2111 W Chicago Ave 1-2"), "2109-2111 W Chicago Ave");
  assert.equal(plainAddress("356 E 79th St 1st"), "356 E 79th St");
  assert.equal(plainAddress("8332 S Dr Martin L King Jr Dr 1st"), "8332 S Dr Martin L King Jr Dr");
  assert.match(leadQuestion({ ...pickLeads([project({})], SINCE, 3)[0], address: "2109-2111 W Chicago Ave 1-2" }), /at 2109-2111 W Chicago Ave, Chicago/);
  assert.match(areaQuestion("West Town", "scene"), /restaurants, bars, cafes/);
});

const lead: Lead = pickLeads([project({ units: 6, address: "903 N Winchester Ave", date: "2025-12-28", records: [{ date: "2025-09-16" } as any] })], SINCE, 3)[0];
test("the City's count and year win over an article's", () => {
  const checked = againstRecord(story({ date: "2026-09-16", homes: 8 }), lead);
  assert.deepEqual([checked.date, checked.homes, checked.corrected.length], ["2025-09-16", 6, 2]);
  assert.deepEqual(againstRecord(story({ date: "2026-01-04" }), lead).corrected, []);
});

test("only stories about the lead's own address are kept", async () => {
  const url = "https://blockclubchicago.org/a", say = (address: string) => ({ headline: "h", summary: "s", kind: "development", status: "approved", date: "2026-07-01", address, homes: null, sources: [url] });
  const client = { messages: { stream: () => ({ finalMessage: async () => ({ stop_reason: "end_turn", usage: {}, content: [{ type: "web_search_tool_result", content: [{ url, title: "t" }] }, { type: "text", text: JSON.stringify({ stories: [say("905 N Winchester Ave"), say("903 North Winchester Avenue")] }) }] }) }) } } as any;
  const found = await searchLead(client, "m", lead, new Date("2026-12-26"));
  assert.deepEqual([found.checked, found.stories.length, found.dropped[0].why], [true, 1, "about another address"]);
});

test("stories go to the building, nearby development, or the neighborhood; one with no address gets no distance", () => {
  const here = { ...lead, address: "2323 W Grand Ave", miles: 0.05 }, near = againstRecord(story(), { ...here, miles: 0.99 });
  const other = (address: string | null, n: number, kind: NewsStory["kind"] = "food") => story({ address, kind, homes: null, sources: [{ name: "b", url: `https://b.com/${n}`, title: "" }] });
  const miles: Record<string, number> = { "1 W Side St": 0.8, "2 W Main St": 0.8, "3 W Far St": 9, "4 W Main St": 0.1 };
  const news = arrange("522 N Claremont Ave", [other("522 N Claremont Ave", 1)], [near], [here],
    [{ name: "East Village", stories: [other(null, 5)] }, { name: "West Town", stories: [other("1 W Side St", 2, "development"), other("2 W Main St", 3, "development"), other("3 W Far St", 4), other("4 W Main St", 6)] }], (a) => miles[a] ?? null);
  assert.deepEqual([news.property.length, news.development.map((s) => s.address), news.neighborhood.map((s) => [s.address, s.place])],
    [1, ["2323 W Grand Ave", "1 W Side St", "2 W Main St"], [[null, "East Village"], ["4 W Main St", "West Town"]]]);
  assert.equal(news.development[0].miles, 0.05);
});

const at = (over: object, l: Partial<Lead> | null, miles: number | null) => ({ ...story(over), miles, lead: l && { ...lead, ...l }, corrected: [], place: "West Town" }) as any;
const facts = takeawayFacts("522 N Claremont Ave", "Living here", "West Town", { property: [], development: [at({ homes: 99 }, { homes: 99 }, 0.2)], neighborhood: [at({ homes: 52 }, { homes: 52 }, 0.05), at({ homes: 16 }, null, 0.9), at({ kind: "food", newsroom: false }, null, null)] }, "2026-12-26");
test("a takeaway cannot use general advice, unknown numbers, unnamed sources, or call a far place nearby", () => {
  assert.equal(facts.items.length, 2);
  assert.deepEqual(takeawayProblems("52 homes are approved under 0.1 miles away.", [1], facts), []);
  assert.equal(takeawayProblems("Check current zoning before opening.", [1], facts).length, 1);
  assert.equal(takeawayProblems("52 homes are approved, relevant to anyone living here.", [1], facts).length, 1);
  assert.ok(!facts.items.some((x) => x.homes === 99), "projects close by belong to Nearby Construction");
  assert.equal(takeawayProblems("70 homes are coming.", [1], facts).length, 1);
  assert.equal(takeawayProblems("16 homes are approved nearby.", [2], facts).length, 1);
  assert.equal(takeawayProblems("52 homes are approved nearby.", [1], facts).length, 0);
});

test("a takeaway cannot stretch a distance, claim a trend, or call an approved building under way", () => {
  const far = { ...facts, items: facts.items.map((x) => x.id === 2 ? { ...x, miles: 1.2 } : x) }, about = (text: string, ids: number[]) => takeawayProblems(text, ids, far).length;
  assert.deepEqual([about("Within a mile, a cafe closed.", [1, 2]), about("Within a mile, a building was approved.", [1]), about("The dining boom continues.", [1]), about("New apartments rise on Grand.", [1]), about("New apartments are approved on Grand.", [1])], [1, 0, 1, 1, 0]);
});

test("a refused takeaway is told why and written again", async () => {
  const seen: any[] = [], replies = ["Check the zoning.", "52 homes are approved."];
  const client = { messages: { create: async (p: any) => { seen.push(structuredClone(p.messages)); return { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify({ takeaway: replies.shift(), items: [1] }) }] }; } } } as any;
  assert.equal((await writeNearbyTakeaway(client, "m", facts)).takeaway?.headline, "52 homes are approved.");
  assert.match(seen[1][2].content, /general advice/);
});

test("a street that several food stories share is counted by the code, not the model", () => {
  const eat = (address: string, miles: number, kind = "food") => at({ kind, address, homes: null }, null, miles);
  const { streets } = takeawayFacts("522 N Claremont Ave", "", "West Town", { property: [], development: [], neighborhood: [eat("2500 W. Chicago Ave", 0.42), eat("1711 W Chicago Ave", 1), eat("1432 W. Chicago Ave", 1.2), eat("1046 N. Milwaukee Ave", 1.4), eat("1361 W. Chicago Ave", 1.3, "development")] }, "2026-12-27");
  assert.deepEqual(streets.map(({ items, ...x }) => x), [{ street: "Chicago Ave", stories: 3, ofStoriesWithAnAddress: 4, closestMiles: 0.4, farthestMiles: 1.2 }]);
});

test("each place in a takeaway is held to its own distance and its own status", () => {
  const eat = (headline: string, address: string, miles: number, status: string, date: string) => at({ kind: "food", headline, address, status, date, homes: null }, null, miles);
  const f = takeawayFacts("522 N Claremont Ave", "", "West Town", { property: [], development: [], neighborhood: [
    eat("Persian restaurant Shemroon Kabab House opens in West Town", "2109 W. Chicago Ave", 0.4, "open", "2026-12-03"),
    eat("Flo Cafe & Bar to close after 25 years in West Town", "1432 W. Chicago Ave", 1.2, "planned", "2026-10-14"),
    eat("Soul Prime to reopen as Cafe LaRoyce, honoring late chef", "2500 W. Chicago Ave", 0.4, "planned", "2026-12-04")] }, "2026-12-27");
  const n = (text: string) => takeawayProblems(text, [1, 2, 3], f).length;
  assert.equal(n("Three stories cluster along Chicago Ave., just 0.4 miles away."), 1);
  assert.equal(n("Three stories are on Chicago Ave., the closest 0.4 miles away."), 0);
  assert.equal(n("Three stories are on Chicago Ave., from 0.4 to 1.2 miles away."), 0);
  assert.equal(n("Nearby, Flo Cafe & Bar announced in October that it would close."), 1);
  assert.equal(n("Flo Cafe & Bar closed after 25 years, 1.2 miles away."), 1);
  assert.equal(n("Flo Cafe & Bar, 1.2 miles away, announced in October that it would close."), 0);
  assert.equal(n("Shemroon Kabab House opened 0.4 miles away, and Cafe LaRoyce is planned."), 0);
  assert.equal(n("Chicago Ave anchors dining growth."), 1);
});

test("true sentences about several places are not refused, and a refused takeaway falls back to counted facts", async () => {
  const eat = (headline: string, address: string, miles: number, status: string, date: string) => at({ kind: "food", headline, address, status, date, homes: null }, null, miles);
  const f = takeawayFacts("522 N Claremont Ave", "", "West Town", { property: [], development: [], neighborhood: [
    eat("Persian restaurant Shemroon Kabab House opens in West Town", "2109 W. Chicago Ave", 0.4, "planned", "2026-12-03"),
    eat("Flo Cafe & Bar to close after 25 years in West Town", "1432 W. Chicago Ave", 1.2, "planned", "2026-10-14"),
    eat("Soul Prime to reopen as Cafe LaRoyce, honoring late chef", "2500 W. Chicago Ave", 0.4, "planned", "2026-12-04"),
    eat("Craig Perman opens wine bar in former West Town Lush space", "1412 W. Chicago Ave", 1.2, "open", "2026-11-06"),
    eat("West Town hookah lounge shut down after fatal double shooting", "1046 N. Milwaukee Ave", 1.4, "closed", "2026-12-10")] }, "2026-12-27");
  const why = (text: string) => takeawayProblems(text, [1, 2, 3, 4, 5], f);
  for (const text of [
    "Shemroon Kabab House opened and Cafe LaRoyce is planned, both 0.4 miles away.",
    "Four stories are on Chicago Ave, including Shemroon Kabab House, 0.4 miles away.",
    "Four of the food stories sit along Chicago Ave., 0.4 to 1.2 miles away.",
    "Craig Perman opened a wine bar 1.2 miles away, and Flo Cafe & Bar announced in October that it would close in December.",
    "Flo Cafe & Bar said in October it planned to close after 25 years, while Craig Perman opened a wine bar.",
    "Soul Prime is set to reopen as Cafe LaRoyce, 0.4 miles away.",
    "The City shut a hookah lounge 1.4 miles away after a fatal shooting.",
  ]) assert.deepEqual(why(text), [], text);
  for (const text of ["Shemroon Kabab House and the newly opened Cafe LaRoyce are 0.4 miles away.", "Shemroon Kabab House opened, and Flo Cafe & Bar closed."]) assert.equal(why(text).length, 1, text);
  const bad = { messages: { create: async () => ({ stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify({ takeaway: "Dining is booming.", items: [1] }) }] }) } } as any;
  const { takeaway } = await writeNearbyTakeaway(bad, "m", f);
  assert.deepEqual(takeaway, countedTakeaway(f));
  assert.equal(takeaway!.headline, "4 of the 5 food and arts stories with an address are on Chicago Ave, the closest 0.4 miles away.");
  assert.deepEqual(takeawayProblems(takeaway!.headline, takeaway!.items, f), []);
});

test("the summary sorts stories by what happened, checks every line against its own stories, and falls back to headlines", async () => {
  const s = (headline: string, kind: string, status: string, miles: number, over = {}) => at({ kind, headline, status, homes: null, address: null, ...over }, null, miles);
  const f = takeawayFacts("522 N Claremont Ave", "", "West Town", { property: [], development: [], neighborhood: [
    s("Pixley Tavern replaces Sabbath", "food", "opened", 0.3), s("Lunetta closes after a decade", "food", "closed", 0.6), s("Bageleria to open in former bakery", "food", "planned", 0.8),
    s("Rockford tower clears zoning", "development", "approved", 1.3, { homes: 56 }), s("Craigson opens wine bar", "food", "planned", 1.2)] }, "2026-12-27");
  assert.deepEqual(summaryGroups(f).map((g) => [g.label, g.items]), [["Opened", [1, 5]], ["Closed", [2]], ["Announced", [3]], ["Development & Streets", [4]]]);
  const seen: any[] = [], replies = [
    [{ label: "Opened", text: "Pixley Tavern opened 0.3 miles away.", items: [1] }, { label: "Closed", text: "Two restaurants closed.", items: [2] }, { label: "Announced", text: "Bageleria opened in a former bakery.", items: [3] }, { label: "Development & Streets", text: "A 65-home tower was approved.", items: [4] }],
    [{ label: "Closed", text: "Lunetta closed 0.6 miles away, and Pixley Tavern came in.", items: [2] }, { label: "Announced", text: "Bageleria said it plans to open in a former bakery.", items: [3] }, { label: "Development & Streets", text: "The 56-home Rockford tower was approved.", items: [4] }]];
  const client = { messages: { create: async (p: any) => { seen.push(structuredClone(p.messages)); return { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify({ parts: replies.shift() }) }] }; } } } as any;
  const { parts } = await writeNewsSummary(client, "m", f);
  assert.deepEqual(parts.map((p) => p.text), ["Pixley Tavern opened 0.3 miles away.", "Lunetta closes after a decade.", "Bageleria said it plans to open in a former bakery.", "The 56-home Rockford tower was approved."]);
  assert.match(seen[1][2].content, /Closed: it counted.*Announced: it said a plan already happened.*Development & Streets: it used a number/);
  const down = { messages: { create: async () => { throw new Error("down"); } } } as any;
  assert.deepEqual((await writeNewsSummary(down, "m", f)).parts, []);
});
