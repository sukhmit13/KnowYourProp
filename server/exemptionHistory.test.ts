import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseExemptionHistory, parseExemptionValue } from "./exemptionHistory";
import { EXEMPTION_TYPES, exemptionReceived, exemptionAmountSummary, formatExemptionValue } from "../shared/exemptions";

// Representative Assessor div-table markup. These are regression fixtures,
// not a live verification of the user's parcel.
function page(rows: string[][]) {
  const cells = (values: string[]) => values.map(value =>
    `<div class="col-xs-2"><span>${value}</span></div>`).join("");
  return `<section class="detail-exemption--status">
    <div class="row pt-header equal-height">${cells(["Year", "Homeowner", "Senior", "Disabled Persons"])}</div>
    ${rows.map(row => `<div class="row pt-body equal-height">${cells(row)}</div>`).join("")}
  </section>`;
}

test("preserves affirmative receipt independently of an unpublished dollar amount", () => {
  assert.deepEqual(parseExemptionValue("<span> Yes&nbsp; </span>"), { amount: null, status: "received" });
  assert.deepEqual(parseExemptionValue("No"), { amount: null, status: "not_received" });
  for (const raw of ["", "—", "-", "N/A", "Pending", "No data available", "2025 pending"]) {
    assert.deepEqual(parseExemptionValue(raw), { amount: null, status: "unknown" });
  }
  assert.deepEqual(parseExemptionValue("$0.00"), { amount: 0, status: "unknown" });
});

test("the reported four-year example retains statuses, cents, and year-specific disability evidence", () => {
  const records = parseExemptionHistory(page([
    ["2022", "$703.50", "$562.80", "$140.70"],
    ["2023", "$701.60", "$561.28", "$140.32"],
    ["2024", "Yes", "Yes", "N/A"],
    ["2025", "Yes", "Yes", "N/A"],
  ]));
  assert.deepEqual(records.map(row => row.year), ["2025", "2024", "2023", "2022"]);
  for (const row of records.slice(0, 2)) {
    assert.equal(row.homeowner, null);
    assert.equal(row.senior, null);
    assert.equal(exemptionReceived(row, "homeowner"), true);
    assert.equal(exemptionReceived(row, "senior"), true);
    assert.equal(formatExemptionValue(row, "homeowner"), "Received — amount not published");
    assert.equal(exemptionAmountSummary(row), "Amount not published");
  }
  assert.equal(formatExemptionValue(records[2], "homeowner"), "$701.60");
  assert.equal(formatExemptionValue(records[2], "senior"), "$561.28");
  assert.equal(formatExemptionValue(records[2], "disabledPersons"), "$140.32");
  assert.equal(formatExemptionValue(records[3], "homeowner"), "$703.50");
  assert.equal(formatExemptionValue(records[3], "senior"), "$562.80");
  assert.equal(formatExemptionValue(records[3], "disabledPersons"), "$140.70");
  assert.equal(formatExemptionValue(records[0], "disabledPersons"), "Not reported");
  assert.equal(formatExemptionValue(records[1], "disabledPersons"), "Not reported");
});

test("status-only histories still produce visible columns and the correct receipt count", () => {
  const [record] = parseExemptionHistory(page([["2025", "Yes", "Yes", "No"]]));
  const received = EXEMPTION_TYPES.filter(([key]) => exemptionReceived(record, key));
  assert.deepEqual(received.map(([key]) => key), ["homeowner", "senior"]);
  const saved = JSON.parse(JSON.stringify(record));
  assert.equal(formatExemptionValue(saved, "senior"), "Received — amount not published");
});

test("maps reordered and hyphenated headers without assigning long-time receipt to ordinary homeowner", () => {
  const html = page([["2025", "Yes", "No", "$140.32"]])
    .replace(">Homeowner<", ">Long-Time Homeowner<")
    .replace(">Senior<", ">Homeowner<");
  const [record] = parseExemptionHistory(html);
  assert.equal(exemptionReceived(record, "longtimeHomeowner"), true);
  assert.equal(exemptionReceived(record, "homeowner"), false);
  assert.equal(record.receiptStatus?.homeowner, "not_received");
});

test("older saved records keep their numeric values without inventing receipt for missing cells", () => {
  const [record] = parseExemptionHistory(page([["2023", "$701.60", "$561.28", ""]]));
  delete record.receiptStatus;
  assert.equal(formatExemptionValue(record, "homeowner"), "$701.60");
  assert.equal(exemptionReceived(record, "homeowner"), true);
  assert.equal(formatExemptionValue(record, "disabledPersons"), "Not reported");
  assert.equal(exemptionAmountSummary(record), "$1,262.88");
  record.senior = null;
  record.receiptStatus = { senior: "received" };
  assert.equal(exemptionAmountSummary(record), "Amount not published");
});

test("does not scrape unrelated Yes/No fields or omit history beyond a fixed character window", () => {
  assert.deepEqual(parseExemptionHistory('<div class="row pt-body">2025 Yes Yes</div>'), []);
  const html = page([["2025", "Yes", "Yes", "No"]]).replace(
    '<div class="row pt-body', `<!-- ${"padding ".repeat(2500)} --><div class="row pt-body`);
  assert.equal(parseExemptionHistory(html)[0].receiptStatus?.homeowner, "received");
});

test("the report uses receipt-aware counts, columns and cell text instead of numeric-only dashes", () => {
  const source = readFileSync(new URL("../client/src/pages/RunDetail.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("exemptionReceived(currentExemptionRecord, key)"));
  assert.ok(source.includes("exemptionRecords.some((row) => exemptionReceived(row, key))"));
  assert.ok(source.includes("formatExemptionValue(row, key)"));
  assert.ok(source.includes("exemptionAmountSummary(currentExemptionRecord)"));
  assert.ok(!source.includes("Recorded EAV reduction"));
  const pdf = readFileSync(new URL("./reportPdf.ts", import.meta.url), "utf8");
  assert.ok(pdf.includes("esc(formatExemptionValue(row, key))"));
  assert.ok(pdf.includes("exemptionReceived(history, key)"));
});
