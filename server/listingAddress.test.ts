import test from "node:test";
import assert from "node:assert/strict";
import { citedPage, pageAddress } from "./listingAddress";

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
