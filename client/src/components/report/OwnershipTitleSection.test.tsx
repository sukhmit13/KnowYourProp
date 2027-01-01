import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SectionNumberContext } from "./AccordionSection";
import { filingKinds, OwnershipTitleSection, deriveSaleHistory } from "./OwnershipTitleSection";
import { DEBT_RECONCILIATION_VERSION } from "../../../../shared/debtSnapshotVersion";

const subject = "17071170240000";
const companion = "17071170250000";
const mortgage = (doc: string, pins: string[], blanket: boolean) => ({
  doc_number: doc,
  lender: "Example Bank",
  recording_date: "2025-08-28",
  effective_amount: 198000,
  documented_pins: pins,
  blanket,
  blanket_pins: blanket ? [companion] : [],
  position: 1,
});
const snap = (schema_version: number) => ({
  schema_version,
  reconciliation_version: DEBT_RECONCILIATION_VERSION,
  active: [mortgage("SOLO", [subject], false), mortgage("BOTH", [subject, companion], true)],
  satisfied: [],
  cleared_by_sale: [],
  scopeChanges: [],
  combined_recorded_debt: 396000,
});
const render = (schema_version: number, { historical = false, noTimeline = false, withSale = false } = {}) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <SectionNumberContext.Provider value={7}>
      <OwnershipTitleSection
        pinLookupData={{ pin: subject, saleHistory: withSale ? [
          { docNo: "TRANSFER-2026", saleDate: "2026-01-20", salePrice: 580000,
            sellerName: "Prior Owner", buyerName: "New Owner", deedType: "Warranty deed" },
        ] : [] }}
        lienData={{
          pin: subject,
          ownerName: "Example Owner",
          searchVerified: true,
          liens: historical ? [{ documentNumber: "OLD-LIEN", documentType: "Released lien", isReleased: true, recordingDate: "2021-01-01" }] : [],
          documents: [],
          ownerLiens: [{ documentNumber: "OWNER-LIEN-123", documentType: "Judgment lien", viewLink: "https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=17071170240000" }],
        }}
        debtSnapRec={{ snap: noTimeline ? { ...snap(schema_version), active: [] } : snap(schema_version) }}
        isDebtSnapshotFetched
        relatedParcels={[{ pin: companion, formattedAddress: "520 N CLAREMONT AVE" }]}
      />
    </SectionNumberContext.Provider>
  </QueryClientProvider>,
);

const html = render(4);
assert.ok(html.indexOf("Most recent declared sale") < html.indexOf("Ownership details"), "summary precedes ownership details");
assert.ok(html.indexOf("Ownership details") < html.indexOf("Example Owner"), "owner is inside ownership details");
assert.ok(html.indexOf("Example Owner") < html.indexOf("Parcel coverage"), "co-parcel belongs under ownership details");
assert.ok(!html.includes("Co-parcel title context"), "old explanatory banner is removed");
assert.match(html, /Co-parcel detected/);
assert.match(html, /ownership-loan-scope-SOLO[^]*?17-07-117-024[^]*?only this PIN identified for this loan/);
assert.match(html, /ownership-loan-scope-BOTH[^]*?17-07-117-024 · 17-07-117-025[^]*?multiple parcels/);
assert.ok(!html.includes("kyp-coverage-rows"), "mortgage PIN wall is removed from ownership details");
assert.match(html, /Portfolio \/ multi-parcel mortgage/);
assert.match(html, /<details class="kyp-recorder-details"><summary>Portfolio \/ multi-parcel mortgage/);
const derived = deriveSaleHistory({
  pinLookupData: { saleHistory: [
    { docNo: "LATER", saleDate: "2020-02-02", salePrice: 700000 },
    { docNo: "EARLIER", saleDate: "2010-02-02", salePrice: 300000 },
  ] },
  relatedParcels: [{ saleHistory: [{ docNo: "LATER" }], matchReason: "Same deed" }],
});
assert.equal(derived.decoratedVM[0].sharedDeed, true);
assert.equal(derived.decoratedVM[1].sharedDeed, false);
const unrelatedRecorderSale = deriveSaleHistory({
  lienData: { deeds: [{ amount: 800000, recordedDate: "2025-02-02", documentNumber: "DIFFERENT" }] },
  relatedParcels: [{ saleHistory: [{ docNo: "LATER" }], matchReason: "Same deed" }],
});
assert.equal(unrelatedRecorderSale.decoratedVM[0].sharedDeed, false, "another shared deed never qualifies a later Recorder sale");
assert.ok(html.indexOf("Other Recorder instruments") < html.indexOf("Owner liens"), "owner liens follows the existing title subsections");
assert.match(html, /<span class="n">07\.6<\/span><span class="lbl">Owner liens<\/span>/, "owner liens receives the next subsection number");
assert.match(html, /button-owner-lien-search/);
assert.match(html, /button-owner-name-edit/);
assert.match(html, /Judgment lien/);
assert.match(html, /OWNER-LIEN-123/);
assert.match(html, /crs\.cookcountyclerkil\.gov\/Search\/ResultByPin\?id1=17071170240000/);
assert.ok(!render(3).includes("ownership-loan-scope-SOLO"), "obsolete snapshots do not render loan scope claims");
const numbers = (markup: string) => [...markup.matchAll(/<span class="n">07\.(\d+)<\/span>/g)].map((match) => Number(match[1]));
for (const markup of [html, render(4, { historical: true }), render(4, { noTimeline: true })]) {
  const actual = numbers(markup);
  assert.deepEqual(actual, actual.map((_, index) => index + 1), "visible ownership subsection numbers are consecutive and unique");
}
assert.match(render(4, { historical: true }), /<span class="n">07\.5<\/span><span class="lbl">Older filings<\/span>/);
assert.match(render(4, { noTimeline: true }), /<span class="n">07\.5<\/span><span class="lbl">All recorded documents<\/span>/);
const merged = render(4, { withSale: true });
assert.match(merged, /Ownership &amp; financing history/);
assert.doesNotMatch(merged, /Chain of title|Sale recorded/);
assert.equal((merged.match(/data-testid="sale-recent"/g) || []).length, 1);
assert.match(merged, /Sale to New Owner/);
assert.match(merged, /Prior Owner/);
assert.match(merged, /TRANSFER-2026/);
assert.ok(merged.indexOf("Sale to New Owner") < merged.indexOf("Mortgage recorded"));
assert.ok(merged.indexOf("ownership-deed-history") > merged.indexOf('class="lbl">All recorded documents'), "every deed stays available at the end");
const waiting = (documents: any[]) => renderToStaticMarkup(
  <SectionNumberContext.Provider value={7}>
    <OwnershipTitleSection isTitleStatusPending pinLookupData={{ pin: subject }} lienData={{ pin: subject, ownerName: "Early Owner", searchVerified: true, documents }} />
  </SectionNumberContext.Provider>);
assert.match(waiting([]), /Looking up this property at the County Recorder/);
const partial = waiting([{ documentNumber: "1", detailStatus: "complete" }, { documentNumber: "2", detailStatus: "pending" }]);
assert.match(partial, /2 documents found, 1 checked so far/);
assert.doesNotMatch(partial, /kyp-subhead|Early Owner|Potential liens|No open/, "nothing partial is shown while documents are being read");
const unread = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><SectionNumberContext.Provider value={7}>
  <OwnershipTitleSection pinLookupData={{ pin: subject }} lienData={{ pin: subject, searchVerified: true, detailsUnavailable: true,
    documents: [{ documentNumber: "1", documentType: "RELEASE", category: "release", detailStatus: "unavailable" }] }} />
</SectionNumberContext.Provider></QueryClientProvider>);
assert.match(unread, /1 recorded document page could not be opened. A release may be missing/);
console.log("Ownership layout, owner liens, and per-loan PIN evidence checks passed");
const olderFilings = [{ documentType: "LIS PENDENS" }, { documentType: "LIS PENDENS" }, { documentType: "FEDERAL TAX LIEN" }, { documentType: "MECHANICS LIEN" }, { documentType: "MECHANICS LIEN" }];
assert.equal(filingKinds(olderFilings), "2 lis pendens, 1 federal tax lien, 2 mechanic’s liens", "a closed list says what it holds");

// The deed copy shows only beside a sale whose deed is on the property's own recorded list, and only when the report is open to the reader.
const withDeed = (runId: number | null, documentType: string) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <OwnershipTitleSection deedCopyRunId={runId}
      pinLookupData={{ pin: subject, saleHistory: [{ docNo: "009900000001", saleDate: "2026-01-20", salePrice: 580000, sellerName: "Prior Owner", buyerName: "New Owner", deedType: "Warranty deed", notAdvertised: true }] }}
      lienData={{ pin: subject, ownerName: "Example Owner", searchVerified: true, liens: [], ownerLiens: [], documents: [{ documentNumber: "9900000001", documentType, category: "deed", recordingDate: "2026-01-28" }] }}
      debtSnapRec={{ snap: snap(4) }} isDebtSnapshotFetched />
  </QueryClientProvider>);
assert.match(withDeed(7, "WARRANTY DEED"), /Download the deed \(PDF\)/);
assert.match(withDeed(7, "WARRANTY DEED"), /does not mark this sale as advertised/);
assert.doesNotMatch(withDeed(null, "WARRANTY DEED"), /Download the deed/);
assert.doesNotMatch(withDeed(7, "MORTGAGE"), /Download the deed/);
