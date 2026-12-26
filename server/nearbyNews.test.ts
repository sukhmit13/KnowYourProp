import assert from "node:assert/strict";
import { test } from "node:test";
import type { NearbyProject } from "../shared/nearbyProjects";
import type { NewBusiness } from "../shared/newBusinesses";
import type { NewsStory } from "./newsSearch";
import { againstRecord, arrange, leadQuestion, pickLeads, plainAddress, searchLead, takeawayFacts, takeawayProblems, writeNearbyTakeaway, type Lead } from "./nearbyNews";

const project = (over: Partial<NearbyProject>) => ({ id: "1", address: "2323 W Grand Ave", distanceMi: 0.05, mainStreet: "Grand Ave", work: "plan", kind: "mixed", singleHome: false, units: 52, unitsAmbiguous: false, stage: "approved", status: "Zoning change approved", date: "2026-06-17", homes: null, firstPermit: null, teardown: null, turnedDown: false, sponsored: false, records: [], ...over }) as NearbyProject;
const business = (over: Partial<NewBusiness>) => ({ name: "Herbachi", address: "522 E 79th St 1", distanceMi: 0.03, category: "Restaurants & cafes", licensed: "2026-06-08", mainStreet: "79th St", ...over }) as NewBusiness;
const story = (over: Partial<NewsStory> = {}): NewsStory => ({ headline: "h", summary: "s", kind: "development", status: "permitted", date: "2026-07-01", address: "2323 W Grand Ave", homes: null, sources: [{ name: "a.com", url: "https://a.com/1", title: "" }], newsroom: true, ...over });
const SINCE = "2025-12-26";

test("a side street counts for half a mile; a main street or a large building for the whole mile", () => {
  const picked = (p: Partial<NearbyProject>) => pickLeads([project(p)], [], SINCE).length;
  assert.equal(picked({ distanceMi: 0.9 }), 1);
  assert.equal(picked({ distanceMi: 0.9, mainStreet: null }), 1);
  assert.equal(picked({ distanceMi: 0.9, mainStreet: null, units: 3 }), 0);
  assert.equal(picked({ distanceMi: 0.4, mainStreet: null, units: 3 }), 1);
  assert.equal(picked({ distanceMi: 1.1 }), 0);
  for (const no of [{ turnedDown: true }, { sponsored: true }, { stage: "requested" as const }, { date: "2025-01-01" }, { work: "demolition" as const }, { units: 1, kind: "residential" as const }]) assert.equal(picked(no), 0, JSON.stringify(no));
  assert.equal(pickLeads([], [business({ category: "Offices & services" })], SINCE).length, 0);
  assert.equal(pickLeads([], [business({ distanceMi: 0.8, mainStreet: null })], SINCE).length, 0);
});

test("the closest and largest come first, and each kind is capped", () => {
  const many = Array.from({ length: 9 }, (_, i) => project({ address: `${100 + i * 2} W Grand Ave`, distanceMi: 0.1 * i, units: 6 }));
  const leads = pickLeads([...many].reverse(), [business({})], SINCE);
  assert.equal(leads.length, 7);
  assert.equal(leads[0].address, "100 W Grand Ave");
  assert.equal(leads[6].name, "Herbachi");
  assert.equal(pickLeads([project({ address: "931 N Halsted St" }), project({ address: "931 N. Halsted St" })], [], SINCE).length, 1);
  const shop = business({ name: "Shop", category: "Shops", distanceMi: 0.2 }), cafe = business({ distanceMi: 0.3 });
  assert.equal(pickLeads([], [cafe, shop], SINCE, "Shops", 1)[0].name, "Shop");
});

test("a search is asked for the street address, without the City's unit marks", () => {
  assert.equal(plainAddress("2109-2111 W Chicago Ave 1-2"), "2109-2111 W Chicago Ave");
  assert.equal(plainAddress("356 E 79th St 1st"), "356 E 79th St");
  assert.equal(plainAddress("8332 S Dr Martin L King Jr Dr 1st"), "8332 S Dr Martin L King Jr Dr");
  assert.match(leadQuestion(pickLeads([], [business({})], SINCE)[0]), /Herbachi at 522 E 79th St, Chicago/);
});

const lead: Lead = pickLeads([project({ units: 6, address: "903 N Winchester Ave", date: "2025-12-28", records: [{ date: "2025-09-16" } as any] })], [], SINCE)[0];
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

test("stories go to the building, then by distance; an unplaced one is never called near", () => {
  const here = { ...lead, address: "2323 W Grand Ave", miles: 0.05 }, near = againstRecord(story(), { ...here, miles: 0.99 });
  const other = (address: string | null, n: number) => story({ address, kind: "closing", homes: null, sources: [{ name: "b", url: `https://b.com/${n}`, title: "" }] });
  const miles: Record<string, number> = { "1 W Side St": 0.8, "2 W Main St": 0.8, "3 W Far St": 9 };
  const news = arrange("522 N Claremont Ave", [other("522 N Claremont Ave", 1)], [near], [here], [other("1 W Side St", 2), other("2 W Main St", 3), other("3 W Far St", 4), other(null, 5)], (a) => miles[a] ?? null, (a) => /Main/.test(a) ? "Main St" : null);
  assert.deepEqual([news.property.length, news.near.map((s) => s.address), news.area.map((s) => s.address)], [1, ["2323 W Grand Ave", "2 W Main St"], ["1 W Side St", null]]);
  assert.equal(news.near[0].miles, 0.05);
});

const facts = takeawayFacts("522 N Claremont Ave", "Living here", { property: [], near: [], area: [] }, [{ ...lead, homes: 52, miles: 0.05 }, { ...lead, address: "2 W Main St", homes: 16, miles: 0.9 }], "2026-12-26");
test("a takeaway cannot use general advice, unknown numbers, or call a far place nearby", () => {
  assert.equal(facts.homesInTheseProjects, 68);
  assert.deepEqual(takeawayProblems("52 homes are approved under 0.1 miles away.", [1], facts), []);
  assert.equal(takeawayProblems("Check current zoning before opening.", [1], facts).length, 1);
  assert.equal(takeawayProblems("70 homes are coming.", [1], facts).length, 1);
  assert.equal(takeawayProblems("16 homes are approved nearby.", [2], facts).length, 1);
  assert.equal(takeawayProblems("52 homes are approved nearby.", [1], facts).length, 0);
});

test("a refused takeaway is told why and written again", async () => {
  const seen: any[] = [], replies = ["Check the zoning.", "52 homes are approved."];
  const client = { messages: { create: async (p: any) => { seen.push(structuredClone(p.messages)); return { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify({ headline: "Homes approved", text: replies.shift(), items: [1] }) }] }; } } } as any;
  assert.equal((await writeNearbyTakeaway(client, "m", facts)).takeaway?.text, "52 homes are approved.");
  assert.match(seen[1][2].content, /general advice/);
});
