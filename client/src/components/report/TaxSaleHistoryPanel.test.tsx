import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaxSaleHistoryPanel } from "./TaxSaleHistoryPanel";

(globalThis as typeof globalThis & { React: typeof React }).React = React;
const base = { asOf: "2025-05-01", covers: [2016, 2022] as [number, number], sales: [], unpaid: null };

test("nothing on the list still names the years, the date and any newer sale the Treasurer reports", () => {
  const html = renderToStaticMarkup(<TaxSaleHistoryPanel history={base} treasurerSold={[2023]} />);
  assert.match(html, /No tax sale is on the Clerk&#x27;s list for 2016 to 2022 taxes/);
  assert.match(html, /list dated May 1, 2025/);
  assert.match(html, /The Treasurer reports taxes sold for 2023/);
});

test("a sale the Clerk already lists is not repeated as the Treasurer's", () => {
  const html = renderToStaticMarkup(<TaxSaleHistoryPanel treasurerSold={[2017, 2010]} history={{ ...base, sales: [
    { kind: "annual", year: 2017, outcome: "paid", date: "2020-07" }, { kind: "scavenger", year: 2019, from: 2007, to: 2015, outcome: "deed", date: "2021-09" }] }} />);
  assert.match(html, /Paid back, Jul 2020/);
  assert.doesNotMatch(html, /tax-sale-treasurer|tax-sale-none/);
});
