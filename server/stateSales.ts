import { askCounty } from './askCounty';
import { remember } from './sharedCache';
import { closingOf, type Closing } from '../shared/titleCompany';

/**
 * Illinois real estate transfer declarations (form PTAX-203) for Cook County, updated weekly. The county's own sale
 * file carries the same prices but runs weeks behind, and says less: not whether a bank was selling, whether the
 * property was advertised, or how much of the price was for equipment instead of the building.
 * Buyer and seller names are asked for only where one property's record or a loan match needs them.
 */
const STATE = 'https://data.illinois.gov/resource/';
const FILINGS = 'it54-y4c6', MORE_PARCELS = 'ay2h-5hx3', ITEMS = 'b46z-jwev';

export const FORECLOSURE_SALE = 'Foreclosure or Court Sale';
export interface StateSale {
  id: string; doc: string;
  /** The first parcel on the form, digits only, and how many the price covers. */
  pin: string; parcels: number;
  street: string; date: string; recorded: string; deed: string;
  price: number;
  /** The part of the price the form gives to things other than the building and land. */
  other: number;
  units: number | null;
  /** Filed as a "residence", a box with no unit count that covers a house, condo, townhome or duplex. */
  residence: boolean;
  advertised: boolean;
  work: 'Major Remodeling' | 'New Construction' | null;
  /** A real sale, but not one that shows what an ordinary buyer pays. */
  kind: string | null;
  /** Between relatives, a part interest, or a deed that is usually not a sale. */
  notMarket: boolean;
  related: boolean;
}

export async function stateRows<T = any>(dataset: string, params: Record<string, string>, limit = 50_000): Promise<T[]> {
  const url = `${STATE}${dataset}.json?${new URLSearchParams({ ...params, $limit: String(limit) })}`;
  // Asked again when it stalls, like the county: both run on the same kind of server.
  const res = await askCounty(url, 3000);
  if (!res.ok) throw new Error(`Illinois did not answer (${dataset})`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error(`Illinois sent an unexpected answer (${dataset})`);
  if (rows.length >= limit) throw new Error(`Illinois had more rows than were read (${dataset})`);
  return rows;
}

const FLAGS = ['line_10b_sale_between_related', 'line_10c_transfer_of_100', 'line_10d_court_ordered_sale', 'line_10e_sale_in_lieu_of',
  'line_10g_short_sale', 'line_10h_bank_reo', 'line_10i_auction_sale', 'line_10k_seller_buyer_is'];
export const SALE_COLUMNS = ['declaration_id', 'document_number', 'date_recorded', 'line_1_street', 'line_1_primary_pin', 'line_2_total_parcels',
  'line_4_instrument_date', 'line_5_instrument_type', 'line_5_other_instrument_type', 'line_7_property_advertised', 'line_8_current_use', 'line_8_current_number_of',
  'line_9_major_remodeling', 'line_9_new_construction', 'line_11_full_consideration', 'line_12a_total_personal', 'state_exemption', ...FLAGS].join(',');

export const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '');
export const dashedPin = (pin: string) => pin.replace(/^(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3-$4-$5');
const amount = (value: unknown) => Math.max(0, Number(value) || 0);

const NOT_A_SALE = /quit claim|executor|beneficial interest|corrective|partition|life estate|tax deed/i;
const FORECLOSED = /judicial|sheriff|selling officer|court officer|commissioner|judge|master'?s|foreclos/i;

export function readStateSale(row: any): StateSale {
  const deed = [row.line_5_instrument_type, row.line_5_other_instrument_type].filter((t) => t && t !== 'Other').join(' ');
  const homes = /^[DE]$/.test(row.line_8_current_use ?? '') ? Math.round(amount(row.line_8_current_number_of)) : 0;
  const kind = row.line_10h_bank_reo ? 'Bank-Owned Sale'
    : row.line_10d_court_ordered_sale || row.line_10e_sale_in_lieu_of || FORECLOSED.test(deed) ? FORECLOSURE_SALE
    : row.line_10g_short_sale ? 'Short Sale'
    : row.line_10i_auction_sale ? 'Auction'
    // Exemption B is a deed to or from a government body or a charity.
    : row.line_10k_seller_buyer_is || row.state_exemption === 'B' ? 'Bank, Government or Nonprofit Party' : null;
  return {
    id: row.declaration_id, doc: digits(row.document_number), pin: digits(row.line_1_primary_pin), parcels: Math.max(1, Number(row.line_2_total_parcels) || 1),
    street: row.line_1_street ?? '', date: String(row.line_4_instrument_date ?? row.date_recorded ?? '').slice(0, 10), recorded: String(row.date_recorded ?? '').slice(0, 10),
    deed: deed || row.line_5_instrument_type || '', price: amount(row.line_11_full_consideration), other: amount(row.line_12a_total_personal),
    units: homes || null, residence: row.line_8_current_use === 'B', advertised: row.line_7_property_advertised === true,
    work: row.line_9_new_construction ? 'New Construction' : row.line_9_major_remodeling ? 'Major Remodeling' : null, kind,
    related: row.line_10b_sale_between_related === true,
    notMarket: !row.line_5_instrument_type || NOT_A_SALE.test(deed) || row.line_10b_sale_between_related === true || row.line_10c_transfer_of_100 === true,
  };
}

/** Every sale over $50,000 in the square miles these parcels sit in. The first four digits of a parcel number are its square mile. */
export async function stateSalesAround(pins: Iterable<string>): Promise<StateSale[]> {
  const areas = Array.from(new Set(Array.from(pins, (pin) => pin.slice(0, 4))));
  const since = `${new Date().getFullYear() - 2}-01-01`;
  const lists = await Promise.all(areas.map((area) => remember<StateSale[]>('state-sales', [area, since], 7, async () =>
    (await stateRows(FILINGS, {
      $select: SALE_COLUMNS,
      $where: `line_1_county='Cook' AND starts_with(line_1_primary_pin,'${area.slice(0, 2)}-${area.slice(2)}') AND date_recorded>='${since}' AND line_11_full_consideration>50000`,
    })).map(readStateSale))));
  return lists.flat();
}

/** The other parcels each price covers, by declaration. */
export async function otherParcels(ids: string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const parts = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150));
  for (const row of (await Promise.all(parts.map((part) => stateRows(MORE_PARCELS, { $select: 'declaration_id,pin', $where: `declaration_id in (${part.map((id) => `'${id}'`).join(',')})` })))).flat())
    found.set(row.declaration_id, [...(found.get(row.declaration_id) ?? []), digits(row.pin)]);
  return found;
}

/** "equipment and goodwill": what the form lists beside the building, in its own words. */
export function itemWords(rows: { description?: string; value?: string | number }[]): string | null {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const name = String(row.description ?? '').toLowerCase().replace(/ff\s*&\s*e|\bffe\b/g, 'furniture, fixtures and equipment').replace(/good will/g, 'goodwill').replace(/[.\s]+$/, '').trim();
    if (!name || name.length > 45 || /attach|exhibit|see |various|misc/.test(name)) continue;
    totals.set(name, Math.max(totals.get(name) ?? 0, amount(row.value)));
  }
  const names = Array.from(totals).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  if (!names.length) return null;
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and other items` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

export async function saleItems(ids: string[]): Promise<Map<string, string | null>> {
  if (!ids.length) return new Map();
  const rows = await stateRows(ITEMS, { $select: 'declaration_id,description,value', $where: `declaration_id in (${ids.map((id) => `'${id}'`).join(',')})` });
  return new Map(ids.map((id) => [id, itemWords(rows.filter((row) => row.declaration_id === id))]));
}

/** A part under 1% of the price is a formality ("$1 for all personal property"), not worth a line. */
export const worthNoting = (sale: { price: number; other: number }) => sale.other >= sale.price * 0.01 && sale.other >= 1000;

/** The state's own row for a sale, open to anyone. */
export const stateRecordUrl = (id: string) => `${STATE}${FILINGS}.json?declaration_id=${encodeURIComponent(id)}`;

/** Every priced transfer of exactly this parcel, newest first, with the names on the deed. */
export async function stateSalesOf(pin: string): Promise<(StateSale & { buyer: string; seller: string; items: string | null; closing: Closing })[]> {
  const rows = await stateRows(FILINGS, {
    $select: `${SALE_COLUMNS},step_4_buyer_name,step_4_buyer_organization,step_4_seller_name,step_4_seller_organization,step_4_preparer_name,step_4_escrow_number`,
    $where: `line_1_primary_pin='${dashedPin(digits(pin))}' AND line_1_county='Cook' AND line_11_full_consideration>0`, $order: 'date_recorded DESC',
  }, 200);
  const sales = rows.map((row) => ({ ...readStateSale(row), buyer: row.step_4_buyer_name || row.step_4_buyer_organization || '', seller: row.step_4_seller_name || row.step_4_seller_organization || '',
    closing: closingOf({ preparer: row.step_4_preparer_name, escrow: row.step_4_escrow_number, date: String(row.date_recorded ?? '').slice(0, 10) }) }));
  const items = await saleItems(sales.filter(worthNoting).map((sale) => sale.id)).catch(() => new Map<string, string | null>());
  return sales.map((sale) => ({ ...sale, items: items.get(sale.id) ?? null }));
}

/** Business property sold in a ZIP since the SBA loan files begin, with buyer names to compare against borrowers. */
export async function businessSalesIn(zip: string): Promise<(StateSale & { buyers: string[] })[]> {
  const homes = `('A','B','C','D')`;
  const rows = await stateRows(FILINGS, {
    $select: `${SALE_COLUMNS},step_4_buyer_name,step_4_buyer_organization`,
    $where: `line_1_county='Cook' AND starts_with(line_1_zip_code,'${zip}') AND date_recorded>='2019-07-01' AND line_11_full_consideration>50000`
      + ` AND (line_8_current_use not in ${homes} OR line_8_intended_use not in ${homes} OR line_12a_total_personal>0)`,
  });
  return rows.map((row) => ({ ...readStateSale(row), buyers: [row.step_4_buyer_name, row.step_4_buyer_organization].filter(Boolean) }));
}
