import type Anthropic from "@anthropic-ai/sdk";
import { printedFeet, type FiledBuilding, type FiledDrawing, type FiledPlan, type FiledPlans, type Surveyor } from "../shared/filedPlan";
import { normalizeProName } from "../shared/normalizeProName";
import type { Side } from "../shared/lotLayout";
import { addCost, noCost, readJson, usageCost, words, type Cost } from "./newsSearch";
import { remember } from "./sharedCache";
import { fetchMatter } from "./zoningCases/sources";
import { casesAt } from "./zoningCases/store";

/**
 * Surveys and site plans inside rezoning filings. Most are scans with no words a computer can search, so an AI looks at small
 * pictures of the pages to find the drawing, then two separate readings copy the printed sizes off that one page.
 * This code, not the AI, turns the printed text into feet and keeps only what both readings copied the same.
 * shared/filedPlan.ts then checks the lot and the buildings against the City's and the County's maps before anything is shown.
 * Survey pages carry owners' names. Only sizes, dates, the page number and the surveyor are kept.
 */
const READER = () => process.env.PLAN_MODEL || process.env.REPORT_MODEL || "claude-sonnet-5";
type Client = Pick<Anthropic, "messages">;
const FILINGS = 3, FILE_BYTES = 20_000_000, PAGES = 120, PER_SHEET = 9;
/** A filing never changes once it is made. A new one at the address changes the key. */
const KEEP_DAYS = 365;

/** Letters, disclosures and notices never hold a drawing. */
const worthOpening = (a: any) => /\.pdf$/i.test(a?.path ?? "") && !/LETTER|\bEDS\b|NOTICE|AFFIDAVIT|DISCLOSURE/i.test(a.fileName ?? "");

/** Every page of the files, numbered, nine to a sheet. The page is drawn as it is stored, so a turn means the same thing in the next step. */
export async function pageSheets(files: Uint8Array[]): Promise<{ sheets: Uint8Array[]; pages: { file: number; page: number }[] }> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const sources = await Promise.all(files.map(f => PDFDocument.load(f, { ignoreEncryption: true })));
  const pages = sources.flatMap((s, file) => s.getPageIndices().map(page => ({ file, page }))).slice(0, PAGES), sheets: Uint8Array[] = [];
  for (let at = 0; at < pages.length; at += PER_SHEET) {
    const out = await PDFDocument.create(), font = await out.embedFont(StandardFonts.HelveticaBold), sheet = out.addPage([1020, 1320]);
    const here = pages.slice(at, at + PER_SHEET);
    for (let i = 0; i < here.length; i++) {
      const [x, y] = [(i % 3) * 340, 1320 - (Math.floor(i / 3) + 1) * 440];
      sheet.drawText(String(at + i + 1), { x: x + 8, y: y + 418, size: 20, font, color: rgb(0.8, 0, 0) });
      const source = sources[here[i].file].getPage(here[i].page);
      if (!source.node.Contents()) continue;
      const [drawn] = await out.embedPages([source]), scale = Math.min(324 / drawn.width, 404 / drawn.height);
      sheet.drawPage(drawn, { x: x + 8, y: y + 8, xScale: scale, yScale: scale });
      sheet.drawRectangle({ x: x + 8, y: y + 8, width: drawn.width * scale, height: drawn.height * scale, borderWidth: 1, borderColor: rgb(0.6, 0.6, 0.6) });
    }
    sheets.push(await out.save());
  }
  return { sheets, pages };
}

/** One page upright: whole, then its four corners twice as large with some overlap, so small print can be read. turn is clockwise. */
export async function closeUp(file: Uint8Array, page: number, turn: 0 | 90 | 180 | 270): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const source = (await PDFDocument.load(file, { ignoreEncryption: true })).getPage(page), out = await PDFDocument.create();
  const box = source.getMediaBox(), W = box.width, H = box.height, part = 0.56;
  const cut = (l: number, b: number, w: number, h: number) => ({ left: box.x + l * W, bottom: box.y + b * H, right: box.x + (l + w) * W, top: box.y + (b + h) * H });
  const boxes = [cut(0, 0, 1, 1), ...[[0, 1 - part], [1 - part, 1 - part], [0, 0], [1 - part, 0]].map(([l, b]) => cut(l, b, part, part))];
  for (const piece of await out.embedPages(boxes.map(() => source), boxes)) {
    const sideways = turn % 180 !== 0, scale = 1400 / Math.max(piece.width, piece.height), w = piece.width * scale, h = piece.height * scale;
    const [x, y] = turn === 90 ? [0, w] : turn === 180 ? [w, h] : turn === 270 ? [h, 0] : [0, 0];
    out.addPage(sideways ? [h, w] : [w, h]).drawPage(piece, { x, y, xScale: scale, yScale: scale, rotate: degrees(-turn) });
  }
  return out.save();
}

export const FIND = `These sheets show every page of a zoning filing in Chicago as small pictures. Each has a red number above its top left corner.
Find the pages that hold:
- "survey": a plat of survey made by a land surveyor, showing the lot lines with their measured lengths
- "site plan": an architect's drawing of the whole lot from above, showing the lot lines with their lengths and where the buildings sit
Floor plans, elevations, zoning maps, location maps, photos, landscape plans and forms do not count.
For each, say which way the tops of the letters point in the small picture, going by most of the words on the drawing: "up", "right", "down" or "left".
Reply with JSON only: {"pages":[{"number":1,"kind":"survey","tops":"up"}]}. Use {"pages":[]} when there are none.`;

export const read = (address: string, kind: string) => `This is one page of a zoning filing, shown whole and then as four enlarged corners. It should be a ${kind} that covers ${address}, Chicago.
Copy the sizes printed on it for the lot at ${address}. If the drawing shows more than one lot, copy only the numbers for the lot with that street number.
Rules:
- Copy each number exactly as printed, with its foot and inch marks, such as 20.86' or 20'-10". Never measure, add up or work out a number. When a wall or lot line is printed only in pieces along one straight run, copy the pieces in order as a list, such as ["40.80'", "6.15'"]. Use null when it is not printed or you cannot read every digit.
- Lot width runs along the street in front. Lot depth runs from that street to the rear lot line. Where both a recorded and a measured length are printed, copy the measured one.
- A building's width runs along the same street and its depth away from it. Use the overall outside size, not one jog of a wall. When two opposite walls have different lengths, copy the longer.
- "main" is the building nearest the front street. "rear" is a separate house, coach house or garage behind it.
- "existing" is what stood when the drawing was made. "proposed" is anything labeled new or proposed.
- front: from the front lot line to the main building's wall, the smallest printed. behind: from the main building to the rear lot line. sides: from each side lot line to the main building, the smallest printed for each side.
- dated: the date of the field work or of the drawing, as YYYY-MM-DD, or YYYY when that is all it shows.${kind === "survey" ? `
- surveyor: who made the survey, from the surveyor's certificate, seal or signature block. person is the licensed land surveyor's printed name, company is the surveying company that certifies it, and license is the land surveyor's own number, which starts with 035 or 35. Never the owner, the client or whoever ordered the survey.` : ""}
Reply with JSON only:
{"covers":true,"dated":null,"lotWidth":null,"lotDepth":null,"lotArea":null,"front":null,"behind":null,"sides":[{"side":"North","feet":"1.39'"}],"buildings":[{"place":"main","status":"existing","stories":"2","width":null,"depth":null}]${kind === "survey" ? `,"surveyor":{"person":null,"company":null,"license":null}` : ""}}
"covers" is false when the page does not show the lot at ${address}, or is not a ${kind}.`;

/** How far to turn a page clockwise so its letters stand up. */
export const TURN: Record<string, 0 | 90 | 180 | 270> = { up: 0, left: 90, down: 180, right: 270 };
const SIDES = ["North", "South", "East", "West"];
type Reading = Pick<FiledPlan, "dated" | "lotWidth" | "lotDepth" | "lotArea" | "front" | "behind" | "sides" | "buildings">;
/** Only the sizes, in feet. Anything that is not a printed length becomes null. */
export function readingOf(raw: any): Reading | null {
  if (raw?.covers !== true) return null;
  // A wall printed in pieces is added up here. One piece that can't be read spoils the total.
  const length = (x: unknown, most = 2000) => {
    const pieces = (Array.isArray(x) ? x : [x]).map(p => printedFeet(typeof p === "string" ? p : null));
    if (!pieces.length || pieces.length > 8 || pieces.some(p => p == null)) return null;
    const n = Math.round(pieces.reduce<number>((sum, p) => sum + p!, 0) * 100) / 100;
    return n <= most ? n : null;
  };
  return {
    dated: /^(19|20)\d\d(-\d\d-\d\d)?$/.test(raw.dated ?? "") ? raw.dated : null,
    lotWidth: length(raw.lotWidth), lotDepth: length(raw.lotDepth), lotArea: length(raw.lotArea, 5_000_000), front: length(raw.front), behind: length(raw.behind),
    sides: (Array.isArray(raw.sides) ? raw.sides : []).flatMap((s: any) => { const feet = length(s?.feet); return SIDES.includes(s?.side) && feet != null ? [{ side: s.side as Side, feet }] : []; }),
    buildings: (Array.isArray(raw.buildings) ? raw.buildings : []).filter((b: any) => ["main", "rear"].includes(b?.place) && ["existing", "proposed"].includes(b?.status))
      .map((b: any): FiledBuilding => ({ place: b.place, status: b.status, stories: /^\d(\s*1\/2)?$/.exec(String(b.stories ?? "").replace("½", " 1/2").replace(/\.5$/, " 1/2").replace(/\s+/g, " ").trim())?.[0] ?? null, width: length(b.width), depth: length(b.depth) })),
  };
}
const same = (a: number | null, b: number | null) => (a != null && b != null && Math.abs(a - b) < 0.015 ? a : null);
/** Illinois numbers its land surveyors 035-000000. A company's number starts with 184 and is not the same thing. */
export function surveyorOf(raw: any): Surveyor {
  const name = (x: unknown) => { const t = typeof x === "string" ? x.replace(/\s+/g, " ").trim() : ""; return t.length >= 4 && t.length <= 90 && /[a-z]{2}/i.test(t) ? t : null; };
  // Some print it as 35-3758, without the zeros.
  const digits = /^\s*(?:no\.?\s*)?0?35\D*(\d{4,6})\s*$/i.exec(String(raw?.surveyor?.license ?? ""))?.[1];
  return { person: name(raw?.surveyor?.person), company: name(raw?.surveyor?.company), license: digits ? `035-${digits.padStart(6, "0")}` : null };
}
/** A name both readings spelled the same. A person on their own needs the license number too, so a client's name can't slip in. */
export function agreedSurveyor(a: Surveyor, b: Surveyor): Surveyor | undefined {
  const alike = (x: string | null, y: string | null) => (x && y && normalizeProName(x) === normalizeProName(y) ? x : null);
  const license = a.license && a.license === b.license ? a.license : null, company = alike(a.company, b.company), person = company || license ? alike(a.person, b.person) : null;
  return person || company ? { person, company, license } : undefined;
}
/** What two separate readings copied alike. */
export function agreed(a: Reading, b: Reading): Reading {
  return {
    dated: a.dated === b.dated ? a.dated : a.dated && b.dated && a.dated.slice(0, 4) === b.dated.slice(0, 4) ? a.dated.slice(0, 4) : null,
    lotWidth: same(a.lotWidth, b.lotWidth), lotDepth: same(a.lotDepth, b.lotDepth), lotArea: same(a.lotArea, b.lotArea), front: same(a.front, b.front), behind: same(a.behind, b.behind),
    sides: a.sides.filter(x => b.sides.some(y => y.side === x.side && same(x.feet, y.feet) != null)),
    buildings: a.buildings.flatMap(x => {
      const alike = (list: FiledBuilding[]) => list.filter(z => z.place === x.place && z.status === x.status), y = alike(b.buildings)[0];
      // Two rear buildings can't be told apart from one reading to the next.
      return !y || alike(a.buildings).length > 1 || alike(b.buildings).length > 1 ? [] : [{ ...x, stories: x.stories === y.stories ? x.stories : null, width: same(x.width, y.width), depth: same(x.depth, y.depth) }];
    }),
  };
}

export interface Filing { record: string; url: string; filed: string | null; files: { url: string; bytes: Uint8Array }[] }
export async function readFiling(client: Client, filing: Filing, address: string): Promise<{ plans: FiledPlan[]; drawings: FiledDrawing[]; cost: Cost }> {
  let cost = noCost();
  const ask = async (pdfs: Uint8Array[], text: string) => {
    const answer = await client.messages.create({
      model: READER(), max_tokens: 6000,
      messages: [{ role: "user", content: [
        ...pdfs.map(pdf => ({ type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: Buffer.from(pdf).toString("base64") } })),
        { type: "text" as const, text },
      ] }],
      ...({ thinking: { type: "adaptive" }, output_config: { effort: "medium" } } as any),
    });
    cost = addCost(cost, usageCost(answer.usage, 0));
    if (answer.stop_reason !== "end_turn") throw new Error(`the reader stopped early (${answer.stop_reason})`);
    return readJson(words(answer.content));
  };
  const { sheets, pages } = await pageSheets(filing.files.map(f => f.bytes));
  const listed = await ask(sheets, FIND);
  const found = (Array.isArray(listed?.pages) ? listed.pages : []).filter((p: any) => pages[p?.number - 1] && ["survey", "site plan"].includes(p.kind) && p.tops in TURN);
  const plans: FiledPlan[] = [], drawings: FiledDrawing[] = [];
  for (const kind of ["survey", "site plan"] as const) for (const { number, tops } of found.filter((p: any) => p.kind === kind).slice(0, 2)) {
    const at = pages[number - 1], picture = await closeUp(filing.files[at.file].bytes, at.page, TURN[tops]);
    const raw = await Promise.all([1, 2].map(() => ask([picture], read(address, kind)))), [a, b] = raw.map(readingOf);
    if (!a || !b) continue;
    const sizes = agreed(a, b), surveyor = kind === "survey" ? agreedSurveyor(surveyorOf(raw[0]), surveyorOf(raw[1])) : undefined;
    const drawing = { kind, record: filing.record, file: filing.files[at.file].url, page: at.page + 1, filed: filing.filed, dated: sizes.dated };
    drawings.push(surveyor ? { ...drawing, surveyor } : drawing);
    if (sizes.lotWidth == null || sizes.lotDepth == null) continue;
    plans.push({ ...drawing, url: filing.url, ...sizes });
    break;
  }
  return { plans, drawings, cost };
}

async function openFiling(record: string, url: string, filed: string | null): Promise<Filing> {
  const matter = await fetchMatter(/matterId=([\w-]+)/.exec(url)![1]);
  const files = await Promise.all((matter.attachments ?? []).filter(worthOpening).slice(0, 6).map(async (a: any) => {
    const res = await fetch(a.path, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${record}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.length <= FILE_BYTES ? { url: a.path as string, bytes } : null;
  }));
  return { record, url, filed, files: files.filter((f): f is NonNullable<typeof f> => !!f) };
}

let client: Anthropic | null = null;
/** The newest filings at this address. A filing found only because its area covers the lot is about a larger site, so it is left out. */
export async function getFiledPlans(address: string): Promise<FiledPlans> {
  // The same street and number can exist in a suburb, and these are Chicago's filings.
  if (/,/.test(address) && !/,\s*chicago\b/i.test(address)) return { checked: true, filings: [], plans: [], drawings: [] };
  const cases = (await casesAt([{ address }])).filter(({ found, by }) => by === "address" && found.kind === "rezoning" && /matterId=[\w-]+/.test(found.url ?? "") && found.nameStatus !== "alderman")
    .map(({ found }) => ({ record: found.record, url: found.url!, filed: found.filed ?? String(found.year) })).sort((a, b) => b.filed.localeCompare(a.filed)).slice(0, FILINGS);
  if (!cases.length) return { checked: true, filings: [], plans: [], drawings: [] };
  if (!process.env.ANTHROPIC_API_KEY) return { checked: false, filings: cases, plans: [], drawings: [] };
  client ??= new (await import("@anthropic-ai/sdk")).default({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 });
  const all = await Promise.all(cases.map(c => remember("filed-plan-3", [c.record, address.toUpperCase().replace(/,.*/, "").trim()], KEEP_DAYS, async () => {
    const started = Date.now(), { plans, drawings, cost } = await readFiling(client!, await openFiling(c.record, c.url, c.filed), address.replace(/,.*/, "").trim());
    const { dollarsFor } = await import("./newsReport");
    console.log(`[filed plans] ${c.record}: ${plans.length ? plans.map(p => `${p.kind} on page ${p.page}`).join(", ") : "none read"}, ${Math.round((Date.now() - started) / 1000)}s, about $${dollarsFor(READER(), cost).toFixed(3)}`);
    return { plans, drawings };
  }).catch((e) => { console.warn(`[filed plans] ${c.record}:`, (e as Error).message); return null; })));
  const order = (a: FiledDrawing, b: FiledDrawing) => Number(b.kind === "survey") - Number(a.kind === "survey") || (b.filed ?? "").localeCompare(a.filed ?? "");
  return { checked: all.every(Boolean), filings: cases, plans: all.flatMap(p => p?.plans ?? []).sort(order), drawings: all.flatMap(p => p?.drawings ?? []).sort(order) };
}

/** For a page that can't wait a minute for a first reading. The reading carries on and is kept for the next time. */
export const filedPlansSoon = (address: string, ms = 45_000): Promise<FiledPlans | null> =>
  Promise.race([getFiledPlans(address), new Promise<null>((done) => setTimeout(done, ms, null).unref())]).catch(() => null);
