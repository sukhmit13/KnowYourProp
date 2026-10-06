import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import * as cheerio from "cheerio";
import { normalizeCommunity } from "./iecamRefresh";
import { DEMOGRAPHICS_DIRECTORY } from "./officialDemographics";

const PAGE = "https://iecam.illinois.edu/data-descriptions/child-care-assistance-program-ccap";
const FILE = path.join(DEMOGRAPHICS_DIRECTORY, "official/ccap.json");
type CCAPRecord = {
  id: string; ccap_children_total: number | null;
  ccap_licensed_centers: number | null; ccap_licensed_family: number | null;
  ccap_exempt_centers: number | null; ccap_exempt_family: number | null; ccap_total: number | null;
};
interface Snapshot {
  schema: 1; fiscalYear: number; source: string; retrievedAt: string;
  cca: CCAPRecord[]; zip: CCAPRecord[]; refreshWarning?: string;
}
let cache: Snapshot | null = null;
let pending: Promise<Snapshot> | null = null;
let attemptedAt = 0;
export function parseSourceCount(value: unknown): number | null {
  if (value == null || String(value).trim() === "" || typeof value === "boolean") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) && n >= 0 && Number.isInteger(n) ? n : null;
}
export function parseCCAPSheet(sheet: ExcelJS.Worksheet, kind: "cca" | "zip"): CCAPRecord[] {
  // Verify the provider-location universe and total age band before accepting columns.
  if (!String(sheet.getCell(2, 11).value).includes("provider location") ||
      String(sheet.getCell(4, 11).value) !== "Age 5 and under" ||
      String(sheet.getCell(4, 12).value) !== "Licensed child care centers" ||
      String(sheet.getCell(4, 14).value) !== "Licensed family child care homes") {
    throw new Error("CCAP workbook schema changed; existing snapshot retained");
  }
  const results: CCAPRecord[] = [];
  for (let i = 5; i <= sheet.rowCount; i++) {
    const row = sheet.getRow(i), value = row.getCell(1).value;
    const text = String(value ?? "").trim();
    if (!text || /statewide|chicago city|^source|^note/i.test(text)) continue;
    if (kind === "zip" && !/^\d{5}$/.test(text)) continue;
    // Footer paragraphs are not geographic records.
    if (kind === "cca" && (!/^[A-Za-z][A-Za-z ’'\-]+$/.test(text) || text.length > 40)) continue;
    results.push({
      id: kind === "cca" ? normalizeCommunity(text) : text,
      ccap_children_total: parseSourceCount(row.getCell(11).value),
      ccap_licensed_centers: parseSourceCount(row.getCell(12).value),
      ccap_licensed_family: parseSourceCount(row.getCell(14).value),
      ccap_exempt_centers: parseSourceCount(row.getCell(13).value),
      ccap_exempt_family: parseSourceCount(row.getCell(15).value),
      ccap_total: parseSourceCount(row.getCell(16).value),
    });
  }
  if (new Set(results.map(r => r.id)).size !== results.length ||
      (kind === "cca" ? results.length !== 77 : results.length < 50)) throw new Error("CCAP geographic coverage validation failed");
  return results;
}
export async function refreshCCAP(force = false): Promise<Snapshot> {
  if (!cache) {
    try {
      const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
      if (saved.schema === 1 && saved.cca?.length === 77 && saved.cca.every((r: any) => "ccap_total" in r)) cache = saved;
    } catch {}
  }
  if (!force && cache && Date.now() - Date.parse(cache.retrievedAt) < 7 * 86_400_000) return cache;
  if (pending) return pending;
  if (!force && Date.now() - attemptedAt < 3_600_000) {
    if (cache) return cache;
    throw new Error("CCAP refresh recently failed; retry scheduled");
  }
  attemptedAt = Date.now();
  pending = (async () => {
    try {
      const response = await fetch(PAGE, { signal: AbortSignal.timeout(25_000) });
      if (!response.ok) throw new Error("CCAP release discovery failed");
      const $ = cheerio.load(await response.text());
      const candidates = $("a[href]").map((_, el) => {
        const href = $(el).attr("href")!;
        const year = ($(el).text() + " " + href).match(/fy[\s_\-]*(20\d{2})/i);
        return /\.xlsx$/i.test(href) && year ? { year: Number(year[1]), url: new URL(href, PAGE).href } : null;
      }).get().filter(r => r.url.startsWith("https://iecam.illinois.edu/uploads/")).sort((a, b) => b.year - a.year);
      if (!candidates.length) throw new Error("No official CCAP workbook release found");
      const latest = candidates[0];
      if (cache && latest.year < cache.fiscalYear) throw new Error("CCAP release would roll back the data period");
      const download = await fetch(latest.url, { signal: AbortSignal.timeout(35_000) });
      if (!download.ok) throw new Error("CCAP workbook download failed");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(Buffer.from(await download.arrayBuffer()));
      const ccaSheet = workbook.getWorksheet("CCA"), zipSheet = workbook.getWorksheet("ZCTA 2020");
      if (!ccaSheet || !zipSheet || String(ccaSheet.getCell(3, 11).value) !== `(FY ${latest.year})`) {
        throw new Error("CCAP workbook year/schema validation failed");
      }
      const next: Snapshot = {
        schema: 1, fiscalYear: latest.year, source: latest.url, retrievedAt: new Date().toISOString(),
        cca: parseCCAPSheet(ccaSheet, "cca"), zip: parseCCAPSheet(zipSheet, "zip"),
      };
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(next));
      fs.renameSync(`${FILE}.tmp`, FILE);
      cache = next;
      return next;
    } catch {
      if (cache) return cache = { ...cache, refreshWarning: "CCAP refresh failed; last verified snapshot retained." };
      throw new Error("Official CCAP workbook unavailable; suppressed or missing counts are not zero");
    } finally { pending = null; }
  })();
  return pending;
}
export async function getOfficialCCAP(kind: "cca" | "zip", id: string) {
  const snapshot = await refreshCCAP();
  const record = snapshot[kind].find(r => r.id === (kind === "cca" ? normalizeCommunity(id) : id));
  const complete = snapshot.cca.every(r => r.ccap_children_total != null);
  return record ? {
    ...record, ccapYear: snapshot.fiscalYear, ccapSource: snapshot.source,
    pct_ccap: null,
    ccapRetrievedAt: snapshot.retrievedAt, ccapRefreshWarning: snapshot.refreshWarning,
    ccapSuppressed: record.ccap_children_total == null,
    citywide_ccap_children: complete ? snapshot.cca.reduce((s, r) => s + r.ccap_children_total!, 0) : null,
    citywide_pct_ccap: null, pct_slots_ccap: null,
  } : null;
}
