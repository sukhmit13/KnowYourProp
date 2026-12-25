import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnershipTitleSection } from "./OwnershipTitleSection";
import { DEBT_RECONCILIATION_VERSION } from "../../../../shared/debtSnapshotVersion";

(globalThis as any).React = React;
const loan = { doc_number: "11111111", lender: "Example Bank", effective_amount: 400000,
  original_interest_rate: 3.25, original_maturity_date: "2025-05-01",
  effective_interest_rate: 4.75, effective_maturity_date: "2027-05-01", maturity_source: "recorded",
  extraction_confidence: "high", is_credit_line: false, recording_date: "2017-04-17" };
const snap = { schema_version: 4, reconciliation_version: DEBT_RECONCILIATION_VERSION, active: [loan], satisfied: [],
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
  assert.match(html, /Debt on title/);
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
});

const judgment = {
  doc_number: "44444444", doc_type: "judgment_lien", recording_date: "2025-09-01",
  amount: 25000, extraction_confidence: "high",
  judgment_details: { basis: "breach of contract", creditor: "Example Creditor",
    debtor: "Example Debtor", court: "Circuit Court", case_number: "2025-L-123" },
  filing_details: { document_title: "Memorandum of Judgment", basis: "breach of contract", creditor: "Example Creditor",
    debtor: "Example Debtor", court: "Circuit Court", case_number: "2025-L-123" },
};
const judgmentIndex = {
  documentNumber: "44444444", documentType: "Memorandum of Judgment",
  category: "judgment", recordedDate: "2025-09-01", grantor: "DO NOT ASSUME CLAIMANT",
};
test("ordinary judgments stay in the detailed filings with their supported facts", () => {
  const html = render({ debtSnapRec: { snap: { ...snap, liens: [judgment] } },
    lienData: { searchVerified: true, documents: [judgmentIndex], liens: [judgmentIndex] } });
  assert.match(html, /Judgment lien/);
  assert.match(html, /breach of contract/);
  assert.match(html, /What this filing concerns/);
  assert.match(html, /Example Creditor/);
  assert.match(html, /Example Debtor/);
  assert.match(html, /Circuit Court · 2025-L-123/);
  assert.match(html, /href="https:\/\/www\.cookcountyclerkofcourt\.org\/online-case-information"[^>]*>Look up this case/);
  assert.match(html, /25,000/);
  assert.match(html, /not a confirmed unpaid balance/);
  assert.doesNotMatch(html, /Claimant<\/span><span class="v">DO NOT ASSUME CLAIMANT/);
});
test("unknown judgments say the cause is unspecified instead of guessing from the index", () => {
  const html = render({ debtSnapRec: { snap },
    lienData: { searchVerified: true, documents: [judgmentIndex], liens: [judgmentIndex] } });
  assert.match(html, /Judgment lien/);
  assert.match(html, /Not stated in the available record:[^<]*what this filing concerns/);
  assert.match(html, /Not stated in the available record:[^<]*judgment creditor/);
  assert.doesNotMatch(html, /breach of contract/);
});
test("historical judgments retain details and release evidence", () => {
  const html = render({ debtSnapRec: { snap: { ...snap, liens: [judgment] } },
    lienData: { searchVerified: true, documents: [
      judgmentIndex, { documentNumber: "55555555", category: "release", releasesDocNumbers: ["44444444"] },
    ], liens: [{ ...judgmentIndex, isReleased: true }] } });
  assert.match(html, /Historical filings/);
  assert.match(html, /breach of contract/);
  assert.match(html, /Release document #55555555/);
});
test("document-identified judgment is retained when the coarse index omitted it from liens", () => {
  const html = render({ debtSnapRec: { snap: { ...snap, liens: [judgment] } },
    lienData: { searchVerified: true, documents: [judgmentIndex], liens: [] } });
  assert.match(html, /What this filing concerns/);
  assert.match(html, /breach of contract/);
});

test("historical generic liens show contractor identity and cause without losing their release", () => {
  const claim = { ...judgment, doc_type: "mechanics_lien",
    filing_details: { document_title: "Mechanics Lien", basis: "labor and materials",
      creditor: "Example Construction", debtor: "Example Owner", court: null, case_number: null } };
  const html = render({ debtSnapRec: { snap: { ...snap, claim_documents: [claim], liens: [claim] } },
    lienData: { searchVerified: true, documents: [
      { ...judgmentIndex, documentType: "LIEN", category: "lien" },
      { documentNumber: "55555555", category: "release", releasesDocNumbers: ["44444444"] },
    ], liens: [] } });
  assert.match(html, /Contractor \/ mechanic’s lien/);
  assert.match(html, /labor and materials/);
  assert.match(html, /Example Construction/);
  assert.match(html, /Release document #55555555/);
  assert.match(html, /Historical filings/);
});
test("foreclosure and litigation filings appear as proceedings and click through to full records", () => {
  const foreclosure = { ...judgment, doc_type: "foreclosure",
    filing_details: { ...judgment.filing_details, document_title: "Complaint to Foreclose Mortgage", basis: "default under the mortgage" } };
  const html = render({ debtSnapRec: { snap: { ...snap, claim_documents: [foreclosure], distress: [foreclosure] } },
    lienData: { searchVerified: true, documents: [{ ...judgmentIndex, documentType: "FORECLOSURE", category: "foreclosure" }], liens: [] } });
  assert.match(html, /Foreclosure proceeding/);
  assert.match(html, /default under the mortgage/);
  assert.match(html, /ownership-claim-44444444/);
});
