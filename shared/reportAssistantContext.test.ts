import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { assistantSectionText, questionnaireContext, readAssistantSection, reportAssistantSections } from "./reportAssistantContext";
import { answerReportQuestion } from "../server/reportAssistant";

test("all records and nested subsections are retained, including false and zero", () => {
  const rows = Array.from({ length: 1200 }, (_, index) => ({ index, description: "source data ".repeat(10) }));
  const sections = reportAssistantSections({ "Every permit": { nested: { records: rows, hasViolation: false, balance: 0 } }, "Unloaded": undefined });
  let offset = 0;
  let text = "";
  do {
    const page = readAssistantSection(sections, sections[0].id, offset);
    assert.ok("text" in page);
    text += page.text;
    offset = page.nextOffset ?? -1;
  } while (offset >= 0);
  assert.deepEqual(JSON.parse(text).nested.records, rows);
  assert.equal(JSON.parse(text).nested.hasViolation, false);
  assert.equal(JSON.parse(text).nested.balance, 0);
  assert.match(assistantSectionText(sections[1]), /not evidence of absence/);
  assert.ok("error" in readAssistantSection(sections, "not-a-section"));
});

test("questionnaire includes every answer with current run values taking precedence", () => {
  const context = questionnaireContext({
    lastRole: "owner_primary", lastTransactionType: "purchasing", lastProjectType: "Condo",
    lastFreeformDescription: "Live here, rent it later", lastReferralNeeds: ["Lender", "Attorney"],
    reportContext: { funnelAnswers: { role: "investor", projectType: "Retail" }, valuation: { monthlyHoa: 400 } },
  });
  assert.equal(context.role, "owner_primary");
  assert.equal(context.transactionType, "purchasing");
  assert.equal(context.projectType, "Condo");
  assert.equal(context.freeformDescription, "Live here, rent it later");
  assert.deepEqual(context.referralNeeds, ["Lender", "Attorney"]);
  assert.deepEqual(questionnaireContext({ reportContext: { funnelAnswers: { role: "investor" } } }).role, "investor");
  assert.match(context.evidenceType, /not verified/);
});

test("every property-page data hook is represented in the assistant section registry", () => {
  const source = fs.readFileSync("client/src/pages/RunDetail.tsx", "utf8");
  const registry = source.slice(source.indexOf("const getReportSections ="), source.indexOf("// Legacy prose"));
  // The finished list reaches the assistant as professionalRecord, which also covers the list while it is being built.
  assert.match(source, /const professionalRecord = useMemo\(\(\) => finishedProfessionals \?\?/);
  assert.match(registry, /\bprofessionalRecord\b/);
  // The assistant gets the listing only after sales the county does not back are left out.
  assert.match(source, /const listingSnapshot = listingAsShown\(savedListing,/);
  assert.match(registry, /\blistingSnapshot\b/);
  const dataHooks = Array.from(source.matchAll(/const\s*\{\s*data:\s*(\w+)/g), match => match[1]);
  for (const name of dataHooks.filter(name => !["regularRun", "publicRun", "finishedProfessionals", "savedListing"].includes(name))) {
    assert.match(registry, new RegExp(`\\b${name}\\b`), `${name} must not silently disappear from chat context`);
  }
  assert.match(registry, /valuationSnapshotRef.current/);
  assert.match(registry, /questionnaireContext/);
});

test("assistant tool loop reads requested sections before returning the full joined answer", async () => {
  const sections = reportAssistantSections({ "HOA": { monthlyHoa: 425, source: "Listing claim" } });
  let count = 0;
  const client = { messages: { create: async (request: any) => {
    count++;
    if (count === 1) return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "read-1", name: "read_report_section", input: { id: sections[0].id } }] };
    const toolResult = request.messages.at(-1).content[0];
    assert.match(toolResult.content, /425/);
    return { stop_reason: "end_turn", content: [{ type: "text", text: ':::report cite="HOA"' }, { type: "text", text: "Listing HOA dues are $425/month." }] };
  } } };
  const answer = await answerReportQuestion(client as any, "Use source evidence", [{ role: "user", content: "What are my dues?" }], sections);
  assert.match(answer, /425\/month/);
  assert.equal(count, 2);
});

test("chat authenticates report ownership before reading context or saving messages", () => {
  const routes = fs.readFileSync("server/routes.ts", "utf8");
  const chat = routes.slice(routes.indexOf("app.post('/api/report-chat'"), routes.indexOf("// Validate which run IDs"));
  assert.ok(chat.indexOf("const ownedRuns") < chat.indexOf("storage.saveChatMessage"));
  assert.ok(chat.indexOf("const ownedRuns") < chat.indexOf("getPropertyContext"));
  assert.doesNotMatch(chat, /await buildPropertyChatContext/);
  assert.match(chat, /questionnaireContext\(run\)/);
});
