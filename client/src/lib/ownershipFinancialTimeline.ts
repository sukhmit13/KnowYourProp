import { filingPresentation } from "@shared/recorderFilingDetails";

export interface FinancialTimelineEvent {
  key: string;
  kind: "sale" | "financing" | "foreclosure";
  ms: number | null;
  date: string;
  label: string;
  amount: number | null;
  amountLabel: string;
  description: string;
  terms: string[];
  status: string;
  targetId: string;
  fullRecord: string;
}

export interface TimelineSale {
  key: string; ms: number; date: string; price: number; targetId: string;
  description: string; fullRecord: string;
  isTransfer?: boolean; status?: string;
}

const token = (value: unknown) => String(value || "record").replace(/[^A-Za-z0-9_-]/g, "-");
const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const has = (value: any, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const original = (loan: any, key: string, fallback: string) =>
  has(loan, key) ? loan[key] : loan.modified ? null : loan[fallback];
const dateInfo = (raw: string | null | undefined) => {
  const ms = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(ms)
    ? { ms, date: new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) }
    : { ms: null, date: "Date not recorded" };
};
const money = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;

function terms(rate: unknown, maturity: unknown, loan: any): string[] {
  const revolving = loan.is_credit_line === true || loan.revolving === true;
  if (!["high", "medium"].includes(loan.extraction_confidence)) return revolving ? ["Revolving line of credit"] : [];
  const output: string[] = [];
  const supportedRate = number(rate);
  if (supportedRate != null) output.push(`${supportedRate}% recorded rate`);
  if (revolving) output.push("Revolving line of credit");
  else if (typeof maturity === "string" && dateInfo(maturity).ms != null) output.push(`Recorded maturity ${dateInfo(maturity).date}`);
  return output;
}

/** Financial history is not a valuation model. Only explicit foreclosure
 * evidence adds secondary context; unrelated claims stay in the filing records. */
export function buildOwnershipFinancialTimeline(input: {
  sales: TimelineSale[]; mortgages: any[]; released: any[]; claims: any[]; releaseDocuments: any[];
}): FinancialTimelineEvent[] {
  const events: FinancialTimelineEvent[] = input.sales.map(sale => ({
    ...sale, kind: "sale", label: sale.isTransfer ? "Transfer recorded" : "Sale recorded", amount: number(sale.price),
    amountLabel: sale.isTransfer ? "Declared transfer amount" : "Declared sale price", terms: [], status: sale.status || "",
  }));
  const seen = new Set<string>();
  for (const loan of input.mortgages) {
    const doc = String(loan.doc_number || loan.documentNumber || "");
    if (!doc || seen.has(doc)) continue;
    seen.add(doc);
    const amount = number(original(loan, "original_amount", "effective_amount"));
    const revolving = loan.is_credit_line === true || loan.revolving === true;
    const rate = original(loan, "original_interest_rate", "effective_interest_rate");
    // Estimates must never be backdated into the original instrument.
    const maturity = has(loan, "original_maturity_date") ? loan.original_maturity_date
      : loan.maturity_source === "estimated" || loan.modified ? null : loan.effective_maturity_date;
    const isReleased = input.released.some(item => String(item.doc_number || item.documentNumber || "") === doc);
    const status = loan.satisfied_by
      ? loan.satisfy_match === "inferred — verify" ? "Release match inferred — verify" : `Released by #${loan.satisfied_by}`
      : loan.resolved_by_sale ? "Prior-owner debt — verify clearance"
      : isReleased ? "Historical instrument — verify status" : "Unreleased instrument — balance unknown";
    const label = revolving ? "Credit line recorded" : loan.purchase_money ? "Purchase financing"
      : loan.cashOutSuspect ? "Possible refinance" : "Mortgage recorded";
    const lender = loan.lender || loan.display_lender || "Lender not identified";
    const targetId = `ownership-debt-${token(doc)}`;
    events.push({
      key: `loan-${doc}`, kind: "financing", ...dateInfo(loan.recording_date || loan.recordingDate),
      label, amount, amountLabel: revolving ? "Maximum indebtedness" : "Original recorded principal",
      description: lender, terms: terms(rate, maturity, loan), status, targetId,
      fullRecord: `${label} · ${amount == null ? "amount not extracted" : money(amount)} · ${lender} · document ${doc}`,
    });
    for (const mod of loan.modifications || []) {
      const modDoc = String(mod.doc_number || "");
      if (!modDoc || seen.has(modDoc)) continue;
      seen.add(modDoc);
      events.push({
        key: `modification-${modDoc}`, kind: "financing", ...dateInfo(mod.recording_date),
        label: "Loan modified", amount: number(mod.new_amount), amountLabel: "Revised recorded principal",
        description: `${lender} · modifies mortgage #${doc}`,
        terms: terms(mod.new_interest_rate, mod.new_maturity_date, {
          ...loan, extraction_confidence: mod.extraction_confidence,
        }),
        status: "Existing loan amended — do not add to its original principal", targetId,
        fullRecord: `Modification #${modDoc} of mortgage #${doc}`,
      });
    }
    const release = input.releaseDocuments.find(row => String(row.documentNumber) === String(loan.satisfied_by));
    if (release && loan.satisfy_match !== "inferred — verify") events.push({
      key: `release-${doc}-${release.documentNumber}`, kind: "financing", ...dateInfo(release.recordedDate || release.recordingDate),
      label: "Mortgage released", amount: null, amountLabel: "",
      description: `Mortgage #${doc} · ${lender}`, terms: [],
      status: `Release #${release.documentNumber} — payoff amount not published`, targetId,
      fullRecord: `Release #${release.documentNumber} of mortgage #${doc}`,
    });
  }
  for (const claim of input.claims) {
    const facts = filingPresentation(claim, claim.extracted);
    const details = claim.extracted?.filing_details;
    const supported = !claim.extracted?.index_only && ["high", "medium"].includes(claim.extracted?.extraction_confidence);
    // Generic liens, judgments and lis pendens are not evidence of foreclosure.
    if (!/foreclos/i.test(facts.title)
      && !(supported && /foreclos/i.test(details?.basis || ""))) continue;
    const doc = String(claim.doc_number || claim.documentNumber || "");
    const status = claim.isReleased ? "Released / dismissed in the available records"
      : claim.isProbablyCleared ? "Historical — disposition requires verification"
      : "Filing recorded — court outcome not confirmed";
    events.push({
      key: `claim-${doc}`, kind: "foreclosure", ...dateInfo(claim.recordingDate || claim.recordedDate),
      label: /foreclos/i.test(facts.title) ? facts.title : "Foreclosure-related litigation notice",
      amount: null, amountLabel: "", description: facts.basis, terms: [], status,
      targetId: `ownership-claim-${token(doc)}`,
      fullRecord: `${facts.title} · ${facts.basis} · document ${doc}`,
    });
  }
  return events.sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity) || a.key.localeCompare(b.key));
}
