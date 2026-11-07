import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnershipTitleSection } from "./OwnershipTitleSection";

(globalThis as any).React = React;
const loan = { doc_number: "11111111", lender: "Example Bank", effective_amount: 400000,
  original_interest_rate: 3.25, original_maturity_date: "2025-05-01",
  effective_interest_rate: 4.75, effective_maturity_date: "2027-05-01", maturity_source: "recorded",
  extraction_confidence: "high", is_credit_line: false, recording_date: "2017-04-17" };
const snap = { schema_version: 4, reconciliation_version: 1, active: [loan], satisfied: [],
  cleared_by_sale: [], combined_recorded_debt: 400000 };
const render = (props: any = {}) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <OwnershipTitleSection pinLookupData={{ pin: "17071170240000" }}
      lienData={{ searchVerified: true, activeLienCount: 0, documents: [], liens: [] }}
      isDebtSnapshotFetched onRetryDebtSnapshot={() => {}} {...props} />
  </QueryClientProvider>,
);
test("a running analysis is not called unavailable or clear title", () => {
  const html = render({ isBuildingDebtSnapshot: true });
  assert.match(html, /Preparing the debt timeline/);
  assert.match(html, /Debt review pending/);
  assert.doesNotMatch(html, /snapshot is unavailable|Clear title|Retry debt analysis/);
});
test("failed analysis offers explicit retry without falling back to raw debt", () => {
  const html = render({ debtSnapshotError: "upstream timeout" });
  assert.match(html, /Debt analysis did not finish/);
  assert.match(html, /Retry debt analysis/);
  assert.doesNotMatch(html, /Original recorded principal<\/small>/);
});
test("completed reconciliation displays the supported rate and recorded maturity", () => {
  const html = render({ debtSnapRec: { snap } });
  assert.match(html, /4\.75%/);
  assert.match(html, /2027/);
  assert.match(html, /400,000/);
  assert.match(html, /Recorded mortgages/);
  assert.doesNotMatch(html, /Clear title|Preparing the debt timeline|Retry debt analysis/);
});
test("low-confidence rates remain suppressed and revolving lines are not balloon loans", () => {
  const html = render({ debtSnapRec: { snap: { ...snap, active: [{ ...loan, is_credit_line: true, extraction_confidence: "low" }] } } });
  assert.match(html, /Revolving/);
  assert.match(html, /Maximum indebtedness/);
  assert.doesNotMatch(html, /4\.75%/);
});
test("released mortgages stay in the historical timeline with their release reference", () => {
  const html = render({ debtSnapRec: { snap: { ...snap, satisfied: [
    { ...loan, doc_number: "22222222", satisfied_by: "33333333" },
  ] } } });
  assert.match(html, /1 unreleased · 1 historical/);
  assert.match(html, /Released/);
  assert.match(html, /33333333/);
  assert.match(html, /ownership-debt-22222222/);
});
test("a failed update keeps saved terms visible but identifies them as older analysis", () => {
  const html = render({ debtSnapRec: { snap, updatedAt: "2026-11-06T00:00:00Z" },
    lienData: { searchVerified: true, documents: [], liens: [], scrapedAt: "2026-11-07T00:00:00Z" },
    debtSnapshotError: "timeout" });
  assert.match(html, /update did not finish/);
  assert.match(html, /previously saved analysis/);
  assert.match(html, /Retry debt analysis/);
  assert.match(html, /4\.75%/);
  assert.match(html, /Debt review pending/);
});
