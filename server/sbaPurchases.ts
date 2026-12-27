import type { LoanPurchase } from '../shared/sbaUses';
import { likelyRealEstate } from '../shared/sbaUses';
import type { SbaLoan } from './sbaLoans';
import { businessSalesIn, saleItems, worthNoting, type StateSale } from './stateSales';

/**
 * Which 7(a) loans came with the purchase of the building at the borrower's address. The SBA never says what a loan
 * paid for, and its address can be a rented space, so an address alone proves nothing. A sale counts when it is at the
 * same address, closed near the loan's approval, and either the buyer is the borrower or the price fits the loan.
 *
 * Checked on 856 long 7(a) loans in Cook County: 80% of buyer-is-borrower sales closed within 18 days before to 115
 * after approval. With the dates moved two years or more, an address and price still agreed for only about 2 in 100.
 */
const DAY = 86_400_000;
const SHORT: Record<string, string> = { STREET: 'ST', AVENUE: 'AVE', ROAD: 'RD', BOULEVARD: 'BLVD', DRIVE: 'DR', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', HIGHWAY: 'HWY', COURT: 'CT', LANE: 'LN', PLACE: 'PL', PARKWAY: 'PKWY' };
const TYPES = new Set(['ST', 'AVE', 'RD', 'BLVD', 'DR', 'HWY', 'CT', 'LN', 'PL', 'PKWY']);

export function streetKey(text: string): { key: string; side: string | null } | null {
  const words = text.toUpperCase().replace(/[^A-Z0-9 -]/g, ' ').split(/\s+/).filter(Boolean).map((w) => SHORT[w] ?? w);
  const number = words[0]?.match(/^\d+/)?.[0];
  if (!number) return null;
  const rest = words.slice(1), side = rest.find((w) => /^[NSEW]$/.test(w)) ?? null;
  const name = rest.find((w) => !/^[NSEW]$/.test(w) && !TYPES.has(w) && !/^\d+$/.test(w));
  return name ? { key: `${number} ${name}`, side } : null;
}

export const companyKey = (name: string) => name.toUpperCase().replace(/&#\d+;|[.']/g, '').replace(/[^A-Z0-9 ]/g, ' ')
  .replace(/\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|THE|AN ILLINOIS LIMITED LIABILITY)\b/g, ' ').replace(/\s+/g, ' ').trim();

type Loan = Pick<SbaLoan, 'borrowerName' | 'address' | 'amount' | 'approvalDate' | 'months'>;
type Filing = StateSale & { buyers: string[] };

/** One entry per loan, in the same order. */
export function matchPurchases(loans: Loan[], filings: Filing[]): ({ sale: Filing; by: 'name' | 'price' } | null)[] {
  const at = new Map<string, Filing[]>();
  for (const sale of filings) {
    const street = streetKey(sale.street);
    if (street && !sale.notMarket) at.set(street.key, [...(at.get(street.key) ?? []), sale]);
  }
  const found = loans.map((loan) => {
    const street = streetKey(loan.address), approved = Date.parse(loan.approvalDate ?? '');
    if (!street || !approved) return null;
    const days = (sale: Filing) => (Date.parse(sale.date) - approved) / DAY;
    const nearest = (list: Filing[]) => list.sort((a, b) => Math.abs(days(a)) - Math.abs(days(b)))[0];
    const here = (at.get(street.key) ?? []).filter((sale) => { const side = streetKey(sale.street)!.side; return !side || !street.side || side === street.side; });
    const borrower = companyKey(loan.borrowerName);
    const named = nearest(here.filter((sale) => borrower.length > 4 && sale.buyers.some((b) => companyKey(b) === borrower) && days(sale) >= -60 && days(sale) <= 180));
    if (named) return { sale: named, by: 'name' as const };
    const fits = (sale: Filing) => loan.amount >= sale.price * 0.7 && loan.amount <= sale.price * 1.1;
    const priced = likelyRealEstate(loan.months, loan.amount) ? nearest(here.filter((sale) => days(sale) >= -30 && days(sale) <= 120 && fits(sale))) : undefined;
    return priced ? { sale: priced, by: 'price' as const } : null;
  });
  // Two different borrowers cannot both have bought it. Without a name to settle it, neither is shown.
  return found.map((match, i) => match?.by === 'price' && found.some((other, j) => other && other.sale.id === match.sale.id && companyKey(loans[j].borrowerName) !== companyKey(loans[i].borrowerName)) ? null : match);
}

export async function purchasesFor(zip: string, loans: Loan[]): Promise<(LoanPurchase | null)[]> {
  const matches = matchPurchases(loans, await businessSalesIn(zip));
  const split = matches.flatMap((m) => (m && worthNoting(m.sale) ? [m.sale.id] : []));
  const items = await saleItems(Array.from(new Set(split)));
  return matches.map((m) => m && {
    by: m.by, price: m.sale.price, date: m.sale.date, parcels: m.sale.parcels, id: m.sale.id,
    ...(worthNoting(m.sale) ? { other: m.sale.other, items: items.get(m.sale.id) ?? null } : {}),
  });
}
