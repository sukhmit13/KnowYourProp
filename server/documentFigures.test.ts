import test from "node:test";
import assert from "node:assert/strict";
import { amountInText, checkedFigures, dateInText, nameInText, needsFigureCheck, rateInText, unsupported } from "./documentFigures";
import type { ExtractedRecorderDoc } from "./recorderDocIngest";

const TEXT = `MORTGAGE. Dated the 14th day of March, 2021. Borrower: JORDAN Q. SAMPLE and CASEY SAMPLE. Lender is FIRST EXAMPLE BANK, N.A.
the principal sum of Four Hundred Twelve Thousand Five Hundred and 00/100 Dollars (U.S. $412, 500.00) plus interest at 3.875% per annum,
due in full not later than April 1, 2051. Maximum lien $825,000.00. PIN 17-06-123-045-0000. Re-recorded to correct Document No. 2101234567`;
const loan = (over: object = {}): ExtractedRecorderDoc => ({
  doc_number: "2108012345", doc_type: "mortgage", recording_date: "2021-03-20", execution_date: "2021-03-14", pins: ["17061230450000"],
  parties: { borrower: "Jordan Q. Sample and Casey Sample", lender: "First Example Bank, N.A.", assignor: null, assignee: null }, amount: 412500, index_consideration_amount: null,
  interest_rate: 3.875, maturity_date: "2051-04-01", modifies: null, references_docs: ["2101234567"], debtor_name: null, is_partial: false, is_blanket: false, extraction_confidence: "high", text_source: "ocr", ...over,
});
const never = async (): Promise<ExtractedRecorderDoc> => { throw new Error("no second reading is needed"); };

test("amounts, rates, dates and names are found however the document writes them", () => {
  assert.ok(amountInText(TEXT, 412500) && amountInText("$ 1,250,000", 1250000) && amountInText("| 98,000.50 |", 98000.5));
  assert.ok(!amountInText(TEXT, 41250) && !amountInText(TEXT, 412000) && !amountInText("$1,412,500", 412500));
  assert.ok(rateInText(TEXT, 3.875) && rateInText("5.250 percent", 5.25) && rateInText("6 per cent", 6));
  assert.ok(!rateInText(TEXT, 3.75) && !rateInText("5 units at 7%", 5) && !rateInText("13.875%", 3.875));
  for (const said of ["March 14, 2021", "14th day of March, 2021", "14th day of March 2021", "3/14/21", "03-14-2021", "Mar. 14 2021"]) assert.ok(dateInText(said, "2021-03-14"), said);
  assert.ok(!dateInText("March 4, 2021 and 13/14/2021", "2021-03-14") && !dateInText("April 1, 2050", "2051-04-01") && !dateInText("April 11, 2051", "2051-04-01"));
  assert.ok(dateInText("matures April 2051", "2051-04-01") && !dateInText("matures April 2051", "2051-04-15"));
  assert.ok(nameInText(TEXT, "FIRST EXAMPLE BANK N.A.") && !nameInText(TEXT, "Second Example Bank"));
});

test("a reading the document supports costs nothing more", async () => {
  assert.deepEqual(unsupported(loan(), TEXT), []);
  const out = await checkedFigures(loan({ references_docs: ["2101234567", "9999999999"], pins: ["17061230450000", "17061239999999"] }), TEXT, never);
  assert.deepEqual([out.figures_checked, out.amount, out.references_docs, out.pins], [true, 412500, ["2101234567"], ["17061230450000"]]);
});

test("a misread figure is corrected from the document or left blank, never kept", async () => {
  const wrong = loan({ amount: 142500, interest_rate: 3.785, maturity_date: "2051-04-10" });
  assert.deepEqual(unsupported(wrong, TEXT), ["amount", "interest_rate", "maturity_date"]);
  const fixed = await checkedFigures(wrong, TEXT, async () => loan({ maturity_date: null }));
  assert.deepEqual([fixed.amount, fixed.interest_rate, fixed.maturity_date, fixed.figures_checked], [412500, 3.875, null, true]);
  const bothWrong = await checkedFigures(loan({ amount: 142500 }), TEXT, async () => loan({ amount: 124500 }));
  assert.equal(bothWrong.amount, null);
  assert.equal(wrong.amount, 142500, "the caller's copy is not changed");
});

test("a value written only in words stands when both readings agree", async () => {
  const words = "principal sum of Ninety Thousand Dollars", doc = () => loan({ amount: 90000, interest_rate: null, maturity_date: null, execution_date: null, parties: { borrower: null, lender: null, assignor: null, assignee: null } });
  assert.equal((await checkedFigures(doc(), words, async () => doc())).amount, 90000);
});

test("a second reading that failed leaves a blank and is tried again", async () => {
  const out = await checkedFigures(loan({ amount: 142500 }), TEXT, async () => { throw new Error("overloaded"); });
  assert.deepEqual([out.amount, out.figures_checked, needsFigureCheck(out)], [null, undefined, true]);
});

test("changes to a loan are checked too, and only loans and claims are read again", async () => {
  const change = loan({ doc_type: "modification", modifies: { references_doc: "2101234567", new_amount: 999999, new_maturity_date: "2051-04-01", new_interest_rate: null, summary: null } });
  assert.deepEqual(unsupported(change, TEXT), ["modifies.new_amount"]);
  assert.equal((await checkedFigures(change, TEXT, async () => loan())).modifies!.new_amount, null);
  assert.deepEqual([needsFigureCheck(loan()), needsFigureCheck(loan({ figures_checked: true })), needsFigureCheck(loan({ doc_type: "deed" })), needsFigureCheck(loan({ index_only: true }))], [true, false, false, false]);
});
