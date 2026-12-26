import assert from "node:assert/strict";
import { test } from "node:test";
import { areaSummary, rankLenders, yearCounter } from "./hmda";

const COLUMNS = ["census_tract", "lei", "action_taken", "lien_status", "open-end_line_of_credit", "reverse_mortgage", "loan_purpose", "loan_type", "interest_rate", "income", "property_value",
  "derived_loan_product_type", "occupancy_type", "derived_ethnicity", "derived_dwelling_category", "derived_race", "applicant_age", "derived_sex", "denial_reason-1", "debt_to_income_ratio"];
const first = { census_tract: "17031010100", lei: "A", action_taken: "1", lien_status: "1", "open-end_line_of_credit": "2", reverse_mortgage: "2", loan_purpose: "1", loan_type: "1", interest_rate: "6" };
const year = (rows: Record<string, string>[], number = 2025) => {
  const counter = yearCounter(number, { "17031010100": "Rogers Park" });
  counter.line(COLUMNS.join(","));
  for (const row of rows) counter.line(COLUMNS.map((c) => ({ ...first, ...row } as Record<string, string>)[c] ?? "NA").join(","));
  return counter.result({ A: "Bank A", B: "Bank B" }, "2026-01-01T00:00:00Z");
};
const line = { "open-end_line_of_credit": "1", loan_purpose: "4" };

test("mortgages, HELOCs and home equity loans each have their own rate", () => {
  const { byTract } = year([
    {}, { interest_rate: "7" },
    { ...line, interest_rate: "9" }, { ...line, lien_status: "2", interest_rate: "10" }, { ...line, interest_rate: "0.25" }, // an opening rate
    { lien_status: "2", loan_purpose: "32", interest_rate: "8" },
    { lien_status: "2", loan_purpose: "1", interest_rate: "3" }, // help with a down payment
    { ...line, reverse_mortgage: "1", interest_rate: "5" },
    { action_taken: "3", interest_rate: "20" }, { action_taken: "6", interest_rate: "2" }, { interest_rate: "0.0" },
  ]);
  assert.deepEqual(byTract["17031010100"].rates, { first: [6.5, 2], heloc: [9, 3], equity: [8, 1] });
});

test("an area's figures come back with labels, shares and lenders in order", () => {
  const file = year([{ loan_type: "2", income: "80" }, { lei: "B", action_taken: "3", "denial_reason-1": "1" }, { lei: "B" }]);
  const area = areaSummary(file, file.byCommunity["ROGERS PARK"])!;
  assert.deepEqual(area.byAction, [{ key: "1", label: "Originated", count: 2, pct: 66.7 }, { key: "3", label: "Denied", count: 1, pct: 33.3 }]);
  assert.deepEqual([area.originated!.total, area.denied!.total, area.denied!.byDenialReason[0].label], [2, 1, "Debt-to-income ratio"]);
  assert.deepEqual(area.byLender.map((l) => [l.name, l.count, l.closedCount, l.deniedCount]), [["Bank B", 2, 1, 1], ["Bank A", 1, 1, 0]]);
  assert.equal(areaSummary(file, undefined), null);
});

test("lender lists add up every year, and leave out loans bought from others", () => {
  const lists = rankLenders([year([{}, { action_taken: "6" }, { loan_type: "2" }], 2024), year([{}, { ...line }, { lei: "B" }], 2025)]);
  assert.deepEqual(lists.years, [2025, 2024]);
  assert.deepEqual([lists.byClosed[0].name, lists.byClosed[0].applications, lists.byClosed[0].closed], ["Bank A", 4, 4]);
  assert.deepEqual([lists.byFhaClosed.length, lists.byFhaClosed[0].fhaClosed, lists.bySubordinate[0].subordinateClosed], [1, 1, 1]);
  assert.deepEqual(lists.byLowestRate.combined, []);
});
