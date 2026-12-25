import assert from "node:assert/strict";
import test from "node:test";
import { lastFullBill, nextChicagoReassessment, taxBillRows } from "./taxBillTable";
import type { AssessorBills, TaxYearEntry } from "./schema";

const bill = (year: number, billed: number, extra: Partial<TaxYearEntry> = {}): TaxYearEntry =>
  ({ year, billed, installment1: billed * 0.55, installment2: billed * 0.45, amountDue: 0, status: "paid", ...extra });
const assessor: AssessorBills = { source: "", published: "", url: "",
  years: [{ year: 2025, billed: 121 }, { year: 2024, billed: 110 }, { year: 2023, billed: 100 }, { year: 2022, billed: 80 }] };

test("shows three full years, with the year before used only for the oldest change", () => {
  const rows = taxBillRows({ taxYears: [], assessorBills: assessor });
  assert.deepEqual(rows.map(row => [row.year, Math.round(row.change!), row.fromAssessor, row.status]),
    [[2025, 10, true, "unknown"], [2024, 10, true, "unknown"], [2023, 25, true, "unknown"]]);
});

test("the Treasurer's bill replaces the Assessor's amount for the same year", () => {
  const rows = taxBillRows({ taxYears: [bill(2025, 130)], assessorBills: assessor });
  assert.deepEqual(rows.map(row => [row.year, row.billed, !!row.fromAssessor]), [[2025, 130, false], [2024, 110, true], [2023, 100, true]]);
  assert.equal(lastFullBill({ taxYears: [bill(2025, 130)], assessorBills: assessor })!.fromAssessor, undefined);
});

test("a part-billed new year is added, and older debt is never hidden", () => {
  const taxYears = [bill(2026, 60, { installment1: 60, installment2: 0, status: "unknown" }), bill(2025, 121), bill(2024, 110), bill(2023, 100),
    bill(2022, 80), bill(2021, 70, { amountDue: 70, status: "unpaid" }), bill(2020, 50, { installment2: 0, amountDue: 50, status: "unknown" })];
  const rows = taxBillRows({ taxYears, assessorBills: null });
  assert.deepEqual(rows.map(row => row.year), [2026, 2025, 2024, 2023, 2021, 2020]);
  assert.equal(rows[0].change, null, "half a bill is not compared with a full one");
});

test("the next reassessment changes only when the full bill for that year is out", () => {
  const on = (day: string, ...taxYears: TaxYearEntry[]) => nextChicagoReassessment({ taxYears }, new Date(day));
  assert.equal(on("2026-12-25", bill(2025, 1)), 2027);
  assert.equal(on("2027-06-01", bill(2025, 1)), 2027);
  assert.equal(on("2028-04-01", bill(2027, 1, { installment2: 0 }), bill(2026, 1)), 2027, "first installment only");
  assert.equal(on("2028-09-01", bill(2027, 1), bill(2026, 1)), 2030);
  assert.equal(on("2029-02-01"), 2030, "without a bill record, by the calendar");
});

test("a Treasurer year with no amount uses the Assessor's figure, including a real $0", () => {
  const gap = bill(2025, 0, { status: "unknown" });
  assert.equal(lastFullBill({ taxYears: [gap], assessorBills: assessor })!.billed, 121);
  const exempt = { ...assessor, years: [{ year: 2025, billed: 0 }, { year: 2024, billed: 110 }] };
  assert.deepEqual([lastFullBill({ taxYears: [gap], assessorBills: exempt })!.year, lastFullBill({ taxYears: [gap], assessorBills: exempt })!.billed], [2025, 0]);
});

test("a difference between the two offices is kept so the page can show it", () => {
  const rows = taxBillRows({ taxYears: [bill(2025, 130), bill(2024, 110)], assessorBills: assessor });
  assert.deepEqual(rows.map(row => row.assessorBilled), [121, undefined, undefined]);
});
