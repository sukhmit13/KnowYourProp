import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FinancialHistoryTimeline } from "./FinancialHistoryTimeline";
import { buildOwnershipFinancialTimeline } from "../../lib/ownershipFinancialTimeline";

test("transfer detail replaces the duplicate sale summary within newest-first events", () => {
  const events = buildOwnershipFinancialTimeline({
    sales: [{ key: "sale-2026", ms: Date.parse("2026-01-20"), date: "Jan 20, 2026",
      price: 580000, description: "Seller to buyer", targetId: "ownership-sale-2026", fullRecord: "Warranty deed" }],
    mortgages: [{ doc_number: "2006", recording_date: "2006-08-10", effective_amount: 200000 }],
    released: [], claims: [], releaseDocuments: [],
  });
  const html = renderToStaticMarkup(<FinancialHistoryTimeline events={events}
    renderSale={event => <div id={event.targetId}><strong>Transferred to buyer</strong><a href="https://example.com/deed">Warranty deed</a></div>} />);
  assert.equal((html.match(/Transferred to buyer/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Sale recorded/);
  assert.match(html, /ownership-sale-2026/);
  assert.ok(html.indexOf("Transferred to buyer") < html.indexOf("Mortgage recorded"));
  assert.match(html, /href="https:\/\/example.com\/deed"/);
});

test("empty history has an explicit message", () => {
  assert.match(renderToStaticMarkup(<FinancialHistoryTimeline events={[]} />), /No sales or financing events found/);
});
