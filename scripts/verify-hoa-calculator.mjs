import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";

// Test-only interception renders the real component without changing app auth.
const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const [shell, hooks, main] = await Promise.all(
  ["/", "/src/hooks/use-runs.ts", "/src/main.tsx"].map(path => fetch(origin + path).then(response => response.text())),
);
const dependency = (source, name) => source.match(new RegExp(`["'](/[^"']*node_modules/\\.vite/deps/${name}\\.js[^"']*)["']`))?.[1];
const react = dependency(hooks, "react");
const query = dependency(hooks, "@tanstack_react-query");
const dom = dependency(main, "react-dom_client");
assert.ok(react && query && dom, "Vite dependencies were found");
const html = shell.replace(/<script[^>]+src="\/src\/main\.tsx[^"]*"[^>]*><\/script>/, "")
  .replace("</body>", '<script type="module" src="/hoa-fixture-entry.js"></script></body>');
const entry = `
import React from ${JSON.stringify(react)};
import ReactDOM from ${JSON.stringify(dom)};
import {QueryClient,QueryClientProvider} from ${JSON.stringify(query)};
import "/src/kyp-base.css";
import {ValuationCalculator} from "/src/components/report/ValuationCalculator.tsx";
const e=React.createElement;
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
function Fixture(){
 const [dues,setDues]=React.useState(null);
 const [runId,setRunId]=React.useState(1);
 window.setListingHoa=setDues;
 window.switchHoaRun=()=>{setRunId(id=>id+1);setDues(900)};
 return e("main",{className:"kyp-section",style:{maxWidth:850,margin:"24px auto",padding:24,background:"#fff"}},
   e(ValuationCalculator,{runId,isCondo:true,listingMonthlyHoa:dues,
     initialPurchasePrice:"400000",annualCountyTaxes:6000,annualInsuranceEstimate:1200,
     mortgageRate:6,onSnapshot:s=>{window.hoaSnapshot=s}}));
}
ReactDOM.createRoot(document.getElementById("root")).render(e(QueryClientProvider,{client},e(Fixture)));
`;
const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/hoa-fixture-entry.js", route => route.fulfill({ contentType: "text/javascript", body: entry }));
  await page.route("**/hoa-fixture", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto(`${origin}/hoa-fixture`);
  const field = page.getByRole("textbox", { name: "Monthly HOA / condo assessment", exact: true });
  await field.waitFor();
  assert.equal(await field.inputValue(), "");
  await page.waitForFunction(() => window.hoaSnapshot?.inputSnapshot.monthlyHoa === null);
  assert.equal(await page.locator(".kyp-readout .rv").textContent(), "—");
  await page.evaluate(() => window.setListingHoa(425.5));
  await page.waitForFunction(() => window.hoaSnapshot?.inputSnapshot.monthlyHoa === 425.5);
  assert.equal(await field.inputValue(), "425.5");
  let snapshot = await page.evaluate(() => window.hoaSnapshot);
  assert.equal(snapshot.metrics.monthlyHousingCost, snapshot.metrics.monthlyPITI + 425.5);
  assert.equal(snapshot.inputSnapshot.hoaSource, "Listing claim");
  await field.fill("600");
  await page.waitForFunction(() => window.hoaSnapshot?.inputSnapshot.monthlyHoa === 600);
  await page.evaluate(() => window.setListingHoa(700));
  assert.equal(await field.inputValue(), "600", "manual values survive listing refreshes");
  await field.fill("");
  await page.evaluate(() => window.setListingHoa(800));
  assert.equal(await field.inputValue(), "", "manual clears survive listing refreshes");
  assert.equal(await page.locator(".kyp-readout .rv").textContent(), "—");
  await field.fill("0");
  await page.waitForFunction(() => window.hoaSnapshot?.inputSnapshot.monthlyHoa === 0);
  snapshot = await page.evaluate(() => window.hoaSnapshot);
  assert.equal(snapshot.metrics.monthlyHousingCost, snapshot.metrics.monthlyPITI);
  await page.evaluate(() => window.switchHoaRun());
  await page.waitForFunction(() => window.hoaSnapshot?.inputSnapshot.monthlyHoa === 900);
  assert.equal(await field.inputValue(), "900", "edited dues must not leak to another property");
  assert.equal(await field.evaluate(element => getComputedStyle(element).fontSize), await page.locator("input.kyp-input").first().evaluate(element => getComputedStyle(element).fontSize));
  await fs.mkdir("generated-artifacts/hoa-verification", { recursive: true });
  await page.screenshot({ path: "generated-artifacts/hoa-verification/desktop.jpg", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await field.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no mobile horizontal overflow");
  await page.screenshot({ path: "generated-artifacts/hoa-verification/mobile.jpg", fullPage: true });
  assert.deepEqual(errors, [], "no browser runtime errors");
  console.log("HOA browser checks passed: late prefill, totals, manual edits/clears, explicit zero, run isolation, shared styling, desktop/mobile.");
} finally {
  await browser.close();
}
