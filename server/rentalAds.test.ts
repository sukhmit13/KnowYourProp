import test from "node:test";
import assert from "node:assert/strict";
import { checkedAd, findRentalAds, ownPart, rentalAdsFor, rentalLinks, type Store } from "./rentalAds";
import { adParking, adState, type RentalAd } from "../shared/rentalAds";

const at = "1234 N Sample Ave, Chicago, IL 60647", url = "https://www.domu.com/chicago/1234-n-sample-ave-chicago-il-60647";
const filler = "A bright home with big windows and oak floors in every room, close to the park and the train. ".repeat(5);
const text = `1234 N Sample Ave\n$2,500 / month\nUpdated Dec 20, 2026\nGarage parking included\nCats OK, no dogs\nIn-unit laundry\nCall 312-555-0100 about parking\nPerfect for a family with street parking\n${filler}\nSimilar apartments\n1300 N Sample Ave $9,900 / month Two car garage`;
const pages = [{ url, title: "1234 N Sample Ave, 60647", text }], now = Date.parse("2026-12-29");
const raw = { url, rent: { amount: 2500, quote: "$2,500 / month" }, gone: null, dated: "Updated Dec 20, 2026", facts: [
  { topic: "parking", quote: "Garage parking included" }, { topic: "pets", quote: "Cats OK, no dogs" },
  { topic: "parking", quote: "Two car garage" }, { topic: "laundry", quote: "Laundry in the basement" },
  { topic: "parking", quote: "Call 312-555-0100 about parking" }, { topic: "parking", quote: "Perfect for a family with street parking" }] };

test("only words on this home's part of the page are kept", () => {
  const ad = checkedAd(raw, pages, at, now)!;
  assert.equal(ad.rent, 2500);
  // Dropped: another home's garage, words not on the page, a phone number, and who should live there.
  assert.deepEqual(ad.facts.map((f) => f.quote), ["Garage parking included", "Cats OK, no dogs"]);
  assert.doesNotMatch(ownPart(text, at), /9,900/);
  assert.equal(checkedAd({ ...raw, rent: { amount: 9900, quote: "$9,900 / month" } }, pages, at, now)!.rent, null);
  assert.equal(checkedAd({ ...raw, rent: { amount: 2600, quote: "$2,500 / month" } }, pages, at, now)!.rent, null);
});

test("a page that was not opened, names another home or unit, or is over a year old is not shown", () => {
  assert.equal(checkedAd({ ...raw, url: "https://www.renthop.com/listings/1234-n-sample-ave" }, pages, at, now), null);
  assert.equal(checkedAd(raw, [{ ...pages[0], url, title: "1300 N Sample Ave" }], at, now), null);
  assert.equal(checkedAd(raw, [{ ...pages[0], title: "1234 N Sample Ave #3" }], "1234 N Sample Ave Unit 2, Chicago, IL", now), null);
  assert.equal(checkedAd(raw, pages, at, Date.parse("2028-01-05")), null);
});

test("rental sites are linked only when the page names this address", () => {
  const response = { content: [{ type: "web_search_tool_result", content: [
    { url: "https://www.apartments.com/1234-n-sample-ave-chicago-il-unit-2/abc", title: "$2,500 / Month" },
    { url: "https://www.apartments.com/1236-n-sample-ave-chicago-il/xyz", title: "$2,000 / Month" },
    { url: "https://www.zillow.com/homedetails/1234-N-Sample-Ave/1_zpid/", title: "1234 N Sample Ave" }] }] };
  assert.deepEqual(rentalLinks(response, at).map((l) => [l.site, l.unit]), [["apartments.com", "2"]]);
});

test("the ad is called for rent only when a recent RentCast record agrees", () => {
  const ad: RentalAd = { url, unit: null, rent: 2500, gone: null, dated: null, facts: [] };
  const item = { unit: null, status: "Active", price: 2500, listedDate: "2026-12-01" };
  assert.match(adState(ad, [item], now), /also shows it for rent\./);
  assert.match(adState(ad, [{ ...item, price: 2700 }], now), /at \$2,700/);
  assert.match(adState(ad, [{ ...item, listedDate: "2025-12-01" }], now), /Ask if/);
  assert.match(adState(ad, [{ ...item, unit: "1" }, { ...item, unit: "2" }], now), /Ask if/);
  assert.match(adState({ ...ad, gone: "No longer available" }, [item], now), /no longer available/);
});

test("parking comes from the ad, and silence is not a no", () => {
  const ad = checkedAd(raw, pages, at, now)!, found = { status: "ready" as const, ads: [ad], links: [], checkedAt: null };
  assert.equal(adParking(found)!.text, "Garage parking included");
  assert.equal(adParking({ ...found, ads: [{ ...ad, facts: [] }] })!.text, "Not mentioned");
  assert.equal(adParking({ ...found, ads: [] }), null);
});

test("this code picks the pages, searches again when none names the address, and needs a rent off a rental site", async () => {
  const search = (results: any) => ({ type: "web_search_tool_result", content: results }), asked: string[] = [];
  const opened = (u: string, body: string) => ({ type: "web_fetch_tool_result", content: { type: "web_fetch_result", url: u, content: { title: pages[0].title, source: { type: "text", data: body } } } });
  const send = (first: any, sale = "") => async (messages: any[]) => {
    const question = messages[messages.length - 1].content; asked.push(question);
    const content = /Run this web search/.test(question)
      ? [search(asked.length === 1 ? first : [{ url, title: pages[0].title }, { url: "https://broker.example/1234-n-sample-ave", title: "" }, { url: "https://www.apartments.com/1234-n-sample-ave/x", title: "" }]), { type: "text", text: "done" }]
      : [opened(url, text), opened("https://broker.example/1234-n-sample-ave", sale), { type: "text", text: JSON.stringify({ ads: [raw, { url: "https://broker.example/1234-n-sample-ave", facts: [{ topic: "parking", quote: "two car garage" }] }] }) }];
    return { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content };
  };
  // A neighbor and a broker's old page are not enough to stop searching.
  const found = await findRentalAds(at, send([{ url: "https://www.domu.com/chicago/1236-n-sample-ave", title: "1236 N Sample Ave" }, { url: "https://broker.example/1234-n-sample-ave", title: "" }], "1234 N Sample Ave for sale $900,000 two car garage"));
  assert.equal(asked.length, 3);
  assert.match(asked[0], /1234 N Sample Ave Chicago apartments rental listing/);
  assert.match(asked[2], /domu\.com[^\n]*\nhttps:\/\/broker\.example/);
  assert.doesNotMatch(asked[2], /apartments\.com/);
  assert.deepEqual(found.ads.map((ad) => ad.url), [url]);
  assert.deepEqual(found.links.map((l) => l.site), ["domu.com", "apartments.com"]);
});

test("a failed search, or pages never opened, is not 'no ad'", async () => {
  const reply = (content: any[]) => async () => ({ stop_reason: "end_turn", usage: {}, content });
  await assert.rejects(findRentalAds(at, reply([{ type: "web_search_tool_result", content: { error_code: "unavailable" } }])), /no web search/);
  await assert.rejects(findRentalAds(at, reply([{ type: "text", text: "done" }])), /no web search/);
  await assert.rejects(findRentalAds(at, reply([{ type: "web_search_tool_result", content: [{ url, title: "" }] }, { type: "text", text: '{"ads":[]}' }])), /no page was opened/);
});

test("nothing is searched until it is switched on", async () => {
  const store: Store = { get: async () => assert.fail("read"), put: async () => {}, find: async () => assert.fail("searched") };
  assert.equal((await rentalAdsFor(at, { start: true, retry: true }, store)).status, "off");
});

test("a link only reads what is saved, and one search serves everyone", async () => {
  let looked = 0, saved: any = null;
  const store: Store = { get: async () => saved, put: async (_k, s) => { saved = s; }, find: async () => { looked++; await new Promise((r) => setTimeout(r, 5)); return { ads: [], links: [], checkedAt: "2026-12-29" }; } };
  assert.equal((await rentalAdsFor(at, { start: false }, store, true)).status, "off");
  const both = await Promise.all([rentalAdsFor(at, { start: true }, store, true), rentalAdsFor(at, { start: true }, store, true)]);
  assert.deepEqual(both.map((b) => b.status), ["working", "working"]);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await rentalAdsFor(at, { start: true }, store, true)).status, "ready");
  assert.equal(looked, 1);
});
