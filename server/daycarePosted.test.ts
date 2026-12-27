import test from "node:test";
import assert from "node:assert/strict";
import { branchOf, findPosted, ownWebsite, placeProblem, postedNear, priceProblem, tooOld, type Center, type Found, type Store } from "./daycarePosted";
import { noCost } from "./newsSearch";
import { centerKey, notStarted, pricesByGroup, type PostedPrice } from "../shared/daycarePosted";

const center: Center = { name: "SUNNY SPROUTS INC", address: "2600 W DIVISION ST" };
const url = "https://sunnysprouts.example.com/rates", now = new Date("2026-12-27T18:00:00Z");
const PAGE = `# Sunny Sprouts Rates 2025–2026
2600 W. Division St, Chicago, IL 60622
| Infant (6wks-15 mo) | $2,346.06 per month | five days a week |
| Infant (6wks-15 mo) | $1,876.85 per month | four days a week |
| Two's and Pre-K | $117.00 per day | |
Registration fee $450 per month of delay. Late pickup $25 per hour.`;
const infant: PostedPrice = { group: "Infant (6wks-15 mo)", amount: 2346.06, per: "month", schedule: "five days a week" };
const daily: PostedPrice = { group: "Two's and Pre-K", amount: 117, per: "day", schedule: null };

test("a price is kept only when the page itself says all of it", () => {
  assert.equal(priceProblem(infant, PAGE), null);
  assert.equal(priceProblem(daily, PAGE), null);
  assert.equal(priceProblem({ ...infant, amount: 2346 }, PAGE), "amount is not on the page");
  assert.equal(priceProblem({ ...infant, amount: 2364.06 }, PAGE), "amount is not on the page");
  assert.equal(priceProblem({ ...daily, amount: 876.85, per: "month" }, PAGE), "amount is not on the page");
  assert.ok(priceProblem({ ...infant, group: "Toddler" }, PAGE));
  assert.ok(priceProblem({ ...infant, schedule: "seven days a week" }, PAGE));
  assert.ok(priceProblem({ group: "Infant", amount: 450, per: "month", schedule: null }, PAGE), "a registration fee");
  assert.ok(priceProblem({ group: "Infant", amount: 25, per: "hour", schedule: null }, PAGE), "a late fee");
  assert.equal(priceProblem({ ...daily, amount: 117, per: "month" }, PAGE), "not a likely tuition");
});

test("a website has to be the center's own", () => {
  assert.ok(ownWebsite("https://nurturingniche.squarespace.com/humboldtpark-rates", "NURTURING NICHE INC"));
  assert.ok(ownWebsite("https://www.landlacademy.com/tuition", "L & L ACADEMY AND PRESCHOOL LLC"));
  assert.ok(ownWebsite("https://www.childrenslearningplace.com/", "CHILDREN'S LEARNING PLACE"));
  assert.ok(ownWebsite("https://www.ccc.edu/childcare", "MALCOLM X COLLEGE CHILD DEVELOPMENT CENT"));
  assert.ok(!ownWebsite("https://winnie.com/place/nurturing-niche-chicago", "NURTURING NICHE INC"));
  assert.ok(!ownWebsite("https://chicagodaycaredirectory.com/x", "WEST TOWN DAYCARE LLC"));
  assert.ok(!ownWebsite("https://learningcentersguide.org/x", "CHILDREN'S LEARNING PLACE"));
});

test("prices for another branch are not this center's", () => {
  assert.equal(placeProblem([{ url, text: PAGE }], { url, text: PAGE }, center), null);
  const other = { url, text: PAGE.replace("2600 W. Division St", "3121 W Fullerton Ave") };
  assert.equal(placeProblem([other], other, center), "the page is about another address");
  const bare = { url, text: PAGE.replace("2600 W. Division St, Chicago, IL 60622", "") }, home = { url: "https://sunnysprouts.example.com/", text: "Visit us at 2600 West Division Street" };
  assert.equal(placeProblem([bare], bare, center), "the website does not give this address");
  assert.equal(placeProblem([bare, home], bare, center), null);
  assert.match(placeProblem([bare, { ...home, text: `${home.text} or 3121 W. Fullerton Ave` }], bare, center)!, /other locations/);
  assert.equal(placeProblem([bare, { ...home, text: "12600 W Division St" }], bare, center), "the website does not give this address");
});

test("a chain's price page counts only when it names this branch", () => {
  assert.equal(branchOf("https://x.com/tution/west-town-fee-schedule"), "westtown");
  assert.equal(branchOf("https://x.com/contact-us/west-town"), "westtown");
  assert.equal(branchOf("https://x.com/tuition"), "");
  const at = "https://sunnysprouts.example.com", footer = "Our schools: 2600 W Division St | 1422 N Wood St | 3121 W Fullerton Ave", rates = "Infant $2,346.06 per month five days a week";
  const west = { url: `${at}/tuition/west-town-fee-schedule`, text: `${rates}\n${footer}` }, wicker = { url: `${at}/tuition/wicker-park-fee-schedule`, text: `${rates}\n${footer}` }, all = { url: `${at}/tuition`, text: `${rates}\n${footer}` };
  const contact = { url: `${at}/contact-us/west-town`, text: `Visit 2600 W. Division St\n${footer}` };
  assert.equal(placeProblem([west, contact], west, center), null);
  assert.ok(placeProblem([wicker, contact], wicker, center), "another branch's page with every address in its footer");
  assert.ok(placeProblem([all, contact], all, center), "a price page for no branch in particular");
  assert.equal(placeProblem([west], west, { ...center, name: "SUNNY SPROUTS OF WEST TOWN" }), null, "the State's name says the branch");
  assert.equal(placeProblem([contact], { ...contact, text: `${contact.text} ${rates}` }, center), null);
});

test("a site's own label for an address says which branch it is", () => {
  const at = "https://sunnysprouts.example.com", west = { url: `${at}/rates/west-town-fee-schedule`, text: "Infant\n5 Days\nMonthly\n$2980.00\nWest Town / 2600 W Division Street / [map](https://maps.example.com/x) / Chicago\nWicker Park / 1417 N Milwaukee Ave / map" };
  assert.equal(placeProblem([west], west, center), null, "a footer that labels each address");
  const wicker = { ...west, url: `${at}/rates/wicker-park-fee-schedule` };
  assert.ok(placeProblem([wicker], wicker, center));
  const rates = { url: `${at}/humboldtpark-rates`, text: "Infant $2,821.78 Monthly (5 Days)" }, home = { url: `${at}/`, text: "Sunny Sprouts, Inc\n## Humboldt Park\n2600 W Division St, Chicago IL 60622\n[Learn More](/humboldtpark)\n## Lakeview\n2907 N Halsted St" };
  assert.equal(placeProblem([rates, home], rates, center), null, "a home page that labels each address");
  assert.ok(placeProblem([rates, home], { ...rates, url: `${at}/lakeview-rates` }, center));
  assert.ok(placeProblem([rates, { ...home, text: `${home.text}\nHumboldt Park\n999 N California Ave` }], rates, center), "two addresses under one name");
});

test("rates that have not started are told apart", () => {
  for (const [said, ahead] of [["March 2027 - February 2028 Rates", true], ["2027-2028", true], ["Effective 3/1/2027", true], ["September 1st, 2026 until August 31st, 2027", false], ["2026-2027", false], ["2025 School Year", false], ["valid through June 2027", false], [null, false]] as const)
    assert.equal(notStarted(said, now), ahead, String(said));
});

test("prices for a year long over are dropped", () => {
  for (const [said, old] of [["2025–2026", false], ["2025-26", false], ["2025 school year", false], ["2023/2024", true], ["2023/24", true], ["2024", true], [null, false], ["January 2027", false]] as const) assert.equal(tooOld(said, now), old, String(said));
  assert.equal(tooOld("2026", new Date("2027-02-01T18:00:00Z")), false);
});

const reply = (json: unknown, extra: object[] = [], stop = "end_turn") => ({ stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: extra.length ? 1 : 0 } }, content: [...extra, { type: "text", text: JSON.stringify(json) }] });
const looked = (text: string, at = url) => [{ type: "web_search_tool_result", content: [{ url: at }] }, { type: "web_fetch_tool_result", content: { type: "web_fetch_result", url: at, content: { type: "document", source: { type: "text", data: text } } } }];
function ai(...answers: any[]) {
  const asked: any[] = [];
  return { asked, client: { messages: { stream: (body: any) => { asked.push(body); const next = answers.shift(); return { finalMessage: async () => { if (next instanceof Error) throw next; return next; } }; } } } as any };
}

test("both models must read the same price, and the second never sees the first answer", async () => {
  const { client, asked } = ai(reply({ url, asOf: "2025–2026", prices: [infant, daily] }, looked(PAGE)), reply({ url, asOf: null, prices: [{ ...infant, group: "Infant" }] }));
  const found = await findPosted(client, center, now);
  assert.equal(found.checked, true);
  assert.deepEqual(found.prices, [infant]);
  assert.equal(found.url, url);
  assert.equal(found.asOf, "2025–2026");
  assert.equal(asked.length, 2);
  assert.ok(!JSON.stringify(asked[1]).includes('\\"amount\\":2346'));
  assert.ok(!asked[1].tools);
});

test("an invented price costs no second check and is never shown", async () => {
  const { client, asked } = ai(reply({ url, asOf: null, prices: [{ ...infant, amount: 1999 }] }, looked(PAGE)));
  const found = await findPosted(client, center, now);
  assert.deepEqual([found.checked, found.prices.length, asked.length], [true, 0, 1]);
});

test("the days and the dates have to match too", async () => {
  const run = (first: object, second: object, text = PAGE) => findPosted(ai(reply({ url, asOf: null, prices: [infant], ...first }, looked(text)), reply({ url, asOf: null, prices: [infant], ...second })).client, center, now);
  assert.equal((await run({}, { prices: [{ ...infant, schedule: "four days a week" }] })).prices.length, 0);
  assert.equal((await run({}, { prices: [{ ...infant, schedule: null }] })).prices.length, 0);
  assert.deepEqual((await run({ prices: [{ ...infant, schedule: null }] }, {})).prices, [infant], "days the first reader left out");
  assert.match((await run({ asOf: "2025–2026" }, { asOf: "2024-2025" })).why, /different dates/);
  assert.match((await run({}, {}, PAGE.replace("2025–2026", "effective 2023"))).why, /past years/);
  assert.equal((await run({}, {}, PAGE.replace("2025–2026", "") + "\n© 2019 Sunny Sprouts")).prices.length, 1, "a copyright line is not the prices' date");
});

const opened = (...pages: [string, string][]) => pages.map(([at, text]) => looked(text, at)[1]);
test("a price page that was found but not opened is opened, without another search", async () => {
  const search = [looked("")[0]], { client, asked } = ai(reply({ url, asOf: null, prices: [] }, search), reply({ url, asOf: "2025–2026", prices: [infant] }, opened([url, PAGE])), reply({ url, asOf: null, prices: [infant] }));
  const found = await findPosted(client, center, now);
  assert.deepEqual(found.prices, [infant]);
  assert.deepEqual(asked[1].tools.map((t: any) => t.name), ["web_fetch"]);
  assert.ok(asked[1].messages[0].content.includes(url));
  const shut = await findPosted(ai(reply({ url, prices: [infant] }, search), reply({ url, prices: [infant] })).client, center, now);
  assert.deepEqual([shut.checked, shut.prices.length], [true, 0]);
  const elsewhere = ai(reply({ url: "https://winnie.com/place/sunny-sprouts", prices: [infant] }, search));
  assert.equal((await findPosted(elsewhere.client, center, now)).prices.length, 0);
  assert.equal(elsewhere.asked.length, 1, "nothing more is paid for once the page is not the center's own");
});

test("a page without the address is tied to it by the center's contact page", async () => {
  const bare = PAGE.replace("2600 W. Division St, Chicago, IL 60622", ""), contact = "https://sunnysprouts.example.com/contact";
  const { client } = ai(reply({ url, asOf: null, prices: [infant] }, looked(bare)), reply({ url, asOf: null, prices: [infant] }, opened([contact, "2600 W Division St"])), reply({ url, asOf: "2025–2026", prices: [infant] }));
  const found = await findPosted(client, center, now);
  assert.deepEqual([found.prices, found.asOf], [[infant], "2025–2026"]);
});

test("a search that did not finish is failed, not 'no price'", async () => {
  for (const answer of [new Error("overloaded"), reply({ prices: [] }), reply({ prices: [] }, looked(PAGE), "max_tokens"), reply({ prices: [] }, [{ type: "web_search_tool_result", content: { error_code: "unavailable" } }])])
    assert.equal((await findPosted(ai(answer).client, center, now)).checked, false);
  assert.equal((await findPosted(ai(reply({ url, prices: [infant] }, looked(PAGE)), new Error("overloaded")).client, center, now)).checked, false);
});

function memory(answer: (c: Center) => Partial<Found>) {
  const kept = new Map<string, any>(); let paid = 0;
  const store: Store = {
    get: async (c) => kept.get(centerKey(c)) ?? null, put: async (c, s) => { kept.set(centerKey(c), s); },
    find: async (c) => { paid++; await new Promise((r) => setTimeout(r, 5)); return { checked: true, why: "", prices: [], url: null, asOf: null, checkedAt: now.toISOString(), cost: noCost(), readCost: noCost(), ...answer(c) }; },
  };
  return { store, kept, paid: () => paid };
}
const settle = async (ask: () => ReturnType<typeof postedNear>) => { let r = await ask(); while (r.status === "working") { await new Promise((x) => setTimeout(x, 5)); r = await ask(); } return r; };

test("nothing is searched until asked, each center is paid for once, and only the closest are looked up", async () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ name: `ONCE ${i}`, address: `${i} N TEST ST` })), m = memory((c) => c.name === "ONCE 3" ? { prices: [infant], url } : {});
  assert.equal((await postedNear(list, { start: false }, m.store)).status, "off");
  assert.equal(m.paid(), 0);
  const [a, b] = await Promise.all([settle(() => postedNear(list, { start: true }, m.store)), settle(() => postedNear(list.slice(2), { start: true }, m.store))]);
  assert.equal(a.centers.length, 10);
  assert.equal(a.centers[3].status, "posted");
  assert.equal(a.centers[4].status, "none");
  assert.equal(b.status, "ready");
  assert.equal(m.paid(), 12);
});

test("a failed center is not kept and is tried again only when asked", async () => {
  let down = true;
  const list = [{ name: "FLAKY", address: "1 N TEST ST" }], m = memory(() => down ? { checked: false, why: "down" } : {});
  assert.equal((await settle(() => postedNear(list, { start: true }, m.store))).centers[0].status, "failed");
  assert.equal(m.kept.size, 0);
  down = false;
  await postedNear(list, { start: true }, m.store);
  assert.equal(m.paid(), 1);
  await postedNear(list, { start: true, retry: true }, m.store);
  assert.equal((await settle(() => postedNear(list, { start: true }, m.store))).centers[0].status, "none");
});

test("each age group is one line in its longest usual period", () => {
  const all = [infant, { ...infant, amount: 1876.85, schedule: "four days a week" }, { ...infant, amount: 132, per: "day" as const, schedule: null }, daily];
  assert.deepEqual(pricesByGroup(all), [
    { group: infant.group, text: "$2,346.06/month (five days a week) or $1,876.85/month (four days a week)" }, { group: daily.group, text: "$117/day" }]);
});
