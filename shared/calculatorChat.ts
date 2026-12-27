/** Explicit, numeric user assumptions only. Never a public-record write API. */
export const CALCULATOR_CHAT_FIELDS = {
  purchasePrice: { label: "Purchase price", unit: "$", max: 1e12 },
  interestRate: { label: "Mortgage interest rate", unit: "%", max: 100 },
  downPayment: { label: "Down payment", unit: "%", max: 100 },
  annualRent: { label: "Residential rent", unit: "$/year", max: 1e12 },
  annualNoi: { label: "Fully net operating income", unit: "$/year", max: 1e12, signed: true },
  annualTaxes: { label: "Property tax assumption", unit: "$/year", max: 1e12 },
  annualInsurance: { label: "Insurance assumption", unit: "$/year", max: 1e12 },
  monthlyHoa: { label: "HOA / condo dues", unit: "$/month", max: 1e9 },
  commercialRent: { label: "Commercial rent", unit: "$/year", max: 1e12 },
  otherIncome: { label: "Other property income", unit: "$/year", max: 1e12 },
  vacancyResidential: { label: "Residential vacancy", unit: "%", max: 100 },
  vacancyCommercial: { label: "Commercial vacancy", unit: "%", max: 100 },
  managementPct: { label: "Management expense", unit: "%", max: 100 },
  repairs: { label: "Repairs", unit: "$/year", max: 1e12 },
  utilities: { label: "Utilities", unit: "$/year", max: 1e12 },
  reservesPerUnit: { label: "Reserves per unit", unit: "$/year", max: 1e12 },
  businessPrice: { label: "Business purchase price", unit: "$", max: 1e12 },
  realEstatePrice: { label: "Real-estate purchase price", unit: "$", max: 1e12 },
  businessDown: { label: "Business down payment", unit: "%", max: 100 },
  businessTerm: { label: "Business loan term", unit: "years", max: 100, min: 1 },
  businessRate: { label: "Business loan interest rate", unit: "%", max: 100 },
  realEstateDown: { label: "Real-estate down payment", unit: "%", max: 100 },
  realEstateTerm: { label: "Real-estate loan term", unit: "years", max: 100, min: 1 },
  realEstateRate: { label: "Real-estate loan interest rate", unit: "%", max: 100 },
  businessRevenue: { label: "Business revenue", unit: "$/year", max: 1e12 },
  businessExpenseRatio: { label: "Business operating expense ratio", unit: "%", max: 100 },
  cogs: { label: "Cost of goods sold", unit: "$/year", max: 1e12 },
  payroll: { label: "Payroll", unit: "$/year", max: 1e12 },
  otherBusinessExpenses: { label: "Other business expenses", unit: "$/year", max: 1e12 },
  ownerSalary: { label: "Owner salary add-back", unit: "$/year", max: 1e12 },
  ownerPersonal: { label: "Owner personal expense add-back", unit: "$/year", max: 1e12 },
  oneTimeItems: { label: "One-time expense add-back", unit: "$/year", max: 1e12 },
  managerSalary: { label: "Replacement manager salary", unit: "$/year", max: 1e12 },
  leasedOccupancy: { label: "Business occupancy expense", unit: "$/year", max: 1e12 },
  leasedSpaceRent: { label: "Rent from leased space", unit: "$/year", max: 1e12 },
  daycareRevenue: { label: "Daycare revenue", unit: "$/year", max: 1e12 },
  daycareExpense: { label: "Daycare operating expenses", unit: "$/year", max: 1e12 },
} as const;
export type CalculatorChatField = keyof typeof CALCULATOR_CHAT_FIELDS;
export interface CalculatorChatState {
  runId: number;
  values: Partial<Record<CalculatorChatField, number | null>>;
}
export interface CalculatorChatProposal {
  runId: number;
  changes: { field: CalculatorChatField; before: number | null; value: number }[];
}
export interface CalculatorChatController {
  getState(): CalculatorChatState;
  apply(proposal: CalculatorChatProposal): Promise<void>;
}
export function validCalculatorValue(field: string, value: unknown): value is number {
  if (!Object.prototype.hasOwnProperty.call(CALCULATOR_CHAT_FIELDS, field) || typeof value !== "number" || !Number.isFinite(value)) return false;
  const rule = CALCULATOR_CHAT_FIELDS[field as CalculatorChatField] as { max: number; min?: number; signed?: boolean };
  return value >= (rule.signed ? -rule.max : rule.min ?? 0) && value <= rule.max;
}
export function validateCalculatorState(state: unknown, runId: number): state is CalculatorChatState {
  if (!state || typeof state !== "object") return false;
  const s = state as CalculatorChatState;
  return s.runId === runId && !!s.values && typeof s.values === "object" && !Array.isArray(s.values)
    && Object.entries(s.values).every(([field, value]) => Object.prototype.hasOwnProperty.call(CALCULATOR_CHAT_FIELDS, field) && (value === null || validCalculatorValue(field, value)));
}
export function makeCalculatorProposal(state: CalculatorChatState, input: unknown): CalculatorChatProposal {
  if (!Array.isArray(input) || !input.length || input.length > 15) throw new Error("Choose between 1 and 15 supported calculator inputs.");
  const seen = new Set<string>();
  const changes = input.map(item => {
    const { field, value } = item ?? {};
    if (typeof field !== "string" || seen.has(field) || !Object.prototype.hasOwnProperty.call(state.values, field) || !validCalculatorValue(field, value)) {
      throw new Error("The requested input is invalid or unavailable in this calculator mode.");
    }
    seen.add(field);
    return { field: field as CalculatorChatField, before: state.values[field as CalculatorChatField] ?? null, value };
  }).filter(change => change.before !== change.value);
  if (!changes.length) throw new Error("These values already match the calculator.");
  if (seen.has("annualRent") && seen.has("annualNoi")) throw new Error("Choose rent-based income or a fully net NOI override, not both.");
  if (seen.has("annualNoi") && ["commercialRent", "otherIncome", "vacancyResidential", "vacancyCommercial", "managementPct", "repairs", "utilities", "reservesPerUnit"].some(field => seen.has(field))) {
    throw new Error("A fully net NOI override replaces the income build-up. Propose either that override or income/expense inputs, not both.");
  }
  return { runId: state.runId, changes };
}
export function assertCalculatorProposalCurrent(state: CalculatorChatState, proposal: CalculatorChatProposal) {
  if (proposal.runId !== state.runId || !Array.isArray(proposal.changes) || !proposal.changes.length) throw new Error("This proposal belongs to another property or is no longer available.");
  const fresh = makeCalculatorProposal(state, proposal.changes);
  if (fresh.changes.length !== proposal.changes.length || proposal.changes.some(c => state.values[c.field] !== c.before)) {
    throw new Error("Calculator inputs changed after this proposal. Ask the assistant for an updated proposal.");
  }
}
