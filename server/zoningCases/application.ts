import roster from "./attorneys.json";

/**
 * Reads the City's "Application for an Amendment to the Chicago Zoning Ordinance".
 * The text comes from a scan, so a name is accepted only when something else confirms it:
 * the list of attorneys already known from clear records, or the same name in the contact line or email.
 */
export interface ApplicationFacts {
  attorney: string | null;
  firm: string | null;
  nameStatus: "named" | "self" | "unreadable";
  applicant: string | null;
  wardFiled: number | null;
  fromZone: string | null;
  toZone: string | null;
  statement: ApplicantStatement | null;
}
/** What the owner wrote on the form, word for word. */
export interface ApplicantStatement { currentUse?: string; reason?: string; proposedUse?: string; dividesLotFor?: string }
interface Known { name: string; keys: string[] }
const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");
const known = (list: { name: string; spellings: string[] }[]): Known[] => list.map((p) => ({ name: p.name, keys: p.spellings.map(letters) }));
const PEOPLE = known(roster.people);
const FIRMS = known(roster.firms);
/** One spelling per attorney, so "Nick Ftikas" and "Nicholas J. Ftikas" count as one person. */
export function canonicalAttorney(raw: string): string {
  const key = letters(raw.replace(/,?\s*\b(ESQ|JR|SR)\b\.?/gi, ""));
  return PEOPLE.find((p) => p.keys.includes(key))?.name ?? raw.replace(/\s+/g, " ").trim();
}

/** Smallest number of letter changes that finds `key` somewhere inside `text`. */
export function nearest(text: string, key: string): number {
  let row = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= key.length; i++) {
    const next = [i];
    for (let j = 1; j <= text.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (key[i - 1] === text[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.min(...row);
}
const slack = (key: string) => (key.length >= 16 ? 3 : key.length >= 12 ? 2 : key.length >= 9 ? 1 : 0);
const found = (list: Known[], text: string, exact = false) => list.filter((k) => k.keys.some((key) =>
  text.includes(key) || (!exact && slack(key) > 0 && nearest(text, key) <= slack(key))));

// Scans misread the form's own labels ("arroRNEY", "Appress"), so labels are matched loosely.
const LABEL = /^[^A-Za-z]*(?:A\s*[TIr]{1,2}\s*[TIr]{0,2}\s*O?\s*R\s*[NR]?\s*N?\s*G?\s*[EN]?\s*[YV])[\s:._]*/i;
const NEXT_LABEL = /A\s?P?\s?[DP]\s?[DP]?\s?[DR]\s?R?\s?[EIR]\s?S\s?S|\bCI[TR]Y\b|\bPHONE\b|\bSTATE\b/i;
/** The words written after "ATTORNEY" on the form, up to the street address. */
export function attorneyField(text: string): string | null {
  const start = text.search(/representative\s*-?\s*for\s+the|obtained\s+a\s+lawyer/i);
  if (start < 0) return null;
  const part = text.slice(start, start + 1100);
  const intro = part.match(/in\s?(?:f|t)?o\S{0,3}\s?r?\s?n?ation\s*[:;.,]?/i);
  let rest = part.slice(intro ? intro.index! + intro[0].length : Math.max(0, part.search(/A\s*T\s*T\s*O\s*R\s*N\s*E\s*Y/)));
  rest = rest.split(/\n\s*\d\.\s*[Il1!]f|Page\s+\d/i)[0].trimStart();
  const label = rest.match(LABEL);
  if (!label) return null;
  const field = rest.slice(label[0].length).split(NEXT_LABEL)[0].split(/\s_*\d{2,5}\s+(?:[NSEW]\b|[A-Z][a-z])/)[0];
  return field.replace(/[_\s]+/g, " ").trim().slice(0, 200) || null;
}

const NO_ATTORNEY = /^\W*(N\s*\/?\s*A|NONE|NOT APPLICABLE|SELF|SAME( AS)?( ABOVE| APPLICANT)?)\W*$/i;
const FIRM_WORDS = /\b(LLC|LLP|LTD|PC|P\.C|LAW|OFFICES?|ASSOCIATES|ASSOC|GROUP|FIRM|CHARTERED|ATTORNEYS?)\b|&/i;
const ZONE = /\b(RS|RT|RM|B[1-3]|C[1-3]|D[CXRS]|M[1-3]|PMD|POS|PD)\s*-?\s*(\d{1,4}(?:\.5)?A?)?\b/g;
const REAL = /^(RS-[123]|RT-(3\.5|4A?)|RM-(4\.5|5|5\.5|6|6\.5)|[BC][123]-(1|1\.5|2|3|5)|D[CXRS]-(3|5|7|10|12|16)|M[123]-[123]|PMD-\d{1,2}|POS-[1-4])$/;

/** "Cl-5" and "B1 -2" are how scans read C1-5 and B1-2. Only real Chicago districts are kept. */
export function zoneCodes(text: string): string[] {
  const clean = text.toUpperCase().replace(/\b([BCM])[LI](?=\s*-?\s*\d)/g, "$11").replace(/\bPLANNED DEVELOPMENT\b/g, "PD").replace(/\s*-\s*/g, "-");
  const codes: string[] = [];
  let m: RegExpExecArray | null;
  ZONE.lastIndex = 0;
  while ((m = ZONE.exec(clean))) {
    const code = m[1] === "PD" ? "PD" : `${m[1]}-${m[2] ?? ""}`;
    if ((code === "PD" || REAL.test(code)) && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** The change as the ordinance words it and as the form words it. Two answers that disagree are no answer. */
export function districts(text: string): { fromZone: string | null; toZone: string | null } {
  const join = (codes: string[]) => codes.sort().join(" + ") || null;
  const changes = text.match(/changing\s+all\b/gi)?.length ?? 0;
  const law = changes === 1
    ? text.match(/changing\s+all\s+(?:of\s+)?the\s+([\s\S]{2,320}?)\bsymbols?\b[\s\S]{0,1800}?\bto\s+(?:those|the\s+designation)\s+of\s+(?:an?\s+)?([\s\S]{2,140})/i) : null;
  const form = text.match(/present\s+zoning\s*(?:district)?\s*:?([\s\S]{1,90}?)proposed\s+zoning\s*(?:district)?\s*:?([\s\S]{1,70})/i);
  const pick = (a: string | null, b: string | null) => (a && b ? (a === b ? a : null) : a ?? b);
  return {
    fromZone: pick(law ? join(zoneCodes(law[1])) : null, form ? join(zoneCodes(form[1])) : null),
    toZone: pick(law ? join(zoneCodes(law[2].split(/SECTION|\.\s/i)[0])) : null, form ? join(zoneCodes(form[2].split("\n")[0])) : null),
  };
}

function tidy(name: string): string {
  const words = name.replace(/,?\s*\b(ESQ|ATTORNEY|ATTY)\b\.?/gi, "").replace(/[^A-Za-z.' -]/g, " ").replace(/\s+/g, " ").trim().split(" ");
  return words.map((w) => (w.length > 2 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w)).join(" ");
}

export function identify(field: string, wholeText: string): Pick<ApplicationFacts, "attorney" | "firm" | "nameStatus"> {
  const raw = field.replace(/\s+/g, " ").trim();
  if (NO_ATTORNEY.test(raw)) return { attorney: null, firm: null, nameStatus: "self" };
  const key = letters(raw);
  const allFirmKeys = FIRMS.flatMap((f) => f.keys);
  const without = (text: string) => allFirmKeys.reduce((rest, k) => rest.split(k).join("|"), text);
  const firm = found(FIRMS, key)[0]?.name ?? null;
  // A firm can carry its founder's name, so a person counts only when written apart from the firm's name.
  let people = found(PEOPLE, without(key));
  const contacts = [...(wholeText.match(/CONTACT\s+PERSON[^\n]*/gi) ?? []), ...(wholeText.match(/[\w.+-]+@[\w.-]+/g) ?? [])].map(letters);
  // Only the firm is on the form. A person counts when the contact line names exactly one known attorney.
  if (!people.length && firm) {
    const named = found(PEOPLE, without(contacts.join("|")), true);
    if (named.length === 1) people = named;
  }
  if (people.length || firm) return { attorney: people.map((p) => p.name).join("; ") || null, firm, nameStatus: "named" };

  const part = raw.split(/\s+[-–—~/|]\s*|\s*[-–—~/|]\s+|,|\(|\bof\b/).map((p) => p.trim()).find((p) => !FIRM_WORDS.test(p) && letters(p).length > 5);
  const name = part ? tidy(part) : "";
  const words = name.split(" ").filter((w) => letters(w).length > 1);
  if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Z][A-Za-z.'-]+$/.test(w))) {
    const last = letters(words[words.length - 1]);
    if (last.length > 3 && contacts.some((c) => c.includes(last))) return { attorney: name, firm: null, nameStatus: "named" };
  }
  return { attorney: null, firm: null, nameStatus: "unreadable" };
}

/** A scanned name, or null when the scan garbled it: a wrong name is worse than none. */
export function readableName(raw: string | null | undefined): string | null {
  const name = (raw ?? "").replace(/^\|\s+/, "").trim();
  return !/[A-Za-z]{3}|\d{3}/.test(name) || letters(name).length <= 3 || /[\^|~\\_=<>{}*•■»«]|\.\.|['"][^\w\s,.]/.test(name) ? null : name;
}

/** The owner's words, or nothing when the scan garbled them. A long answer ends at a full sentence. */
function plainAnswer(raw: string | undefined): string | undefined {
  const text = (raw ?? "").replace(/\s+/g, " ").replace(/^[\s:._-]+/, "").trim().replace(/\s+1[0-4]\.$/, "");
  const words = text.split(" ");
  const stray = words.filter((w) => /^[b-hj-zB-HJ-Z]$/.test(w)).length;
  if (words.length < 3 || !/^[A-Z0-9]/.test(text) || /[\^~•»«<>|{}\\_=©®™]|\.\.|[a-z][A-Z]{2}|[!;,]\S*[!;,]/.test(text) || stray > words.length / 20
    || /ii|\bhuil|[bcdfghjklmnpqrstvwxz]{5}/i.test(text.replace(/\b(length|strength)s\b/gi, ""))) return undefined;
  if (text.length <= 600) return text;
  const end = text.slice(0, 600).lastIndexOf(". ");
  return end > 80 ? text.slice(0, end + 1) : undefined;
}
export function applicantStatement(text: string): ApplicantStatement | null {
  const flat = text.replace(/\s+/g, " ");
  const reason = plainAnswer(flat.match(/Reason for rezoning the property\s*:?(.{5,2000}?)(?:1[0-4]\.? )?Describe the proposed use/i)?.[1]);
  const lot = reason && /\bdivid|\bsubdiv/i.test(reason) ? reason.match(/\bdevelop (?:the (?:lot|parcel|property) at )?(\d{1,5} (?:N|S|E|W)[a-z]*\.? [A-Z][a-z]+)/)?.[1] : undefined;
  const said: ApplicantStatement = {
    currentUse: plainAnswer(flat.match(/Current Use of the Property\s*:?(.{5,2000}?)(?:1[0-4]\.? )?Reason for rezoning/i)?.[1]),
    reason,
    proposedUse: plainAnswer(flat.match(/Describe the proposed use of the property.{20,300}?\(BE SPECIFIC\)(.{5,3000}?)(?:1[0-4]\.? )?(?:The Affordable|Affordable Req|On May|COUNTY OF COOK|Page \d)/i)?.[1]),
    dividesLotFor: lot,
  };
  return Object.values(said).some(Boolean) ? JSON.parse(JSON.stringify(said)) : null;
}

export function readApplication(text: string): ApplicationFacts {
  const field = attorneyField(text);
  const who = field ? identify(field, text) : { attorney: null, firm: null, nameStatus: "unreadable" as const };
  const ward = Number(text.match(/Ward\s+Number\s+that\s+property\s+is\s+located\s+in\W*(\d{1,2})\b/i)?.[1] ?? 0);
  const applicant = text.match(/\bAPPLICANT\s*:?[ _]*([^\n]{3,110})/)?.[1].replace(/[_\s]+/g, " ").replace(/\s*(ADDRESS|CITY|PHONE)\b.*$/, "").trim();
  return {
    ...who, wardFiled: ward >= 1 && ward <= 50 ? ward : null, ...districts(text),
    applicant: readableName(applicant),
    statement: applicantStatement(text),
  };
}
