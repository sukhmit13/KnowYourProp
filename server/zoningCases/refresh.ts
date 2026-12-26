import Anthropic from "@anthropic-ai/sdk";
import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { DEFAULT_DAYS, MONTHLY_DAYS, getShared, putShared } from "../sharedCache";
import { canonicalAttorney, readApplication } from "./application";
import { addBoardNames, addMapChanges, applicationFile, applyApplication, clerkCase, docketCases, fetchClerkYear, fetchLayer, fetchMatter, mergeRefiled, placeByAddress, type BoardResolution, type ZoningCase } from "./sources";
import { casesWhere, removeCases, saveCases } from "./store";

/**
 * Keeps the zoning record current between snapshots, once for the whole site.
 * The live server can be stopped at any time, so the work is done in small steps that each save.
 */
const FILES_PER_STEP = 10;
const LOCK = 770_517;
const matterId = (c: ZoningCase) => c.url?.match(/matterId=([\w-]+)/)?.[1] ?? null;

/** The parts a list refresh must not lose: what the application or the signed resolution said. */
export function keepWhatWasRead(fresh: ZoningCase, saved: ZoningCase | undefined): ZoningCase {
  if (!saved) return fresh;
  return {
    ...fresh,
    outcome: ["continued", "not recorded", "pending"].includes(fresh.outcome) && !["continued", "not recorded", "pending"].includes(saved.outcome) ? saved.outcome : fresh.outcome,
    decided: fresh.decided ?? saved.decided, docUrl: fresh.docUrl ?? saved.docUrl, wardFiled: saved.wardFiled,
    ward: fresh.ward ?? saved.ward, lat: fresh.lat ?? saved.lat, lon: fresh.lon ?? saved.lon, shape: fresh.shape ?? saved.shape,
    statement: saved.statement, fromZone: saved.fromZone, toZone: fresh.toZone ?? saved.toZone,
    applicant: saved.applicant, attorney: saved.attorney, firm: saved.firm, nameStatus: saved.nameStatus,
  };
}

async function refreshLists(): Promise<void> {
  const year = new Date().getFullYear();
  const [docket, polygons, last, current, saved] = await Promise.all([
    fetchLayer(16, `ORD_YEAR >= '${year - 2}' AND ORD_YEAR <= '${year}'`, "ORDINANCE,ORD_YEAR,ADDRESS,JUDGMENT,DESC_"),
    fetchLayer(1, `ORDINANCE_DATE >= DATE '${year - 1}-01-01'`, "ZONE_CLASS,ORDINANCE_NUM,ORDINANCE_DATE,CLERK_DOCNO,CLERK_URL"),
    fetchClerkYear(year - 1), fetchClerkYear(year), casesWhere(sql`year >= ${year - 4}`, true),
  ]);
  const byRecord = new Map(saved.map((c) => [c.record, c]));
  const council = new Map(saved.filter((c) => c.kind === "rezoning" && !c.record.startsWith("Map change")).map((c) => [c.record, c]));
  for (const matter of [...last, ...current]) {
    const c = clerkCase(matter);
    if (c) council.set(c.record, keepWhatWasRead(c, byRecord.get(c.record)));
  }
  const board = docketCases(docket).map((c) => keepWhatWasRead(c, byRecord.get(c.record)));
  const resolutions: any = await db.execute(sql`SELECT case_id AS "caseId", property_address AS "propertyAddress", representative_raw AS "representativeRaw",
    applicant_name AS "applicantName", decision_date AS "decisionDate", pdf_url AS "pdfUrl", raw_case_text AS "rawCaseText" FROM zba_cases WHERE decision_date >= ${`${year - 2}-01-01`}::timestamp`);
  addBoardNames(board, resolutions.rows as BoardResolution[], canonicalAttorney);
  const { kept, dropped } = mergeRefiled(Array.from(council.values()));
  const rezonings = addMapChanges(kept, polygons);
  await placeByAddress(rezonings);
  await saveCases([...rezonings, ...board], new Date().toISOString());
  await removeCases(dropped);
  console.log(`[zoning-cases] Lists refreshed: ${council.size} Council records, ${board.length} Board cases`);
}

const TRANSCRIBE = `These are scanned pages from the City of Chicago's "Application for an Amendment to the Chicago Zoning Ordinance".
Copy the text exactly as printed, line by line, including the form's own labels such as "ATTORNEY", "ADDRESS", "CONTACT PERSON", "EMAIL" and "Present Zoning District".
Do not correct, complete, explain or summarize anything. Write [unreadable] for any word you cannot read with certainty. Output only the copied text.`;

/** The filing's text: its own text layer when it has one, otherwise a transcription of the first pages. */
async function documentText(url: string, pages: number): Promise<string | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const { PDFParse } = await import("pdf-parse") as any;
  const parser = new PDFParse({ data: bytes.slice() });
  try {
    const { text } = await parser.getText({ first: 30 });
    if (/representative\s+for\s+the/i.test(text) && /attorney/i.test(text)) return text;
  } finally { await parser.destroy?.(); }
  if (!process.env.ANTHROPIC_API_KEY) return null;

  const { PDFDocument } = await import("pdf-lib");
  const whole = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const part = await PDFDocument.create();
  const wanted = whole.getPageIndices().slice(0, pages);
  for (const page of await part.copyPages(whole, wanted)) part.addPage(page);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const answer = await client.messages.create({
    model: process.env.REPORT_MODEL || "claude-sonnet-5",
    max_tokens: 8000,
    messages: [{ role: "user", content: [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(await part.save()).toString("base64") } },
      { type: "text", text: TRANSCRIBE },
    ] }],
    ...({ thinking: { type: "adaptive" }, output_config: { effort: "low" } } as any),
  });
  if (answer.stop_reason !== "end_turn") return null;
  return answer.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
}

/** New rezoning requests, once a day. The full lists above take longer and change slowly. */
async function refreshFilings(): Promise<void> {
  const year = new Date().getFullYear();
  const [current, saved] = await Promise.all([fetchClerkYear(year), casesWhere(sql`kind = 'rezoning' AND year >= ${year - 1}`, true)]);
  const byRecord = new Map(saved.map((c) => [c.record, c]));
  const fresh = current.map(clerkCase).filter((c): c is ZoningCase => !!c).map((c) => keepWhatWasRead(c, byRecord.get(c.record)));
  const changed = fresh.filter((c) => { const was = byRecord.get(c.record); return !was || was.outcome !== c.outcome || was.lat == null; });
  await placeByAddress(changed);
  await saveCases(changed, new Date().toISOString());
  console.log(`[zoning-cases] Filings checked: ${fresh.length} this year, ${changed.length} new or changed`);
}

/** Reads who filed the newest applications. The words are copied by the reader; the name rules are the same as for every other record. */
async function readNewFilings(): Promise<void> {
  const year = new Date().getFullYear();
  const waiting = (await casesWhere(sql`kind = 'rezoning' AND year >= ${year - 1} AND body->>'nameStatus' IS NULL AND body->>'url' LIKE '%matterId=%'`, true))
    .sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? ""));
  let done = 0;
  for (const c of waiting) {
    if (done >= FILES_PER_STEP) break;
    const id = matterId(c)!;
    if (await getShared("zoning-filing-tried", id, MONTHLY_DAYS)) continue;
    done++;
    try {
      const matter = await fetchMatter(id);
      const file = applicationFile(matter.attachments);
      const sponsor = matter.filingSponsor ?? null;
      const text = file ? await documentText(file.path, file.own ? 2 : 6) : null;
      applyApplication(c, sponsor, text ? readApplication(text) : null, file?.path ?? null, !file);
      await saveCases([c], new Date().toISOString());
    } catch (e) { console.error(`[zoning-cases] ${c.record}:`, (e as Error).message); }
    await putShared("zoning-filing-tried", id, { at: new Date().toISOString() });
  }
  if (done) console.log(`[zoning-cases] Read ${done} new filings`);
}

let nextCheck = 0;
/** One step at a time, and never two servers at once. Safe to call on every request. */
export async function refreshZoningCases(): Promise<void> {
  if (Date.now() < nextCheck) return;
  nextCheck = Date.now() + 10 * 60_000;
  const client = await pool.connect();
  try {
    const { rows } = await client.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK]);
    if (!rows[0].ok) return;
    try {
      if (!(await getShared("zoning-lists", "checked", DEFAULT_DAYS))) {
        await refreshLists();
        await putShared("zoning-lists", "checked", { at: new Date().toISOString() });
        await putShared("zoning-filings", "checked", { at: new Date().toISOString() });
      }
      if (!(await getShared("zoning-filings", "checked", 1))) {
        await refreshFilings();
        await putShared("zoning-filings", "checked", { at: new Date().toISOString() });
      }
      await readNewFilings();
    } finally { await client.query("SELECT pg_advisory_unlock($1)", [LOCK]); }
  } finally { client.release(); }
}
export const refreshZoningCasesSoon = () => void refreshZoningCases().catch((e) => console.error("[zoning-cases] refresh:", e.message));
