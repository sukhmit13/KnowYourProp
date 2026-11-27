import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ZeroTaxExemptionReview } from "./ZeroTaxExemptionReview";
import { buildZeroTaxReview } from "../../../../shared/zeroTaxReview";

const tax = { pin: "13224290020000", propertyClass: "592", taxYearMostRecent: 2026,
  totalAnnualTaxAmount: null, taxYears: [{ year: 2025, billed: 0 }] };
const found = buildZeroTaxReview(tax, {
  status: "matched", checkedAt: "2026-11-27T18:00:00Z",
  records: [{ year: 2025, ownerName: "NATL COL OF NAPRAPATHY", classCode: "EX" }],
});
test("matched exemption shows year, prior owner, source and newer taxable-class qualification", () => {
  const html = renderToStaticMarkup(<ZeroTaxExemptionReview review={found} />);
  for (const text of ["County property-tax exemption recorded", "TY2025", "NATL COL OF NAPRAPATHY",
    "TY2026", "592", "not independent verification", "does not specify the legal exemption basis",
    "Do not assume a prior owner"]) assert.ok(html.includes(text), text);
  assert.match(html, /vgzx-68gb/);
  assert.doesNotMatch(html, /Paid and current|Taxes current/);
});
test("no-match and failed checks do not assert that the parcel is taxable or exempt", () => {
  for (const status of ["not_found", "unavailable"] as const) {
    const html = renderToStaticMarkup(<ZeroTaxExemptionReview review={{ ...found, status, records: [] }} />);
    assert.match(html, /Zero-tax explanation/);
    assert.doesNotMatch(html, /County property-tax exemption recorded/);
  }
  assert.equal(renderToStaticMarkup(<ZeroTaxExemptionReview review={undefined} />), "");
});
