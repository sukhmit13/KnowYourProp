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
  for (const text of ["Listed by the county as tax-exempt", "TY2025", "NATL COL OF NAPRAPATHY",
    "TY2026", "592, not EX", "does not give the legal reason", "whether a new owner would qualify"]) assert.ok(html.includes(text), text);
  assert.match(html, /vgzx-68gb/);
  assert.doesNotMatch(html, /Paid and current|Taxes current/);
});
test("no-match and failed checks do not assert that the parcel is taxable or exempt", () => {
  for (const status of ["not_found", "unavailable"] as const) {
    const html = renderToStaticMarkup(<ZeroTaxExemptionReview review={{ ...found, status, records: [] }} />);
    assert.match(html, /no exemption found on record|did not answer/);
    assert.doesNotMatch(html, /Listed by the county/);
  }
  assert.equal(renderToStaticMarkup(<ZeroTaxExemptionReview review={undefined} />), "");
});

test("a parcel with another class, and a bill covered by exemptions, are each stated plainly", () => {
  const listed = renderToStaticMarkup(<ZeroTaxExemptionReview review={{ ...found, matchedZeroAmountYears: [],
    records: [2026, 2025, 2023].map(year => ({ year, ownerName: "NEW LIFE COVENANT", classCode: "212" })) }} />);
  assert.match(listed, /listed with class 212, not EX · TY2025–2026, 2023/);
  assert.match(listed, /TY2025 · \$0 with no exemption found/);
  assert.doesNotMatch(listed, /as tax-exempt|Exempt \(EX\)/);
  const covered = renderToStaticMarkup(<ZeroTaxExemptionReview review={{ ...found, status: "not_needed", records: [],
    matchedZeroAmountYears: [], coveredYears: [{ year: 2025, types: ["Homeowner", "Senior freeze"], amount: 812.4 }] }} />);
  assert.match(covered, /TY2025 · Homeowner, Senior freeze · \$812\.40 in exemptions, \$0 left to bill/);
  assert.doesNotMatch(covered, /register/);
});
