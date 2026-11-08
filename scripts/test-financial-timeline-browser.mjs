import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";

// Browser-local component fixture; no public QA endpoint or authentication bypass.
const base = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const [shell, accordion, main, hooks] = await Promise.all([
  fetch(base).then(response => response.text()),
  fetch(`${base}/src/components/report/AccordionSection.tsx`).then(response => response.text()),
  fetch(`${base}/src/main.tsx`).then(response => response.text()),
  fetch(`${base}/src/hooks/use-runs.ts`).then(response => response.text()),
]);
const react = accordion.match(/["'](\/[^"']*node_modules\/\.vite\/deps\/react\.js[^"']*)["']/)?.[1];
const dom = main.match(/["'](\/[^"']*node_modules\/\.vite\/deps\/react-dom_client\.js[^"']*)["']/)?.[1];
assert.ok(react && dom, "Vite dependencies must be available");
const query = hooks.match(/["'](\/[^"']*node_modules\/\.vite\/deps\/@tanstack_react-query\.js[^"']*)["']/)?.[1];
assert.ok(query, "Query provider must be available for the full section fixture");
const html = shell.replace(/<script[^>]+src="\/src\/main\.tsx[^"]*"[^>]*><\/script>/, "")
  .replace("</body>", '<script type="module" src="/financial-timeline-qa-entry.js"></script></body>');
const entry = `
import React from ${JSON.stringify(react)};
import ReactDOM from ${JSON.stringify(dom)};
import { FinancialHistoryTimeline } from "/src/components/report/FinancialHistoryTimeline.tsx";
import { buildOwnershipFinancialTimeline } from "/src/lib/ownershipFinancialTimeline.ts";
import { OwnershipTitleSection } from "/src/components/report/OwnershipTitleSection.tsx";
import { QueryClient, QueryClientProvider } from ${JSON.stringify(query)};
import { DEBT_RECONCILIATION_VERSION } from "/@fs/home/runner/workspace/shared/debtSnapshotVersion.ts";
import "/src/index.css";
import "/src/kyp-base.css";
import "/src/components/report/FinancialHistoryTimeline.css";
const loan = { doc_number:"11111111", recording_date:"2017-04-17", lender:"Example Bank",
  original_amount:240000, effective_amount:500000, original_interest_rate:3.25,
  original_maturity_date:"2027-04-17", effective_interest_rate:5.5, effective_maturity_date:"2032-04-17",
  extraction_confidence:"high", modified:true, is_credit_line:false,
  blanket:true, documented_pins:["17071170240000","17071170250000"], blanket_pins:["17071170250000"],
  modifications:[{doc_number:"22222222", recording_date:"2022-04-17", new_amount:500000,
    extraction_confidence:"high",
    new_interest_rate:5.5, new_maturity_date:"2032-04-17"}] };
const events=buildOwnershipFinancialTimeline({
  sales:[{key:"sale-example",ms:Date.parse("2017-04-01"),date:"Apr 1, 2017",price:300000,
    targetId:"ownership-sale-example",description:"Example Seller to Example Owner",fullRecord:"Declared sale"}],
  mortgages:[loan],released:[],releaseDocuments:[],
  claims:[{documentNumber:"33333333",documentType:"FORECLOSURE",recordedDate:"2023-04-01"}]
});
const targets=[...new Set(events.map(event=>event.targetId))];
const fullSection = React.createElement(QueryClientProvider,{client:new QueryClient()},
  React.createElement(OwnershipTitleSection,{
    pinLookupData:{pin:"17071170240000",saleHistory:[
      {docNo:"SALE-NEW",saleDate:"2020-04-02",salePrice:900000},
      {docNo:"SALE-OLD",saleDate:"2010-04-02",salePrice:300000}]},
    lienData:{pin:"17071170240000",ownerName:"Example Owner",searchVerified:true,documents:[]},
    debtSnapRec:{snap:{schema_version:4,reconciliation_version:DEBT_RECONCILIATION_VERSION,
      active:[loan,{...loan,doc_number:"SINGLE",blanket:false,documented_pins:["17071170240000"],blanket_pins:[],modifications:[]}],
      satisfied:[],cleared_by_sale:[],scopeChanges:[],combined_recorded_debt:1000000}},
    isDebtSnapshotFetched:true,
    relatedParcels:[{pin:"17071170250000",formattedAddress:"Companion address",
      saleHistory:[{docNo:"SALE-NEW"}]}]
  }));
ReactDOM.createRoot(document.getElementById("root")).render(
  React.createElement("main",{className:"kyp-report subsection-text",style:{padding:20,maxWidth:1000,margin:"0 auto"}},
    location.hash === "#ownership" ? fullSection :
    React.createElement("section",{className:"kyp-ownership"},
      React.createElement("h2",null,"Ownership & debt timeline"),
      React.createElement(FinancialHistoryTimeline,{events}),
      React.createElement("div",{style:{height:700}}),
      ...targets.map(target=>React.createElement("div",{id:target,key:target,style:{padding:20}},target)))));
`;
const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/financial-timeline-qa-entry.js", route => route.fulfill({ contentType: "application/javascript", body: entry }));
  await page.route("**/financial-timeline-qa", route => route.fulfill({ contentType: "text/html", body: html }));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/financial-timeline-qa`);
    await page.locator(".kyp-fht__event").first().waitFor();
    assert.equal(await page.locator(".kyp-fht__item").count(), 4);
    assert.equal(await page.locator(".kyp-fht__item--foreclosure").count(), 1);
    assert.equal(await page.locator(".kyp-fht__item--foreclosure .kyp-fht__amount").count(), 0);
    assert.ok(await page.getByText("$240,000", { exact: true }).isVisible());
    assert.ok(await page.getByText("$500,000", { exact: true }).isVisible());
    assert.ok(await page.getByText("3.25% recorded rate", { exact: true }).isVisible());
    assert.ok(await page.getByText("Portfolio / multi-parcel mortgage*", { exact: true }).isVisible());
    assert.ok(await page.getByText(/This address’s share of the total financing is not stated/).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow at ${width}`);
    assert.equal(await page.locator(".kyp-fht__event").first().evaluate(el => getComputedStyle(el).display), "flex");
    await page.screenshot({ path: `/tmp/financial-timeline-${width}.png` });
    await page.emulateMedia({ media: "print" });
    assert.ok(await page.getByText("$500,000", { exact: true }).isVisible());
    assert.ok(await page.getByText(/This address’s share of the total financing is not stated/).isVisible());
    assert.equal(await page.locator(".kyp-fht__record-cue").first().evaluate(el => getComputedStyle(el).display), "none");
    await page.emulateMedia({ media: "screen", reducedMotion: "reduce" });
    const mortgageButton = page.locator('[data-event-key="loan-11111111"] button');
    await mortgageButton.click();
    await page.locator("#ownership-debt-11111111.kyp-target-flash").waitFor();
    assert.ok(await page.locator("#ownership-debt-11111111").evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.top < innerHeight && rect.bottom > 0;
    }));
    await page.goto(`${base}/financial-timeline-qa#ownership`);
    await page.reload();
    await page.locator('[data-testid="ownership-loan-scope-11111111"]').waitFor();
    assert.equal(await page.locator(".kyp-coverage-rows").count(), 0);
    const scope = page.locator('[data-testid="ownership-loan-scope-11111111"]');
    assert.equal(await scope.locator("details").getAttribute("open"), null);
    await scope.locator("summary").click();
    assert.ok(await scope.getByText(/17-07-117-024 · 17-07-117-025/).isVisible());
    await scope.locator("summary").click();
    assert.equal(await scope.locator("details").getAttribute("open"), null);
    assert.ok(await page.locator('[data-testid="ownership-loan-scope-SINGLE"]').getByText("Single-parcel mortgage — one PIN identified", {exact:true}).isVisible());
    assert.match(await page.locator('[data-event-key="sale-SALE-NEW"]').innerText(), /Multi-parcel transfer/);
    assert.doesNotMatch(await page.locator('[data-event-key="sale-SALE-OLD"]').innerText(), /Multi-parcel transfer|Combined transaction/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `full section overflow at ${width}`);
    await page.locator(".kyp-fht").scrollIntoViewIfNeeded();
    await page.screenshot({path:`/tmp/portfolio-ownership-${width}.png`});
  }
  assert.deepEqual(errors, []);
  console.log("Financial timeline and full ownership section: desktop/mobile, portfolio warnings, transaction-specific sale scope, expandable mortgage PINs, original terms, secondary foreclosure, print, no overflow and full-record navigation passed.");
} finally {
  await browser.close();
}
