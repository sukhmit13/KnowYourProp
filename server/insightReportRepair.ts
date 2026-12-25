/** Fix a rejected insight draft without paying for a whole new report. */

/** Character caps, mirroring LIMITS in insightReportTemplate.ts, found by path. */
const CAPS: Array<[RegExp, number]> = [
  [/^property_line$/, 160], [/^our_take\.headline$/, 100], [/^our_take\.body$/, 420],
  [/^metadata\.(last_sold\.date|property_taxes\.year)$/, 20],
  [/^findings\.\d+\.title$/, 90], [/^findings\.\d+\.body$/, 270],
  [/^steps\.\d+\.title$/, 60], [/^steps\.\d+\.body$/, 230],
  [/^sources$/, 420],
];

export type LongField = { path: string; max: number; text: string };

export function overLengthFields(content: unknown, path = ""): LongField[] {
  if (typeof content === "string") {
    const max = CAPS.find(([pattern]) => pattern.test(path))?.[1];
    return max && content.length > max ? [{ path, max, text: content }] : [];
  }
  if (!content || typeof content !== "object") return [];
  return Object.entries(content).flatMap(([key, value]) => overLengthFields(value, path ? `${path}.${key}` : key));
}

export function shortenPrompt(fields: LongField[]) {
  const asks = fields.map(f => ({ path: f.path, target_characters: Math.floor(f.max * 0.7), text: f.text }));
  return "Shorten each text below to its target_characters or fewer. Keep every number, name, date and qualification "
    + "such as \"unconfirmed\" or \"listing claim\"; cut repetition and secondary detail instead. Add no new facts. "
    + "Return only a JSON object mapping each path to its new text.\n" + JSON.stringify(asks);
}

/** Applies only the paths that were asked for; anything else in the reply is ignored. */
export function applyShortened(content: any, fields: LongField[], reply: Record<string, unknown>) {
  for (const { path } of fields) {
    const next = reply[path];
    if (typeof next !== "string" || !next.trim()) continue;
    const keys = path.split(".");
    const last = keys.pop()!;
    keys.reduce((node, key) => node[key], content)[last] = next.trim();
  }
  return content;
}

/** Title cards are exception-only, so with nothing flagged they are simply removed
 * (as long as the report keeps its minimum of four findings). */
export function dropUnflaggedTitleFindings(content: any) {
  if (content?.metadata?.title_status?.flagged !== false || !Array.isArray(content.findings)) return content;
  const kept = content.findings.filter((f: any) => !/\btitle\b|\bforeclosure\b|\bliens?\b/i.test(String(f?.title ?? "")));
  if (kept.length >= 4) content.findings = kept;
  return content;
}
