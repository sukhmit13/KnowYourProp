import { isSbaLender } from "./sbaLender";

export interface LoanSale { ms: number; price: number; sharedDeed?: boolean; naflag?: string | null }

/** What one recorded loan says about value on its own date.
 *  - Purchase loan: the share of the recorded price that was borrowed (a fact).
 *  - Later loan: the value range if the loan was 70% to 80% of value (an estimate).
 *  Nothing is shown when the loan cannot stand for this one parcel: multi-parcel or
 *  unconfirmed parcels, credit lines, second loans, SBA loans or uncertain amounts. */
export function loanValueSignal(loan: any, sales: LoanSale[] = []):
  { kind: "purchase"; percent: number; price: number } | { kind: "range"; low: number; high: number } | null {
  const amount = loan?.original_amount !== undefined ? loan.original_amount : loan?.modified ? null : loan?.effective_amount;
  if (typeof amount !== "number" || amount < 25_000) return null;
  if (!["high", "medium"].includes(loan.extraction_confidence)) return null;
  if (loan.is_credit_line !== false || loan.revolving === true || loan.lien_kind === "junior") return null;
  if (loan.blanket !== false || loan.documented_pins?.length !== 1) return null;
  if (isSbaLender(loan.lender)) return null;
  const recorded = Date.parse(loan.recording_date || "");
  if (!Number.isFinite(recorded)) return null;
  const nearSale = sales.find(sale => sale.price > 10_000 && Math.abs(sale.ms - recorded) <= 60 * 86_400_000);
  if (nearSale) {
    if (nearSale.sharedDeed || nearSale.naflag) return null;
    const percent = Math.round((amount / nearSale.price) * 100);
    return percent > 0 && percent <= 110 ? { kind: "purchase", percent, price: nearSale.price } : null;
  }
  if (loan.purchase_money) return null;
  const round = (value: number) => Math.round(value / 1000) * 1000;
  return { kind: "range", low: round(amount / 0.8), high: round(amount / 0.7) };
}
