import { load } from "cheerio";
import type { ExemptionField, ExemptionRecord, ExemptionReceiptStatus } from "../shared/exemptions";

export function parseExemptionValue(raw: string): { amount: number | null; status: ExemptionReceiptStatus } {
  const text = load(`<div>${raw}</div>`).text().replace(/\s+/g, " ").trim();
  if (/^yes$/i.test(text)) return { amount: null, status: "received" };
  if (/^no$/i.test(text)) return { amount: null, status: "not_received" };
  if (/^\$?\s*\d[\d,]*(?:\.\d{1,2})?$/.test(text)) {
    const amount = Number(text.replace(/[$,\s]/g, ""));
    if (Number.isFinite(amount)) return { amount, status: amount > 0 ? "received" : "unknown" };
  }
  return { amount: null, status: "unknown" };
}

function exemptionField(header: string): ExemptionField | null {
  const n = header.toLowerCase();
  if (/wwii|world war/.test(n)) return "wwiiVeterans";
  if (n.includes("freeze")) return "seniorFreeze";
  if (n.includes("senior")) return "senior";
  if (/long[\s-]*time/.test(n)) return "longtimeHomeowner";
  if (n.includes("homeowner")) return "homeowner";
  if ((n.includes("disabled") || n.includes("disabilit")) && n.includes("vet")) return "disabledVeterans";
  if (n.includes("disabled person") || n.includes("persons with disabilit")) return "disabledPersons";
  if (n.includes("returning")) return "returningVeterans";
  if (n.includes("improvement")) return "homeImprovement";
  return null;
}

/** Empty when the page has no exemption section, which is not evidence that none were received. */
export function parseExemptionHistory(html: string): ExemptionRecord[] {
  const $ = load(html);
  // Scope to the Assessor exemption section; unrelated Yes/No fields elsewhere
  // in the parcel page are not exemption evidence.
  const section = $('[class*="detail-exemption--status"], [id*="detail-exemption--status"]').first();
  if (!section.length) return [];
  const headers = section.find(".pt-header").first().children('[class*="col-xs-"]')
    .map((_, cell) => $(cell).text().replace(/\s+/g, " ").trim()).get();
  const records: ExemptionRecord[] = [];
  section.find(".pt-body").each((_, row) => {
    const cells = $(row).children('[class*="col-xs-"]');
    const year = cells.first().text().trim();
    if (!/^\d{4}$/.test(year)) return;
    const record: ExemptionRecord = {
      year, homeowner: null, senior: null, seniorFreeze: null,
      disabledPersons: null, disabledVeterans: null, returningVeterans: null,
      longtimeHomeowner: null, homeImprovement: null, receiptStatus: {},
    };
    cells.each((index, cell) => {
      if (!index) return;
      const field = exemptionField(headers[index] || "");
      if (!field) return;
      const parsed = parseExemptionValue($(cell).html() || "");
      record[field] = parsed.amount;
      record.receiptStatus![field] = parsed.status;
    });
    records.push(record);
  });
  return records.sort((a, b) => Number(b.year) - Number(a.year));
}
