import { buildingAddressKey } from "./addressUnit";
/** A change in the number of homes that a City building permit states in its own words. */
export interface PermitUnits { count: number; from: number | null; issued: string | null; complete: boolean; permit: string | null; text: string }

const WORDS: Record<string, number> = { one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const N = `(?:\\d{1,3}|${Object.keys(WORDS).join('|')})`;
const HOMES = `(?:(?:residential|dwelling|apartment|family|existing|legal)[\\s-]+)*(?:d\\.?\\s?u\\.?(?:'?s)?|units?|flats?|apartments?|dwellings?)\\b\\.?`;
const HOUSE = `(?:(?:a|an|one|1|new|existing|renovated|original)\\s+)*(?:single[\\s-]+family(?:[\\s-]+(?:home|house|residence|dwelling))?|s\\.?f\\.?[rh]\\b\\.?|(?:single|one|1)[\\s-]+(?:dwelling[\\s-]+)?(?:unit|d\\.?u\\.?))`;
const number = (text: string) => WORDS[text] ?? Number(text);

/** Reads only counts written as a change of the whole building ("from 6 DU to 7 DU"). Anything less exact is null. */
export function statedChange(description: unknown): { from: number | null; count: number } | null {
  // "(2) D.U." and "2-UNIT" read the same as "2 units".
  const text = String(description ?? '').toLowerCase().replace(/\((\d{1,3})\)/g, '$1').replace(/(\d|[a-z])-(?=[a-z])/g, '$1 ').replace(/\s+/g, ' ');
  if (!/conver|combin|legaliz|change of|from/.test(text)) return null;
  // Counts for one floor, one unit or a basement do not describe the building.
  const between = `(?:\\s+(?:building|bldg\\.?|residence|residential|structure|apartment|brick|masonry|frame|house))*`;
  const change = new RegExp(`\\b(${N})\\s+${HOMES}${between}\\s+(?:in)?to\\s+(?:(${HOUSE})|(?:a\\s+|an\\s+)?(${N})\\s+${HOMES})`, 'g');
  const found = Array.from(text.matchAll(change)).map(m => ({ from: number(m[1]), count: m[2] ? 1 : number(m[3]) }))
    .filter(c => c.from > 0 && c.count > 0 && c.from !== c.count);
  // "Deconversion of the two-flat" can only end as one home. A basement or attic unit is a different job.
  if (!found.length && /\bde ?conver\w*\s+(?:of\s+)?(?:(?:the|an?|existing|masonry|brick|frame)\s+)*(?:2|two)\s+(?:flats?|unit\s+(?:building|residence|house))\b(?!\s+(?:to|into|basement|attic|garden))/.test(text)) return { from: 2, count: 1 };
  // Two different statements in one permit cannot both be the building.
  if (!found.length || new Set(found.map(c => `${c.from}-${c.count}`)).size > 1) return null;
  return found[0];
}

/** The newest permit that states how many homes the building changes to. */
export function permitUnits(permits: any[] | null | undefined): PermitUnits | null {
  return (permits ?? []).flatMap(row => {
    const text = row.work_description ?? row.workDescription ?? row.description ?? '';
    const status = `${row.permit_status ?? row.permitStatus ?? row.status ?? ''} ${row.permit_milestone ?? row.milestone ?? ''}`.trim().toUpperCase();
    const change = /REVOKED|EXPIRED|SUSPENDED|CANCEL|VOID/.test(status) ? null : statedChange(text);
    return change ? [{ ...change, issued: String(row.issue_date ?? row.issueDate ?? row.issuedDate ?? '').slice(0, 10) || null, complete: status.startsWith('COMPLETE'), permit: row.permit_ ?? row.permitNumber ?? row.permit ?? null, text }] : [];
  }).sort((a, b) => (b.issued ?? '').localeCompare(a.issued ?? ''))[0] ?? null;
}

/** Permits for this lot's own addresses only. The report also loads permits for neighboring lots with the same owner. */
export const permitsAt = (addresses: Array<string | null | undefined>, data: any): any[] => {
  const own = new Set(addresses.filter(Boolean).map(address => buildingAddressKey(address!)));
  return [...(data?.permits ?? []), ...(data?.olderPermits ?? [])].filter(permit => !permit.sourceAddress || own.has(buildingAddressKey(permit.sourceAddress)));
};
