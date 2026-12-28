import assert from "node:assert/strict";
import test from "node:test";
import { taxTrouble } from "./searchedTaxes";

const year = (y: number, amountDue: number, installment1 = 500, installment2 = 600) => ({ year: y, billed: installment1 + installment2, amountDue, installment1, installment2, status: amountDue ? "partial" : "paid" });
const row = (years: unknown, sold: number[] | null = null) => ({ pin: "00000000000001", taxYearsJson: years, soldTaxYearsJson: sold, treasurerScrapedAt: new Date("2026-12-01T00:00:00Z"), treasurerBillUrl: "https://example.org", taxMailingJson: { name: "SAMPLE PERSON" } });

test("only past-due years count, a bill not yet due does not, and the mailing name never comes through", () => {
  assert.equal(taxTrouble(row([year(2025, 600), year(2024, 0)])), null);
  const late = taxTrouble(row([year(2025, 600), year(2024, 1100.1), year(2023, 0)]))!;
  assert.deepEqual([late.pastDueYears, late.pastDue, late.checkedAt], [[2024], 1100.1, "2026-12-01T00:00:00.000Z"]);
  assert.doesNotMatch(JSON.stringify(late), /SAMPLE PERSON/);
});

test("a sold year is listed even with nothing past due, and an unread record is left out", () => {
  assert.deepEqual(taxTrouble(row([], [2021, 2019]))?.soldYears, [2019, 2021]);
  assert.equal(taxTrouble(row(null)), null);
});
