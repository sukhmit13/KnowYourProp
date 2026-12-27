import assert from "node:assert/strict";
import test from "node:test";
import { columnFinder, loansForZip, parseCsvLine, readLoan, sbaLinks } from "./sbaLoans";

const HEADER = "BorrName,BorrStreet,BorrCity,BorrZip,BankName,GrossApproval,ApprovalDate,ApprovalFY,NaicsDescription,ProjectCounty,ProjectState,LoanStatus,JobsSupported";
const loan = (line: string) => { const find = columnFinder(parseCsvLine(HEADER), "7a"); return readLoan((name) => find(parseCsvLine(line), name)); };

test("a canceled or never funded loan is left out of every figure, and said so", () => {
  const a = loan('"Bakery, Inc.",1 W Lake St,CHICAGO,60612,Bank A,100000.0,2024-03-01,2024,Bakeries,COOK,IL,P I F,3.0');
  const b = loan("Shop,2 W Lake St,CHICAGO,60612,Bank A,900000.0,2024-03-01,2024,Shops,COOK,IL,CANCLD,0");
  const c = loan("Gym,3 W Lake St,CHICAGO,60612,Bank B,50000.0,2025-03-01,2025,Gyms,KANE,IL,COMMIT,0");
  const d = loan("Bar,4 W Lake St,CHICAGO,60612,CDC,50000.0,2025-03-01,2025,Bars,COOK,IL,NOT FUNDED,0");
  const r = loansForZip({ loans: { "7a": [a, b, c], "504": [d] }, source: { csv7a: "FOIA_7a_FY2020_Present_asof_260930.csv", csv504: "" } }, "60612");
  assert.deepEqual([r.summary.totalLoans, r.summary.totalAmount, r.summary.dropped, r.summary.asOf], [2, 150000, 2, "2026-09-30"]);
  assert.equal(a.borrowerName, "Bakery, Inc.");
  assert.deepEqual([a.pending, c.pending, a.projectElsewhere, c.projectElsewhere], [false, true, null, "Kane County, IL"]);
});

test("a moved page or a missing column is refused, not read as no loans", () => {
  assert.throws(() => sbaLinks("<html>moved</html>"));
  assert.throws(() => columnFinder(["BorrName"], "504"), /no .* column/);
});
