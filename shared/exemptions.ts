export const EXEMPTION_TYPES = [
  ["homeowner", "Homeowner"],
  ["longtimeHomeowner", "Longtime homeowner"],
  ["senior", "Senior"],
  ["seniorFreeze", "Senior freeze"],
  ["disabledPersons", "Persons with disabilities"],
  ["disabledVeterans", "Disabled veteran"],
  ["returningVeterans", "Returning veteran"],
  ["homeImprovement", "Home improvement"],
] as const;

export type ExemptionField = typeof EXEMPTION_TYPES[number][0];
export type ExemptionReceiptStatus = "received" | "not_received" | "unknown";
export type ExemptionRecord = { year: string } & Record<ExemptionField, number | null> & {
  // Optional for compatibility with older saved responses. A missing amount is
  // never a negative receipt finding.
  receiptStatus?: Partial<Record<ExemptionField, ExemptionReceiptStatus>>;
};

export function exemptionReceived(record: ExemptionRecord, field: ExemptionField) {
  return record.receiptStatus?.[field] === "received"
    || (typeof record[field] === "number" && record[field]! > 0);
}

export function formatExemptionValue(record: ExemptionRecord, field: ExemptionField) {
  const amount = record[field];
  if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) {
    return amount.toLocaleString("en-US", { style: "currency", currency: "USD",
      minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (exemptionReceived(record, field)) return "Received — amount not published";
  if (record.receiptStatus?.[field] === "not_received") return "Not received";
  return "Not reported";
}

export function exemptionAmountSummary(record: ExemptionRecord | null) {
  if (!record) return "Not reported";
  const received = EXEMPTION_TYPES.filter(([key]) => exemptionReceived(record, key));
  if (!received.length) return "Not reported";
  if (received.some(([key]) => record[key] == null || !Number.isFinite(record[key]))) {
    return "Amount not published";
  }
  return received.reduce((sum, [key]) => sum + record[key]!, 0)
    .toLocaleString("en-US", { style: "currency", currency: "USD",
      minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
