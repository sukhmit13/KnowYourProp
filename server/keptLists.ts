import fs from "fs";
import path from "path";
import { gunzipSync, gzipSync } from "zlib";
import { fileURLToPath } from "url";

/**
 * Citywide lists (businesses, groceries, chargers, alderpeople) that keep themselves current.
 *
 * Two rules, each learned from a list that went stale without anyone noticing:
 *  - Age is the collection date written inside the list, never the file's date on the server.
 *    Every publish resets file dates, so an old list looked new and was never collected again.
 *  - A new copy is saved in the shared database as well as on this server. The server's own
 *    disk is thrown away at each publish or restart.
 *
 * A failed or suspiciously short download never replaces a good list.
 */

/** The one folder every list is written to and read from ("dist/data" when published). */
export const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");

export interface ListFile { generatedAt: string; [key: string]: unknown }
export interface KeptList {
  /** Change the name when the rules for building the list change, so older saved copies are not used. */
  key: string;
  files: string[];
  days: number;
  /** Must throw when the source did not fully answer. */
  build: () => Promise<Record<string, ListFile>>;
}
export interface ListStore {
  get: (key: string) => Promise<{ generatedAt: string; packed: string } | null>;
  put: (key: string, body: { generatedAt: string; packed: string }) => Promise<void>;
}

const shared: ListStore = {
  // Imported when needed: the database is not required just to read a list.
  get: async (key) => (await (await import("./sharedCache")).getShared("list", key, 60))?.body ?? null,
  put: async (key, body) => (await import("./sharedCache")).putShared("list", key, body),
};

const collected = (value: any): string | null => {
  const date = value?.generatedAt ?? value?.updatedAt;
  return typeof date === "string" && Number.isFinite(Date.parse(date)) && Date.parse(date) <= Date.now() + 86_400_000 ? date : null;
};

/** When the list on this server was collected: the oldest of its files, or null when one is missing or undated. */
export function listDate(files: string[], dir = DATA_DIR): string | null {
  let oldest: string | null = null;
  for (const file of files) {
    let date: string | null = null;
    try { date = collected(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"))); } catch { /* missing or unreadable */ }
    if (!date) return null;
    if (!oldest || date < oldest) oldest = date;
  }
  return oldest;
}

function writeFiles(files: Record<string, ListFile>, dir: string): void {
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(body));
    fs.renameSync(`${file}.tmp`, file);
  }
}

const listeners = new Map<string, Array<() => void>>();
/** Runs after any of the list's files changed, so answers kept in memory are dropped. */
export function onListChange(file: string, clear: () => void): void {
  listeners.set(file, [...(listeners.get(file) ?? []), clear]);
}
function announce(files: string[]): void {
  for (const clear of Array.from(new Set(files.flatMap((file) => listeners.get(file) ?? [])))) {
    try { clear(); } catch (err: any) { console.error("[lists] clear:", err?.message); }
  }
}

const dates = new Map<string, string | null>();
export type ListResult = "current" | "restored" | "collected" | "failed";

/** Uses the newest good copy there is, and collects a new one when that copy is too old. */
export async function keepCurrent(list: KeptList, { store = shared, dir = DATA_DIR }: { store?: ListStore; dir?: string } = {}): Promise<ListResult> {
  const id = `${dir}|${list.key}`;
  if (!dates.has(id)) dates.set(id, listDate(list.files, dir));
  const fresh = (date: string | null) => !!date && Date.now() - Date.parse(date) < list.days * 86_400_000;
  if (fresh(dates.get(id)!)) return "current";

  let result: ListResult = "current";
  const saved = await store.get(list.key).catch(() => null);
  if (saved && (!dates.get(id) || saved.generatedAt > dates.get(id)!)) {
    const files = JSON.parse(gunzipSync(Buffer.from(saved.packed, "base64")).toString("utf8")) as Record<string, ListFile>;
    if (list.files.every((file) => files[file])) {
      writeFiles(files, dir);
      dates.set(id, saved.generatedAt);
      announce(list.files);
      result = "restored";
      if (fresh(saved.generatedAt)) return result;
    }
  }
  try {
    const files = await list.build();
    const missing = list.files.filter((file) => !files[file]);
    if (missing.length) throw new Error(`nothing for ${missing.join(", ")}`);
    const generatedAt = Object.values(files).map((f) => collected(f)!).sort()[0];
    writeFiles(files, dir);
    dates.set(id, generatedAt);
    announce(list.files);
    await store.put(list.key, { generatedAt, packed: gzipSync(JSON.stringify(files)).toString("base64") });
    console.log(`[lists] ${list.key} collected`);
    return "collected";
  } catch (err: any) {
    console.error(`[lists] ${list.key} kept as it was (${dates.get(id) ?? "no date"}):`, err?.message);
    return result === "restored" ? result : "failed";
  }
}
