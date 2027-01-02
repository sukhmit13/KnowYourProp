import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { parseTreasurerMailing } from "./treasurerMailing";
import { compareMailing, mergeTaxMailing } from "../shared/taxMailing";
import TaxMailingDetails from "../client/src/components/TaxMailingDetails";

// Live-response-shaped fixture with synthetic recipient/address details.
const page = (block: string) => `Cook County Treasurer
Property Location:
1200\u00a0W\u00a0EXAMPLE\u00a0ST
CHICAGO, IL\u00a060607-0000
Volume: 590
Mailing Information:
${block}
Update Your Information
Are Your Taxes Paid?
Tax Year 2023 (billed in 2024)
Total Amount Billed: $5,000.00`;
const block = "EXAMPLE HOLDINGS CO AGENT\n1000 EXAMPLE BLVD 2100\nARLINGTON, VA\u00a022209-3921";
const record = () => parseTreasurerMailing(page(block))!;

test("county-labelled mailing block preserves recipient, off-site address and source timestamp", () => {
  const result = record();
  assert.equal(result.recipientName, "EXAMPLE HOLDINGS CO AGENT");
  assert.deepEqual(result.addressLines, ["1000 EXAMPLE BLVD 2100", "ARLINGTON, VA 22209-3921"]);
  assert.deepEqual(result.propertyAddressLines, ["1200 W EXAMPLE ST", "CHICAGO, IL 60607-0000"]);
  assert.equal(result.source, "cook_county_treasurer");
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
  assert.ok(!JSON.stringify(result).includes("Total Amount"));
});

test("handles PO boxes, care-of lines and numbered business names", () => {
  const result = parseTreasurerMailing(page("123 EXAMPLE LLC\nC/O TEST MANAGER\nP.O. BOX 123\nCHICAGO, IL 60601"));
  assert.equal(result?.recipientName, "123 EXAMPLE LLC, C/O TEST MANAGER");
  assert.deepEqual(result?.addressLines, ["P.O. BOX 123", "CHICAGO, IL 60601"]);
});

test("a missing recipient remains unknown; a foreign address is not rejected for lacking a US ZIP", () => {
  const result = parseTreasurerMailing(page("100 TEST ROAD\nTORONTO ON M5V 2T6\nCANADA"));
  assert.equal(result?.recipientName, null);
  assert.deepEqual(result?.addressLines, ["100 TEST ROAD", "TORONTO ON M5V 2T6", "CANADA"]);
});

test("property location, page navigation and unbounded/missing blocks are not mailing evidence", () => {
  for (const value of [
    "Property Location:\n1200 W EXAMPLE ST\nCHICAGO, IL 60607\nContact the Treasurer",
    page("N/A"),
    page("EXAMPLE LLC"),
    page(block).replace("Update Your Information\nAre Your Taxes Paid?", "").split("Tax Year")[0],
    "Mailing Information:\nUpdate Your Information\n1200 W EXAMPLE ST\nCHICAGO, IL 60607",
  ]) assert.equal(parseTreasurerMailing(value), null);
});

test("a failed refresh preserves mailing evidence without claiming a newer verification", () => {
  const previous = record();
  previous.checkedAt = "2026-01-01T12:00:00.000Z";
  assert.deepEqual(mergeTaxMailing(previous, null), previous);
  assert.deepEqual(mergeTaxMailing(previous, undefined), previous);
  assert.equal(mergeTaxMailing(null, null), null);
  const incoming = { ...previous, recipientName: null, addressLines: ["200 NEW ST", "CHICAGO, IL 60601"] };
  assert.deepEqual(mergeTaxMailing(previous, incoming), incoming);
  assert.equal(mergeTaxMailing(previous, incoming)?.recipientName, null);
});

test("real UI shows county details and an ownership disclaimer, including refresh and missing states", () => {
  const html = renderToStaticMarkup(React.createElement(TaxMailingDetails, { mailing: record(), isRefreshing: true }));
  for (const text of ["Tax bill mailing information", "County-listed recipient", "EXAMPLE HOLDINGS", "ARLINGTON", "Cook County Treasurer", "not proof of legal ownership", "retained"]) {
    assert.ok(html.includes(text), text);
  }
  const missing = renderToStaticMarkup(React.createElement(TaxMailingDetails, { mailing: null }));
  assert.ok(missing.includes("unavailable"));
  assert.ok(!missing.includes("1200 W EXAMPLE"));
  const partial = renderToStaticMarkup(React.createElement(TaxMailingDetails, { mailing: { ...record(), recipientName: null } }));
  assert.ok(partial.includes("Not returned by Cook County Treasurer"));
});

test("website and PDF include mailing evidence separately from the legacy owner field", () => {
  const page = readFileSync(new URL("../client/src/pages/RunDetail.tsx", import.meta.url), "utf8");
  const pdf = readFileSync(new URL("./reportPdf.ts", import.meta.url), "utf8");
  assert.ok(page.includes("<TaxMailingDetails mailing={propertyTaxData.taxMailing}"));
  assert.ok(pdf.includes("t?.taxMailing?.recipientName"));
  assert.ok(pdf.includes("t?.taxMailing?.addressLines"));
  assert.ok(!pdf.includes("Per Cook County Treasurer mailing record"));
});

test("the bill's mailing address is compared with the County's, however each one writes it", () => {
  const bill = parseTreasurerMailing(page("EXAMPLE OWNER\n1200 N SAMPLE AVE\nCHICAGO, IL 60607-1234"));
  const county = (mailAddress: string | null) => ({ mailTo: "OWNER EXAMPLE", mailAddress });
  assert.equal(compareMailing(bill, county("1200 NORTH SAMPLE AVENUE #2, CHICAGO, IL, 60607")).same, true);
  assert.equal(compareMailing(bill, county("1210 N SAMPLE AVE, CHICAGO, IL, 60607")).same, false);
  assert.equal(compareMailing(bill, county("PO BOX 12, CHICAGO, IL, 60607")).same, false);
  assert.equal(compareMailing(bill, county(null)).same, null);
  assert.equal(compareMailing(null, county("1200 N SAMPLE AVE, CHICAGO, IL, 60607")).same, null);
});
