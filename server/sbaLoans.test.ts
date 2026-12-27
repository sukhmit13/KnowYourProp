import assert from "node:assert/strict";
import test from "node:test";
import { BUSINESS_USES } from "../shared/businessUses";
import { SBA_USES, sbaUse } from "../shared/sbaUses";
import { businessTypes, columnFinder, lendersByNeed, lenderName, loansForZip, parseCsvLine, readLoan, sbaLinks, type CookLoan } from "./sbaLoans";

const HEADER = "BorrName,BorrStreet,BorrCity,BorrZip,BankName,GrossApproval,ApprovalDate,ApprovalFY,NaicsDescription,ProjectCounty,ProjectState,LoanStatus,JobsSupported,NaicsCode,TermInMonths,BusinessAge,InitialInterestRate,FixedorVariableInterestInd";
const loan = (line: string) => { const find = columnFinder(parseCsvLine(HEADER), "7a"); return readLoan((name) => find(parseCsvLine(line), name)); };

test("a canceled or never funded loan is left out of every figure, and said so", () => {
  const a = loan('"Bakery, Inc.",1 W Lake St,CHICAGO,60612,Bank A,100000.0,2024-03-01,2024,Bakeries,COOK,IL,P I F,3.0');
  const b = loan("Shop,2 W Lake St,CHICAGO,60612,Bank A,900000.0,2024-03-01,2024,Shops,COOK,IL,CANCLD,0");
  const c = loan("Gym,3 W Lake St,CHICAGO,60612,Bank B,50000.0,2025-03-01,2025,Gyms,KANE,IL,COMMIT,0");
  const d = loan("Bar,4 W Lake St,CHICAGO,60612,CDC,50000.0,2025-03-01,2025,Bars,COOK,IL,NOT FUNDED,0");
  const r = loansForZip({ loans: { "7a": [a, b, c], "504": [d] }, source: { csv7a: "FOIA_7a_FY2020_Present_asof_260930.csv", csv504: "" }, generatedAt: "2026-12-27T00:00:00Z" }, "60612");
  assert.deepEqual([r.summary.totalLoans, r.summary.totalAmount, r.summary.dropped, r.summary.asOf], [2, 150000, 2, "2026-09-30"]);
  assert.equal(a.borrowerName, "Bakery, Inc.");
  assert.deepEqual([a.pending, c.pending, a.projectElsewhere, c.projectElsewhere], [false, true, null, "Kane County, IL"]);
});

test("a moved page or a missing column is refused, not read as no loans", () => {
  assert.throws(() => sbaLinks("<html>moved</html>"));
  assert.throws(() => columnFinder(["BorrName"], "504"), /no .* column/);
});

const cook = (x: Partial<CookLoan>): CookLoan => ({ lender: "Bank A", amount: 100_000, approvalDate: "2026-05-01", naics: "722511", months: 120, age: "Existing or more than 2 years old", rate: 9, variable: true, bank: "", bankAmount: 0, ...x });
const file = (a: CookLoan[], b: CookLoan[] = []) => ({ cook: { "7a": a, "504": b }, source: { csv7a: "FOIA_7a_FY2020_Present_asof_260930.csv", csv504: "" }, generatedAt: "2026-12-27T00:00:00Z" });

test("lenders are sorted by need, and a long small loan is not called real estate", () => {
  const r = lendersByNeed(file([cook({ months: 300, amount: 900_000 }), cook({ months: 300, amount: 90_000 }), cook({ age: "Startup, Loan Funds will Open Business" }), cook({ age: "Change of Ownership" })],
    [cook({ lender: "CDC One", bank: "Bank B", bankAmount: 500_000, amount: 400_000 }), cook({ lender: "CDC One" })]));
  assert.deepEqual(Object.fromEntries(Object.entries(r.groups).map(([k, g]) => [k, g.loans])), { bank504: 1, cdc504: 2, realEstate7a: 1, other7a: 3, new7a: 1, change7a: 1 });
  assert.equal(r.groups.bank504.typical, 500_000);
  assert.deepEqual([r.use, r.groups.other7a.use, r.groups.other7a.rate], [null, null, null]);
});

test("with a project use, lenders who financed that business come first, however small", () => {
  const r = lendersByNeed(file([...Array.from({ length: 9 }, () => cook({})), cook({ lender: "Bank Z", naics: "624410", amount: 250_000 })]), "Day Care Center");
  assert.deepEqual(r.groups.other7a.rows.map((x) => [x.name, x.count, x.use?.count]), [["Bank Z", 1, 1], ["Bank A", 9, undefined]]);
  assert.deepEqual([r.use?.loans, r.groups.other7a.use?.typical, r.groups.other7a.rate], [1, 250_000, { median: 9, variable: 10, of: 10 }]);
  assert.equal(lendersByNeed(file([cook({})]), "Cannabis Dispensary").use, null);
});

test("one lender under two spellings is one lender, and two banks stay two", () => {
  assert.equal(lenderName("U.S. Bank, National Association"), lenderName("US Bank"));
  assert.equal(lenderName("BANK OF AMERICA N.A."), lenderName("Bank of America, National Association"));
  assert.equal(lenderName("CenTrust Bank, A Division of SmartBiz Bank National Association"), "CenTrust Bank");
  for (const whole of ["Merchants Bank of Indiana", "Bank of Montana", "First Carolina"]) assert.equal(lenderName(whole), whole);
  assert.notEqual(lenderName("First Bank"), lenderName("Bank First, N.A."));
});

test("businesses nearby are counted by type across the 2022 renumbering, with the size of a usual loan", () => {
  const rows = businessTypes([["445310", 100], ["445320", 300], ["722410", 50]].map(([naics, amount]) => ({ ...loan('A,1 W,CHICAGO,60612,B,1,2024-03-01,2024,x,COOK,IL,P I F,0'), naics: String(naics), amount: Number(amount), naicsDescription: `t${naics}` })), "Tavern / Bar");
  assert.deepEqual(rows.map((r) => [r.count, r.typical, r.low, r.high, r.use]), [[1, 50, 50, 50, true], [2, 200, 100, 300, false]]);
});

test("every use with SBA codes is a real project use, and a car wash is not auto repair", () => {
  for (const name of Object.keys(SBA_USES)) assert.ok(BUSINESS_USES.some((u) => u.name === name), name);
  assert.ok(sbaUse("Auto Repair (Minor)")!.matches("811111") && !sbaUse("Auto Repair (Minor)")!.matches("811192") && sbaUse("Car Wash")!.matches("811192"));
});
