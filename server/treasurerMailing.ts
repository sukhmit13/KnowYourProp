import type { TaxBillMailing } from "../shared/taxMailing";

const streetStart = /^(?:\d+[A-Z0-9-]*\s+|P\.?\s*O\.?\s*(?:BOX|DRAWER)\b|POST\s+OFFICE\s+BOX\b|RR\s+\d|HC\s+\d)/i;
const mailingHeader = /^(?:Mailing Information|Mailing Address|Name and Mailing Address)\s*:?\s*$/i;
const stop = /^(?:Update Your Information|Are Your Taxes Paid\??|Tax Year\b|Property Location\s*:|Volume\s*:|BEGIN A NEW SEARCH|Cook County Treasurer|Payment Information)/i;

/**
 * Only the county's explicitly labelled mailing block is evidence. Never scan
 * navigation text or use the property location/deed owner as a substitute.
 */
export function parseTreasurerMailing(bodyText: string): TaxBillMailing | null {
  const lines = bodyText.replace(/\u00a0/g, " ").split(/\r?\n/)
    .map(line => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
  const start = lines.findIndex(line => mailingHeader.test(line));
  if (start < 0) return null;
  const block: string[] = [];
  let reachedBoundary = false;
  for (const line of lines.slice(start + 1, start + 11)) {
    if (stop.test(line)) { reachedBoundary = true; break; }
    block.push(line);
  }
  // An unbounded/truncated block might include unrelated page content.
  if (!reachedBoundary || !block.length || block.some(line =>
    /^(?:not available|unavailable|not reported|n\/a|unknown|redacted|withheld)$/i.test(line))) return null;
  const addressStart = block.findIndex(line => streetStart.test(line)
    && !/\b(?:LLC|L\.L\.C\.|INC|CORP|LTD|TRUST)\.?$/i.test(line));
  if (addressStart < 0) return null;
  const propertyStart = lines.findIndex(line => /^Property Location\s*:?\s*$/i.test(line));
  const propertyAddressLines: string[] = [];
  if (propertyStart >= 0 && propertyStart < start) {
    for (const line of lines.slice(propertyStart + 1, Math.min(propertyStart + 5, start))) {
      if (stop.test(line)) break;
      propertyAddressLines.push(line);
    }
  }
  return {
    recipientName: addressStart ? block.slice(0, addressStart).join(", ") : null,
    addressLines: block.slice(addressStart),
    propertyAddressLines,
    source: "cook_county_treasurer",
    checkedAt: new Date().toISOString(),
  };
}
