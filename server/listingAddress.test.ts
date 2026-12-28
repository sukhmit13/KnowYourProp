import { askWithPages } from "./listingPages";
import test from "node:test";
import assert from "node:assert/strict";
import { citedPage, listingNumbers, pageAddress } from "./listingAddress";

test("a page about this house is told from one about a neighbor", () => {
  const is = (page: string, address: string, want: string | null) => assert.equal(pageAddress(page, address), want, `${page} / ${address}`);
  const home = "522 N Claremont Ave, Chicago, IL 60612";
  is("redfin.com/IL/Chicago/522-N-Claremont-Ave-60612/home/14104634", home, "same");
  is("522 North Claremont Avenue, Chicago, IL 60612 | Zillow", home, "same");
  is("60612 522 N Claremont Ave", home, "same");
  is("redfin.com/IL/Chicago/512-N-Leavitt-St-60612/home/1", home, "other");
  is("1522 N Claremont Ave", home, "other");
  is("522 S Claremont Ave", home, "other");
  is("Homes for sale in 60612", home, null);
  is("60612 Homes for Sale: 45 Listings | Redfin", home, null);
});

test("ranges, King Drive, numbered streets and units", () => {
  const is = (page: string, address: string, want: string | null) => assert.equal(pageAddress(page, address), want, `${page} / ${address}`);
  is("loopnet.com/Listing/2821-2825-N-Milwaukee-Ave-Chicago-IL/123/", "2823 N Milwaukee Ave", "same");
  is("2821-25 N Milwaukee Ave", "2823 N Milwaukee Ave", "same");
  is("2821-2825 N Milwaukee Ave", "2822 N Milwaukee Ave", "other");
  is("5110 S Dr Martin Luther King Jr Dr, Chicago", "5110 S King Dr", "same");
  is("1200 W 63rd Pl", "1200 W 63rd St", "other");
  is("redfin.com/IL/Chicago/1530-S-State-St-60605/unit-5A/home/1", "1530 S State St Unit 5A", "same");
  is("1530 S State St #5B, Chicago", "1530 S State St Unit 5A", "other");
  is("1530 S State St UNIT 5-A, Chicago", "1530 S State St Unit 5A", "same");
});

test("an answer needs a page from its own search that names this property", () => {
  const response = { content: [{ type: "web_search_tool_result", content: [
    { url: "https://www.redfin.com/IL/Chicago/522-N-Claremont-Ave-60612/home/1", title: "522 N Claremont" },
    { url: "https://www.redfin.com/IL/Chicago/512-N-Leavitt-St-60612/home/2", title: "512 N Leavitt St" },
    { url: "https://www.crexi.com/properties/77", title: "522 N Claremont Ave, Chicago" },
  ] }] };
  const cite = (url: unknown) => citedPage(response, url, "522 N Claremont Ave, Chicago, IL");
  assert.equal(cite("https://redfin.com/IL/Chicago/522-N-Claremont-Ave-60612/home/1/?utm=1"), "same");
  assert.equal(cite("https://www.redfin.com/IL/Chicago/512-N-Leavitt-St-60612/home/2"), "other");
  assert.equal(cite("https://www.crexi.com/properties/77"), "same");
  assert.equal(cite("https://www.zillow.com/522-N-Claremont-Ave"), null, "a link the search never returned");
  assert.equal(cite(null), null);
});

test("a listing whose agent hides the address is known by its own numbers", () => {
  const address = "10 N Sample St, Chicago, IL 60601", known = { sourceUrl: "https://www.redfin.com/IL/Chicago/10-N-Sample-St-60601/home/555", keyFacts: ["MLS# 12000001, source MRED"] };
  const page = (url: string, title: string) => ({ content: [{ type: "web_search_tool_result", content: [{ url, title }] }] });
  const hidden = "https://www.redfin.com/IL/Chicago/Undisclosed-address-60601/home/555", other = "https://www.redfin.com/IL/Chicago/Undisclosed-address-60601/home/777";
  assert.deepEqual(listingNumbers(known, address), { home: "redfin 555", mls: "12000001" });
  assert.equal(citedPage(page(hidden, "Undisclosed address"), hidden, address, known), "same");
  assert.equal(citedPage(page(hidden, "Undisclosed address"), hidden, address), null, "nothing known, nothing assumed");
  assert.equal(citedPage(page(other, "Undisclosed address"), other, address, known), null, "another hidden home");
  assert.equal(citedPage(page(other, "Undisclosed address | MLS# 12000001"), other, address, known), "same");
  assert.equal(citedPage(page(other, "12 N Sample St | MLS# 12000001"), other, address, known), "other", "a page that names another house");
  assert.equal(listingNumbers({ sourceUrl: "https://www.redfin.com/IL/Chicago/12-N-Sample-St-60601/home/9" }, address).home, null);
});

test("a page the search opened counts by its own title, and paused turns are read together", async () => {
  const url = "https://www.example-brokerage.com/listing/abc", address = "10 N Sample St, Chicago, IL";
  const opened = (title: string) => ({ content: [{ type: "web_fetch_tool_result", content: { type: "web_fetch_result", url, content: { title } } }] });
  assert.equal(citedPage(opened("10 N Sample St, Chicago, IL 60601"), url, address), "same");
  assert.equal(citedPage(opened("12 N Sample St, Chicago, IL 60601"), url, address), "other");
  const turns = [{ stop_reason: "pause_turn", content: opened("10 N Sample St").content, usage: { output_tokens: 5 } }, { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: { output_tokens: 7 } }];
  const sent: number[] = [];
  const all = await askWithPages(async (messages) => { sent.push(messages.length); return turns[sent.length - 1]; }, "question");
  assert.deepEqual([sent, all.stop_reason, all.content.length, all.usage.output_tokens], [[1, 2], "end_turn", 2, 12]);
});
