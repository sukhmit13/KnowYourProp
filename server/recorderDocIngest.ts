// ─── Debt Snapshot Stage 1: recorder-document ingest + extraction ───
// For each recorded document in a parcel's property-records list, produce a
// structured JSON object: fetch the file inside a live recorder session →
// use its PDF text layer if present (free) → fall back to Mistral OCR only
// for scans → extract fields with Claude. Results are cached forever by
// document number (recorded instruments are immutable).
//
// Stage 2 (reconciliation / lien-stack) will consume the array returned by
// ingestParcel(); for now it is logged.

import { docketNumbers } from "@shared/cityRecordMatch";
import { db } from "./db";
import { recorderDocCache, type LienDocument } from "@shared/schema";
import { isOwnershipDeed } from "@shared/deedDocument";
import { saveDeedCopy } from "./deedCopies";
import { eq } from "drizzle-orm";
import { getLienData } from "./lienSearch";
import { openRecorderBrowser, loadRecorderResults, fetchRecorderPdf } from "./recorderBrowser.mjs";
import { directRecorderResting } from "./recorderRoute";
import { recordRetrievalAttempt } from "./retrievalHealth";
import { groundedJudgmentDetails, needsJudgmentDetails, type JudgmentDetails } from "@shared/judgmentDetails";
import { checkedFigures, needsFigureCheck } from "./documentFigures";
import { groundedFilingDetails, isClaimRecord, needsFilingDetails, type RecorderFilingDetails } from "@shared/recorderFilingDetails";

const EXTRACT_MODEL = "claude-haiku-4-5";
const OCR_MODEL = "mistral-ocr-latest";
const CONCURRENCY = 4; // OCR + LLM extraction workers
const MIN_TEXT_LAYER_CHARS = 100; // below this, treat the PDF as a scan → OCR

export interface ExtractedRecorderDoc {
  doc_number: string;
  doc_type: string;
  recording_date: string | null;
  execution_date: string | null;
  pins: string[];
  parties: { borrower: string | null; lender: string | null; assignor: string | null; assignee: string | null };
  amount: number | null;                     // LOAN principal from the doc body — NOT the index consideration
  index_consideration_amount: number | null; // consideration/transfer figure if the doc restates it
  interest_rate: number | null;              // annual %, e.g. 5.25
  maturity_date: string | null;
  modifies: {                                // null unless doc_type = modification/amendment
    references_doc: string | null;
    new_amount: number | null;
    new_maturity_date: string | null;
    new_interest_rate: number | null;
    summary: string | null;
  } | null;
  references_docs: string[];
  debtor_name: string | null;
  /** Absent on legacy extractions; null fields mean read but not stated. */
  judgment_details?: JudgmentDetails | null;
  filing_details?: RecorderFilingDetails | null;
  /** City hearing docket numbers printed in the document. Absent on older saves. */
  city_dockets?: string[];
  is_partial: boolean;
  is_blanket: boolean;
  /** Revolving/open-end instrument (HELOC, business LOC). Optional — older
   *  cached extractions predate this flag; absent = false. */
  is_credit_line?: boolean;
  extraction_confidence: "high" | "medium" | "low";
  /** "index" = index-only stub (pre-sale-window doc; never downloaded/OCR'd,
   *  never cached in recorder_doc_cache). */
  text_source: "text-layer" | "ocr" | "index";
  /** True only on index-only stubs built from the recorder index row. */
  index_only?: boolean;
  /** Its amount, rate, dates and names were found in the document's words, or agreed by a second reading. */
  figures_checked?: boolean;
}

// ─── Doc-type relevance filter ───────────────────────────────────────────────
// Only ingest the doc types the debt engine uses: mortgage, release,
// satisfaction, assignment, modification, subordination, deed, lis_pendens,
// foreclosure, notice_default, judgment_lien, tax_lien, mechanics_lien.
const RELEVANT_CATEGORIES = new Set([
  "mortgage", "release", "deed", "foreclosure", "litigation",
  "judgment", "federal_tax", "state_tax", "mechanic", "lien", "other_lien",
]);
const RELEVANT_TYPE_RE = /assign|modif|subordinat|satisfact|lis\s*pendens|notice\s*of\s*default/i;
const SKIP_TYPE_RE = /financing\s*stmt|\bucc\b|plat\s|survey|certificate\s*of\s*error/i;

export function isRelevantRecorderDoc(d: Pick<LienDocument, "documentType" | "category">): boolean {
  if (SKIP_TYPE_RE.test(d.documentType || "")) return false;
  return RELEVANT_CATEGORIES.has(d.category) || RELEVANT_TYPE_RE.test(d.documentType || "") || isClaimRecord(d);
}

// ─── Cache ───────────────────────────────────────────────────────────────────
// Idempotent provisioning: guarantees the table exists in any environment
// (drizzle-kit push is blocked in this project by unrelated legacy tables).
let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db.execute(`CREATE TABLE IF NOT EXISTS recorder_doc_cache (
      doc_number text PRIMARY KEY,
      extraction jsonb NOT NULL,
      text_source text NOT NULL,
      created_at timestamp DEFAULT now()
    )` as any).then(() => undefined).catch(e => { tableReady = null; throw e; });
  }
  return tableReady;
}

async function cacheGet(docNumber: string): Promise<ExtractedRecorderDoc | null> {
  await ensureTable();
  const rows = await db.select().from(recorderDocCache).where(eq(recorderDocCache.docNumber, docNumber)).limit(1);
  return rows[0] ? (rows[0].extraction as ExtractedRecorderDoc) : null;
}

async function cacheSet(docNumber: string, doc: ExtractedRecorderDoc): Promise<void> {
  await ensureTable();
  await db.insert(recorderDocCache)
    .values({ docNumber, extraction: doc, textSource: doc.text_source })
    // last validated write wins — allows repairing an earlier bad extraction by re-ingesting
    .onConflictDoUpdate({ target: recorderDocCache.docNumber, set: { extraction: doc, textSource: doc.text_source } });
}

// ─── Extraction validation — never cache a malformed or misdirected object ──
const DOC_TYPES = new Set(["mortgage","release","satisfaction","assignment","modification","subordination","deed","lis_pendens","foreclosure","notice_default","judgment_lien","tax_lien","mechanics_lien","ucc","other"]);
const CONFIDENCES = new Set(["high","medium","low"]);
const normDocNum = (s: string) => (s || "").replace(/[^0-9A-Za-z]/g, "").replace(/^0+/, "");

function validateExtraction(obj: any, expectedDocNumber: string): asserts obj is ExtractedRecorderDoc {
  const fail = (why: string) => { throw new Error(`Invalid extraction for doc ${expectedDocNumber}: ${why}`); };
  if (!obj || typeof obj !== "object") fail("not an object");
  if (typeof obj.doc_number !== "string" || !obj.doc_number) fail("missing doc_number");
  if (normDocNum(obj.doc_number) !== normDocNum(expectedDocNumber)) fail(`doc_number mismatch ("${obj.doc_number}")`);
  if (!DOC_TYPES.has(obj.doc_type)) fail(`bad doc_type "${obj.doc_type}"`);
  if (obj.recording_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(obj.recording_date)) fail("bad recording_date");
  if (obj.execution_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(obj.execution_date)) fail("bad execution_date");
  if (!Array.isArray(obj.pins) || obj.pins.some((p: any) => typeof p !== "string")) fail("bad pins");
  if (!obj.parties || typeof obj.parties !== "object") fail("missing parties");
  for (const k of ["borrower","lender","assignor","assignee"]) {
    if (obj.parties[k] !== null && typeof obj.parties[k] !== "string") fail(`bad parties.${k}`);
  }
  if (obj.amount !== null && typeof obj.amount !== "number") fail("bad amount");
  if (obj.index_consideration_amount !== null && typeof obj.index_consideration_amount !== "number") fail("bad index_consideration_amount");
  if (obj.interest_rate !== null && typeof obj.interest_rate !== "number") fail("bad interest_rate");
  if (obj.maturity_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(obj.maturity_date)) fail("bad maturity_date");
  if (obj.modifies !== null) {
    if (typeof obj.modifies !== "object") fail("bad modifies");
    if (obj.modifies.references_doc !== null && typeof obj.modifies.references_doc !== "string") fail("bad modifies.references_doc");
    if (obj.modifies.new_amount !== null && typeof obj.modifies.new_amount !== "number") fail("bad modifies.new_amount");
    if (obj.modifies.new_maturity_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(obj.modifies.new_maturity_date)) fail("bad modifies.new_maturity_date");
    if (obj.modifies.new_interest_rate !== null && typeof obj.modifies.new_interest_rate !== "number") fail("bad modifies.new_interest_rate");
    if (obj.modifies.summary !== null && typeof obj.modifies.summary !== "string") fail("bad modifies.summary");
  }
  if (!Array.isArray(obj.references_docs) || obj.references_docs.some((r: any) => typeof r !== "string")) fail("bad references_docs");
  if (obj.debtor_name !== null && typeof obj.debtor_name !== "string") fail("bad debtor_name");
  if (typeof obj.is_partial !== "boolean" || typeof obj.is_blanket !== "boolean") fail("bad is_partial/is_blanket");
  obj.is_credit_line = obj.is_credit_line === true; // tolerate absence (older cached docs); coerce to boolean
  if (!CONFIDENCES.has(obj.extraction_confidence)) fail("bad extraction_confidence");
}

// ─── Text acquisition: PDF text layer first, Mistral OCR only for scans ─────
async function pdfTextLayer(bytes: Buffer): Promise<{ text: string; pages: number } | null> {
  try {
    const { PDFParse } = await import("pdf-parse") as any;
    const parser = new PDFParse({ data: bytes, verbosity: 0 });
    const result = await parser.getText();
    const text = (result.text as string) || "";
    const pages = Number(result.total ?? result.numpages ?? result.pages?.length ?? 1) || 1;
    return text ? { text, pages } : null;
  } catch {
    return null;
  }
}

async function mistralOcr(bytes: Buffer, isPdf: boolean): Promise<string> {
  if (!process.env.MISTRAL_API_KEY) throw new Error("MISTRAL_API_KEY is not set");
  const { Mistral } = await import("@mistralai/mistralai");
  const mistral = new Mistral({ apiKey: process.env.MISTRAL_API_KEY });
  const b64 = bytes.toString("base64");
  const resp = await mistral.ocr.process({
    model: OCR_MODEL,
    document: isPdf
      ? { type: "document_url", documentUrl: `data:application/pdf;base64,${b64}` }
      : { type: "image_url", imageUrl: `data:image/png;base64,${b64}` },
  });
  const text = (resp.pages || []).map((p: any) => p.markdown).join("\n\n");
  if (!text.trim()) throw new Error("Mistral OCR returned no text");
  return text;
}

export async function getDocText(bytes: Buffer): Promise<{ text: string; source: "text-layer" | "ocr" }> {
  const isPdf = bytes.slice(0, 4).toString() === "%PDF";
  if (isPdf) {
    const layer = await pdfTextLayer(bytes);
    // A scanned instrument still carries a recorder stamp in the text layer, so a flat
    // char minimum misfires — require real per-page text density before skipping OCR.
    if (layer && layer.text.trim().length > Math.max(MIN_TEXT_LAYER_CHARS, 200 * layer.pages)) {
      return { text: layer.text, source: "text-layer" };
    }
  }
  return { text: await mistralOcr(bytes, isPdf), source: "ocr" };
}

// ─── Grounded extraction (prompt must stay as-is; null when absent) ─────────
const EXTRACTION_PROMPT = `You read ONE recorded real-estate instrument and output a JSON object. Ground EVERY field in the document text; if a field is not stated, use null — never guess an amount, party, rate, maturity, or date. Copy identifiers (doc numbers, PINs, amounts, dates, names) verbatim. CAPTURE EVERY REFERENCED DOC NUMBER (a release names the mortgage it satisfies; an assignment/modification names the mortgage it acts on). For a judgment/tax lien, extract debtor_name.
For EVERY lien, judgment, levy, foreclosure, notice of default, or lis pendens, include filing_details: { "document_title": string|null, "basis": string|null, "creditor": string|null, "debtor": string|null, "court": string|null, "case_number": string|null }. Copy a short VERBATIM document heading into document_title, and a short VERBATIM description of the underlying claim into basis (e.g. labor/materials, unpaid taxes, foreclosure of a specified mortgage). Generic headings such as "LIEN" or "JUDGMENT" do not explain the basis: use null if no cause is stated. For a contractor/mechanic's lien creditor is the named lien claimant; for proceedings it is the plaintiff/petitioner, debtor is the named respondent/defendant. Do not infer these roles from index grantor/grantee. Distinguish foreclosure proceedings from money judgments, and notices of litigation from final judgments. For liens amount is the expressly stated claim amount; for proceedings use only an explicitly stated sum sought, otherwise null. It is not a current balance. Non-claim instruments have filing_details:null.
For a judgment, also include judgment_details: { "basis": string|null, "creditor": string|null, "debtor": string|null, "court": string|null, "case_number": string|null }. Each non-null value must be a SHORT VERBATIM phrase from the document. basis must identify what the judgment concerns (e.g. the explicitly stated claim, obligation, or type of relief); the mere word "judgment" or "memorandum of judgment" is not a basis. If the underlying cause is not stated, use null. Do not guess from party names or index categories. The grantor/grantee are not automatically the creditor/debtor. For judgments, amount is the judgment amount explicitly stated in the body, never index consideration or a current unpaid balance. For all other document types, judgment_details is null.
Output ONLY this JSON:
{ "doc_number": string, "doc_type": "mortgage|release|satisfaction|assignment|modification|subordination|deed|lis_pendens|foreclosure|notice_default|judgment_lien|tax_lien|mechanics_lien|ucc|other",
  "recording_date": "YYYY-MM-DD|null", "execution_date": "YYYY-MM-DD|null", "pins": [string],
  "parties": { "borrower": string|null, "lender": string|null, "assignor": string|null, "assignee": string|null },
  "amount": number|null, "index_consideration_amount": number|null, "interest_rate": number|null, "maturity_date": "YYYY-MM-DD|null",
  "modifies": { "references_doc": string|null, "new_amount": number|null, "new_maturity_date": "YYYY-MM-DD|null", "new_interest_rate": number|null, "summary": string|null } | null,
  "references_docs": [string], "debtor_name": string|null,
  "judgment_details": { "basis": string|null, "creditor": string|null, "debtor": string|null, "court": string|null, "case_number": string|null } | null,
  "filing_details": { "document_title": string|null, "basis": string|null, "creditor": string|null, "debtor": string|null, "court": string|null, "case_number": string|null } | null,
  "is_partial": boolean, "is_blanket": boolean, "is_credit_line": boolean, "extraction_confidence": "high|medium|low" }
Rules:
- For mortgages, "amount" is the LOAN principal stated in the document BODY; for liens/judgments it is the stated claim/judgment amount, and for proceedings only the explicitly stated sum sought. It is NEVER the consideration/transfer-tax figure from the recording stamp or index. Put consideration/transfer figures in "index_consideration_amount", not "amount".
- "interest_rate" is the annual rate as a number (e.g. 5.25 for 5.25%); null if not stated.
- "execution_date" is the date the instrument was signed/executed (often distinct from the recording date).
- "modifies" is null unless doc_type is modification (or an amendment acting on a prior instrument). When present: references_doc = the doc number of the instrument being modified; new_amount/new_maturity_date/new_interest_rate = the superseding terms this modification sets (null for any term it leaves unchanged); summary = one short sentence of what changed. Also include the referenced doc number(s) in references_docs.
- DEED docs — put the GRANTOR (seller) in "parties.assignor", the GRANTEE (new owner / buyer) in "parties.assignee", and the stated consideration / transfer-tax value in "index_consideration_amount". The ownership timeline reads these to know who owned the property when, and to test whether a transfer was arms-length.
- is_credit_line = true when the document says "line of credit," "revolving," "open-end," "maximum indebtedness/principal," "HELOC," or "equity line" — a revolving instrument, not a fixed-term loan.
- extraction_confidence = low if OCR text is garbled/sparse. is_blanket = true if the instrument names multiple PINs/properties. Never invent a reference number.`;

// The model sometimes appends commentary after the JSON object — take the
// first balanced {...} block only (string-aware brace counting).
function extractFirstJsonObject(raw: string, docNumber: string): string {
  const start = raw.indexOf("{");
  if (start === -1) throw new Error(`No JSON object in extraction output for doc ${docNumber}`);
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (esc) { esc = false; continue; }
    if (ch === "\\" && inStr) { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return raw.slice(start, i + 1); }
  }
  throw new Error(`Unbalanced JSON in extraction output for doc ${docNumber}`);
}

type DocText = { docNumber: string; indexTypeHint?: string; indexDateHint?: string; text: string; ocrSource: "text-layer" | "ocr" };
async function extractDoc(args: DocText): Promise<ExtractedRecorderDoc> {
  const first = await readDoc(args, EXTRACT_MODEL);
  return checkedFigures(first, args.text, () => readDoc(args, process.env.REPORT_MODEL || "claude-sonnet-5"));
}

async function readDoc(args: DocText, model: string): Promise<ExtractedRecorderDoc> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await anthropic.messages.create({
    model, max_tokens: model === EXTRACT_MODEL ? 2048 : 8000, system: EXTRACTION_PROMPT,
    ...(model === EXTRACT_MODEL ? {} : { thinking: { type: "adaptive" }, output_config: { effort: "low" } }) as object,
    messages: [{ role: "user", content:
      `DOC_NUMBER: ${args.docNumber}\nINDEX_TYPE_HINT: ${args.indexTypeHint ?? ""}\nINDEX_DATE_HINT: ${args.indexDateHint ?? ""}\nTEXT_SOURCE: ${args.ocrSource}\n\nDOCUMENT TEXT:\n${args.text}` }],
  });
  // Join all text blocks; fail hard on truncation or empty output rather than storing a bad extraction.
  if (msg.stop_reason === "max_tokens") throw new Error(`Extraction truncated for doc ${args.docNumber}`);
  const raw = msg.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim().replace(/^```json\s*|\s*```$/g, "");
  if (!raw) throw new Error(`Empty extraction output for doc ${args.docNumber}`);
  const obj = JSON.parse(extractFirstJsonObject(raw, args.docNumber));
  obj.text_source = args.ocrSource;
  delete obj.figures_checked; // only the check below sets it
  validateExtraction(obj, args.docNumber);
  obj.judgment_details = obj.doc_type === "judgment_lien"
    ? groundedJudgmentDetails(obj.judgment_details, args.text) : null;
  obj.filing_details = isClaimRecord(obj) || isClaimRecord({ documentType: args.indexTypeHint })
    ? groundedFilingDetails(obj.filing_details, args.text) : null;
  if (obj.filing_details) obj.city_dockets = docketNumbers(args.text);
  return obj;
}

// ─── Public API ──────────────────────────────────────────────────────────────
export type RecorderIndexRow = Pick<LienDocument, "documentNumber" | "documentType" | "recordedDate" | "category"> & { amount?: number | null };

/**
 * Ingest one recorder document. `fetchBytes` supplies the document file —
 * recorder viewLinks carry session-scoped tokens, so bytes must be fetched
 * inside a live recorder session (ingestParcel wires this up).
 */
export async function ingestDoc(indexRow: RecorderIndexRow, fetchBytes: () => Promise<Buffer>): Promise<ExtractedRecorderDoc> {
  const cached = await cacheGet(indexRow.documentNumber); // recorder docs are immutable — cache forever
  if (cached && !needsJudgmentDetails(cached) && !needsFilingDetails(cached, indexRow) && !needsFigureCheck(cached)) return withIndexAmount(cached, indexRow);
  const bytes = await fetchBytes();
  const { text, source } = await getDocText(bytes);
  const doc = await extractDoc({
    docNumber: indexRow.documentNumber,
    indexTypeHint: indexRow.documentType,
    indexDateHint: indexRow.recordedDate,
    text,
    ocrSource: source,
  });
  await cacheSet(indexRow.documentNumber, withIndexAmount(doc, indexRow));
  return doc;
}

/** The Recorder's detail page carries the consideration figure even when the document
 *  body doesn't restate it (e.g. receiver's deeds). A document read before that page was
 *  opened is saved without it, so the figure is filled in again whenever a save is used. */
export function withIndexAmount(doc: ExtractedRecorderDoc, row: RecorderIndexRow): ExtractedRecorderDoc {
  if (doc.index_consideration_amount == null && typeof row.amount === "number" && row.amount > 0) {
    doc.index_consideration_amount = row.amount;
  }
  return doc;
}

// ─── Session-scoped document download ───────────────────────────────────────
// The recorder's Document/Detail and Document/DisplayPdf URLs use hId tokens
// bound to the browsing session, so downloads click through the ResultByPin
// page exactly like server/recorder-scraper.mjs does. Downloads run on
// DOWNLOAD_CONCURRENCY parallel pages (each page owns its own click-through
// session); OCR + extraction run in parallel behind them.
// Identity check: DisplayPdf's dId parameter is the base64-encoded document
// number (with a nonstandard trailing padding char). Verify it decodes to the
// requested doc number so bytes are never attributed to the wrong instrument.
function displayPdfMatchesDoc(pdfUrl: string, docNumber: string): boolean {
  try {
    const dId = new URL(pdfUrl).searchParams.get("dId") || "";
    const b64 = dId.replace(/[^A-Za-z0-9+/=]/g, "").replace(/[0-9]$/, "");
    const decoded = Buffer.from(b64, "base64").toString("utf8").replace(/[^0-9A-Za-z]/g, "");
    return decoded.replace(/^0+/, "") === docNumber.replace(/^0+/, "");
  } catch {
    return false;
  }
}

const DOWNLOAD_CONCURRENCY = 4; // parallel recorder pages (mirrors the scraper's small tab cap)

export async function downloadParcelDocs(pin: string, docNumbers: Set<string>, onDocument?: (docNumber: string, bytes: Buffer) => void): Promise<Map<string, Buffer>> {
  if (!docNumbers.size) return new Map();
  const { chromium } = await import("playwright");
  const out = new Map<string, Buffer>();
  const listUrl = `https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=${pin}`;
  const session = await openRecorderBrowser(chromium, {
    scope: "document-session",
    skipDirect: directRecorderResting(),
    observe: event => { void recordRetrievalAttempt(event).catch(() => console.error("[retrieval-health] Recorder document-session health could not be recorded.")); },
    url: listUrl, pin,
    log: (message: string) => console.log(`[docIngest] ${message}`),
  });
  const { browser } = session;
  const queue = Array.from(docNumbers);
  let next = 0;
  let workersReady = 0;
  try {
    const workers = Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, queue.length) }, async (_, workerIndex) => {
      let page;
      try {
        page = workerIndex === 0 ? session.page : await browser.contexts()[0].newPage();
        if (workerIndex !== 0) await loadRecorderResults(page, { url: listUrl, pin });
        workersReady++;
      } catch (e) {
        console.warn(`[docIngest] download worker failed to open ResultByPin — ${(e as Error).message}`);
        await page?.close().catch(() => {});
        return; // remaining docs stay in the shared queue for the other workers
      }
      try {
        while (next < queue.length) {
          const docNumber = queue[next++];
          try {
            // Find the row for this doc number and click its View link (session-token safe)
            // Exact cell match — doc numbers sit inside a <span>; substring matching could
            // click a different instrument whose number contains this one as a prefix.
            const row = page.locator(`xpath=//table//tr[.//td//span[normalize-space(text())="${docNumber}"]]`).first();
            if (await row.count() === 0) { console.warn(`[docIngest] ${docNumber}: row not found on ResultByPin`); continue; }
            await Promise.all([
              page.waitForURL("**/Document/Detail?**", { waitUntil: "domcontentloaded", timeout: 30000 }),
              row.locator("a").first().click(),
            ]);
            await page.locator('iframe[src*="DisplayPdf"], a[href*="DisplayPdf"]').first()
              .waitFor({ state: "attached", timeout: 10000 });
            const pdfUrl = await page.evaluate(() => {
              const el = document.querySelector('iframe[src*="DisplayPdf"], a[href*="DisplayPdf"]') as HTMLIFrameElement | HTMLAnchorElement | null;
              return el ? ((el as HTMLIFrameElement).src || (el as HTMLAnchorElement).href) : null;
            });
            if (!pdfUrl) { console.warn(`[docIngest] ${docNumber}: no DisplayPdf link on detail page`); }
            else if (!displayPdfMatchesDoc(pdfUrl, docNumber)) {
              console.warn(`[docIngest] ${docNumber}: detail page serves a different instrument (${pdfUrl.slice(0, 80)}) — skipped`);
            }
            else {
              const bytes = await fetchRecorderPdf(page, pdfUrl);
              if (bytes.length > 500) { out.set(docNumber, bytes); onDocument?.(docNumber, bytes); }
              else console.warn(`[docIngest] ${docNumber}: DisplayPdf returned ${bytes.length} bytes — skipped`);
            }
            // Return to the results list for the next click-through
          } catch (e) {
            console.warn(`[docIngest] ${docNumber}: download failed — ${(e as Error).message}`);
          }
          // Recover the list after errors too; otherwise one failed PDF can make
          // all subsequent rows disappear because the page is still on Detail.
          if (next < queue.length) await loadRecorderResults(page, { url: listUrl, pin });
        }
      } finally {
        await page.close().catch(() => {});
      }
    });
    await Promise.all(workers);
    // Fail closed: if NO worker could even open the recorder results page,
    // the recorder site is unreachable — a "successful" empty download would
    // let the snapshot build a falsely clean debt picture. Throw instead.
    if (queue.length > 0 && workersReady === 0) {
      throw new Error(`recorder download failed: no worker could open ResultByPin for ${pin} (${queue.length} docs pending)`);
    }
    if (queue.length > 0 && out.size === 0) throw new Error("Recorder returned no verified PDF documents");
  } finally {
    await session.close();
  }
  return out;
}

/** Runs at most `limit` jobs at a time, in the order they were added. */
export function createLimiter(limit: number) {
  let running = 0;
  const waiting: Array<() => void> = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= limit) await new Promise<void>(resolve => waiting.push(resolve));
    else running++;
    // A finished job hands its place straight to the next one in line.
    try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else running--; }
  };
}

export interface IngestParcelOpts {
  /** Read-window start (ISO): docs recorded before it are INDEX-ONLY stubs —
   *  no download/OCR/extraction. Null/undefined = no cutoff (full history).
   *  Computed from the Sales section's genuine-sale anchor − backward buffer
   *  (see server/debtReadWindow.ts) — never from OCR'd deeds. */
  windowStart?: string | null;
  /** Demand-driven union: doc numbers other sections need the BODY of
   *  (companion-parcel joint-acquisition deed, ownership-history deeds).
   *  Always fully ingested even when pre-window. */
  alwaysRead?: Iterable<string> | null;
}

/**
 * Ingest every relevant recorded document for a parcel. Returns the array of
 * structured docs (cached ones are instant; new ones are downloaded in one
 * recorder session on parallel pages, then OCR/extracted with limited
 * concurrency). With `opts.windowStart`, pre-window docs come back as
 * index-only stubs (counts/dates only) instead of being downloaded/OCR'd.
 */
export async function ingestParcel(pin: string, opts?: IngestParcelOpts): Promise<ExtractedRecorderDoc[]> {
  const { classifyIngest, indexOnlyStub } = await import("./debtReadWindow");
  const normalizedPin = pin.replace(/\D/g, "");
  const lienData = await getLienData(normalizedPin);
  if (!lienData.documents.length && (lienData.detailsPending || lienData.searchFailed)) {
    throw new Error("Recorder index is still loading or unavailable; no empty debt snapshot was created. Retry after the lookup completes.");
  }
  const seen = new Set<string>();
  const rows = (lienData.documents || []).filter(d => {
    if (!d.documentNumber || seen.has(d.documentNumber)) return false;
    seen.add(d.documentNumber);
    return isRelevantRecorderDoc(d);
  });
  console.log(`[docIngest] ${normalizedPin}: ${rows.length} relevant docs of ${lienData.documents?.length ?? 0} indexed`);

  // Split cached vs uncached. Cached extractions are free — always use the
  // full extraction even for pre-window docs (better data at zero cost).
  const results: ExtractedRecorderDoc[] = [];
  const uncached: RecorderIndexRow[] = [];
  // Saved before its figures were checked. If its file cannot be opened again today, the saved reading still stands.
  const savedReading = new Map<string, ExtractedRecorderDoc>();
  // The user needs historical claim identities as well as current debt.
  // This demand-driven exception reads claim instruments, not old mortgages/deeds.
  const alwaysRead = new Set([...(opts?.alwaysRead || []), ...rows.filter(isClaimRecord).map(row => row.documentNumber)]);
  const savedDocs = await Promise.all(rows.map(row => cacheGet(row.documentNumber)));
  for (const [i, row] of Array.from(rows.entries())) {
    const cached = savedDocs[i];
    // Keep useful historical extractions outside the read window. Within the
    // window, upgrade legacy judgments once to obtain their document details.
    const outsideWindow = cached && classifyIngest([row], opts?.windowStart ?? null, alwaysRead).read.length === 0;
    const complete = cached && !needsJudgmentDetails(cached) && !needsFilingDetails(cached, row);
    if (cached && ((complete && !needsFigureCheck(cached)) || outsideWindow)) { results.push(withIndexAmount(cached, row)); continue; }
    if (cached && complete) savedReading.set(row.documentNumber, withIndexAmount(cached, row));
    uncached.push(row);
  }
  // Read-window split applies only to uncached docs. Stubs are NEVER written
  // to recorder_doc_cache — the cache holds real extractions only.
  const { read: toFetch, indexOnly } = classifyIngest(uncached, opts?.windowStart ?? null, alwaysRead);
  for (const row of indexOnly) results.push(indexOnlyStub(row));
  console.log(`[docIngest] ${normalizedPin}: ${results.length - indexOnly.length} cached, ${toFetch.length} to ingest, ${indexOnly.length} pre-window index-only (windowStart=${opts?.windowStart ?? "none"})`);

  if (toFetch.length > 0) {
    // Read each document as soon as it arrives instead of after the last download.
    const rowByNumber = new Map(toFetch.map(row => [row.documentNumber, row]));
    const read = createLimiter(CONCURRENCY);
    const reading: Promise<void>[] = [];
    const readDocument = (docNumber: string, bytes: Buffer) => {
      // The deed's own pages are kept, so a reader can open a copy without another visit to the Recorder.
      if (isOwnershipDeed(rowByNumber.get(docNumber)?.documentType)) void saveDeedCopy(docNumber, bytes).catch((e) => console.warn(`[deed copy] not saved: ${(e as Error).message}`));
      reading.push(read(async () => {
        try {
          results.push(await ingestDoc(rowByNumber.get(docNumber)!, async () => bytes));
        } catch (e) {
          console.error(`[docIngest] ${docNumber}: extraction failed — ${(e as Error).message}`);
        }
      }));
    };
    let downloaded = new Map<string, Buffer>();
    try {
      downloaded = await downloadParcelDocs(normalizedPin, new Set(rowByNumber.keys()), readDocument);
    } catch (e) {
      if (toFetch.some(row => !savedReading.has(row.documentNumber))) throw e;
      console.warn(`[docIngest] ${normalizedPin}: documents could not be opened again, saved readings kept: ${(e as Error).message}`);
    } finally {
      // Even when the download fails, finish and save what arrived, so a retry reuses it.
      await Promise.all(reading);
    }
    const missing = toFetch.filter(r => !downloaded.has(r.documentNumber));
    if (missing.length) console.warn(`[docIngest] ${normalizedPin}: ${missing.length} docs had no downloadable file: ${missing.map(m => m.documentNumber).join(", ")}`);
  }

  for (const row of toFetch) {
    const saved = savedReading.get(row.documentNumber);
    if (saved && !results.some(doc => doc.doc_number === saved.doc_number)) results.push(saved);
  }
  const ingestedIds = new Set(results.map(doc => doc.doc_number));
  const missing = toFetch.filter(doc => !ingestedIds.has(doc.documentNumber));
  if (missing.length) {
    throw new Error(`Debt analysis incomplete: ${missing.length} required instrument(s) could not be read. Successfully extracted instruments are saved for retry.`);
  }
  // Documents finish in any order. Return them in the Recorder's order, unread older ones
  // last, so the same record always gives the same result and its summary is not written twice.
  const position = new Map(rows.map((row, i) => [row.documentNumber, i]));
  const unread = new Set(indexOnly.map(row => row.documentNumber));
  results.sort((a, b) => Number(unread.has(a.doc_number)) - Number(unread.has(b.doc_number))
    || (position.get(a.doc_number) ?? 0) - (position.get(b.doc_number) ?? 0));
  console.log(`[docIngest] ${normalizedPin}: ${results.length} structured docs`, JSON.stringify(results, null, 2));
  return results;
}
