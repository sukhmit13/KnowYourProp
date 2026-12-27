import type { ExtractedRecorderDoc } from "./recorderDocIngest";

/**
 * An AI copies the amount, rate, dates and names out of a recorded document, and the copy is kept for good.
 * So each one is looked up in the document's own words. One that is not there is read again by a stronger
 * model, and is kept only if that reading matches it or gives a value the document does say. Otherwise it is left blank.
 */
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const flat = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[*_|\\]/g, " ").replace(/\s+/g, " ");

export function amountInText(text: string, amount: number): boolean {
  const numbers = flat(text).replace(/(\d),\s?(?=\d{3}(?!\d))/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];
  return numbers.some((n) => Math.abs(Number(n) - amount) < 0.005);
}
export function rateInText(text: string, rate: number): boolean {
  return Array.from(flat(text).matchAll(/(\d{1,2}(?:\.\d+)?)\s*(?:\)\s*)?(?:%|per\s?cent)/g)).some((m) => Math.abs(Number(m[1]) - rate) < 0.00005);
}
export function dateInText(text: string, iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number), said = flat(text), name = MONTHS[m - 1];
  if (!name) return false;
  const month = `(?:${name}|${name.slice(0, 3)}|${name.slice(0, 4)})\\.?`, day = `0?${d}(?:\\s?(?:st|nd|rd|th))?`, year = `${y}(?!\\d)`;
  return [`\\b${month}\\s*${day}\\s*,?\\s*${year}`, `(?<!\\d)${day}\\s*(?:day\\s+of\\s+)?${month}\\s*,?\\s*${year}`, `(?<!\\d)0?${m}\\s?[/.-]\\s?0?${d}\\s?[/.-]\\s?(?:${y}|${String(y).slice(2)})(?!\\d)`, `(?<!\\d)${iso}(?!\\d)`,
    // A due date given as a month and year is saved as the first of that month.
    ...(d === 1 ? [`\\b${month}\\s*,?\\s*${year}`] : [])].some((p) => new RegExp(p).test(said));
}
const wordsOf = (text: string) => flat(text).match(/[a-z0-9]{3,}/g) ?? [];
export function nameInText(text: string, name: string): boolean {
  const said = new Set(wordsOf(text)), wanted = wordsOf(name);
  return wanted.length > 0 && wanted.every((w) => said.has(w));
}
const digits = (text: string) => text.replace(/\D/g, "").replace(/^0+/, "");
const numberInText = (text: string, number: string) => digits(number).length >= 5 && text.replace(/[^\da-z]+/gi, "").includes(digits(number));

type Check = (text: string, value: any) => boolean;
const FIELDS: [string, Check][] = [
  ["amount", amountInText], ["index_consideration_amount", amountInText], ["interest_rate", rateInText], ["maturity_date", dateInText], ["execution_date", dateInText],
  ["debtor_name", nameInText], ["parties.borrower", nameInText], ["parties.lender", nameInText], ["parties.assignor", nameInText], ["parties.assignee", nameInText],
  ["modifies.new_amount", amountInText], ["modifies.new_interest_rate", rateInText], ["modifies.new_maturity_date", dateInText], ["modifies.references_doc", numberInText],
];
const get = (doc: any, path: string) => path.split(".").reduce((o, k) => o?.[k], doc);
const set = (doc: any, path: string, value: unknown) => { const keys = path.split("."), last = keys.pop()!; keys.reduce((o, k) => o[k], doc)[last] = value; };
const same = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" ? a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "") : a === b;

/** The parts of a reading that the document's own words do not show. */
export const unsupported = (doc: ExtractedRecorderDoc, text: string): string[] =>
  FIELDS.filter(([path, check]) => get(doc, path) != null && !check(text, get(doc, path))).map(([path]) => path);

export async function checkedFigures(doc: ExtractedRecorderDoc, text: string, readAgain: () => Promise<ExtractedRecorderDoc>): Promise<ExtractedRecorderDoc> {
  const out: ExtractedRecorderDoc = structuredClone(doc);
  out.references_docs = out.references_docs.filter((n) => numberInText(text, n));
  // A parcel number is sometimes saved with the four zeros a document leaves off.
  out.pins = out.pins.filter((pin) => numberInText(text, pin.replace(/\D/g, "").slice(0, 10)));
  const missing = unsupported(out, text);
  let second: ExtractedRecorderDoc | null = null;
  if (missing.length) second = await readAgain().catch((err) => { console.warn(`[docIngest] ${doc.doc_number}: second reading failed: ${err?.message}`); return null; });
  for (const path of missing) {
    const first = get(out, path), again = second && get(second, path), check = FIELDS.find(([p]) => p === path)![1];
    const kept = again == null ? null : same(first, again) ? first : check(text, again) ? again : null;
    set(out, path, kept);
    console.log(`[docIngest] ${doc.doc_number}: ${path} was not in the document's words; ${kept == null ? "left blank" : same(kept, first) ? "a second reading agreed" : "corrected by a second reading"}`);
  }
  // Without the second reading the check is not finished, so the document is read again next time.
  if (!missing.length || second) out.figures_checked = true; else delete out.figures_checked;
  return out;
}

/** Loans, changes to loans and claims saved before figures were checked. Their files are read once more, the next time the record is rebuilt. */
export const needsFigureCheck = (doc: ExtractedRecorderDoc) => !doc.index_only && !doc.figures_checked
  && ["mortgage", "modification", "judgment_lien", "tax_lien", "mechanics_lien"].includes(doc.doc_type);
