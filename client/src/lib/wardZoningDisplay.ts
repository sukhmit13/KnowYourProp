// Display helpers shared by the Ward & Alderperson and Zoning Details cards
// (RunDetail + AddressPreview). Formatting only — no data changes.

/** "7" -> { n: "7", sub: "since 2019" }; non-numeric (e.g. "<1") -> generic sub */
export function yearsTile(yearsInOffice: string | number): { n: string; sub: string } {
  const raw = String(yearsInOffice).trim();
  const parsed = parseInt(raw.replace(/[^\d]/g, ""), 10);
  if (/^\d+$/.test(raw) && !isNaN(parsed) && parsed > 0) {
    return { n: raw, sub: `since ${new Date().getFullYear() - parsed}` };
  }
  return { n: raw, sub: "on City Council" };
}

/** "38 feet (3 stories)" -> { n: "38 ft", sub: "≈ 3 stories" }; fallback keeps raw text */
export function heightTile(maxHeight: string): { n: string; sub: string | null } {
  const m = String(maxHeight).match(/^\s*([\d.]+)\s*(?:feet|ft)\.?\s*(?:\((.*?)\))?/i);
  if (m) return { n: `${m[1]} ft`, sub: m[2] ? `≈ ${m[2]}` : null };
  return { n: String(maxHeight), sub: null };
}
