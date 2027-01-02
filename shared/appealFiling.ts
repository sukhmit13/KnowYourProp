/**
 * When, where and on which form a Cook County tax appeal can be filed. Facts from the two offices' own papers.
 * Nothing here is shown in a report. The Board's dates come from its own sheet, which server/appealFiling.ts reads again every week.
 */
export interface BoardWindow { townships: string[]; opens: string; closes: string; evidence: string }
export interface BoardDates { generatedAt: string; session: number; source: string; windows: BoardWindow[] }

const iso = (us: string) => { const [m, d, y] = us.split("/"); return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; };
const DATE = /\b\d{1,2}\/\d{1,2}\/20\d\d\b/g;
const TOWNS = ["Barrington", "Berwyn", "Bloom", "Bremen", "Calumet", "Cicero", "Elk Grove", "Evanston", "Hanover", "Hyde Park", "Jefferson", "Lake", "Lakeview", "Lemont", "Leyden", "Lyons", "Maine", "New Trier", "Niles",
  "North Chicago", "Northfield", "Norwood Park", "Oak Park", "Orland", "Palatine", "Palos", "Proviso", "Rich", "River Forest", "Riverside", "Rogers Park", "Schaumburg", "South Chicago", "Stickney", "Thornton", "West Chicago", "Wheeling", "Worth"];
/** "Lake View", "LAKEVIEW" and "Lakeview" are one township. Lake is another. */
const town = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "").replace(/township$/, "");
const KNOWN = new Map(TOWNS.map((t) => [town(t), t]));
const daysApart = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** Reads the Board's sheet: each group lists its townships, then one line with the day it opens, the day it closes and the day evidence is due. Throws on anything unexpected. */
export function readBoardDates(text: string): Omit<BoardDates, "generatedAt" | "source"> {
  const session = Number(text.match(/(20\d\d) SESSION/i)?.[1]);
  if (!session) throw new Error("Board dates: no session year");
  const windows: BoardWindow[] = []; let waiting: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = KNOWN.get(town(line)), dates = line.match(DATE) ?? [];
    if (name) waiting.push(name);
    else if (waiting.length && dates.length) {
      // The three dates stand on one line right under the townships. Hearing dates come after and are left alone.
      if (dates.length !== 3) throw new Error(`Board dates: ${dates.length} dates for ${waiting.join(", ")}`);
      const [opens, closes, evidence] = dates.map(iso);
      if (!(daysApart(opens, closes) >= 14 && daysApart(opens, closes) <= 60 && daysApart(closes, evidence) >= 0 && daysApart(closes, evidence) <= 45)) throw new Error(`Board dates: ${opens} to ${closes} does not look right`);
      windows.push({ townships: waiting, opens, closes, evidence }); waiting = [];
    }
  }
  const all = windows.flatMap((w) => w.townships);
  if (waiting.length || !windows.length || new Set(all).size !== all.length) throw new Error("Board dates: the sheet could not be matched up");
  return { session, windows };
}

/** The day in Chicago. A server clock on UTC would close a township six hours early. */
export const chicagoDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);
/** Dates read longer ago than this are not relied on. */
export const DATES_GOOD_FOR = 21;

export interface BoardStatus { taxYear: number; status: "open" | "closed" | "not open yet" | "not posted" | "check needed"; opens?: string; closes?: string; evidence?: string; daysLeft?: number; source: string; checked: string }
/** Never says open or closed from old dates: a wrong day costs an owner the year. */
export function boardStatus(township: string | null, dates: BoardDates | null, now = new Date()): BoardStatus {
  const today = chicagoDay(now), source = dates?.source ?? BOARD_DATES_PAGE, checked = dates?.generatedAt.slice(0, 10) ?? "";
  const base = { taxYear: dates?.session ?? Number(today.slice(0, 4)), source, checked };
  const found = township && dates?.windows.find((w) => w.townships.some((t) => town(t) === town(township)));
  if (!dates || !township) return { ...base, status: "check needed" };
  const old = now.getTime() - Date.parse(dates.generatedAt) > DATES_GOOD_FOR * 86_400_000;
  if (!found) return { ...base, status: old ? "check needed" : "not posted" };
  const { opens, closes, evidence } = found, shown = { ...base, opens, closes, evidence };
  // A last day that has passed stays passed. Anything else needs a recent look.
  if (today > closes) return { ...shown, status: "closed" };
  if (old) return { ...shown, status: "check needed" };
  return today < opens ? { ...shown, status: "not open yet" } : { ...shown, status: "open", daysLeft: daysApart(today, closes) };
}

/** One township's window, small enough to ride along with the first look. The page works out open or closed on the day it is read. */
export interface BoardWindowFor { taxYear: number; checked: string; source: string; opens?: string; closes?: string; evidence?: string }
export function boardWindowFor(township: string | null | undefined, dates: BoardDates | null): BoardWindowFor | null {
  if (!township || !dates) return null;
  const found = dates.windows.find((w) => w.townships.some((t) => town(t) === town(township)));
  return { taxYear: dates.session, checked: dates.generatedAt.slice(0, 10), source: dates.source, ...(found ? { opens: found.opens, closes: found.closes, evidence: found.evidence } : {}) };
}
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
/**
 * The Board's window in one sentence, so a reader is told the day and not sent to look it up.
 * Null when the dates were read too long ago to rely on: the page then links the Board's own calendar.
 */
export function boardLine(township: string, w: BoardWindowFor | null | undefined, today = chicagoDay()): string | null {
  if (!w) return null;
  if (w.closes && today > w.closes) return `The Board of Review's ${w.taxYear} window for ${township} closed ${longDay(w.closes)}.`;
  if (daysApart(w.checked, today) > DATES_GOOD_FOR) return null;
  if (!w.opens || !w.closes) return `The Board of Review had not posted ${township}'s ${w.taxYear} dates when we last looked on ${longDay(w.checked)}.`;
  return today < w.opens ? `The Board of Review's ${w.taxYear} window for ${township} opens ${longDay(w.opens)} and closes ${longDay(w.closes)}.`
    : `The Board of Review's ${w.taxYear} window for ${township} is open until ${longDay(w.closes)}${w.evidence ? `, with evidence due ${longDay(w.evidence)}` : ""}.`;
}

export const BOARD_DATES_PAGE = "https://www.cookcountyboardofreview.com/dates/dates-and-deadlines";
export const ASSESSOR_CALENDAR = "https://www.cookcountyassessoril.gov/assessment-calendar-and-deadlines";

export interface AppealForm {
  id: string; name: string; office: "Assessor" | "Board of Review"; file: string; page: string;
  /** Tax years printed on the form, where it prints them. */
  years?: number[];
  /** The day we last saw that this was the office's current form, and the day to look again. */
  checked: string; recheckBy: string; note?: string;
  /** Where the office posts this exact file. When its page links to another one, there is a newer form. */
  link?: string;
}
export const BOARD_FORMS = "https://www.cookcountyboardofreview.com/forms";
const BOARD_FILES = "https://www.cookcountyboardofreview.com/sites/g/files/ywwepo261/files/document/file";
export const APPEAL_FORMS: AppealForm[] = [
  { id: "certificate-of-error", name: "Certificate of Error Application", office: "Assessor", file: "certificate-of-error-form.pdf", page: "https://www.cookcountyassessoril.gov/valuation/certificates-error-valuations",
    years: [2025, 2024, 2023, 2022, 2021], checked: "2026-12-30", recheckBy: "2027-01-04", note: "Prints the previous assessor's name, and 2021 was due December 31, 2026. Ask the Assessor for a 2027 form first." },
  { id: "general-attestation", name: "General Attestation", office: "Assessor", file: "general-attestation-form.pdf", page: "https://www.cookcountyassessoril.gov/form-document/general-attestation",
    checked: "2026-12-31", recheckBy: "2027-01-04", note: "Prints the previous assessor's name. It has to be notarized." },
  { id: "board-complaint", name: "Board of Review Complaint", office: "Board of Review", file: "board-complaint-2026.pdf", link: `${BOARD_FILES}/2026-08/2026%20Complaint%20form.pdf`, page: BOARD_FORMS, years: [2026], checked: "2027-01-02", recheckBy: "2027-06-01" },
  { id: "board-affidavit", name: "Board of Review General Affidavit", office: "Board of Review", file: "board-general-affidavit-2026.pdf", link: `${BOARD_FILES}/2026-07/GenAffidavit2026.pdf`, page: BOARD_FORMS, years: [2026], checked: "2027-01-02", recheckBy: "2027-06-01" },
  { id: "board-short-affidavit", name: "Board of Review Short Form Affidavit", office: "Board of Review", file: "board-short-affidavit-2026.pdf", link: `${BOARD_FILES}/2026-07/ShrtFormAff-2026.pdf`, page: BOARD_FORMS, years: [2026], checked: "2027-01-02", recheckBy: "2027-06-01" },
  { id: "board-vacancy", name: "Board of Review Vacancy / Occupancy Affidavit", office: "Board of Review", file: "board-vacancy-affidavit-2026.pdf", link: `${BOARD_FILES}/2026-07/Vacc-OccAff-2026.pdf`, page: BOARD_FORMS, years: [2026], checked: "2027-01-02", recheckBy: "2027-06-01" },
];
/** What the Board's own pages say now, read every week. The Assessor's pages refuse automated reads, so a person looks at those by the date above. */
export interface BoardPapers { generatedAt: string; links: string[]; rulesUpdated: string }
/** Whether someone has to look for a newer form before this one is used. */
export const formDue = (form: AppealForm, today = chicagoDay(), papers?: BoardPapers | null) => today >= form.recheckBy || (!!form.link && !!papers && !papers.links.includes(form.link));
export const rulesDue = (rules: OfficeRules, today = chicagoDay(), papers?: BoardPapers | null) => today >= rules.recheckBy || (!!rules.updated && !!papers && papers.rulesUpdated !== rules.updated);

/** The offices' own rules that decide what an appeal must contain. Each was read in full on the day shown. */
export interface OfficeRule { office: "Assessor" | "Board of Review"; rule: string; says: string }
export interface OfficeRules { office: OfficeRule["office"]; year: number; source: string; checked: string; recheckBy: string;
  /** The date the office's page says its rules were last changed. */
  updated?: string }
export const OFFICE_RULES: OfficeRules[] = [
  { office: "Assessor", year: 2026, source: "https://www.cookcountyassessoril.gov/official-appeal-rules-cook-county-assessor", checked: "2026-12-31", recheckBy: "2027-01-04" },
  { office: "Board of Review", year: 2026, source: "https://www.cookcountyboardofreview.com/board-review-official-rules", updated: "July 27, 2026", checked: "2027-01-02", recheckBy: "2027-06-01" },
];
export const RULES_READ: OfficeRule[] = [
  { office: "Assessor", rule: "5", says: "An owner can file without an attorney, including an LLC." },
  { office: "Assessor", rule: "12", says: "Include a dated photo of the front, unless the owner lives there. A purchase or sale within two years of January 1 of the appeal year has to be disclosed, with its papers." },
  { office: "Assessor", rule: "27", says: "A Certificate of Error for a past year can be emailed at any time, with the application and all the proof together. There is no second review, and none can be issued once that tax year is closed." },
  { office: "Board of Review", rule: "1", says: "An owner can file for property titled in their own name. Everyone else, including an LLC, needs an attorney." },
  { office: "Board of Review", rule: "14", says: "Everyone files a brief by the evidence day. It includes a color photo of the front taken in the past twelve months." },
  { office: "Board of Review", rule: "17", says: "An affidavit comes from someone who knows the facts themselves." },
  { office: "Board of Review", rule: "18", says: "Disclose the purchase price, and the date if it was within three years of January 1 of the tax year. File the sale papers, name the buyer and seller, and say whether they are related. A price well above or below the Assessor's value needs an affidavit about how the sale came about." },
];

/** One online filing the Assessor is taking now, in the County's own words. */
export interface OpenFiling { group: string; name: string; about: string; url: string }
export interface OpenFilings { generatedAt: string; source: string; filings: OpenFiling[] }
export const OPEN_FILINGS_PAGE = "https://propertytaxfilings.cookcountyil.gov/Pub/AvailableFilings";
