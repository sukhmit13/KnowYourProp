import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { sourceNumber, sumObserved, DEMOGRAPHICS_DIRECTORY } from "./officialDemographics";

const FILE = path.join(DEMOGRAPHICS_DIRECTORY, "official/iecam.json");
const URL = "https://datahub.iecam.illinois.edu/download";
const WEEK = 7 * 86_400_000;
export const normalizeCommunity = (name: string) =>
  name.normalize("NFKC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toUpperCase();
type Row = Record<string, any>;
interface Snapshot {
  schema: 1;
  source: string;
  retrievedAt: string;
  demographicYear: number;
  capacityYear: number;
  demographics: Row[];
  capacity: Row[];
  refreshWarning?: string;
}
let current: Snapshot | null = null;
let pending: Promise<Snapshot> | null = null;
let attemptedAt = 0;
function read(): Snapshot | null {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return data.schema === 1 && data.demographics?.length === 77 && data.capacity?.length === 77 ? data : null;
  } catch { return null; }
}
export function selectIECAMYear(rows: Row[], fields: string[]): { year: number; rows: Row[] } {
  if (!Array.isArray(rows)) throw new Error("IECAM export is not a table");
  const years = Array.from(new Set(rows.map(r => Number(r.ReportYear)))).sort((a, b) => b - a);
  for (const year of years) {
    if (!Number.isInteger(year) || year < 2019 || year > new Date().getFullYear()) continue;
    const selected = rows.filter(r => r.ReportYear === year && typeof r.area_name === "string" &&
      fields.every(f => sourceNumber(r[f]) != null));
    if (selected.length === 77 && new Set(selected.map(r => normalizeCommunity(r.area_name))).size === 77) {
      return { year, rows: selected };
    }
  }
  throw new Error("IECAM export failed complete-community/schema validation; existing snapshot retained");
}

async function exportOfficialTable(): Promise<Row[]> {
  // Use the publisher's public export UI; do not copy its private/internal API header.
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(URL, { waitUntil: "networkidle", timeout: 45_000 });
    await page.getByRole("tab", { name: "DEMOGRAPHICS, SITES, AND CAPACITY" }).click();
    await page.locator("#switch-population").check();
    await page.locator("#switch-working-families").check();
    await page.locator("#other-year-select").click();
    const options = page.getByRole("option");
    const years = (await options.allTextContents()).map(s => s.trim()).filter(s => /^20\d{2}$/.test(s));
    // The export is a multi-select. Keep the already selected default and add other releases.
    const defaultYears = (await page.locator("#other-year-select").textContent()) || "";
    for (const year of years) {
      if (!defaultYears.includes(year)) await page.getByRole("option", { name: year, exact: true }).click();
    }
    await page.keyboard.press("Escape");
    await page.locator("#sites-capacity-select").click();
    await page.getByRole("option", { name: "Licensed Child Care Centers", exact: true }).click();
    await page.getByRole("option", { name: "Licensed Family Child Care Homes", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.locator("#geography-select-download").click();
    await page.getByRole("option", { name: "Chicago Community Area", exact: true }).click();
    await page.getByRole("button", { name: "Albany Park", exact: true }).click();
    await page.getByText("Select All", { exact: true }).click();
    const responsePromise = page.waitForResponse(r =>
      new globalThis.URL(r.url()).pathname === "/download/data", { timeout: 35_000 });
    // This publisher's area popover remains open and aria-hides the underlying form.
    // Dispatch its ordinary click handler after selections; no auth bypass or synthetic data.
    await page.locator("button").filter({ hasText: /^Display Data$/i }).dispatchEvent("click");
    const response = await responsePromise;
    if (!response.ok()) throw new Error("IECAM export request failed");
    return await response.json();
  } finally { await browser.close(); }
}
export async function refreshIECAM(force = false): Promise<Snapshot> {
  current ||= read();
  if (!force && current && Date.now() - Date.parse(current.retrievedAt) < WEEK) return current;
  if (pending) return pending;
  // Cache failed attempts too: report fan-out must not launch a browser for every request.
  if (!force && Date.now() - attemptedAt < 3_600_000) {
    if (current) return current;
    throw new Error("IECAM refresh recently failed; retry scheduled");
  }
  attemptedAt = Date.now();
  pending = (async () => {
    try {
      const rows = await exportOfficialTable();
      const demographics = selectIECAMYear(rows, ["pop0_2", "pop3_4", "workfam_0_5", "workfam_0_5_2parwork", "workfam_1parwork"]);
      const capacity = selectIECAMYear(rows, ["lcc_cap_total", "lfcc_cap_total", "lcc_sites", "lfcc_sites"]);
      const next: Snapshot = {
        schema: 1, source: "IECAM Data Hub — Census ACS / INCCRRA", retrievedAt: new Date().toISOString(),
        demographicYear: demographics.year, capacityYear: capacity.year,
        demographics: demographics.rows, capacity: capacity.rows,
      };
      if (current && (next.demographicYear < current.demographicYear || next.capacityYear < current.capacityYear)) {
        throw new Error("IECAM export would roll back data periods");
      }
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(next));
      fs.renameSync(`${FILE}.tmp`, FILE);
      current = next;
      return next;
    } catch {
      if (current) {
        current = { ...current, refreshWarning: "IECAM update failed; last verified snapshot retained." };
        return current;
      }
      throw new Error("Verified IECAM export unavailable; no manual workforce values substituted");
    } finally { pending = null; }
  })();
  return pending;
}
export function childcareFromIECAM(row: Row, snapshot: Snapshot) {
  const children0to2 = sourceNumber(row.pop0_2), children3to4 = sourceNumber(row.pop3_4);
  const childrenUnder5 = sumObserved(children0to2, children3to4);
  const parentsInLaborForce0to5 = sumObserved(row.workfam_0_5_2parwork, row.workfam_1parwork);
  const denominator = sourceNumber(row.workfam_0_5);
  const pct = (n: number | null, d: number | null) =>
    n != null && d != null && d > 0 && n <= d ? Math.round(n / d * 1000) / 10 : null;
  return {
    communityArea: row.area_name, childrenUnder5, children0to2, children3to4,
    pct0to2: pct(children0to2, childrenUnder5), pct3to4: pct(children3to4, childrenUnder5),
    parentsInLaborForce0to5, parentsInLaborForcePct0to5: pct(parentsInLaborForce0to5, denominator),
    parentsInLaborForce6to17: null, parentsInLaborForcePct6to17: null, laborForceDelta: null,
    dataYear: snapshot.demographicYear, source: "Census ACS via IECAM Data Hub",
    retrievedAt: snapshot.retrievedAt, refreshWarning: snapshot.refreshWarning,
    workforceVerified: true, demographicVerified: true,
    marketInsight: null, daycareOpportunityScore: null, deltaInterpretation: null,
  };
}
export async function getIECAMCommunity(name: string) {
  const snapshot = await refreshIECAM();
  const key = normalizeCommunity(name);
  const row = snapshot.demographics.find(r => normalizeCommunity(r.area_name) === key);
  return row ? childcareFromIECAM(row, snapshot) : null;
}
export async function getIECAMCapacity(name: string) {
  const snapshot = await refreshIECAM();
  const row = snapshot.capacity.find(r => normalizeCommunity(r.area_name) === normalizeCommunity(name));
  if (!row) return null;
  return {
    community_area: row.area_name,
    num_centers: sourceNumber(row.lcc_sites), num_family_homes: sourceNumber(row.lfcc_sites),
    center_capacity_0_23mo: sourceNumber(row.lcc_cap_6_23),
    center_capacity_2yr: sourceNumber(row.lcc_cap_24_35),
    center_capacity_3_K: sourceNumber(row.lcc_cap_3_4_5),
    center_total_capacity: sourceNumber(row.lcc_cap_total),
    family_capacity_0_23mo: sourceNumber(row.lfcc_cap_6_23),
    family_capacity_2yr: sourceNumber(row.lfcc_cap_24_35),
    family_capacity_3_K: sourceNumber(row.lfcc_cap_3_4_5),
    family_total_capacity: sourceNumber(row.lfcc_cap_total),
    total_providers: sumObserved(row.lcc_sites, row.lfcc_sites),
    capacity_0_23mo: sumObserved(row.lcc_cap_6_23, row.lfcc_cap_6_23),
    capacity_2yr: sumObserved(row.lcc_cap_24_35, row.lfcc_cap_24_35),
    capacity_3_K: sumObserved(row.lcc_cap_3_4_5, row.lfcc_cap_3_4_5),
    total_capacity: sumObserved(row.lcc_cap_total, row.lfcc_cap_total),
    capacity_0_2_total: sumObserved(row.lcc_cap_6_23, row.lfcc_cap_6_23, row.lcc_cap_24_35, row.lfcc_cap_24_35),
    avg_center_size: row.lcc_sites > 0 ? Math.round(row.lcc_cap_total / row.lcc_sites) : null,
    avg_family_home_size: row.lfcc_sites > 0 ? Math.round(row.lfcc_cap_total / row.lfcc_sites) : null,
    centerSlots: sourceNumber(row.lcc_cap_total)!, familyHomeSlots: sourceNumber(row.lfcc_cap_total)!,
    dataYear: snapshot.capacityYear, source: "INCCRRA via IECAM Data Hub",
    retrievedAt: snapshot.retrievedAt, refreshWarning: snapshot.refreshWarning,
  };
}
