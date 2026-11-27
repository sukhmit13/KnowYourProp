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
  scopeLabel?: string;
  scopeWarning?: string;
  portfolio?: boolean;
}

export interface TimelineSale {
  key: string; ms: number; date: string; price: number; targetId: string;
  description: string; fullRecord: string;
  isTransfer?: boolean; status?: string;
  sharedDeed?: boolean;
}

export function mortgageParcelScope(loan: any): { scopeLabel: string; scopeWarning: string; portfolio: boolean } {
  const pins = Array.isArray(loan.documented_pins)
    ? [...new Set<string>(loan.documented_pins.filter((pin: unknown): pin is string => typeof pin === "string" && /^\d{14}$/.test(pin)))] : [];
  if (loan.blanket === true && pins.length > 1) return {
    scopeLabel: "Portfolio / multi-parcel mortgage*",
    scopeWarning: "* Covers multiple parcels. This address’s share of the total financing is not stated. Do not compare this amount directly with single-parcel borrowing or sale prices.",
    portfolio: true,
  };
  if (loan.blanket === false && pins.length === 1) return {
    scopeLabel: "Single-parcel mortgage — one PIN identified",
    scopeWarning: "Only one PIN is identified in the available records; this does not establish that no other collateral exists.",
    portfolio: false,
  };
  return { scopeLabel: "Parcel scope unconfirmed", scopeWarning: "", portfolio: false };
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
    scopeLabel: sale.sharedDeed ? "Multi-parcel transfer*" : undefined,
    scopeWarning: sale.sharedDeed ? "* Combined transaction consideration. This address’s price allocation is not stated; prices for different parcel groups are not directly comparable." : undefined,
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
    const scope = mortgageParcelScope(loan);
    events.push({
      key: `loan-${doc}`, kind: "financing", ...dateInfo(loan.recording_date || loan.recordingDate),
      label, amount, amountLabel: revolving ? "Maximum indebtedness" : "Original recorded principal",
      description: lender, terms: terms(rate, maturity, loan), status, targetId,
      ...scope,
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
        scopeLabel: "Modification — parcel scope not re-established",
        portfolio: scope.portfolio,
        scopeWarning: scope.portfolio ? "* The original mortgage covers multiple parcels. This address’s allocation and any collateral changes in this modification are not established." : undefined,
        fullRecord: `Modification #${modDoc} of mortgage #${doc}`,
      });
    }
    const release = input.releaseDocuments.find(row => String(row.documentNumber) === String(loan.satisfied_by));
    if (release && loan.satisfy_match !== "inferred — verify") events.push({
      key: `release-${doc}-${release.documentNumber}`, kind: "financing", ...dateInfo(release.recordedDate || release.recordingDate),
      label: "Mortgage released", amount: null, amountLabel: "",
      description: `Mortgage #${doc} · ${lender}`, terms: [],
      status: `Release #${release.documentNumber} — payoff amount not published`, targetId,
      scopeLabel: scope.portfolio ? "Release of portfolio / multi-parcel mortgage*" : undefined,
      portfolio: scope.portfolio,
      scopeWarning: scope.portfolio ? "* Historical multi-parcel instrument. This event does not establish a property-specific payoff amount." : undefined,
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
  // Unknown dates belong after dated records, never ahead of the latest event.
  return events.sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity) || a.key.localeCompare(b.key));
}
