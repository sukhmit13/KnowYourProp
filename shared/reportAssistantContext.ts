export interface AssistantSection {
  id: string;
  title: string;
  data: unknown;
}

/** Keep source payloads intact: no top-three rows, collapsed-state filters or prose-only summaries. */
export function reportAssistantSections(sources: Record<string, unknown>): AssistantSection[] {
  return Object.entries(sources).map(([title, data], index) => ({
    id: `section-${index + 1}`,
    title,
    data: data === undefined ? null : JSON.parse(JSON.stringify(data, (_key, value) => value === undefined ? null : value)),
  }));
}

export function assistantSectionText(section: AssistantSection): string {
  return section.data == null
    ? "[UNAVAILABLE / NOT LOADED / NOT APPLICABLE — not evidence of absence. Do not infer an empty result.]"
    : JSON.stringify(section.data, (_key, value) => value === undefined ? null : value, 2);
}

/** Small pages preserve full access without placing the entire report in every model prompt. */
export function readAssistantSection(sections: AssistantSection[], id: string, offset = 0) {
  const section = sections.find(s => s.id === id);
  if (!section) return { error: "Unknown section. Use an id from the section index." };
  const text = assistantSectionText(section);
  const start = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const end = Math.min(start + 16000, text.length);
  return { title: section.title, text: text.slice(start, end), offset: start, nextOffset: end < text.length ? end : null, totalCharacters: text.length };
}

/** User answers are context and intent, never verified property facts. */
export function questionnaireContext(run: {
  lastRole?: unknown; lastTransactionType?: unknown; lastEntityType?: unknown; lastProjectType?: unknown;
  lastFreeformDescription?: unknown; lastReferralNeeds?: unknown; reportContext?: unknown;
}) {
  const rc = run.reportContext as Record<string, unknown> | null;
  const saved = (rc?.funnelAnswers ?? {}) as Record<string, unknown>;
  return {
    evidenceType: "User-provided questionnaire answers and deal assumptions, not verified public records",
    role: run.lastRole ?? saved.role ?? null,
    transactionType: run.lastTransactionType ?? saved.transactionType ?? null,
    entityType: run.lastEntityType ?? saved.entityType ?? null,
    projectType: run.lastProjectType ?? saved.projectType ?? rc?.projectType ?? null,
    freeformDescription: run.lastFreeformDescription ?? saved.freeformDescription ?? null,
    referralNeeds: run.lastReferralNeeds ?? saved.referralNeeds ?? null,
    savedReportInputs: rc,
  };
}
