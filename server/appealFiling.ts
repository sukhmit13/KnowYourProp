import fs from "fs";
import path from "path";
import { load } from "cheerio";
import { APPEAL_FORMS, BOARD_FORMS, BOARD_DATES_PAGE, formDue, OFFICE_RULES, OPEN_FILINGS_PAGE, readBoardDates, type AppealForm, type BoardDates, type BoardPapers, type OpenFiling, type OpenFilings } from "../shared/appealFiling";
import { DATA_DIR, onListChange, type KeptList } from "./keptLists";

const FILE = "appeal_dates.json", AGENT = { "User-Agent": "property-report-site/1.0" };

async function pdfText(data: Buffer): Promise<string> {
  const { PDFParse } = await import("pdf-parse") as any, parser = new PDFParse({ data });
  try { return (await parser.getText()).text; } finally { await parser.destroy?.(); }
}
const open = async (url: string) => {
  const res = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
};
/** The Board's page links to one sheet of dates, and adds townships to it through the year. The link changes, so it is read from the page. */
export function datesLink(html: string): string {
  const links = Array.from(new Set((html.match(/href="[^"]+\.pdf"/gi) ?? []).map((h) => h.slice(6, -1)).filter((h) => /township/i.test(h) && /open/i.test(h))));
  if (links.length !== 1) throw new Error(`Board dates: ${links.length} sheets linked`);
  const url = new URL(links[0], BOARD_DATES_PAGE);
  if (url.hostname !== new URL(BOARD_DATES_PAGE).hostname) throw new Error("Board dates: the sheet is on another site");
  return url.href;
}
export async function collectBoardDates(): Promise<BoardDates> {
  const source = datesLink(await (await open(BOARD_DATES_PAGE)).text());
  return { generatedAt: new Date().toISOString(), source, ...readBoardDates(await pdfText(Buffer.from(await (await open(source)).arrayBuffer()))) };
}
/** Read again every week. A sheet that cannot be read leaves the old dates, which stop being relied on after three weeks. */
export const APPEAL_DATES: KeptList = { key: "appeal-dates-v1", files: [FILE], days: 7, build: async () => ({ [FILE]: { ...await collectBoardDates() } }) };

/** The Assessor's page of everything that can be filed online now: appeals by type, and exemptions by year. */
export function readOpenFilings(html: string): OpenFiling[] {
  const $ = load(html), clean = (text: string) => text.replace(/\s+/g, " ").trim(), found: OpenFiling[] = [];
  let group = "";
  $("#available-filings-list").find("h4, li").each((_, el) => {
    if (el.tagName === "h4") { group = clean($(el).text()); return; }
    const link = $(el).find("a").first(), name = clean(link.text());
    if (name) found.push({ group, name, about: clean($(el).children("div").last().text()), url: new URL(link.attr("href") ?? "", OPEN_FILINGS_PAGE).href });
  });
  // Something can always be filed, so an empty page is a changed page.
  if (!found.length) throw new Error("Assessor filings: none could be read");
  return found;
}
const FILINGS = "appeal_open_filings.json";
export const OPEN_FILINGS: KeptList = { key: "open-filings-v1", files: [FILINGS], days: 7, build: async () =>
  ({ [FILINGS]: { generatedAt: new Date().toISOString(), source: OPEN_FILINGS_PAGE, filings: readOpenFilings(await (await open(OPEN_FILINGS_PAGE)).text()) } }) };

const PAPERS = "appeal_board_papers.json";
/** The files linked from the Board's forms page, and the date on its rules, so a new form or rule is noticed the week it is posted. */
export function readBoardPapers(forms: string, rules: string): Omit<BoardPapers, "generatedAt"> {
  const $ = load(forms), links = Array.from(new Set($("a[href]").map((_, a) => new URL($(a).attr("href")!, BOARD_FORMS).href).get().filter((h) => /\.pdf$/i.test(h))));
  const rulesUpdated = load(rules)("body").text().replace(/\s+/g, " ").match(/Last updated:? ([A-Z][a-z]+ \d{1,2}, 20\d\d)/i)?.[1];
  if (links.length < 4 || !rulesUpdated) throw new Error("Board forms or rules: the page has changed");
  return { links, rulesUpdated };
}
export const BOARD_PAPERS: KeptList = { key: "board-papers-v1", files: [PAPERS], days: 7, build: async () => {
  const [forms, rules] = await Promise.all([BOARD_FORMS, OFFICE_RULES.find((r) => r.office === "Board of Review")!.source].map(async (url) => (await open(url)).text()));
  return { [PAPERS]: { generatedAt: new Date().toISOString(), ...readBoardPapers(forms, rules) } };
} };

const held = new Map<string, unknown>();
function kept<T>(file: string): T | null {
  if (!held.has(file)) {
    let body: T | null = null;
    try { body = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")) as T; } catch { /* not collected yet */ }
    held.set(file, body);
  }
  return held.get(file) as T | null;
}
for (const file of [FILE, FILINGS, PAPERS]) onListChange(file, () => { held.delete(file); });
export const boardDates = () => kept<BoardDates>(FILE);
export const boardPapers = () => kept<BoardPapers>(PAPERS);
export const openFilings = () => kept<OpenFilings>(FILINGS);

/** A blank form, and whether it is past the day we said we would check for a newer one. */
export function blankForm(id: string): { form: AppealForm; pdf: Buffer; checkFirst: boolean } {
  const form = APPEAL_FORMS.find((f) => f.id === id);
  if (!form) throw new Error(`No form called ${id}`);
  return { form, pdf: fs.readFileSync(path.join(DATA_DIR, "appeal_forms", form.file)), checkFirst: formDue(form, undefined, boardPapers()) };
}
