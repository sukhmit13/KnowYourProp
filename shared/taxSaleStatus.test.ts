import assert from "node:assert/strict";
import test from "node:test";
import { extractSoldTaxYears, taxStatusBadges, derivePaymentStatus, latestFullBillYear, amountOwed } from "./taxSaleStatus";

test("reads the live county warning with line breaks and NBSP, without a SOLD TAXES heading", () => {
  assert.deepEqual(extractSoldTaxYears(`Are Your Taxes Paid?
URGENT!
YOUR DELINQUENT TAXES
HAVE BEEN SOLD FOR TAX YEAR(S):\u00a0 2022
FOR TAXES THAT WERE SOLD OR FORFEITED, CONTACT THE COUNTY CLERK`), [2022]);
});

test("reads distinct explicit years without including bill years or auction dates", () => {
  assert.deepEqual(extractSoldTaxYears(`YOUR TAXES HAVE BEEN SOLD FOR TAX YEARS: 2021, 2022 AND 2021.
Sale date: 2024. Tax Year 2025 (billed in 2026).`), [2022, 2021]);
});

test("ignores eligibility, forfeiture, negation, navigation, and conditional advice", () => {
  for (const text of [
    "Tax and Scavenger Sales. If Taxes Were Sold.",
    "Your taxes have not been sold for tax year(s): 2022",
    "Taxes for tax year 2023 may be sold at the Annual Tax Sale. If sold, redeem your sold taxes.",
    "FOR TAXES THAT WERE SOLD OR FORFEITED, CONTACT THE COUNTY CLERK",
    "If your taxes have been sold for tax year(s): 2022, contact the Clerk.",
    "Your delinquent taxes were forfeited for tax year 2022.",
  ]) assert.deepEqual(extractSoldTaxYears(text), [], text);
});

const year = (year: number, due: number) => ({
  year, amountDue: due, installment1: 50, installment2: 50, billed: 100,
  status: due ? "unpaid" as const : "paid" as const,
});

test("delinquency and sold badges for the same year are adjacent", () => {
  const badges = taxStatusBadges({
    paymentStatus: "delinquent",
    taxYears: [year(2025, 100), year(2024, 100), year(2023, 100)],
    soldTaxYears: [2024],
  });
  assert.deepEqual(badges.map(b => b.label), [
    "Delinquent · TY2025", "Delinquent · TY2024", "Sold · TY2024", "Delinquent · TY2023",
  ]);
});

test("3839-style history preserves a sale year absent from the recent bill rows", () => {
  const badges = taxStatusBadges({
    paymentStatus: "delinquent",
    taxYears: [year(2025, 100), year(2024, 0), year(2023, 0)],
    soldTaxYears: [2022],
  });
  assert.deepEqual(badges.map(b => b.label), ["Delinquent · TY2025", "Sold · TY2022"]);
  assert.match(badges[1].title, /Redemption status has not been verified/);
});

test("a first-installment-only bill does not create a delinquency year", () => {
  assert.deepEqual(taxStatusBadges({
    paymentStatus: "current",
    taxYears: [{ ...year(2025, 50), installment2: 0 }],
    soldTaxYears: [],
  }).map(b => b.label), ["Taxes Current"]);
});

test("sale-only, unknown, checked-negative and legacy states are distinct", () => {
  assert.deepEqual(taxStatusBadges({ paymentStatus: "current", taxYears: [], soldTaxYears: [2022] })
    .map(b => b.label), ["Sold · TY2022"]);
  assert.deepEqual(taxStatusBadges({ paymentStatus: "unknown", taxYears: [], soldTaxYears: null }), []);
  assert.deepEqual(taxStatusBadges({ paymentStatus: "sold", taxYears: [], soldTaxYears: [] }), []);
  assert.equal(taxStatusBadges({ paymentStatus: "sold", taxYears: [], soldTaxYears: null })[0].label,
    "Tax-sale details unverified");
});

const bill = (year: number, installment1: number, installment2: number, amountDue: number, extra = {}) =>
  ({ year, billed: installment1 + installment2, installment1, installment2, amountDue, status: amountDue ? "partial" as const : "paid" as const, ...extra });

test("an unpaid new bill is a balance due, not a delinquency", () => {
  const paid = bill(2024, 500, 450, 0);
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 480), paid]), "due");
  assert.deepEqual(taxStatusBadges({ paymentStatus: "due", taxYears: [bill(2025, 520, 480, 480), paid], soldTaxYears: [] }).map(b => b.key), ["due"]);
  assert.equal(derivePaymentStatus([{ ...bill(2025, 520, 0, 520), status: "unknown" }, paid]), "due", "first installment just issued");
});
test("late charges, a missed first installment, an older year or the county's mark are delinquent", () => {
  const paid = bill(2024, 500, 450, 0);
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 483.6), paid]), "delinquent");
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 1000), paid]), "delinquent");
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 0), bill(2024, 500, 450, 77.3)]), "delinquent");
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 480, { markedDelinquent: true }), paid]), "delinquent");
  assert.equal(derivePaymentStatus([{ ...bill(2025, 520, 0, 560), status: "unknown" as const }, paid]), "delinquent", "first installment with late charges");
});
test("paid years are current, and the bill's year is its own", () => {
  assert.equal(derivePaymentStatus([bill(2025, 520, 480, 0)]), "current");
  assert.equal(derivePaymentStatus([]), "unknown");
  assert.equal(latestFullBillYear([bill(2026, 520, 0, 0), bill(2025, 520, 480, 0)]), 2025);
});

test("the amount owed adds every year still due, and says nothing when nothing is", () => {
  const year = (amountDue: number) => ({ year: 2025, installment1: 100, installment2: 100, billed: 200, amountDue, status: "unpaid" }) as any;
  assert.equal(amountOwed({ taxYears: [year(1366.18), year(77.3), year(0)] }), "$1,443.48");
  assert.equal(amountOwed({ taxYears: [year(0)] }), null);
  assert.equal(amountOwed(null), null);
});
