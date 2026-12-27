import assert from "node:assert/strict";
import test from "node:test";
import { armAfter, cityTransferTax, fhaAnnualPremium, homeDeal, minimumDown, taxesForNewOwner, type HomeDealInputs } from "./residentialDeal";

const base: HomeDealInputs = { use: "live", homes: 1, price: 500_000, improvements: 0, loan: "conventional", downPct: 20, rate: 7, years: 30,
  annualTaxes: 9_000, annualInsurance: 3_000, monthlyHoa: 0, rents: [], allowancePct: 25, managementPct: 0, annualUtilities: null };
const near = (a: number, b: number, by = 0.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test("a conventional loan with 20% down", () => {
  const d = homeDeal(base);
  near(d.principalInterest, 2661.21); assert.equal(d.mortgageInsurance, 0); near(d.payment, 3661.21);
  near(d.cashNeeded, 103_750); assert.deepEqual(d.missing, []); assert.equal(d.capRate, null);
});
test("less than 20% down adds mortgage insurance", () => {
  near(homeDeal({ ...base, downPct: 10 }).mortgageInsurance, 225); assert.equal(homeDeal({ ...base, downPct: 19.99 }).mortgageInsurance > 0, true);
});
test("FHA finances its upfront premium and charges a yearly one", () => {
  const d = homeDeal({ ...base, loan: "fha", downPct: 3.5 });
  near(d.baseLoan, 482_500); near(d.loanAmount, 490_943.75); near(d.mortgageInsurance, 482_500 * 0.0055 / 12);
  assert.equal(fhaAnnualPremium(700_000, 95, 30), 0.005); assert.equal(fhaAnnualPremium(800_000, 96.5, 30), 0.0075); assert.equal(fhaAnnualPremium(800_000, 90, 30), 0.007);
  assert.equal(fhaAnnualPremium(400_000, 90, 15), 0.0015); assert.equal(fhaAnnualPremium(400_000, 90.1, 15), 0.004);
  assert.equal(fhaAnnualPremium(800_000, 78, 15), 0.0015); assert.equal(fhaAnnualPremium(800_000, 90, 15), 0.004); assert.equal(fhaAnnualPremium(800_000, 91, 15), 0.0065);
});
test("smallest down payments", () => {
  assert.deepEqual([minimumDown("conventional", "live", 1), minimumDown("conventional", "live", 3), minimumDown("conventional", "rent", 1), minimumDown("conventional", "rent", 2), minimumDown("fha", "live", 4)], [3, 5, 15, 25, 3.5]);
});
test("a rental counts 75% of the rent and shows returns", () => {
  const d = homeDeal({ ...base, use: "rent", homes: 2, downPct: 25, rents: [2_500, 2_500] });
  near(d.rentKept, 3_750); near(d.noi, 33_000); near(d.monthlyCashFlow, 2_750 - d.principalInterest); near(d.capRate!, 6.6, 0.001);
  near(d.cashOnCash!, d.monthlyCashFlow * 12 / d.cashNeeded * 100, 0.001);
});
test("cash has no loan, and an unknown is named instead of counted as zero", () => {
  const d = homeDeal({ ...base, loan: "cash", rate: null, use: "rent", rents: [null], annualInsurance: null, monthlyHoa: null });
  assert.equal(d.loanAmount, 0); near(d.cashNeeded, 503_750); assert.deepEqual(d.missing, ["insurance", "HOA dues", "rent"]); assert.equal(d.capRate, null); assert.equal(d.cashOnCash, null);
  assert.deepEqual(homeDeal({ ...base, price: null, rate: null }).missing, ["price", "interest rate"]);
});
test("the buyer's transfer tax rounds up to the next $500", () => { assert.equal(cityTransferTax(500_000), 3_750); assert.equal(cityTransferTax(500_001), 3_753.75); assert.equal(cityTransferTax(0), 0); });
test("the current owner's exemptions are added back", () => {
  const record = { year: "2025", billed: { homeowner: 700, senior: 500, homeImprovement: 200 } };
  assert.deepEqual(taxesForNewOwner(9_000, record, "live"), { amount: 9_500, addedBack: 500, removed: ["Senior"], unknown: [] });
  assert.equal(taxesForNewOwner(9_000, record, "rent").amount, 10_200);
  assert.deepEqual(taxesForNewOwner(9_000, { year: "2025", receiptStatus: { senior: "received" } }, "live").unknown, ["Senior"]);
  assert.equal(taxesForNewOwner(9_000, null, "rent").amount, 9_000); assert.equal(taxesForNewOwner(null, record, "rent").amount, null);
});
test("an adjustable loan needs 5% down, and shows how high its payment could go", () => {
  assert.equal(minimumDown("conventional", "live", 1, true), 5); assert.equal(minimumDown("conventional", "rent", 1, true), 15); assert.equal(minimumDown("fha", "live", 1), 3.5);
  const five = armAfter(487_500, 6, 5); near(five.first, 3_501.27); near(five.most, 4_446.18);
  const seven = armAfter(487_500, 6.37, 7); near(seven.first, 4_501, 1); assert.equal(seven.first, seven.most);
});
