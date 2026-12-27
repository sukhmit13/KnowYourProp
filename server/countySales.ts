import { askCounty } from './askCounty';
import { getShared, putShared } from './sharedCache';

/**
 * Cook County sale records, read the same way for the ZIP trends and the comps.
 *
 * Three habits of the county's sale file (wvhk-k5uv) make plain row counts wrong:
 *  - A sale of several parcels is one row per parcel, and every row carries the full price.
 *  - A condo garage space is class 299, the same as the home it was sold with.
 *  - It has no address or location, only an Assessor neighborhood, which can cover several ZIPs.
 *    The county's parcel file (pabr-t5kh) says where each parcel is.
 */
const COUNTY = 'https://datacatalog.cookcountyil.gov/resource/';
/** Market sales only: not under $10,000, not quit claim, executor, beneficiary or unknown deeds, not a repeat of the same sale. */
export const MARKET_SALE = 'sale_filter_less_than_10k=false AND sale_filter_deed_type=false AND sale_filter_same_sale_within_365=false';

export interface SaleRow {
  pin: string; class: string; sale_date: string; sale_price: string; doc_no?: string; num_parcels_sale?: string; buyer_name?: string;
}

export const quoted = (values: Iterable<string>) => Array.from(values).map((v) => `'${v}'`).join(',');

/** Throws when the county did not answer, or gave only part of the rows. */
export async function countyRows<T = any>(dataset: string, params: Record<string, string>, limit = 300_000, patience = 12_000): Promise<T[]> {
  const res = await askCounty(`${COUNTY}${dataset}.json?${new URLSearchParams({ ...params, $limit: String(limit) })}`, patience);
  if (!res.ok) throw new Error(`Cook County did not answer (${dataset})`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error(`Cook County sent an unexpected answer (${dataset})`);
  if (rows.length >= limit) throw new Error(`Cook County had more rows than were read (${dataset})`);
  return rows;
}

/** Condo parcels in a township that are garage spaces or common areas, not homes. */
const notHomes = new Map<string, Promise<Set<string>>>();
export function condoExtras(township: string): Promise<Set<string>> {
  let list = notHomes.get(township);
  if (!list) {
    list = (async () => {
      const saved = await getShared<string[]>('condo-extras', township, 30).catch(() => null);
      if (saved) return new Set(saved.body);
      const [{ y } = { y: '' }] = await countyRows<{ y: string }>('3r7i-mrz4', { $select: 'max(year) as y' });
      if (!y) throw new Error('Cook County gave no year for condo records');
      const pins = (await countyRows<{ pin: string }>('3r7i-mrz4', {
        $select: 'pin', $where: `year=${y} AND township_code='${township}' AND (is_parking_space=true OR is_common_area=true)`,
      })).map((r) => r.pin);
      await putShared('condo-extras', township, pins).catch(() => {});
      return new Set(pins);
    })();
    notHomes.set(township, list);
    list.catch(() => notHomes.delete(township));
    setTimeout(() => notHomes.delete(township), 86_400_000).unref?.();
  }
  return list;
}

/** Parcels that come along with a sale and are not a property of their own: a garage, or a condo garage space. */
const isExtra = (row: SaleRow, extras: Set<string>) => row.class === '201' || row.class === '301' || extras.has(row.pin);

export interface Sale {
  date: string; price: number; buyer: string | null; rows: SaleRow[];
  /** Set when the price bought exactly one property (with or without its garage), so it can stand for that property. */
  only: SaleRow | null;
}

/** One sale per recorded document. A document with nothing but garage spaces is left out. */
export function salesFrom(rows: SaleRow[], extras: Set<string>): Sale[] {
  const byDocument = new Map<string, SaleRow[]>();
  for (const row of rows) {
    const key = row.doc_no || `${row.pin}|${row.sale_date}`;
    const same = byDocument.get(key);
    if (!same) byDocument.set(key, [row]);
    else if (!same.some((r) => r.pin === row.pin)) same.push(row);
  }
  const sales: Sale[] = [];
  byDocument.forEach((all) => {
    const main = all.filter((row) => !isExtra(row, extras));
    const price = Number(all[0].sale_price);
    if (!main.length || !(price > 0)) return;
    const everyParcelSeen = all.length >= (Number(all[0].num_parcels_sale) || 1);
    sales.push({ date: all[0].sale_date, price, buyer: main[0].buyer_name || null, rows: main, only: main.length === 1 && everyParcelSeen ? main[0] : null });
  });
  return sales;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
