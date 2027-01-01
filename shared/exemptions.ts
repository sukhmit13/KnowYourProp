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

export const EXEMPTIONS_URL = "https://www.cookcountyassessoril.gov/exemptions";
/** The County's list of online filings. Each tax year has its own form, and they come and go, so no form is named here. */
export const EXEMPTION_FILING_URL = "https://propertytaxfilings.cookcountyil.gov/Pub/AvailableFilings";
export const SENIOR_FREEZE_URL = "https://www.cookcountyassessoril.gov/senior-freeze-exemption";
/** Most a household can earn and still get the senior freeze, by tax year (35 ILCS 200/15-172, as amended by Public Act 104-0452). */
const SENIOR_FREEZE_INCOME: Record<number, number> = { 2025: 65_000, 2026: 75_000, 2027: 77_000, 2028: 79_000 };
export const seniorFreezeIncome = (taxYear: number): number | null => SENIOR_FREEZE_INCOME[taxYear] ?? null;

/** The freeze's requirements in one line. After the last year on file it gives no figure rather than an old one. */
export function seniorFreezeRule(taxYear: number): string {
  const limit = seniorFreezeIncome(taxYear), next = seniorFreezeIncome(taxYear + 1), usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const income = limit === null ? "a household income under the State's limit"
    : `a total household income of ${usd(limit)} or less for tax year ${taxYear}, counted from ${taxYear - 1} income`;
  return `65 or older, with ${income}. You apply every year.${limit !== null && next !== null && next !== limit ? ` The limit is ${usd(next)} for tax year ${taxYear + 1}.` : ""}`;
}

/** Who can get each owner exemption. The same for every home, so every report shows the same lines. */
export const exemptionRules = (taxYear: number): Array<{ name: string; rule: string }> => [
  { name: "Homeowner", rule: "It has to be your main home." },
  { name: "Senior", rule: "Your main home, and you're 65 or older." },
  { name: "Senior freeze", rule: seniorFreezeRule(taxYear) },
  { name: "Veteran or disability", rule: "Each has its own rules, listed on the Assessor's page." },
  { name: "Can you combine them?", rule: "Yes. An owner who meets the rules can get the homeowner, senior and senior freeze exemptions together." },
];

/** County class 2 with a home on it. Land and garages have no owner exemptions. */
export const ownerExemptionsApply = (propertyClass: string | null | undefined) =>
  /^2/.test(String(propertyClass ?? "")) && !/^(200|201|224|236|239|240|241)/.test(String(propertyClass));
