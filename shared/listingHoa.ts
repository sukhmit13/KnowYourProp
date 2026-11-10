/** Listing dues are seller claims, never inferred from price, taxes, or location. */
export interface ListingHoaDues {
  amount: number;
  frequency: "monthly" | "quarterly" | "annually";
  raw: string;
}

export function normalizeListingHoa(value: unknown): { dues: ListingHoaDues; monthly: number } | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<ListingHoaDues>;
  if (typeof v.amount !== "number" || !Number.isFinite(v.amount) || v.amount < 0 ||
      typeof v.raw !== "string" || !v.raw.trim() ||
      !["monthly", "quarterly", "annually"].includes(v.frequency ?? "")) return null;
  const divisor = v.frequency === "annually" ? 12 : v.frequency === "quarterly" ? 3 : 1;
  return { dues: { amount: v.amount, frequency: v.frequency!, raw: v.raw.trim() }, monthly: v.amount / divisor };
}

/** Conservative compatibility with saved snapshots that only mention HOA in keyFacts. */
export function activeListingMonthlyHoa(snapshot: {
  status?: string;
  hoaDues?: unknown;
  keyFacts?: string[];
} | null | undefined): number | null {
  if (snapshot?.status !== "active") return null;
  const structured = normalizeListingHoa(snapshot.hoaDues);
  if (structured) return structured.monthly;
  const amounts: number[] = [];
  for (const fact of snapshot.keyFacts ?? []) {
    if (!/\b(?:HOA|condo(?:minium)?|association)\b/i.test(fact) ||
        !/\b(?:dues|fees?|assessments?|HOA)\b/i.test(fact) ||
        /\b(?:special|prior|previous|historical|estimated|estimate|approx|approximately|projected|range)\b/i.test(fact)) continue;
    // Require an explicit dollar amount paired with its cadence; ambiguous
    // amounts, multiple charges, and unstated frequencies remain unknown.
    if ((fact.match(/\$\s*\d/g) ?? []).length !== 1) continue;
    const match = fact.match(/\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(?:(?:\/|per\s+|a\s+|each\s+)\s*)?(monthly|month|mo\b|quarterly|quarter|annually|annual|yearly|year|yr\b)\b/i)
      ?? fact.match(/\b(monthly|quarterly|annually|annual|yearly)\s+(?:HOA|condo(?:minium)?|association)?\s*(?:dues|fees?|assessments?)?\s*[:=]?\s*\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/i)?.map((part, i, all) => i === 1 ? all[2] : i === 2 ? all[1] : part);
    if (!match) continue;
    const amount = Number(match[1].replace(/,/g, ""));
    const period = match[2].toLowerCase();
    amounts.push(amount / (/^q/.test(period) ? 3 : /^(?:a|y)/.test(period) ? 12 : 1));
  }
  const unique = Array.from(new Set(amounts));
  return unique.length === 1 ? unique[0] : null;
}
