import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chromiumLaunchOverrides } from "../server/playwrightEnv.ts";

// Browser-only fixtures intercept modules/API responses. Application auth is unchanged.
const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
const [shell, hooks, main] = await Promise.all(
  ["/", "/src/hooks/use-runs.ts", "/src/main.tsx"].map(path => fetch(origin + path).then(r => r.text())),
);
const dep = (text, name) => text.match(new RegExp(`["'](/[^"']*node_modules/\\.vite/deps/${name}\\.js[^"']*)["']`))?.[1];
const react = dep(hooks, "react"), dom = dep(main, "react-dom_client");
assert.ok(react && dom);
const html = shell.replace(/<script[^>]+src="\/src\/main\.tsx[^"]*"[^>]*><\/script>/, "")
  .replace("</body>", '<script type="module" src="/calculator-chat-fixture-entry.js"></script></body>');
const entry = `
import React from ${JSON.stringify(react)};
import ReactDOM from ${JSON.stringify(dom)};
import "/src/kyp-base.css";
import {ReportChat} from "/src/components/ReportChat.tsx";
import {ValuationCalculator} from "/src/components/report/ValuationCalculator.tsx";
const e=React.createElement;
function Fixture(){
 const controller=React.useRef(null);
 const [runId,setRunId]=React.useState(1);
 const [loanType,setLoanType]=React.useState("conventional");
 const [isDaycare,setDaycare]=React.useState(false);
 window.switchChatRun=()=>setRunId(id=>id+1);
 window.setChatLoanType=setLoanType;
 window.setChatDaycare=setDaycare;
 window.getChatCalculatorState=()=>controller.current?.getState();
 window.applyChatDirect=proposal=>controller.current.apply(proposal);
 return e("main",{className:"kyp-section",style:{maxWidth:850,margin:"24px auto",padding:24}},
   e(ValuationCalculator,{key:runId+"-"+loanType+"-"+isDaycare,runId,isCondo:true,isDaycare,buildingSqFt:5000,
     initialLoanType:loanType, initialPurchasePrice:"400000", annualCountyTaxes:6000,annualInsuranceEstimate:1200,
     mortgageRate:6,listingMonthlyHoa:300,onSnapshot:s=>{window.calculatorSnapshot=s},
     onChatController:c=>{controller.current=c}}),
   e(ReportChat,{key:runId,runIds:[runId],address:"Test property",
     getCalculatorState:()=>controller.current?.getState(),
     onApplyCalculatorProposal:p=>controller.current.apply(p),
     getReportSections:()=>[]}));
}
ReactDOM.createRoot(document.getElementById("root")).render(e(Fixture));
`;
const browser = await chromium.launch({ headless: true, ...chromiumLaunchOverrides(chromium) });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/src/contexts/AuthContext.tsx*", route => route.fulfill({
    contentType: "text/javascript", body: 'export const useAuth=()=>({user:{id:1,plan:"subscriber"},token:null});',
  }));
  await page.route("**/api/runs/*/chat", route => route.fulfill({ json: { messages: [] } }));
  await page.route("**/api/report-chat", async route => {
    const body = route.request().postDataJSON();
    const state = body.calculatorState;
    assert.ok(state && state.runId === body.runIds[0]);
    const request = body.messages.at(-1).content;
    const fields = request.includes("rent") ? { purchasePrice: 450000, annualRent: 38400, monthlyHoa: 350 }
      : { monthlyHoa: request.includes("zero") ? 0 : 425 };
    await route.fulfill({ json: { reply: "Review these proposed assumptions. Nothing changes until you choose Apply changes.",
      calculatorProposal: { runId: state.runId, changes: Object.entries(fields).map(([field,value]) => ({field,value,before:state.values[field]})) } } });
  });
  await page.route("**/calculator-chat-fixture-entry.js", route => route.fulfill({ contentType: "text/javascript", body: entry }));
  await page.route("**/calculator-chat-fixture", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto(origin + "/calculator-chat-fixture");
  await page.waitForFunction(() => window.calculatorSnapshot?.metrics.purchasePrice === 400000 && window.getChatCalculatorState?.()?.runId === 1);
  const initial = await page.evaluate(() => window.calculatorSnapshot);
  await page.getByTestId("button-open-report-chat").click();
  const send = async text => {
    await page.locator(".rc-panel input").fill(text);
    await page.locator(".rc-panel input").press("Enter");
    await page.getByTestId("button-apply-calculator-changes").last().waitFor();
    await page.waitForFunction(() => !document.querySelector(".rc-panel .animate-spin"));
  };
  await send("Set rent to $3,200 per month, price $450,000 and HOA $350 monthly");
  assert.equal((await page.evaluate(() => window.calculatorSnapshot)).metrics.purchasePrice, 400000, "no write before approval");
  await page.getByTestId("button-keep-calculator-values").last().click();
  assert.equal((await page.evaluate(() => window.calculatorSnapshot)).inputSnapshot.monthlyHoa, 300, "decline is a no-op");
  await send("Set rent to $3,200 per month, price $450,000 and HOA $350 monthly");
  await page.getByTestId("button-apply-calculator-changes").last().click();
  await page.waitForFunction(() => window.calculatorSnapshot?.metrics.purchasePrice === 450000 && window.calculatorSnapshot?.inputSnapshot.monthlyHoa === 350);
  let snapshot = await page.evaluate(() => window.calculatorSnapshot);
  assert.equal(snapshot.inputSnapshot.rental.selectedAnnualRent, 38400);
  assert.equal(snapshot.inputSnapshot.rentSource, "own_rent");
  assert.equal(snapshot.inputSnapshot.taxString, initial.inputSnapshot.taxString);
  assert.equal(snapshot.inputSnapshot.insuranceString, initial.inputSnapshot.insuranceString);
  assert.equal(snapshot.inputSnapshot.loan.interestRate, initial.inputSnapshot.loan.interestRate);
  assert.ok(snapshot.calculationComplete);
  assert.notEqual(snapshot.metrics.annualCashFlow, initial.metrics.annualCashFlow);
  await page.getByText("Changes applied to your calculator.", {exact:true}).waitFor();
  assert.ok(await page.getByTestId("button-apply-calculator-changes").last().isDisabled());
  await send("HOA is $425 monthly");
  await page.getByRole("textbox", {name:"Monthly HOA / condo assessment",exact:true}).fill("500");
  await page.getByTestId("button-apply-calculator-changes").last().click();
  await page.getByRole("alert").filter({hasText:"Calculator inputs changed"}).waitFor();
  assert.equal((await page.evaluate(() => window.calculatorSnapshot)).inputSnapshot.monthlyHoa, 500, "stale proposal cannot overwrite manual edits");
  await send("HOA is zero monthly");
  await page.getByTestId("button-apply-calculator-changes").last().click();
  await page.waitForFunction(() => window.calculatorSnapshot?.inputSnapshot.monthlyHoa === 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await send("HOA is $425 monthly");
  const card = page.getByTestId("calculator-chat-proposal").last();
  const box = await card.boundingBox();
  assert.ok(box && box.width <= 390);
  assert.ok(await page.getByTestId("button-apply-calculator-changes").last().isVisible());
  await page.evaluate(() => window.switchChatRun());
  await page.waitForFunction(() => window.getChatCalculatorState?.()?.runId === 2);
  assert.equal((await page.evaluate(() => window.calculatorSnapshot)).inputSnapshot.monthlyHoa, 300);
  assert.equal(await page.getByTestId("calculator-chat-proposal").count(), 0, "property change drops proposals");
  // Exercise the same real controller across business and daycare modes.
  await page.evaluate(() => window.setChatLoanType("sba_biz_re"));
  await page.waitForFunction(() => "realEstateTerm" in window.getChatCalculatorState().values);
  await page.evaluate(async () => {
    const s = window.getChatCalculatorState();
    await window.applyChatDirect({ runId:s.runId, changes:[
      {field:"businessPrice",before:s.values.businessPrice,value:200000},
      {field:"realEstatePrice",before:s.values.realEstatePrice,value:500000},
      {field:"businessTerm",before:s.values.businessTerm,value:15},
      {field:"realEstateDown",before:s.values.realEstateDown,value:25},
      {field:"businessRevenue",before:s.values.businessRevenue,value:300000},
    ] });
  });
  snapshot = await page.evaluate(() => window.calculatorSnapshot);
  assert.equal(snapshot.inputSnapshot.loan.businessTerm, "15");
  assert.equal(snapshot.inputSnapshot.loan.realEstateDown, "25");
  assert.equal(snapshot.inputSnapshot.business.revenueAnnual, 300000);
  await page.evaluate(() => window.setChatDaycare(true));
  await page.waitForFunction(() => "daycareRevenue" in window.getChatCalculatorState().values);
  await page.evaluate(async () => {
    const s=window.getChatCalculatorState();
    await window.applyChatDirect({runId:s.runId,changes:[
      {field:"daycareRevenue",before:s.values.daycareRevenue,value:400000},
      {field:"daycareExpense",before:s.values.daycareExpense,value:250000},
    ]});
  });
  snapshot = await page.evaluate(() => window.calculatorSnapshot);
  assert.equal(snapshot.inputSnapshot.daycare.revenueOverride, "400,000");
  assert.equal(snapshot.inputSnapshot.daycare.expenses, 250000);
  assert.deepEqual(errors, []);
  console.log("PASS: real chat/calculator approval, decline, recalculation, manual-edit conflicts, zero, mobile, run isolation, SBA and daycare.");
} finally { await browser.close(); }
