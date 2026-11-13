import assert from "node:assert/strict";
import test from "node:test";
import { REPORT_LOGIC_MASTER_PROMPT } from "./reportLogic";
import { buildPropertyInsightContentPrompt, buildPropertyInsightPrompt } from "./reportPromptBuilder";
import { renderInsightReport, validateInsightReportContent } from "../insightReportTemplate";

const context = {
  property_id: "fixture-property",
  report_id: "fixture-report",
  property_snapshot: { address: "Example property" },
  sections: {},
};

test("both prompt paths require source tracing, context checks, and final wording review", () => {
  for (const prompt of [buildPropertyInsightContentPrompt(context), buildPropertyInsightPrompt(context)]) {
    for (const instruction of [
      "1. Source trace:", "2. Context cross-check:", "3. Final wording audit:",
      "NOT new external searches or", "not independent corroboration",
      "Name only sources actually used", "Never invent missing provenance",
    ]) assert.ok(prompt.includes(instruction), `Missing safeguard: ${instruction}`);
  }
});

test("unit-count guidance distinguishes county, listing, and issued City evidence", () => {
  for (const instruction of [
    "County records may lag changes", "Neither source",
    "An application for a certificate is not an issued certificate",
    "For a condo unit, distinguish the subject unit from the whole building",
    "electrical/sign/express permit", "any later conflicting evidence",
  ]) assert.ok(REPORT_LOGIC_MASTER_PROMPT.includes(instruction), instruction);
});

test("both prompt paths require interpretation rather than fact-only summaries", () => {
  for (const prompt of [buildPropertyInsightContentPrompt(context), buildPropertyInsightPrompt(context)]) {
    for (const instruction of [
      "INSIGHT, NOT JUST EXTRACTION",
      "evidence -> interpretation -> buyer consequence",
      "A supported\ninterpretation need not appear verbatim in a source",
      "do not demand a verbatim source for an analytical",
      "The supported implication is essential, not optional",
      "Do not invent a causal explanation, future outcome, or missing input",
    ]) assert.ok(prompt.includes(instruction), `Missing insight instruction: ${instruction}`);
  }
});

test("content contract preserves saved-report keys while renaming the displayed summary", () => {
  const prompt = buildPropertyInsightContentPrompt(context);
  assert.ok(prompt.includes('"our_take": {'));
  assert.ok(prompt.includes("THE TAKEAWAY RULES"));
  assert.ok(prompt.includes("before the metadata strip and findings"));
  assert.ok(!prompt.includes("OUR TAKE RULES"));
  assert.ok(prompt.includes('"property_id": "fixture-property"'));
});

test("missing records are not presented as clean assets or confirmed defects", () => {
  for (const instruction of [
    "Missing, failed, or incomplete retrievals do not establish a clean asset",
    "Missing data is not a negative property fact",
    "never as a confirmed red risk",
    'render "Not confirmed" or "—"',
  ]) assert.ok(REPORT_LOGIC_MASTER_PROMPT.includes(instruction), instruction);
});

test("saved content still validates and renders The Takeaway above the findings", () => {
  const content = validateInsightReportContent({
    property_line: "Illustrative property — not a live report",
    our_take: { headline: "Confirm the legal unit count", body: "The supplied records differ. Obtain a property-matched City determination." },
    metadata: {
      last_sold: { value: "Not confirmed" },
      zoning: { value: "Not confirmed" },
      property_taxes: { value: "Not confirmed" },
      title_status: { value: "Not confirmed", flagged: false },
      landmark: { value: "Not confirmed" },
    },
    findings: Array.from({ length: 6 }, () => ({
      status: "yellow", title: "Fixture finding", body: "Illustrative test content only.",
    })),
    steps: Array.from({ length: 3 }, () => ({ title: "Confirm the source", body: "Illustrative test action." })),
    sources: "Illustrative fixture; no live sources checked.",
  });
  const html = renderInsightReport("Example property", "November 13, 2026", content);
  assert.ok(html.includes('<div class="takelbl">THE TAKEAWAY</div>'));
  assert.ok(!html.includes("OUR TAKE"));
  assert.ok(html.indexOf("THE TAKEAWAY") < html.indexOf('<div class="strip">'));
  assert.ok(html.indexOf("THE TAKEAWAY") < html.indexOf('<div class="cards">'));
});
