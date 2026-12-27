import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isSiteOrder, propertyGroup, SECTION_ORDERS, startingOrder } from "./sectionOrders";
import { currentOrder } from "./sectionLayout";

const page = readFileSync(new URL("../client/src/pages/RunDetail.tsx", import.meta.url), "utf8");
const standard = Array.from(page.match(/const ACC_DEFAULT_ORDER = \[([^\]]*)\];/)![1].matchAll(/"([^"]+)"/g), (m) => m[1]);

test("every order holds every section once", () => {
  for (const [name, order] of Object.entries(SECTION_ORDERS)) assert.deepEqual([...order].sort(), [...standard].sort(), name);
  assert.equal(SECTION_ORDERS.flats.indexOf("rentalMarket"), 4);
});

test("the county's class decides, and an unsettled class changes nothing", () => {
  const expected: [string, string | null, number?][] = [["2-03", "home"], ["299", "home", 40], ["211", "flats", 3], ["211", "flats"], ["211", "apartments", 4], ["315", "apartments"],
    ["212", "commercial", 2], ["517", "commercial"], ["592", "commercial"], ["318", "commercial"], ["593", "industrial"], ["663", "industrial"], ["893", "industrial"], ["550", "industrial"], ["799", "commercial"],
    ["100", "vacant"], ["241", "vacant"], ["EX", null], ["RR", null], ["400", null]];
  for (const [propertyClass, group, units] of expected) {
    assert.equal(propertyGroup({ propertyClass, units }), group, propertyClass);
    assert.equal(startingOrder({ propertyClass, units }), group && SECTION_ORDERS[group as keyof typeof SECTION_ORDERS], propertyClass);
  }
  assert.equal(propertyGroup({}), null);
  assert.equal(propertyGroup({ propertyClass: "517", isCondo: true }), "home");
});

test("an order the reader dragged is never taken for one of ours", () => {
  assert.ok(isSiteOrder(standard, standard) && isSiteOrder(SECTION_ORDERS.home, standard));
  assert.ok(!isSiteOrder(["news", ...SECTION_ORDERS.home.filter((id) => id !== "news")], standard));
});

test("a report saved before Small Business Lending was a section still follows the site's order", () => {
  for (const order of Object.values(SECTION_ORDERS)) assert.ok(isSiteOrder(currentOrder(order.filter((id) => id !== "businessLending"), standard), standard));
});
