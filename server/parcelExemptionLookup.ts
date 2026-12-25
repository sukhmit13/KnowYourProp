import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { ParcelExemptionLookup, ParcelExemptionRecord } from "../shared/zeroTaxReview";

const API = "https://datacatalog.cookcountyil.gov/resource/vgzx-68gb.json";
const CACHE_DIR = path.join(process.cwd(), ".local/cache/parcel-exemptions");
// The Assessor publishes this register semi-monthly / biweekly, independently
// of the Treasurer's twice-yearly bill releases. Do not freeze it for six months.
// Source: https://datacatalog.cookcountyil.gov/api/views/vgzx-68gb.json
const EXEMPTION_CACHE_MS = 14 * 24 * 60 * 60 * 1000;

interface LookupDependencies {
  fetcher: typeof fetch;
  read: (pin: string) => Promise<ParcelExemptionLookup | null>;
  write: (pin: string, value: ParcelExemptionLookup) => Promise<void>;
  now: () => number;
}

/** Separate source cache: never alter a bill, payment flag or Treasurer refresh. */
export function createParcelExemptionLookup(deps: LookupDependencies) {
  const inFlight = new Map<string, Promise<ParcelExemptionLookup>>();
  const failures = new Map<string, ParcelExemptionLookup>();
  return async function lookup(pin: string): Promise<ParcelExemptionLookup> {
    if (!/^\d{14}$/.test(pin)) throw new Error("Exemption lookup requires an exact 14-digit PIN");
    if (inFlight.has(pin)) return inFlight.get(pin)!;
    const work = (async () => {
      const checkedAt = new Date(deps.now()).toISOString();
      const failure = failures.get(pin);
      if (failure && deps.now() - Date.parse(failure.checkedAt) < 60_000) return failure;
      let cached: ParcelExemptionLookup | null = null;
      try { cached = await deps.read(pin); } catch { /* Cache failure must not prevent an official lookup. */ }
      if (cached && cached.status !== "unavailable"
        && Number.isFinite(Date.parse(cached.checkedAt))
        && deps.now() - Date.parse(cached.checkedAt) >= 0
        && deps.now() - Date.parse(cached.checkedAt) < EXEMPTION_CACHE_MS) return cached;
      try {
        const params = new URLSearchParams({
          pin, "$select": "pin,year,owner_name,class", "$order": "year DESC", "$limit": "100",
        });
        const response = await deps.fetcher(`${API}?${params}`, {
          headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error(`County exemption register HTTP ${response.status}`);
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Invalid county exemption register response");
        const records: ParcelExemptionRecord[] = [];
        for (const row of rows) {
          const year = Number(row.year);
          // Most rows are class EX. A few hundred a year keep another class; report the class as listed.
          const classCode = String(row.class ?? "").trim().toUpperCase();
          if (row.pin !== pin || !Number.isInteger(year) || year < 2022
            || year > new Date(deps.now()).getUTCFullYear()
            || !/^\w{2,4}$/.test(classCode)) {
            throw new Error("County exemption register returned an unexpected PIN, year or class");
          }
          const ownerName = typeof row.owner_name === "string" && row.owner_name.trim() ? row.owner_name.trim() : null;
          if (!records.some(record => record.year === year && record.ownerName === ownerName && record.classCode === classCode)) {
            records.push({ year, ownerName, classCode });
          }
        }
        records.sort((a, b) => b.year - a.year);
        const result: ParcelExemptionLookup = { status: records.length ? "matched" : "not_found", checkedAt, records };
        // Cache success independently; a failed write cannot turn a verified match into an empty result.
        try { await deps.write(pin, result); } catch { console.warn("[EXEMPTION REVIEW] Source cache write failed"); }
        failures.delete(pin);
        return result;
      } catch (error) {
        console.warn("[EXEMPTION REVIEW] Official lookup unavailable:", error instanceof Error ? error.message : "lookup failed");
        const result: ParcelExemptionLookup = { status: "unavailable", checkedAt, records: [] };
        if (failures.size >= 1000) failures.clear();
        failures.set(pin, result);
        return result;
      }
    })();
    inFlight.set(pin, work);
    try { return await work; } finally { inFlight.delete(pin); }
  };
}

export const lookupParcelExemptions = createParcelExemptionLookup({
  fetcher: fetch,
  now: Date.now,
  async read(pin) {
    try {
      const cached = JSON.parse(await readFile(path.join(CACHE_DIR, `${pin}.json`), "utf8"));
      // Only files produced by this source/version qualify for reuse.
      return cached.version === 1 && cached.pin === pin
        && ["matched", "not_found"].includes(cached.result?.status)
        && Array.isArray(cached.result?.records) ? cached.result : null;
    } catch { return null; }
  },
  async write(pin, result) {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(path.join(CACHE_DIR, `${pin}.json`), JSON.stringify({ version: 1, pin, result }));
  },
});
