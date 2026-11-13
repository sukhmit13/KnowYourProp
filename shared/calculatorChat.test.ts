import assert from "node:assert/strict";
import test from "node:test";
import { assertCalculatorProposalCurrent, makeCalculatorProposal, validCalculatorValue, validateCalculatorState, type CalculatorChatState } from "./calculatorChat";
import { answerReportQuestion } from "../server/reportAssistant";

const state: CalculatorChatState = { runId: 42, values: { purchasePrice: 475000, annualRent: 36000, monthlyHoa: null, annualTaxes: 6000, annualNoi: null } };
test("proposals are explicit deltas, preserve zero, and do not mutate the calculator", () => {
  const before = JSON.stringify(state);
  const p = makeCalculatorProposal(state, [{ field: "purchasePrice", value: 450000 }, { field: "monthlyHoa", value: 0 }]);
  assert.deepEqual(p.changes, [{ field: "purchasePrice", before: 475000, value: 450000 }, { field: "monthlyHoa", before: null, value: 0 }]);
  assert.equal(JSON.stringify(state), before);
  assert.doesNotThrow(() => assertCalculatorProposalCurrent(state, p));
});
test("invalid, unsupported, duplicate, and no-op changes fail explicitly", () => {
  for (const changes of [
    [], [{ field: "unknown", value: 1 }], [{ field: "interestRate", value: 5 }],
    [{ field: "monthlyHoa", value: -1 }], [{ field: "monthlyHoa", value: Infinity }],
    [{ field: "monthlyHoa", value: "350" }], [{ field: "purchasePrice", value: 475000 }],
    [{ field: "monthlyHoa", value: 2 }, { field: "monthlyHoa", value: 3 }],
    [{ field: "annualRent", value: 40000 }, { field: "annualNoi", value: 30000 }],
  ]) assert.throws(() => makeCalculatorProposal(state, changes));
});
test("stale approvals and cross-property changes are rejected", () => {
  const p = makeCalculatorProposal(state, [{ field: "purchasePrice", value: 450000 }]);
  assert.throws(() => assertCalculatorProposalCurrent({ ...state, runId: 43 }, p));
  assert.throws(() => assertCalculatorProposalCurrent({ ...state, values: { ...state.values, purchasePrice: 460000 } }, p));
  assert.throws(() => assertCalculatorProposalCurrent({ ...state, values: {} }, p));
  assert.doesNotThrow(() => assertCalculatorProposalCurrent({ ...state, values: { ...state.values, annualTaxes: 6500 } }, p));
});
test("state validation is property-scoped and respects percentages, terms and signed NOI", () => {
  assert.ok(validateCalculatorState(state, 42));
  assert.ok(!validateCalculatorState(state, 43));
  assert.ok(!validateCalculatorState({ runId: 42, values: { __proto__: null, bogus: 1 } }, 42));
  assert.ok(!validCalculatorValue("interestRate", 101));
  assert.ok(!validCalculatorValue("businessTerm", 0));
  assert.ok(validCalculatorValue("annualNoi", -12000));
  assert.ok(!validCalculatorValue("annualRent", -12000));
});
test("assistant proposes rather than applies, with exact user-message evidence", async () => {
  const responses: any[] = [
    { content: [{ type: "tool_use", id: "proposal-1", name: "propose_calculator_update", input: {
      evidenceQuote: "Rent is $3,200 per month", changes: [{ field: "annualRent", value: 38400 }],
    } }], stop_reason: "tool_use" },
    { content: [{ type: "text", text: "Review the changes and choose Apply changes. Nothing has changed yet." }], stop_reason: "end_turn" },
  ];
  let proposal: any;
  const requests: any[] = [];
  const client: any = { messages: { create: async (input: any) => { requests.push(input); return responses.shift(); } } };
  await answerReportQuestion(client, "system", [{ role: "user", content: "Rent is $3,200 per month" }], [], {
    state, latestUserMessage: "Rent is $3,200 per month", onProposal: value => { proposal = value; },
  });
  if (!process.env.REPORT_CHAT_MODEL) {
    assert.equal(requests[0].model, "claude-sonnet-5-5");
    assert.deepEqual(requests[0].thinking, { type: "between_tools" });
    assert.deepEqual(requests[0].output_config, { effort: "medium" });
  }
  assert.equal(proposal.changes[0].value, 38400);
  assert.equal(state.values.annualRent, 36000);
  assert.match(requests[1].messages[2].content[0].content, /"applied":false/);
});
test("unquoted or source-derived assumptions are not returned as actionable proposals", async () => {
  let round = 0, proposal: any;
  const client: any = { messages: { create: async () => ++round === 1
    ? { content: [{ type: "tool_use", id: "bad", name: "propose_calculator_update", input: { evidenceQuote: "listing says 350", changes: [{ field: "monthlyHoa", value: 350 }] } }], stop_reason: "tool_use" }
    : { content: [{ type: "text", text: "Please specify the HOA amount." }], stop_reason: "end_turn" } } };
  await answerReportQuestion(client, "system", [{ role: "user", content: "Explain my cash flow" }], [], {
    state, latestUserMessage: "Explain my cash flow", onProposal: p => { proposal = p; },
  });
  assert.equal(proposal, undefined);
});
test("comparison and saved-only chat do not expose a calculator editing tool", async () => {
  const client: any = { messages: { create: async (input: any) => {
    assert.deepEqual(input.tools.map((t: any) => t.name), ["read_report_section"]);
    return { content: [{ type: "text", text: "Open the property's calculator to edit." }], stop_reason: "end_turn" };
  } } };
  await answerReportQuestion(client, "system", [{ role: "user", content: "Set rent" }], []);
});
