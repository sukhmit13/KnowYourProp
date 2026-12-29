/**
 * A private trial: can an Apify scraper find the rental ad for these addresses on Zillow and Apartments.com?
 * Prints what each site has, without anyone's name or contact details. Nothing is saved, and no report uses it.
 *   npx tsx scripts/rental_scraper_test.ts "1234 N Sample Ave, Chicago, IL 60600" "56 W Example St, Chicago, IL 60601"
 */
import { pageAddress } from "../server/listingAddress";

const addresses = process.argv.slice(2), token = process.env.APIFY_API_TOKEN, SPEND_CAP = 0.25, MOST = 10;
if (!addresses.length || addresses.length > MOST) { console.error(`Give 1 to ${MOST} addresses, each in quotes with its ZIP.`); process.exit(1); }
if (!token) { console.error("APIFY_API_TOKEN is not set in Replit's Secrets."); process.exit(1); }

const SITES = [
  { name: "ZILLOW", actor: "maxcopell~zillow-detail-scraper", each: 0.0036, input: { addresses, propertyStatus: "FOR_RENT" } },
  { name: "APARTMENTS.COM", actor: "one-api~apartments-property-scraper", each: 0.003, input: { property_inputs: addresses } },
];
const WANTED = /status|price|rent|bed|bath|park|garage|laundry|washer|pet|lease|avail|furnish|utilit|heat|fee|deposit|expense|posted|updated|listed|dayson|mlsid|date|event/i;
/** People, photos, other homes and the site's own guesses are never printed. */
const LEFT_OUT = /agent|broker|phone|email|contact|office|owner|manager|company|attribution|photo|image|video|nearby|comps|similar|school|transit|review|zestimate|tax|mortgage|logo|user|lat|lon|climate/i;
const CONTACT = /@|\d{3}[-. )]+\d{3}[-. ]\d{4}/;
const SAYS = /garage|parking|laundry|washer|\bpets?\b|\bdogs?\b|\bcats?\b|furnished|utilit|water|heat|deposit|lease|month/i;

function facts(value: any, at = "", out: string[] = []): string[] {
  if (value == null || value === "" || value === false && !/furnish|pet/i.test(at)) return out;
  if (typeof value === "string" && /^\s*[[{]/.test(value)) { try { value = JSON.parse(value); } catch { /* plain text */ } }
  if (Array.isArray(value) && value.every((v) => typeof v !== "object")) value = value.join(", ");
  if (typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) if (!LEFT_OUT.test(key)) facts(inner, at ? `${at}.${key}` : key, out);
  } else if (WANTED.test(at) && !/description/i.test(at) && !CONTACT.test(String(value)) && String(value).length) out.push(`    ${at}: ${String(value).slice(0, 160)}`);
  return out;
}
const said = (row: any) => String(row.description ?? row.Description ?? row["Community Description"] ?? "").split(/(?<=[.!?])\s+|\n+/).filter((s) => SAYS.test(s) && !CONTACT.test(s)).slice(0, 8);
function where(row: any): string {
  const a = row.address && typeof row.address === "object" ? row.address : row;
  return [a.streetAddress ?? a.Address ?? (typeof row.address === "string" ? row.address : null), a.city ?? a.City, a.state ?? a.State, a.zipcode ?? a.Zip].filter(Boolean).join(", ");
}

const reports = await Promise.all(SITES.map(async (site) => {
  const lines = [`\n===== ${site.name}`], started = Date.now();
  try {
    // The token goes in a header: an address with a token in it can end up in a log.
    const res = await fetch(`https://api.apify.com/v2/acts/${site.actor}/run-sync-get-dataset-items?maxTotalChargeUsd=${SPEND_CAP}&timeout=240`, {
      method: "POST", body: JSON.stringify(site.input), signal: AbortSignal.timeout(290_000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    const rows: any = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(rows)) return [...lines, `  Failed: Apify answered ${res.status}. ${rows?.error?.message ?? ""}`].join("\n");
    lines.push(`  ${rows.length} rows in ${Math.round((Date.now() - started) / 1000)}s, about $${(rows.length * site.each).toFixed(3)}`);
    for (const address of addresses) {
      const own = rows.filter((row) => pageAddress(where(row), address) === "same");
      lines.push(`\n  ${address}: ${own.length ? "FOUND" : "not found"}`);
      for (const row of own) {
        const url = row.url ?? row.hdpUrl ?? row.URL ?? row.Url;
        if (typeof url === "string") lines.push(`    ${url}`);
        lines.push(...facts(row).slice(0, 60), ...said(row).map((s) => `    the ad says: ${s.slice(0, 220)}`));
      }
    }
    const strays = rows.filter((row) => !addresses.some((address) => pageAddress(where(row), address) === "same"));
    if (strays.length) lines.push(`\n  Rows for some other address, or with none: ${strays.map((row) => where(row) || `no address (${Object.keys(row).slice(0, 8).join(", ")})`).join(" | ").slice(0, 900)}`);
  } catch (err: any) { lines.push(`  Failed: ${err?.message}`); }
  return lines.join("\n");
}));
console.log(reports.join("\n"));
process.exit(0);
