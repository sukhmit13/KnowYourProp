import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";

// Browser-local fixtures only. No public QA route, auth bypass, or created reports.
const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const [shell, hooks, main] = await Promise.all([
  fetch(origin).then(r => r.text()),
  fetch(`${origin}/src/hooks/use-runs.ts`).then(r => r.text()),
  fetch(`${origin}/src/main.tsx`).then(r => r.text()),
]);
const dep = (text, name) => text.match(new RegExp(`["'](/[^"']*node_modules/\\.vite/deps/${name}\\.js[^"']*)["']`))?.[1];
const react = dep(hooks, "react"), query = dep(hooks, "@tanstack_react-query"), dom = dep(main, "react-dom_client");
assert.ok(react && query && dom);
const html = shell.replace(/<script[^>]+src="\/src\/main\.tsx[^"]*"[^>]*><\/script>/, "")
  .replace("</body>", '<script type="module" src="/condo-picker-entry.js"></script></body>');
const entry = `
import React from ${JSON.stringify(react)};
import ReactDOM from ${JSON.stringify(dom)};
import {QueryClient,QueryClientProvider} from ${JSON.stringify(query)};
import {useCondoUnitSearch} from "/src/hooks/useCondoUnitSearch.ts";
import {CondoUnitPicker} from "/src/components/CondoUnitPicker.tsx";
import {useReportCountyRecords} from "/src/hooks/use-runs.ts";
import {formatAddress} from "/src/lib/formatAddress.ts";
import "/src/index.css";
const e=React.createElement;
function Fixture(){
 const search=useCondoUnitSearch();
 const [address,setAddress]=React.useState(null);
 const records=useReportCountyRecords(address);
 const choose=async(input)=>{const selected=await search.verifyAddress(input);if(selected)setAddress(selected);};
 return e("main",{style:{padding:24}},
  e("button",{onClick:()=>choose("2024 W Iowa St Unit 2W, Chicago, IL 60622")},"Search unmatched unit"),
  e("button",{onClick:()=>choose("2024 W Iowa St Unit 2B, Chicago, IL 60622")},"Search exact unit"),
  e("h1",{"data-testid":"report-address"},formatAddress(address||"")),
  e("div",{"data-testid":"report-pin"},records.pin||""),
  e("div",{"data-testid":"tax-pin"},records.propertyTax.data?.pin||""),
  e(CondoUnitPicker,search.pickerProps));
}
ReactDOM.createRoot(document.getElementById("root")).render(
 e(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false}}})},e(Fixture)));
`;
const options = [
  {unit:"2B",pin:"17063230431004",address:"2024 W IOWA ST 2B"},
  {unit:"3A",pin:"17063230431005",address:"2024 W IOWA ST 3A"},
  {unit:"3B",pin:"17063230431006",address:"2024 W IOWA ST 3B"},
];
const browser = await chromium.launch({headless:true,...chromiumLaunchOverrides(chromium)});
try {
  if (!process.env.CONDO_ENTRY_POINT) {
  for (const width of [1280,390]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    const errors=[],taxPins=[];
    page.on("pageerror",e=>errors.push(e.message));
    let fail=false;
    await page.route("**/condo-picker-entry.js",r=>r.fulfill({contentType:"application/javascript",body:entry}));
    await page.route("**/condo-picker-check",r=>r.fulfill({contentType:"text/html",body:html}));
    await page.route("**/api/condo-units",r=>{
      const exact=r.request().postDataJSON().address.includes("Unit 2B");
      return r.fulfill({status:fail?503:200,contentType:"application/json",
        body:JSON.stringify({applies:true,unitCandidates:options,...exact?{pin:options[0].pin,matchedUnit:"2B"}:{}})});
    });
    await page.route("**/api/pins/resolve",r=>{
      assert.match(r.request().postDataJSON().address,/Unit 2B/);
      return r.fulfill({contentType:"application/json",body:JSON.stringify({pin:options[0].pin,source:"assessor_api",confidence:"high",matchedUnit:"2B"})});
    });
    await page.route("**/api/property-tax",r=>{
      taxPins.push(r.request().postDataJSON().pin);
      return r.fulfill({contentType:"application/json",body:JSON.stringify({pin:options[0].pin,totalAnnualTaxAmount:100})});
    });
    await page.goto(`${origin}/condo-picker-check`);
    await page.getByRole("button",{name:"Search unmatched unit",exact:true}).click();
    await page.getByTestId("condo-unit-picker").waitFor();
    assert.equal(await page.getByTestId("select-condo-unit").inputValue(),"");
    assert.ok(await page.getByTestId("confirm-condo-unit").isDisabled());
    assert.equal(taxPins.length,0,"no taxes before a selection");
    assert.match(await page.getByTestId("condo-unit-picker").innerText(),/2W/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`/tmp/condo-picker-${width}.png`});
    await page.getByTestId("cancel-condo-unit").click();
    assert.equal(await page.getByTestId("report-address").innerText(),"");
    fail=true;
    await page.getByRole("button",{name:"Search unmatched unit",exact:true}).click();
    await page.getByTestId("retry-condo-units").waitFor();
    assert.doesNotMatch(await page.getByTestId("condo-unit-picker").innerText(),/was not found in county records/);
    assert.doesNotMatch(await page.getByTestId("condo-unit-picker").innerText(),/found multiple county records/);
    fail=false;
    await page.getByTestId("retry-condo-units").click();
    await page.getByTestId("select-condo-unit").selectOption(options[0].pin);
    await page.getByTestId("confirm-condo-unit").click();
    await page.waitForFunction(()=>document.querySelector('[data-testid="tax-pin"]').textContent==="17063230431004");
    assert.match(await page.getByTestId("report-address").innerText(),/UNIT 2B/);
    assert.doesNotMatch(await page.getByTestId("report-address").innerText(),/2W/);
    assert.deepEqual(taxPins,[options[0].pin]);
    assert.deepEqual(errors,[]);
    await page.close();

    // A separate instance verifies exact-unit preselection instead of first-option guessing.
    const exactPage=await browser.newPage({viewport:{width,height:900}});
    await exactPage.route("**/condo-picker-entry.js",r=>r.fulfill({contentType:"application/javascript",body:entry}));
    await exactPage.route("**/condo-picker-check",r=>r.fulfill({contentType:"text/html",body:html}));
    await exactPage.route("**/api/condo-units",r=>r.fulfill({contentType:"application/json",body:JSON.stringify({applies:true,unitCandidates:options,pin:options[0].pin,matchedUnit:"2B"})}));
    await exactPage.goto(`${origin}/condo-picker-check`);
    await exactPage.getByRole("button",{name:"Search exact unit",exact:true}).click();
    await exactPage.getByTestId("condo-unit-picker").waitFor();
    assert.equal(await exactPage.getByTestId("select-condo-unit").inputValue(),options[0].pin);
    assert.ok(await exactPage.getByTestId("confirm-condo-unit").isEnabled());
    await exactPage.keyboard.press("Escape");
    await exactPage.close();
  }

  // Real public homepage: selecting a building now opens units before entering the funnel.
  for (const condo of [true,false]) {
    const page=await browser.newPage();
    await page.route("**/api/geocoding/autocomplete?*",r=>r.fulfill({contentType:"application/json",body:JSON.stringify([{address:"2024 W Iowa St, Chicago, IL 60622"}])}));
    await page.route("**/api/geocoding/lookup",r=>r.fulfill({contentType:"application/json",body:JSON.stringify({formattedAddress:"2024 W Iowa St, Chicago, IL 60622",city:"chicago",lat:41.89,lon:-87.67})}));
    await page.route("**/api/condo-units",r=>r.fulfill({contentType:"application/json",body:JSON.stringify(condo?{applies:true,unitCandidates:options}:{applies:false})}));
    await page.goto(origin);
    await page.getByTestId("input-address").fill("2024 W Iowa St Unit 2W, Chicago, IL 60622");
    await page.getByText("2024 W Iowa St, Chicago, IL 60622",{exact:true}).first().click();
    if(condo){
      await page.getByTestId("condo-unit-picker").waitFor();
      await page.getByTestId("select-condo-unit").selectOption(options[0].pin);
      await page.getByTestId("confirm-condo-unit").click();
    }
    await page.waitForURL("**/preview?address=**");
    assert.match(new URL(page.url()).searchParams.get("address"),condo?/Unit 2B/:/Unit 2W/);
    if(!condo)assert.equal(await page.getByTestId("condo-unit-picker").count(),0);
    await page.close();
  }
  // The reported Winchester case uses the live county identity endpoint, not
  // canned unit choices. Only geocoding is intercepted to reproduce its address shape.
  const winchester=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const unitRequests=[];
  winchester.on("request",request=>{
    if(new URL(request.url()).pathname==="/api/condo-units")unitRequests.push(request.postDataJSON().address);
  });
  await winchester.route("**/api/geocoding/autocomplete?*",r=>r.fulfill({contentType:"application/json",body:JSON.stringify([{address:"856 N Winchester Ave Chicago, IL 60622"}])}));
  await winchester.route("**/api/geocoding/lookup",r=>r.fulfill({contentType:"application/json",body:JSON.stringify({formattedAddress:"856 N Winchester Ave Chicago, IL 60622",city:"chicago",lat:41.897,lon:-87.675})}));
  await winchester.goto(origin);
  await winchester.getByTestId("input-address").fill("856 N Winchester Ave Chicago Unit 2, IL 60622");
  await winchester.getByText("856 N Winchester Ave Chicago, IL 60622",{exact:true}).first().tap();
  await winchester.getByTestId("condo-unit-picker").waitFor({timeout:45000});
  assert.equal(await winchester.getByTestId("select-condo-unit").inputValue(),"17064330451002");
  assert.ok(await winchester.getByTestId("select-condo-unit").isEnabled());
  assert.ok(await winchester.getByTestId("confirm-condo-unit").isEnabled());
  assert.match(await winchester.getByTestId("condo-unit-picker").innerText(),/856 N Winchester Ave Unit 2, Chicago, IL 60622/);
  assert.doesNotMatch(await winchester.getByTestId("condo-unit-picker").innerText(),/was not found/);
  assert.equal(await winchester.getByTestId("select-condo-unit").locator("option").count(),4);
  assert.deepEqual(unitRequests,["856 N Winchester Ave Unit 2, Chicago, IL 60622"]);
  await winchester.screenshot({path:"/tmp/condo-picker-winchester-mobile.png"});
  await winchester.getByTestId("select-condo-unit").selectOption("17064330451003");
  await winchester.getByTestId("select-condo-unit").selectOption("17064330451002");
  await winchester.getByTestId("confirm-condo-unit").tap();
  await winchester.waitForURL("**/preview?address=**");
  assert.equal(new URL(winchester.url()).searchParams.get("address"),"856 N Winchester Ave Unit 2, Chicago, IL 60622");
  await winchester.close();
  }
  for (const entryPoint of ["home","closer","sidebar"]) {
    if (process.env.CONDO_ENTRY_POINT && process.env.CONDO_ENTRY_POINT!==entryPoint) continue;
    for (const unit of ["2","02","2W","A","PH","PH-2"]) {
      console.log(`Checking ${entryPoint} unit ${unit}`);
      const page=await browser.newPage({viewport:{width:1280,height:900}});
      const baseAddress="851 N Test Cir, Chicago, IL 60622";
      const selectedAddress=`851 N Test Cir Unit ${unit}, Chicago, IL 60622`;
      const pin="17064330459001";
      await page.route("**/api/auth/me",r=>r.fulfill({status:401,contentType:"application/json",body:"{}"}));
      await page.route("**/api/runs",r=>r.fulfill({contentType:"application/json",body:"[]"}));
      await page.route("**/api/compare-history",r=>r.fulfill({contentType:"application/json",body:"[]"}));
      await page.route("**/api/geocoding/autocomplete?*",r=>r.fulfill({contentType:"application/json",body:JSON.stringify([{address:baseAddress}])}));
      await page.route("**/api/geocoding/lookup",r=>r.fulfill({contentType:"application/json",body:JSON.stringify({formattedAddress:baseAddress,city:"chicago",lat:41.897,lon:-87.675})}));
      await page.route("**/api/condo-units",r=>{
        assert.equal(r.request().postDataJSON().address,selectedAddress);
        return r.fulfill({contentType:"application/json",body:JSON.stringify({applies:true,pin,matchedUnit:unit,unitCandidates:[{unit,pin,address:`851 N TEST CIR ${unit}`}]})});
      });
      await page.goto(entryPoint==="sidebar"?`${origin}/preview?address=${encodeURIComponent(baseAddress)}`:origin);
      let input;
      if(entryPoint==="home") input=page.getByTestId("input-address");
      else if(entryPoint==="closer") input=page.getByTestId("input-closer-address-home-bottom");
      else {
        await page.getByTestId("button-new-analysis").click();
        input=page.getByTestId("input-address-search");
      }
      // Mix explicit, bare, lettered and after-city formats through the actual UI.
      const marker=entryPoint==="home"?`Apt #${unit}`:entryPoint==="closer"?unit:`Unit ${unit}`;
      await input.fill(`851 N Test Cir ${marker} Chicago, IL 60622`);
      await input.press("Enter");
      await page.getByTestId("condo-unit-picker").waitFor().catch(async error=>{
        await page.screenshot({path:`/tmp/condo-${entryPoint}-failure.png`});
        throw new Error(`${entryPoint} unit ${unit}: ${error.message}; current URL ${page.url()}`);
      });
      assert.equal(await page.getByTestId("select-condo-unit").inputValue(),pin,`${entryPoint} ${unit}`);
      await page.getByTestId("confirm-condo-unit").click();
      await page.waitForURL(url=>url.pathname==="/preview"&&url.searchParams.get("address")===selectedAddress);
      await page.close();
    }
  }
  const ambiguous=await browser.newPage();
  await ambiguous.route("**/condo-picker-entry.js",r=>r.fulfill({contentType:"application/javascript",body:entry}));
  await ambiguous.route("**/condo-picker-check",r=>r.fulfill({contentType:"text/html",body:html}));
  await ambiguous.route("**/api/condo-units",r=>r.fulfill({contentType:"application/json",body:JSON.stringify({
    applies:true,unitCandidates:[options[0],{...options[0],pin:"17063230431999"},options[1]],
  })}));
  await ambiguous.goto(`${origin}/condo-picker-check`);
  await ambiguous.getByRole("button",{name:"Search exact unit",exact:true}).click();
  await ambiguous.getByTestId("condo-unit-picker").waitFor();
  assert.ok(await ambiguous.locator(`option[value="${options[0].pin}"]`).isDisabled());
  assert.ok(await ambiguous.getByTestId("confirm-condo-unit").isDisabled());
  assert.ok(await ambiguous.locator(`option[value="${options[1].pin}"]`).isEnabled());
  await ambiguous.close();
  if (!process.env.CONDO_ENTRY_POINT) {
    console.log("Condo unit selection: desktop/mobile, exact preselection, mismatch, cancel, retry, report heading and tax PIN, homepage continuation, and non-condo bypass passed.");
    console.log("Live county Winchester regression: Unit 2 preselected, all three units selectable, normalized address retained after mobile touch confirmation.");
  }
  console.log(`${process.env.CONDO_ENTRY_POINT || "All three"} search entry points retain numeric, leading-zero, lettered and hyphenated units; ambiguous county labels cannot be selected.`);
} finally { await browser.close(); }
