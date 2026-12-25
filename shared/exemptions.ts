export const EXEMPTION_TYPES = [
  ["homeowner", "Homeowner"],
  ["longtimeHomeowner", "Longtime homeowner"],
  ["senior", "Senior"],
  ["seniorFreeze", "Senior freeze"],
  ["disabledPersons", "Persons with disabilities"],
  ["disabledVeterans", "Disabled veteran"],
  ["returningVeterans", "Returning veteran"],
  ["wwiiVeterans", "WWII veteran"],
  ["homeImprovement", "Home improvement"],
] as const;

export type ExemptionField = typeof EXEMPTION_TYPES[number][0];
export type ExemptionReceiptStatus = "received" | "not_received" | "unknown";
export type ExemptionRecord = { year: string } & Partial<Record<ExemptionField, number | null>> & {
  /** Dollars on that year's bill, from the Assessor's tax database. Zero means none on the bill. */
  billed?: Partial<Record<ExemptionField, number>>;
  // Optional for compatibility with older saved responses. A missing amount is
  // never a negative receipt finding.
  receiptStatus?: Partial<Record<ExemptionField, ExemptionReceiptStatus>>;
};

const published = (amount: number | null | undefined): amount is number => typeof amount === "number" && Number.isFinite(amount) && amount >= 0;

/** The amount on the Assessor's page. Where the page gives none, the amount on the bill, unless the page says "No". */
export function exemptionAmount(record: ExemptionRecord, field: ExemptionField): number | null {
  const amount = record[field];
  if (published(amount)) return amount;
  const billed = record.billed?.[field];
  return billed && record.receiptStatus?.[field] !== "not_received" ? billed : null;
}

/** Adds the bill's exemptions to the page's years. Either source may be missing. */
export function mergeExemptions(page: ExemptionRecord[] | null, bills: Array<{ year: string; amounts: Partial<Record<ExemptionField, number>> }> | null): ExemptionRecord[] | null {
  if (!page && !bills) return null;
  const years = new Map((page ?? []).map(record => [record.year, record]));
  for (const { year, amounts } of bills ?? []) years.set(year, { ...(years.get(year) ?? { year }), billed: amounts });
  return Array.from(years.values()).sort((a, b) => Number(b.year) - Number(a.year));
}

export function exemptionReceived(record: ExemptionRecord, field: ExemptionField) {
  return record.receiptStatus?.[field] === "received"
    || (exemptionAmount(record, field) ?? 0) > 0;
}

export function formatExemptionValue(record: ExemptionRecord, field: ExemptionField) {
  const amount = exemptionAmount(record, field);
  if (amount !== null) {
    return amount.toLocaleString("en-US", { style: "currency", currency: "USD",
      minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (exemptionReceived(record, field)) return "Received — amount not published";
  if (record.receiptStatus?.[field] === "not_received") return "Not received";
  if (record.billed?.[field] === 0) return "None on the bill";
  return "Not reported";
}

/** True only when the bill is on file, carried no exemption, and the Assessor's page reports none. */
export const noneOnBill = (record: ExemptionRecord | null) =>
  !!record?.billed && !EXEMPTION_TYPES.some(([key]) => exemptionReceived(record, key));

export function exemptionAmountSummary(record: ExemptionRecord | null) {
  if (!record) return "Not reported";
  const received = EXEMPTION_TYPES.filter(([key]) => exemptionReceived(record, key));
  if (!received.length) return noneOnBill(record) ? "None" : "Not reported";
  if (received.some(([key]) => exemptionAmount(record, key) === null)) {
    return "Amount not published";
  }
  return received.reduce((sum, [key]) => sum + exemptionAmount(record, key)!, 0)
    .toLocaleString("en-US", { style: "currency", currency: "USD",
      minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
