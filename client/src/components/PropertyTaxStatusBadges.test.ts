import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PropertyTaxStatusBadges } from "./PropertyTaxStatusBadges";

const data = {
  paymentStatus: "delinquent" as const,
  taxYears: [{ year: 2025, billed: 100, installment1: 50, installment2: 50,
    amountDue: 50, status: "partial" as const, markedDelinquent: true }],
  soldTaxYears: [2022],
};

test("renders independent delinquency and sold year badges using the real UI component", () => {
  const html = renderToStaticMarkup(createElement(PropertyTaxStatusBadges, { data, pin: "example-pin" }));
  assert.match(html, /Delinquent · TY2025/);
  assert.match(html, /Sold · TY2022/);
  assert.match(html, /tax-status-sold-2022/);
  assert.match(html, /Redemption status has not been verified/);
  assert.match(html, /PIN example-pin/);
  const classes = Array.from(html.matchAll(/class="([^"]+)"/g), match => match[1]);
  assert.equal(classes.length, 2);
  assert.equal(classes[1].replaceAll("red-700", "red-600"), classes[0],
    "sold and delinquency badges share the same design treatment");
});

test("companion parcel badges identify the parcel rather than attaching its sale to the primary", () => {
  const html = renderToStaticMarkup(createElement(PropertyTaxStatusBadges, { data, coParcel: true }));
  assert.match(html, /Co-parcel Delinquent · TY2025/);
  assert.match(html, /Co-parcel Sold · TY2022/);
  assert.match(html, /tax-status-co-parcel-sold-2022/);
});

test("an unverified lookup never renders a sold badge", () => {
  assert.equal(renderToStaticMarkup(createElement(PropertyTaxStatusBadges, {
    data: { paymentStatus: "unknown", taxYears: [], soldTaxYears: null },
  })), "");
});
