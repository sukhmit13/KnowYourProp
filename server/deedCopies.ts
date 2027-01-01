/**
 * The recorded deed itself, as a PDF. It is kept when the report reads the deed anyway. If it was not kept, the
 * first person who asks for it starts one download, the same way the report already opens recorded documents.
 * Only deeds indexed on the property's own PIN are served, and only to someone who has the report.
 */
import { sql } from "drizzle-orm";
import { db } from "./db";
import { bareDoc, isOwnershipDeed } from "@shared/deedDocument";

const MAX_BYTES = 8 * 1024 * 1024;
let tableReady: Promise<unknown> | null = null;
const ready = () => (tableReady ??= db.execute(sql`CREATE TABLE IF NOT EXISTS deed_copies (
  doc_number text PRIMARY KEY, pdf bytea NOT NULL, saved_at timestamptz NOT NULL DEFAULT now())`).catch((e) => { tableReady = null; throw e; }));

const isPdf = (bytes: Buffer) => bytes.length > 500 && bytes.length <= MAX_BYTES && bytes.subarray(0, 1024).includes("%PDF");

export async function saveDeedCopy(docNumber: string, pdf: Buffer): Promise<void> {
  if (!isPdf(pdf) || !bareDoc(docNumber)) return;
  await ready();
  await db.execute(sql`INSERT INTO deed_copies (doc_number, pdf) VALUES (${bareDoc(docNumber)}, ${pdf}) ON CONFLICT (doc_number) DO NOTHING`);
}

export async function savedDeedCopy(docNumber: string): Promise<Buffer | null> {
  await ready();
  const found: any = await db.execute(sql`SELECT pdf FROM deed_copies WHERE doc_number = ${bareDoc(docNumber)}`);
  const pdf = (found.rows ?? found)[0]?.pdf;
  return pdf ? Buffer.from(pdf) : null;
}

interface Indexed { documentNumber: string; documentType?: string | null }
/** The deed with this number on this property's own list, or null. */
export const deedOnList = (documents: Indexed[] | null | undefined, docNumber: string) =>
  (bareDoc(docNumber) && documents?.find((d) => bareDoc(d.documentNumber) === bareDoc(docNumber) && isOwnershipDeed(d.documentType))) || null;

type Download = (pin: string, numbers: Set<string>) => Promise<Map<string, Buffer>>;
const running = new Map<string, Promise<Buffer | null>>();

/** The saved copy, or one shared download for everyone asking at the same time. */
export async function deedCopy(pin: string, documents: Indexed[] | null | undefined, docNumber: string, download?: Download): Promise<Buffer | null> {
  const deed = deedOnList(documents, docNumber);
  if (!deed) return null;
  const saved = await savedDeedCopy(deed.documentNumber);
  if (saved) return saved;
  const key = bareDoc(deed.documentNumber);
  let job = running.get(key);
  if (!job) {
    job = (async () => {
      const get = download ?? (await import("./recorderDocIngest")).downloadParcelDocs;
      const pdf = (await get(pin, new Set([deed.documentNumber]))).get(deed.documentNumber);
      if (!pdf || !isPdf(pdf)) return null;
      await saveDeedCopy(deed.documentNumber, pdf).catch((e) => console.warn(`[deed copy] not saved: ${(e as Error).message}`));
      return pdf;
    })().finally(() => running.delete(key));
    running.set(key, job);
  }
  return job;
}
