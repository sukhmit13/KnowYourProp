import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AlsoOnLoopNet, OwnLoopNet } from "./OwnLoopNet";

(globalThis as any).React = React;
const at = "2026-12-26T12:00:00Z";
const show = (over: any = {}, failed = false) => renderToStaticMarkup(<OwnLoopNet failed={failed} own={over && { listings: [], zip: "60622", sale: { checkedAt: at, pending: false }, lease: { checkedAt: at, pending: false }, status: "complete", ...over }} />).replace(/<[^>]+>/g, " ");

test("found, not found, not checked and still checking read differently", () => {
  const found = show({ listings: [{ id: "1", kind: "sale", url: "https://www.loopnet.com/x", address: "1 W A St", matchedBy: "pin", condo: false, price: 1800000, rent: null, rentText: null, size: null, use: null, onMarket: "2026-11-18" }] });
  assert.match(found, /For sale on LoopNet/);
  assert.match(found, /asking \$1,800,000 · 38 days on market, since Nov 18, 2026/);
  assert.match(found, /matched by PIN · seen Dec 26, 2026/);
  assert.doesNotMatch(found, /Not listed/);
  assert.match(show(), /Not listed for sale there on Dec 26, 2026.*could still be listed elsewhere/);
  const unread = show({ sale: { checkedAt: null, pending: false } });
  assert.match(unread, /Listings for sale could not be checked/);
  assert.match(show({ sale: { checkedAt: null, pending: true } }), /Checking for sale/);
  assert.doesNotMatch(show({ lease: null }), /lease/, "homes are not asked about leases");
  assert.match(show(null, true), /Could not be checked/);
});

test("a sale the home listing sites also show is one listing with both sources", () => {
  const part = { checkedAt: at, pending: false };
  const own: any = { zip: "60622", sale: part, lease: part, status: "complete", listings: [{ id: "1", kind: "sale", url: "https://www.loopnet.com/x", address: "1 W A St", matchedBy: "pin", condo: false, price: 1800000, onMarket: "2026-11-18" }] };
  const text = (node: any) => renderToStaticMarkup(node).replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text(<OwnLoopNet own={own} saleShownBelow />), /LoopNet/);
  assert.match(text(<AlsoOnLoopNet own={own} />), /Also on LoopNet:.*asking \$1,800,000 · 38 days on market/);
  assert.equal(text(<AlsoOnLoopNet own={{ ...own, listings: [{ ...own.listings[0], condo: true }] }} />), "", "a condo is not the building");
});
