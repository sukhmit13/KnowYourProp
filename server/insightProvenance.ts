/**
 * Rule number one: the Insight Report says only what the report already holds.
 *
 * The evidence is cut into numbered sections, and the model names the sections each finding rests on. This file then
 * looks up every figure, date, address and name it wrote. Whatever is not in the report is taken out before anyone sees
 * it, and each finding is printed with the sections it came from.
 */
import type { InsightReportContent } from "./insightReportTemplate";

export interface EvidenceSection { id: string; title: string; label: string; text: string }

/** Evidence headings, under the names the report gives those sections. */
const LABELS: Array<[RegExp, string]> = [
  [/^READER ANSWERS/, "Your Answers & Calculator"], [/^REPORT DATE/, "Report Date"],
  [/^ADDITION CHECK/, "Development Potential"], [/^RENOVATED HOME|^NEARBY SALES/, "Nearby Sales"], [/^MLS|LISTING SNAPSHOT/, "Active Listing"],
  [/^PROPERTY TAX/, "Property Taxes"], [/^RECORDER/, "Ownership & Title"], [/^DOCUMENTED WORK|^ENVIRONMENTAL HISTORY|^WAS THE PERMITTED|^BUILDING VIOLATIONS|^CITY BUILDING/, "Permits & Violations"],
  [/PROFESSIONALS/, "Professional Record"], [/^RENTAL MARKET|RENT-OUT/, "Rental Market"], [/^COMMERCIAL LEASE|LOOPNET|HOURLY SPACE/, "Commercial Leases"],
  [/^ZONING|^FAR |^PERMITTED USES/, "Zoning"], [/^LANDMARK/, "Historic Status"], [/^CITY 311/, "Places, Culture & Surroundings"], [/^TRANSIT|^VEHICLE|^GETTING AROUND/, "Transit Access"],
  [/^CHILDCARE/, "Schools & Childcare"], [/^COMMUNITY DEMOGRAPHICS|^SENIOR/, "Neighborhood & People"],
  [/^NEARBY COMPETITORS/, "Competitors"], [/MORTGAGE MARKET/, "Mortgage Rates"], [/FINANCIAL SCENARIO|^SAVED QUESTIONNAIRE/, "Your Answers & Calculator"],
  [/SBIF|NMTC|INCENTIVE|PROGRAMS|HOMEGROWN/, "Incentives"],
];
const labelFor = (title: string) => LABELS.find(([pattern]) => pattern.test(title))?.[1] ?? "Parcel & Building";
const HEADING = /\n\n(?=[A-Z][A-Z0-9][^\n]*:|\[COVERAGE)/;

/** The evidence with a number on every section, and the sections themselves. Failed lookups hold no facts, so nothing can cite them. */
export function numberEvidence(evidence: string): { text: string; sections: EvidenceSection[] } {
  const sections: EvidenceSection[] = [];
  const text = evidence.split(HEADING).map((part) => {
    if (/^\[|^[^\n]*\[(?:EXTRACTION FAILED|VERIFIED DATA UNAVAILABLE)/.test(part)) return part;
    const title = part.split("\n", 1)[0].trim();
    const id = `S${sections.length + 1}`;
    sections.push({ id, title, label: labelFor(title), text: part });
    return `[${id}] ${part}`;
  }).join("\n\n");
  return { text, sections };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const two = (n: number | string) => String(n).padStart(2, "0");
const monthOf = (name: string) => two(MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1);

/** Dates as written, each as YYYY-MM-DD, YYYY-MM or --MM-DD. */
const DATE_FORMS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/\b(\d{4})-(\d{2})-(\d{2})(?=\D|$)/g, (m) => `${m[1]}-${m[2]}-${m[3]}`],
  [/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m) => `${m[3]}-${two(m[1])}-${two(m[2])}`],
  [new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (m) => `${m[3]}-${monthOf(m[1])}-${two(m[2])}`],
  [new RegExp(`\\b${MONTH}\\s+(?:of\\s+)?(\\d{4})\\b`, "gi"), (m) => `${m[2]}-${monthOf(m[1])}`],
  [new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![,\\d])`, "g"), (m) => `--${monthOf(m[1])}-${two(m[2])}`],
];
function takeDates(text: string): { dates: Array<{ raw: string; date: string }>; rest: string } {
  const dates: Array<{ raw: string; date: string }> = [];
  let rest = text;
  for (const [pattern, read] of DATE_FORMS) rest = rest.replace(pattern, (...args) => {
    dates.push({ raw: args[0], date: read(args as unknown as RegExpMatchArray) });
    return " ; ";
  });
  return { dates, rest };
}

const STREET = /\b(\d{1,5})(?:\s*[-–]\s*\d{1,5})?\s+(N|S|E|W|NORTH|SOUTH|EAST|WEST|North|South|East|West)\.?\s+((?:[A-Z][\w'’]*\.?|\d+(?:st|nd|rd|th|ST|ND|RD|TH))(?:\s+(?:[A-Z][\w'’]*\.?|\d+(?:st|nd|rd|th)))*)/g;
const street = (number: string, direction: string, name: string) =>
  `${number} ${direction[0]} ${name.toLowerCase().replace(/[.,'’]/g, "").replace(/\bsaint\b/g, "st").trim().split(/\s+/).slice(0, name.match(/^\s*(st|saint)\b/i) ? 2 : 1).join(" ")}`.toLowerCase();
function takeAddresses(text: string): { addresses: Array<{ raw: string; key: string }>; rest: string } {
  const addresses: Array<{ raw: string; key: string }> = [];
  const rest = text.replace(STREET, (raw, number, direction, name) => { addresses.push({ raw: raw.trim(), key: street(number, direction, name) }); return " ; "; });
  return { addresses, rest };
}

interface Figure { raw: string; value: number; step: number; percent: boolean; money: boolean; near: "about" | "over" | "under" | null }
const FIGURE = /(\$\s?)?(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?%|\s?percent\b|\s?(?:million|thousand|billion)\b|\s?[KMB]\b)?/gi;
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
const ZONE = /\b[A-Z]{1,3}\d{0,2}-\d+(?:\.\d+)?\b/g;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** Counts in words are checked where they state something about the property or the area, not in "two things to confirm". */
const COUNTED = new RegExp(`\\b(${WORDS.slice(2).join("|")})[- ](?:\\w+[- ])?(?:bed|bath|unit|home|house|stor(?:y|ies)|floor|building|permit|violation|lien|loan|sale|year|month|mile|block|school|center|appeal|lender|listing|rental)`, "gi");

function figures(text: string): Figure[] {
  const list: Figure[] = [];
  for (const m of Array.from(text.replace(/\b\d+(?:st|nd|rd|th)\b/gi, " ").matchAll(FIGURE))) {
    const unit = (m[4] ?? "").trim().toLowerCase(), scale = SCALE[unit] ?? 1;
    const before = text.replace(/\b\d+(?:st|nd|rd|th)\b/gi, " ").slice(0, m.index).slice(-24).toLowerCase();
    list.push({
      raw: m[0].trim(), value: Number(m[2].replace(/,/g, "") + (m[3] ?? "")) * scale, step: scale * 10 ** -(m[3] ? m[3].length - 1 : 0),
      percent: unit === "%" || unit === "percent", money: !!m[1],
      near: /\b(about|around|roughly|nearly|almost|approximately|close to|some)\s*$/.test(before) ? "about"
        : /\b(over|more than|above|at least|exceeds?|exceeding)\s*$/.test(before) ? "over" : /\b(under|less than|below|up to|at most)\s*$/.test(before) ? "under" : null,
    });
  }
  for (const m of Array.from(text.matchAll(COUNTED))) list.push({ raw: m[1], value: WORDS.indexOf(m[1].toLowerCase()), step: 1, percent: false, money: false, near: null });
  return list;
}

interface Index { numbers: number[]; dates: Set<string>; months: Set<string>; days: Set<string>; years: Set<number>; addresses: Set<string>; words: string }
const plain = (text: string) => ` ${text.toLowerCase().replace(/['’]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
const indexes = new WeakMap<EvidenceSection, Index>();
function index(section: EvidenceSection): Index {
  const known = indexes.get(section);
  if (known) return known;
  const { dates, rest } = takeDates(section.text);
  const full = dates.map((d) => d.date).filter((d) => /^\d{4}/.test(d));
  const made: Index = {
    // A figure inside an address or a zoning code is not a figure about the property.
    numbers: figures(takeAddresses(rest).rest.replace(ZONE, " ")).map((f) => f.value),
    dates: new Set(full), months: new Set(full.map((d) => d.slice(0, 7))), days: new Set(dates.map((d) => `--${d.date.slice(-5)}`)), years: new Set(full.map((d) => Number(d.slice(0, 4)))),
    addresses: new Set(takeAddresses(section.text).addresses.map((a) => a.key)), words: plain(section.text),
  };
  indexes.set(section, made);
  return made;
}

function holdsFigure(section: EvidenceSection, f: Figure): boolean {
  const { numbers, years } = index(section);
  if (!f.money && !f.percent && years.has(f.value)) return true;
  const matches = (n: number) => {
    // Rounded only as far as the figure itself shows: $2,914 for 2913.88, $575K for 575,000.
    if (Math.abs(n - f.value) < f.step / 2 + 1e-9 && (f.step >= 1000 || f.value >= 32 || f.money || f.percent || f.step < 1 || n === f.value)) return true;
    if (f.near === "about") return Math.abs(n - f.value) <= f.value * 0.02;
    if (f.near === "over") return n >= f.value && n <= f.value * 1.1;
    if (f.near === "under") return n <= f.value && n >= f.value * 0.9;
    return false;
  };
  return numbers.some((n) => matches(n) || (f.percent && n > 0 && n < 1 && matches(n * 100)));
}
function holdsDate(section: EvidenceSection, date: string): boolean {
  const at = index(section);
  return date.startsWith("--") ? at.days.has(date) : date.length === 7 ? at.months.has(date) : at.dates.has(date);
}

/** Offices, places and ordinary terms that are not a claim that a particular person or company did something. */
const GENERIC = new Set(("the a an of and for to in on at by with your this that ask get have call review confirm before after if no yes cook county city chicago illinois state federal us assessor assessors treasurer recorder deeds deed board appeals "
  + "department buildings building zoning planning housing office clerk ordinance administrator alderperson alderman ward attorney lender inspector inspection contractor architect surveyor title company property taxes tax bill loan estimate "
  + "certificate occupancy error insurance homeowner homeowners senior exemption freeze market sales sale rent rental permit permits north south east west side avenue street line station bus train public school elementary high park "
  + "january february march april may june july august september october november december monday sunday special use planned development noi dscr far hoa ltv sf sq ft mi zip").split(" "));
const NAME = /\b[A-Z][A-Za-z'’&.-]*(?:\s+(?:(?:of|and|&|de|van|the|at|in|on)\s+){0,2}[A-Z][A-Za-z'’&.-]*)+/g;
interface Name { raw: string; words: string[]; opens: boolean }
function names(text: string): Name[] {
  return sentences(text).flatMap((sentence) => Array.from(sentence.matchAll(NAME)).map((m) => ({
    raw: m[0].replace(/['’]s\b|[.,]$/g, ""), opens: m.index === 0,
    words: m[0].replace(/['’]s\b/g, "").split(/\s+/).map((w) => w.replace(/^[^A-Za-z&]+|[^A-Za-z&]+$/g, "")).filter(Boolean),
  })));
}
/** Held as written, without the ordinary words around it, or as two names joined by a small word. */
function holdsName(words: string, name: string[], opens: boolean): boolean {
  const generic = (w: string) => w === "&" || GENERIC.has(w.toLowerCase());
  const rest = [...name];
  while (rest.length && generic(rest[0])) rest.shift();
  while (rest.length && generic(rest[rest.length - 1])) rest.pop();
  if (!rest.length || words.includes(plain(rest.join(" ")))) return true;
  // The first word of a sentence is capitalized whatever it is.
  if (opens && rest.length > 2 && rest.length === name.length && holdsName(words, rest.slice(1), false)) return true;
  return rest.some((w, i) => /^(?:and|&|of|at|in|on)$/i.test(w) && i > 0 && i < rest.length - 1
    && holdsName(words, rest.slice(0, i), false) && holdsName(words, rest.slice(i + 1), false));
}

/** Splits after a sentence, not after "N." or "St." */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?]["”)]?)\s+(?=["“(]?[A-Z$\d])/).reduce<string[]>((list, piece) => {
    const last = list[list.length - 1];
    if (last && /(?:^|\s)(?:[A-Z]|St|Ave|Blvd|Dr|Rd|Mr|Ms|Mrs|No|Inc|Co|Jr|U\.S|vs)\.$/.test(last)) list[list.length - 1] = `${last} ${piece}`;
    else list.push(piece);
    return list;
  }, []).map((s) => s.trim()).filter(Boolean);
}

export interface Untraced { what: "figure" | "date" | "address" | "name"; raw: string }

/**
 * What `text` says that `cited` does not hold. A figure found elsewhere in the report counts only if it is large or
 * exact enough not to be a coincidence; that section is then added to `cited`, so it is printed as a source too.
 */
export function untraced(text: string, sections: EvidenceSection[], cited: Set<string>, title = false): Untraced[] {
  const missing: Untraced[] = [];
  const look = (what: Untraced["what"], raw: string, distinctive: boolean, holds: (s: EvidenceSection) => boolean) => {
    if (sections.some((s) => cited.has(s.id) && holds(s))) return;
    const other = distinctive ? sections.find((s) => !cited.has(s.id) && holds(s)) : undefined;
    if (other) cited.add(other.id); else missing.push({ what, raw });
  };
  const dated = takeDates(text);
  for (const d of dated.dates) look("date", d.raw, true, (s) => holdsDate(s, d.date));
  const placed = takeAddresses(dated.rest);
  for (const a of placed.addresses) look("address", a.raw, true, (s) => index(s).addresses.has(a.key));
  for (const zone of placed.rest.match(ZONE) ?? []) look("name", zone, true, (s) => Array.from(s.text.match(ZONE) ?? []).some((held) => held === zone));
  for (const f of figures(placed.rest.replace(ZONE, " "))) look("figure", f.raw, f.value >= 1000 && !(f.value >= 1900 && f.value < 2100 && !f.money), (s) => holdsFigure(s, f));
  // A Title Case heading capitalizes everything, so names are read from sentences only.
  if (!title) for (const name of names(placed.rest)) look("name", name.raw, true, (s) => holdsName(index(s).words, name.words, name.opens));
  return missing;
}

const all = (sections: EvidenceSection[]) => new Set(sections.map((s) => s.id));
const cites = (from: unknown, sections: EvidenceSection[]) => new Set((Array.isArray(from) ? from : []).map(String).filter((id) => sections.some((s) => s.id === id)));

/** Everything in a draft that the report does not hold, in words the model can act on. */
export function unsupported(content: InsightReportContent, sections: EvidenceSection[]): string[] {
  const problems: string[] = [];
  const check = (where: string, text: string, cited: Set<string>, title = false) => {
    for (const m of untraced(text, sections, cited, title)) problems.push(`${where}: ${m.what} "${m.raw}" is not in ${cited.size === sections.length ? "the evidence" : "the sections it cites"}`);
  };
  check("our_take", content.our_take.headline, all(sections), true);
  check("our_take", content.our_take.body, all(sections));
  content.findings.forEach((f, i) => {
    const cited = cites(f.from, sections);
    if (!cited.size) problems.push(`finding ${i + 1}: "from" names no evidence section`);
    check(`finding ${i + 1}`, f.title, cited, true);
    check(`finding ${i + 1}`, f.body, cited);
  });
  content.steps.forEach((s, i) => { check(`step ${i + 1}`, s.title, all(sections), true); check(`step ${i + 1}`, s.body, all(sections)); });
  return problems;
}

/** Written by the site from what the findings were matched to, never by the model. */
export const sourceLine = (findings: InsightReportContent["findings"]) =>
  `Every figure, date, address and name above was matched to this KnowYourProp report: ${Array.from(new Set(findings.flatMap((f) => f.sources ?? []))).join(", ")}.`;

/** The draft with every unsupported statement taken out, and each finding's sources written by the site. */
export function keepSupported(draft: InsightReportContent, sections: EvidenceSection[]): { content: InsightReportContent; removed: string[] } {
  const removed: string[] = [];
  const clean = (text: string, cited: Set<string>, title = false) => sentences(text).filter((sentence) => {
    const missing = untraced(sentence, sections, cited, title);
    if (missing.length) removed.push(`${sentence} [${missing.map((m) => m.raw).join(", ")}]`);
    return !missing.length;
  }).join(" ");
  const label = (ids: Set<string>) => Array.from(new Set(sections.filter((s) => ids.has(s.id)).map((s) => s.label)));

  const findings = draft.findings.flatMap((finding) => {
    const cited = cites(finding.from, sections);
    if (!cited.size) { removed.push(`${finding.title} [no source]`); return []; }
    if (untraced(finding.title, sections, cited, true).length) { removed.push(`${finding.title} [title]`); return []; }
    const body = clean(finding.body, cited);
    if (!body) return [];
    return [{ ...finding, body, sources: label(cited) }];
  });

  const everything = all(sections);
  // The lead carries the first finding when its own words could not be supported.
  const headline = untraced(draft.our_take.headline, sections, new Set(everything), true).length ? "" : draft.our_take.headline;
  if (!headline) removed.push(`${draft.our_take.headline} [headline]`);
  const body = clean(draft.our_take.body, new Set(everything));
  const lead = findings[0];
  const value = <T extends { value: string }>(cell: T): T => untraced(cell.value, sections, new Set(everything), true).length
    ? (removed.push(`${cell.value} [fact strip]`), { ...cell, value: "Not confirmed" }) : cell;
  const when = (text: string | null | undefined) => (text && !untraced(text, sections, new Set(everything), true).length ? text : null);
  const m = draft.metadata;
  const steps = draft.steps.map((step) => {
    const kept = untraced(step.title, sections, new Set(everything), true).length ? "" : clean(step.body, new Set(everything));
    return kept ? { ...step, body: kept } : null;
  }).filter((s): s is InsightReportContent["steps"][number] => !!s);
  return {
    removed,
    content: {
      ...draft,
      property_line: draft.property_line.split(" · ").filter((part) => {
        const ok = !untraced(part, sections, new Set(everything), true).length;
        if (!ok) removed.push(`${part} [property line]`);
        return ok;
      }).join(" · ") || "Chicago",
      our_take: { headline: headline || lead?.title || draft.property_line, body: body || lead?.body || "" },
      metadata: {
        last_sold: { ...value(m.last_sold), date: when(m.last_sold.date) }, zoning: value(m.zoning),
        property_taxes: { ...value(m.property_taxes), year: when(m.property_taxes.year) }, title_status: value(m.title_status), landmark: value(m.landmark),
      },
      findings, steps, sources: sourceLine(findings),
    },
  };
}
