import assert from "node:assert/strict";
import test from "node:test";
import { buyerTaxAtPrice, buyerTaxLines, STATE_FACTOR, type BuyerTaxInput } from "./buyerTax";

const RATE = 0.06873511, value = 40_000;
const full = value * STATE_FACTOR[2025] * RATE, homeowner = 10_000 * RATE;
const base: BuyerTaxInput = {
  price: 600_000, use: "live", bill: { year: 2025, amount: full - homeowner }, values: [{ year: "2025", propertyClass: "2-06", boardTotal: value }],
  exemptions: { year: "2025", billed: { homeowner } },
};
test("the tax at a price uses the property's own rate", () => {
  const live = buyerTaxAtPrice(base)!, rent = buyerTaxAtPrice({ ...base, use: "rent" })!;
  assert.ok(Math.abs(live.rate - RATE) < 1e-6);
  assert.equal(live.amount, Math.round((60_000 * 3.03 - 10_000) * RATE));
  assert.equal(rent.amount - live.amount, Math.round(homeowner));
  assert.equal(live.countyValue, 400_000);
});
test("the County's own value gives back the same bill", () => {
  assert.equal(buyerTaxAtPrice({ ...base, price: 400_000 })!.amount, Math.round(full - homeowner));
});
test("no number when a piece is missing or does not fit", () => {
  for (const over of [
    { price: null }, { bill: null }, { bill: { year: 2019, amount: 5_000 } }, { exemptions: null }, { exemptions: { year: "2024", billed: {} } }, { values: [{ year: 2025, propertyClass: "2-06" }] },
    { values: [{ year: 2025, propertyClass: "3-14", boardTotal: value }] }, { values: [{ year: 2025, propertyClass: "2-06", boardTotal: value * 3 }] },
    { exemptions: { year: "2025", billed: { homeowner }, receiptStatus: { homeImprovement: "received" } } }, { exemptions: { year: "2025" } },
  ] as Partial<BuyerTaxInput>[]) assert.equal(buyerTaxAtPrice({ ...base, ...over }), null, JSON.stringify(over));
  assert.match(buyerTaxLines(null, 1, 1, "live", 2027).join(""), /Do not estimate one/);
});
test("a gap of $100 a month or more is flagged, a smaller one is not", () => {
  const say = (price: number) => buyerTaxLines(buyerTaxAtPrice({ ...base, price }), full, full - homeowner, "live", 2027, ["Senior exemption"]).join("\n");
  assert.match(say(600_000), /low tax bill leaves with the seller/);
  assert.match(say(600_000), /reassessed in 2027, and that value first reaches the bill finished in 2028/);
  assert.match(say(410_000), /within \$100 a month/);
});
