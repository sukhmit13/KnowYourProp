import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStories, joinStories, neighborhoodsNear, pageKey, placeStories, sameStory, searchNews, unsupportedNumbers, writeTakeaway, type NewsStory } from "./newsSearch";

const BLOCK = "https://blockclubchicago.org/2026/10/14/flo-to-close/", now = new Date("2026-12-26T12:00:00Z");
const raw = (over = {}) => ({ headline: "Flo to close", summary: "The building sold.", kind: "closing", status: "planned", date: "2026-10-14", address: "1434 W Chicago Ave", homes: null, sources: [BLOCK], ...over });
const story = (over: Partial<NewsStory> = {}): NewsStory => ({ headline: "h", summary: "s", kind: "development", status: "approved", date: "2026-07-01", address: null, homes: null, sources: [{ name: "a.com", url: "https://a.com/1", title: "" }], newsroom: true, ...over });
const results = (pages: string[]) => ({ type: "web_search_tool_result", content: pages.map((url) => ({ type: "web_search_result", url, title: "t" })) });
const failed = (error_code: string) => ({ type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code } });
const usage = { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: 1 } };
const client = (...replies: any[]) => { const seen: any[] = []; const next = (p: any) => { seen.push(structuredClone(p)); return { usage, stop_reason: "end_turn", ...replies.shift() }; }; return { seen, messages: { stream: (p: any) => ({ finalMessage: async () => next(p) }), create: async (p: any) => next(p) } as any }; };
const text = (v: unknown) => ({ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) });

test("a story is kept only with a real, dated page the search returned", () => {
  const pages = new Map([[pageKey(BLOCK), { url: BLOCK, title: "t" }], [pageKey("https://www.redfin.com/x"), { url: "https://www.redfin.com/x", title: "t" }]]);
  const check = (over: object) => checkStories({ stories: [raw(over)] }, pages, "2025-12-26", "2026-12-26");
  assert.equal(check({ sources: [BLOCK.replace("https://", "https://www.").replace(/\/$/, "?a=1")] }).stories[0].newsroom, true);
  for (const bad of [{ sources: ["https://blockclubchicago.org/made-up"] }, { sources: ["https://www.redfin.com/x"] }, { date: null }, { date: "2025-01-01" }, { date: "2027-02-01" }, { headline: "" }]) assert.equal(check(bad).stories.length, 0, JSON.stringify(bad));
  assert.equal(check({ date: "2025-12" }).stories.length, 1);
  assert.throws(() => checkStories({}, pages, "", ""));
});

test("a failed search is never reported as no news", async () => {
  const none = await searchNews(client({ content: [results([]), text({ stories: [] })] }), "m", "q", 2, now);
  assert.deepEqual([none.checked, none.stories.length, none.cost.searches], [true, 0, 1]);
  for (const content of [[failed("unavailable"), text({ stories: [] })], [results([BLOCK]), failed("too_many_requests"), text({ stories: [raw()] })], [text({ stories: [] })], [results([BLOCK]), text("Sorry, nothing.")]])
    assert.equal((await searchNews(client({ content }), "m", "q", 2, now)).checked, false);
  assert.equal((await searchNews(client({ stop_reason: "max_tokens", content: [results([BLOCK]), text({ stories: [raw()] })] }), "m", "q", 2, now)).checked, false);
  assert.equal((await searchNews(client({ content: [results([BLOCK]), failed("max_uses_exceeded"), text({ stories: [raw()] })] }), "m", "q", 2, now)).stories.length, 1);
});

test("a paused search is continued and its earlier pages still count", async () => {
  const c = client({ stop_reason: "pause_turn", content: [results([BLOCK])] }, { content: [text({ stories: [raw()] })] });
  const found = await searchNews(c, "m", "q", 2, now);
  assert.equal(found.stories.length, 1);
  assert.equal(found.cost.searches, 2);
  assert.equal(c.seen[1].messages.length, 2);
});

test("one event told twice is one story, and two buildings in one article stay two", () => {
  const a = story({ address: "2121-29 W Grand Ave", homes: 48 }), b = story({ address: "2121 West Grand Avenue", date: "2026-08-01", sources: [{ name: "b.com", url: "https://b.com/2", title: "" }] });
  assert.equal(sameStory(a, b), true);
  const [one, ...rest] = joinStories([[a], [b]]);
  assert.deepEqual([rest.length, one.date, one.homes, one.sources.length], [0, "2026-08-01", 48, 2]);
  assert.equal(joinStories([[a, story({ address: "2315 W Grand Ave" })]]).length, 2);
});

test("stories are placed by measured distance, never by a guess", () => {
  const at = new Map([["2315 W Grand Ave", { lat: 41.890634, lon: -87.684791 }], ["1406 W Grand Ave", { lat: 41.891083, lon: -87.662433 }]]);
  const own = story({ address: "522 North Claremont Avenue", sources: [{ name: "c", url: "https://c.com/3", title: "" }] }), near = story({ address: "2315 W Grand Ave" }), far = story({ address: "1406 W Grand Ave" }), unknown = story({ sources: [{ name: "d", url: "https://d.com/4", title: "" }] });
  const placed = placeStories("522 N Claremont Ave", 41.891428, -87.685806, [own], [far, unknown, near, story({ address: "544 E 79th St" })], new Map([...Array.from(at), ["544 E 79th St", { lat: 41.7514, lon: -87.6098 }]]));
  assert.deepEqual([placed.property.length, placed.near.map((s) => s.address), placed.wider.length], [1, ["2315 W Grand Ave"], 2]);
});

test("the City's map names the neighborhood and the ones it touches", () => {
  assert.deepEqual(neighborhoodsNear(41.891428, -87.685806), ["West Town"]);
  const division = neighborhoodsNear(41.902903, -87.676463);
  assert.equal(division[0], "East Village");
  assert.deepEqual(division.slice(1).sort(), ["Ukrainian Village", "Wicker Park"]);
});

test("a takeaway with a number no story gave is refused", async () => {
  assert.deepEqual(unsupportedNumbers("116 homes and 9,700 sq ft", { homes: 116, sf: 9700 }), []);
  const facts = { address: "522 N Claremont Ave", use: "Living here", stories: [{ id: 1, homes: 52 }], totals: {} }, say = (t: string, stories = [1]) => ({ content: [text({ headline: "Homes approved", text: t, stories })] });
  assert.equal((await writeTakeaway(client(say("52 homes."), say("x")), "m", facts)).takeaway?.text, "52 homes.");
  const bad = await writeTakeaway(client(say("60 homes."), say("52 homes.", [9])), "m", facts);
  assert.equal(bad.takeaway, null);
  assert.equal((await writeTakeaway(client(), "m", { ...facts, stories: [] })).takeaway, null);
});
