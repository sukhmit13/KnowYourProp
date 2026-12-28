/**
 * Who handled a sale's closing, read from the Illinois transfer filing. The form names its preparer as "PERSON - COMPANY"
 * and has a box for the escrow number. Only a company is ever returned; the person's name is dropped.
 */
export interface Closing {
  /** Left out when the filing does not say. */
  company?: string;
  /** The company was recognized by its file number, because someone else prepared the form. */
  byNumber?: true;
  escrow?: string;
}

const TITLE = /\b(TITLE|ESCROW|SETTLEMENT)\b/, LAWYER = /\b(LAW|ATTORNEY|ATTY|ESQ|P\.?C\.?)\b/;
/** One spelling for the companies that appear under several. */
const SPELLINGS: Array<[RegExp, string]> = [
  [/^FIDELI?TY (NATIONAL )?TITLE/, "Fidelity National Title"], [/^CHICAGO TITLE( (AND|&) TRUST|$| INS| CO)/, "Chicago Title"], [/^FIRST AMERICAN TITLE/, "First American Title"],
  [/^PROPER TITLE/, "Proper Title"], [/^PRECISION TITLE/, "Precision Title"], [/^NEAR NORTH (NATIONAL )?TITLE/, "Near North Title Group"],
];
/**
 * File numbers only one company uses. Measured December 28, 2026 on every Cook County filing over $50,000 since January 2025, and
 * on 50,000 a year from 2016, 2019, 2022 and 2024: where a title company prepared the form itself, 97% or more of the numbers in
 * each pattern were this company's from the year given on (a few dozen to 2,200 filings a pattern each year). Patterns shared by a
 * company and its agents, like Chicago Title's "25GNW", are left out.
 */
const NUMBERS: Array<{ prefix: string; digits: number[]; since: string; company: string }> = [
  ...["OC", "CH", "SC"].map((prefix) => ({ prefix, digits: [8], since: "2022", company: "Fidelity National Title" })),
  { prefix: "PT", digits: [7, 8], since: "2016", company: "Proper Title" },
  { prefix: "AF", digits: [7], since: "2022", company: "First American Title" },
  { prefix: "AP", digits: [7], since: "2019", company: "Near North Title Group" },
  { prefix: "PTC", digits: [7], since: "2019", company: "Precision Title" },
];
const nice = (name: string) => name.toLowerCase().replace(/(?<!['’])\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Llc|Usa|Pgp|Ata|Il|Blm)\b/g, (w) => w.toUpperCase());

export function closingOf(filing: { preparer?: unknown; escrow?: unknown; date?: string }): Closing {
  const text = String(filing.preparer ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  const named = text.includes(" - ") ? text.slice(text.indexOf(" - ") + 3).trim() : "";
  const escrow = String(filing.escrow ?? "").trim().slice(0, 40) || undefined;
  if (TITLE.test(named) && !LAWYER.test(named)) return { company: SPELLINGS.find(([p]) => p.test(named))?.[1] ?? nice(named), ...(escrow ? { escrow } : {}) };
  const number = String(escrow ?? "").toUpperCase().replace(/\s/g, ""), prefix = number.match(/^([A-Z]{2,})-?\d/)?.[1];
  const match = prefix && NUMBERS.find((n) => n.prefix === prefix && n.digits.includes(number.replace(/\D/g, "").length) && String(filing.date ?? "") >= n.since);
  return { ...(match ? { company: match.company, byNumber: true as const } : {}), ...(escrow ? { escrow } : {}) };
}
