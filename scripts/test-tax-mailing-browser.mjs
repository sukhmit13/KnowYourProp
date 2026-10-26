import assert from "node:assert/strict";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";
import { chromium } from "playwright";

// Browser-local fixture only: exercise the actual component/styles without
// adding a public QA route or bypassing authentication in the application.
const base = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const [shell, accordion, main] = await Promise.all([
  fetch(base).then(r => r.text()),
  fetch(`${base}/src/components/report/AccordionSection.tsx`).then(r => r.text()),
  fetch(`${base}/src/main.tsx`).then(r => r.text()),
]);
const react = accordion.match(/["'](\/[^"']*node_modules\/\.vite\/deps\/react\.js[^"']*)["']/)?.[1];
const dom = main.match(/["'](\/[^"']*node_modules\/\.vite\/deps\/react-dom_client\.js[^"']*)["']/)?.[1];
assert.ok(react && dom, "Vite React dependencies must be available");
const html = shell.replace(/<script[^>]+src="\/src\/main\.tsx[^"]*"[^>]*><\/script>/, "")
  .replace("</body>", '<script type="module" src="/tax-mailing-qa-entry.js"></script></body>');
const entry = `
import React from ${JSON.stringify(react)};
import ReactDOM from ${JSON.stringify(dom)};
import TaxMailingDetails from "/src/components/TaxMailingDetails.tsx";
import "/src/index.css";
import "/src/kyp-base.css";
const mailing = {
  recipientName:"EXAMPLE HOLDINGS CO AGENT",
  addressLines:["1000 EXAMPLE BLVD 2100","ARLINGTON, VA 22209-3921"],
  propertyAddressLines:["1200 W EXAMPLE ST","CHICAGO, IL 60607"],
  source:"cook_county_treasurer",checkedAt:"2026-10-26T12:00:00Z"
};
function Fixture(){
  const [value,setValue]=React.useState(mailing);
  window.setMailingFixture=setValue;
  return React.createElement("main",{className:"kyp-report",style:{padding:20,maxWidth:1100,margin:"0 auto"}},
    React.createElement("section",{className:"kyp-tax"},
      React.createElement(TaxMailingDetails,{mailing:value,isRefreshing:true})));
}
ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(Fixture));
`;
const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/tax-mailing-qa-entry.js", route => route.fulfill({ contentType: "application/javascript", body: entry }));
  await page.route("**/tax-mailing-qa", route => route.fulfill({ contentType: "text/html", body: html }));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto(`${base}/tax-mailing-qa`);
    await page.getByTestId("tax-mailing-details").waitFor();
    assert.ok(await page.getByText("EXAMPLE HOLDINGS CO AGENT", { exact: true }).isVisible());
    assert.ok(await page.getByText("ARLINGTON, VA 22209-3921", { exact: true }).isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow at ${width}`);
    assert.equal(
      await page.locator(".kyp-tax-mailing-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length),
      width < 761 ? 1 : 2,
      `record grid columns at ${width}`,
    );
    await page.screenshot({ path: `/tmp/tax-mailing-${width}.png`, fullPage: true });
    await page.emulateMedia({ media: "print" });
    assert.ok(await page.getByText("EXAMPLE HOLDINGS CO AGENT", { exact: true }).isVisible());
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => window.setMailingFixture(null));
    await page.getByText(/County-listed recipient and tax mailing address are unavailable/).waitFor();
    assert.equal(await page.getByText("EXAMPLE HOLDINGS CO AGENT", { exact: true }).count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log("Tax mailing: desktop/mobile, no overflow, print visibility, refresh and unavailable states passed.");
} finally {
  await browser.close();
}
