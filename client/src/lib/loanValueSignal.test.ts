import test from "node:test";
import assert from "node:assert/strict";
import { loanValueSignal } from "./loanValueSignal";

const loan = { original_amount: 400000, recording_date: "2021-05-01", extraction_confidence: "high", is_credit_line: false,
  blanket: false, documented_pins: ["17071170240000"], lender: "Example Bank" };
const sale = { ms: Date.UTC(2021, 3, 20), price: 500000 };
test("a purchase loan shows its share of the price, a later loan an estimated range", () => {
  assert.deepEqual(loanValueSignal(loan, [sale]), { kind: "purchase", percent: 80, price: 500000 });
  assert.deepEqual(loanValueSignal(loan, []), { kind: "range", low: 500000, high: 571000 });
});
test("loans that cannot stand for this parcel give no value", () => {
  for (const change of [{ blanket: true }, { blanket: undefined }, { documented_pins: [] }, { is_credit_line: true }, { is_credit_line: undefined },
    { lien_kind: "junior" }, { extraction_confidence: "low" }, { original_amount: null }, { lender: "U.S. Small Business Administration" }, { purchase_money: true }])
    assert.equal(loanValueSignal({ ...loan, ...change }, []), null, JSON.stringify(change));
  assert.equal(loanValueSignal(loan, [{ ...sale, sharedDeed: true }]), null);
});
