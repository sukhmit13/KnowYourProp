import type Anthropic from "@anthropic-ai/sdk";
import { assistantSectionText, readAssistantSection, type AssistantSection } from "../shared/reportAssistantContext";
import { makeCalculatorProposal, type CalculatorChatState, type CalculatorChatProposal } from "../shared/calculatorChat";

export class ReportAssistantReadError extends Error {}

export const REPORT_SECTION_TOOL = {
  name: "read_report_section",
  description: "Read the complete source data for a report section or subsection. Read ALL sections relevant to the question before answering. Follow nextOffset to read later pages; never treat the first page as the full result.",
  input_schema: {
    type: "object" as const,
    properties: { id: { type: "string" }, offset: { type: "integer", minimum: 0 } },
    required: ["id"],
    additionalProperties: false,
  },
};

export function assistantSectionIndex(sections: AssistantSection[]) {
  return sections.map(s => `${s.id}: ${s.title} (${s.data == null ? "unavailable/not loaded" : `${assistantSectionText(s).length} characters`})`).join("\n");
}

export async function answerReportQuestion(
  client: Anthropic,
  system: string,
  messages: Anthropic.MessageParam[],
  sections: AssistantSection[],
  calculator?: { state: CalculatorChatState; latestUserMessage: string; onProposal: (proposal: CalculatorChatProposal) => void },
): Promise<string> {
  const history = [...messages];
  const proposalTool = {
    name: "propose_calculator_update",
    description: "Propose explicit numeric assumptions supplied by the user for confirmation. This NEVER applies changes. Only available fields may be proposed. Clarify ambiguous units, hypothetical scenarios, unsupported fields or conflicting amounts first. Do not extract amounts from report records or assistant messages. Provide an exact quote from the latest user message identifying their supplied values. Convert clearly monthly amounts to annual for annual fields.",
    input_schema: {
      type: "object" as const,
      properties: {
        evidenceQuote: { type: "string" },
        changes: { type: "array", minItems: 1, maxItems: 15, items: {
          type: "object", properties: { field: { type: "string", enum: Object.keys(calculator?.state.values ?? {}) }, value: { type: "number" } },
          required: ["field", "value"], additionalProperties: false,
        } },
      },
      required: ["changes", "evidenceQuote"], additionalProperties: false,
    },
  };
  let proposed: CalculatorChatProposal | undefined;
  const model = process.env.REPORT_CHAT_MODEL || "claude-sonnet-5-5";
  // Sonnet 5.5 enables thinking by default. Between-tool thinking preserves a
  // responsive chat and avoids spending the response budget before answering.
  // Keep explicit overrides compatible with older models.
  const modelSettings = model === "claude-sonnet-5-5"
    ? { thinking: { type: "between_tools" }, output_config: { effort: "medium" } } as Record<string, unknown>
    : {};
  // Bound model calls, not source rows. If a question needs more reading than
  // fits, fail explicitly rather than answering from an unacknowledged fragment.
  for (let round = 0; round < 12; round++) {
    const response = await client.messages.create({
      model,
      max_tokens: 4096,
      ...modelSettings,
      system,
      messages: history,
      tools: calculator && Object.keys(calculator.state.values).length ? [REPORT_SECTION_TOOL, proposalTool] : [REPORT_SECTION_TOOL],
    });
    if (response.stop_reason === "max_tokens") throw new ReportAssistantReadError("The assistant response was incomplete. Please ask a narrower question.");
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (!calls.length) {
      const text = response.content.filter((block): block is Anthropic.TextBlock => block.type === "text").map(b => b.text).join("\n").trim();
      if (!text) throw new ReportAssistantReadError("The assistant returned no answer.");
      if (proposed) calculator?.onProposal(proposed);
      return text;
    }
    history.push({ role: "assistant", content: response.content });
    history.push({ role: "user", content: calls.map(call => {
      const input = call.input as { id?: string; offset?: number };
      return {
        type: "tool_result" as const,
        tool_use_id: call.id,
        content: JSON.stringify((() => {
          if (call.name === "read_report_section") return readAssistantSection(sections, input.id ?? "", input.offset);
          if (call.name !== "propose_calculator_update" || !calculator) return { error: "Unknown tool" };
          try {
            if (proposed) throw new Error("A proposal already exists for this reply. Ask the user to review it.");
            const args = call.input as { changes?: unknown; evidenceQuote?: string };
            if (!args.evidenceQuote?.trim() || !calculator.latestUserMessage.includes(args.evidenceQuote)) {
              throw new Error("Quote the user's explicit values from their latest message. Do not propose report-derived assumptions.");
            }
            proposed = makeCalculatorProposal(calculator.state, args.changes);
            return { proposed, applied: false, instruction: "Ask the user to review the displayed changes and click Apply changes. Nothing has changed. Do not claim the calculator was updated or that values were saved." };
          } catch (error) { return { error: (error as Error).message, applied: false }; }
        })()),
      };
    }) });
  }
  throw new ReportAssistantReadError("This question needs more report data than fits in one answer. Please narrow it to a section or subsection.");
}
