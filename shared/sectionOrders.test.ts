import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isSiteOrder, propertyGroup, SECTION_ORDERS, startingOrder } from "./sectionOrders";

const page = readFileSync(new URL("../client/src/pages/RunDetail.tsx", import.meta.url), "utf8");
const standard = Array.from(page.match(/const ACC_DEFAULT_ORDER = \[([^\]]*)\];/)![1].matchAll(/"([^"]+)"/g), (m) => m[1]);
const top = (p: Parameters<typeof startingOrder>[0]) => Object.entries(SECTION_ORDERS).find(([, o]) => o === startingOrder(p)?.order)?.[0] ?? null;

test("every order holds every section once", () => {
  for (const [name, order] of Object.entries(SECTION_ORDERS)) assert.deepEqual([...order].sort(), [...standard].sort(), name);
  const renting = startingOrder({ role: "owner_primary", transactionType: "leasing_landlord" })!.order;
  assert.deepEqual([...renting].sort(), [...standard].sort());
  assert.equal(renting.indexOf("rentalMarket"), 4);
});

test("answers decide first", () => {
  assert.equal(top({ role: "renter", propertyClass: "517" }), "renter");
  assert.equal(top({ role: "broker_buy", transactionType: "leasing_commercial", propertyClass: "203" }), "business");
  assert.equal(top({ role: "owner_operator" }), "business");
  assert.equal(top({ role: "owner_primary", propertyClass: "211", units: 6 }), "home");
  assert.equal(top({ role: "investor", propertyClass: "203", units: 1 }), "investor");
  assert.equal(top({ role: "investor", propertyClass: "517" }), "commercial");
});

test("with no answers the county's class decides, and an unsettled class changes nothing", () => {
  assert.equal(top({ propertyClass: "2-03" }), "home");
  assert.equal(top({ propertyClass: "211", units: 3 }), "home");
  assert.equal(top({ propertyClass: "211", units: 4 }), "investor");
  assert.equal(top({ propertyClass: "211" }), null);
  assert.equal(top({ propertyClass: "299", units: 40 }), "home");
  assert.equal(top({ propertyClass: "212", units: 2 }), "commercial");
  assert.equal(top({ propertyClass: "315" }), "investor");
  for (const cls of ["100", "241", "EX", null]) assert.equal(top({ propertyClass: cls }), null, String(cls));
  assert.equal(propertyGroup({ propertyClass: "593" }), "commercial");
});

test("an order the reader dragged is never taken for one of ours", () => {
  assert.ok(isSiteOrder(standard, standard) && isSiteOrder(SECTION_ORDERS.home, standard));
  assert.ok(!isSiteOrder(["news", ...SECTION_ORDERS.home.filter((id) => id !== "news")], standard));
});
