import type Anthropic from "@anthropic-ai/sdk";
import { assistantSectionText, readAssistantSection, type AssistantSection } from "../shared/reportAssistantContext";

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
): Promise<string> {
  const history = [...messages];
  // Bound model calls, not source rows. If a question needs more reading than
  // fits, fail explicitly rather than answering from an unacknowledged fragment.
  for (let round = 0; round < 12; round++) {
    const response = await client.messages.create({
      model: process.env.REPORT_CHAT_MODEL || "claude-sonnet-4-5-20250929",
      max_tokens: 4096,
      system,
      messages: history,
      tools: [REPORT_SECTION_TOOL],
    });
    if (response.stop_reason === "max_tokens") throw new ReportAssistantReadError("The assistant response was incomplete. Please ask a narrower question.");
    const calls = response.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
    if (!calls.length) {
      const text = response.content.filter((block): block is Anthropic.TextBlock => block.type === "text").map(b => b.text).join("\n").trim();
      if (!text) throw new ReportAssistantReadError("The assistant returned no answer.");
      return text;
    }
    history.push({ role: "assistant", content: response.content });
    history.push({ role: "user", content: calls.map(call => {
      const input = call.input as { id?: string; offset?: number };
      return {
        type: "tool_result" as const,
        tool_use_id: call.id,
        content: JSON.stringify(call.name === "read_report_section"
          ? readAssistantSection(sections, input.id ?? "", input.offset)
          : { error: "Unknown tool" }),
      };
    }) });
  }
  throw new ReportAssistantReadError("This question needs more report data than fits in one answer. Please narrow it to a section or subsection.");
}
