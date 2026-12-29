/**
 * A private trial: which Apify scraper, if any, finds the rental ad for these addresses? Four of them, on three sites, are
 * asked for the same homes and compared at the end. Prints no one's name or contact details, saves nothing, and no report uses it.
 *   npx tsx scripts/rental_scraper_test.ts "1234 N Sample Ave, Chicago, IL 60600" "56 W Example St, Chicago, IL 60601"
 */
import { pageAddress } from "../server/listingAddress";

const addresses = process.argv.slice(2), token = process.env.APIFY_API_TOKEN, SPEND_CAP = 0.25, MOST = 10;
if (!addresses.length || addresses.length > MOST) { console.error(`Give 1 to ${MOST} addresses, each in quotes with its ZIP.`); process.exit(1); }
if (!token) { console.error("APIFY_API_TOKEN is not set in Replit's Secrets."); process.exit(1); }

const SITES = [
  { name: "ZILLOW, first scraper", actor: "maxcopell~zillow-detail-scraper", each: 0.0036, input: { addresses, propertyStatus: "FOR_RENT" } },
  { name: "ZILLOW, second scraper", actor: "delicious_zebu~zillow-property-details-scraper", each: 0.001, input: { addresses, include_zestimate_history: false } },
  { name: "REALTOR.COM", actor: "kawsar~Realtor-Property-Details-Cheap", each: 0.002, input: { searchQueries: addresses, maxItems: MOST } },
  { name: "APARTMENTS.COM", actor: "one-api~apartments-property-scraper", each: 0.003, input: { property_inputs: addresses } },
];
const WANTED = /status|price|rent|bed|bath|park|garage|laundry|washer|pet|lease|avail|furnish|utilit|heat|fee|deposit|expense|posted|updated|listed|dayson|mlsid|date|event/i;
/** People, photos, other homes and the site's own guesses are never printed. */
const LEFT_OUT = /agent|broker|phone|email|contact|office|owner|manager|company|attribution|photo|image|video|nearby|comps|similar|school|transit|review|estimate|insurance|tax|advertis|seller|buyer|^source$|^raw$|persquare|per_square|changerate|ad_?targets|input|query|mortgage|logo|user|climate|provider|by$|^lat|^lon|^lng/i;
const CONTACT = /@|\d{3}[-. )]+\d{3}[-. ]\d{4}/;
const SAYS = /garage|parking|laundry|washer|\bpets?\b|\bdogs?\b|\bcats?\b|furnished|utilit|water|heat|deposit|lease|month/i;

const USEFUL = { parking: /park|garage/i, laundry: /laundry|washer/i, pets: /pet/i, furnished: /furnish/i, dates: /date|avail|posted|listed/i };

function facts(value: any, at = "", out: string[] = []): string[] {
  if (value == null || value === "" || value === false && !/furnish|pet/i.test(at)) return out;
  if (typeof value === "string" && /^\s*[[{]/.test(value)) { try { value = JSON.parse(value); } catch { /* plain text */ } }
  if (Array.isArray(value) && value.every((v) => typeof v !== "object")) value = value.join(", ");
  if (typeof value === "object") {
    // A history runs newest first, so its first few lines are the ones that matter.
    for (const [key, inner] of Object.entries(value)) if (!LEFT_OUT.test(key) && !(Array.isArray(value) && Number(key) >= 6)) facts(inner, at ? `${at}.${key}` : key, out);
  } else if (WANTED.test(at) && !/description/i.test(at) && !CONTACT.test(String(value)) && String(value).length) out.push(`    ${at}: ${String(value).slice(0, 160)}`);
  return out;
}
function words(row: any): string {
  const at = row?.description ?? row?.Description ?? row?.propertyData?.description ?? row?.property?.description;
  return typeof at === "string" ? at : String(at?.text ?? "");
}
const said = (row: any) => words(row).split(/(?<=[.!?])\s+|\n+/).filter((s) => SAYS.test(s) && !CONTACT.test(s)).slice(0, 8);
/** Each scraper names its address fields its own way. */
function where(row: any, depth = 0): string {
  if (!row || typeof row !== "object" || Array.isArray(row)) return "";
  const pick = (...names: string[]) => { for (const [k, v] of Object.entries(row)) if (names.includes(k.toLowerCase().replace(/[^a-z]/g, "")) && typeof v === "string" && v) return v; return null; };
  const street = pick("full", "fulladdress", "formattedaddress") ?? pick("streetaddress", "addressline", "line") ?? pick("address", "street");
  if (street) return [street, pick("city"), pick("state", "statecode"), pick("zipcode", "zip", "postalcode")].filter(Boolean).join(", ");
  if (depth > 2) return "";
  for (const k of ["listingAddress", "address", "location", "property", "data", "details", "home"]) { const inner = where(row[k], depth + 1); if (inner) return inner; }
  return "";
}

const board: string[] = [];
const reports = await Promise.all(SITES.map(async (site) => {
  const lines = [`\n===== ${site.name}`], started = Date.now(), notes: string[] = [];
  try {
    // The token goes in a header: an address with a token in it can end up in a log.
    const res = await fetch(`https://api.apify.com/v2/acts/${site.actor}/run-sync-get-dataset-items?maxTotalChargeUsd=${SPEND_CAP}&timeout=240`, {
      method: "POST", body: JSON.stringify(site.input), signal: AbortSignal.timeout(290_000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    const rows: any = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(rows)) { board.push(`  ${site.name}: failed, Apify answered ${res.status}`); return [...lines, `  Failed: Apify answered ${res.status}. ${rows?.error?.message ?? ""}`].join("\n"); }
    lines.push(`  ${rows.length} rows in ${Math.round((Date.now() - started) / 1000)}s, about $${(rows.length * site.each).toFixed(3)}`);
    for (const address of addresses) {
      const own = rows.filter((row) => pageAddress(where(row), address) === "same");
      lines.push(`\n  ${address}: ${own.length ? "FOUND" : "not found"}`);
      for (const row of own) {
        const url = row.propertyUrl ?? row.original_url ?? row.href ?? row["Listing URL"] ?? row.hdpUrl ?? row.url ?? row.URL;
        if (typeof url === "string") lines.push(`    ${url}`);
        const all = facts(row), first = all.filter((f) => /status|price|rent|park|garage|laundry|pet|furnish|date|event/i.test(f.split(":")[0]));
        const kinds = Object.entries(USEFUL).filter(([, like]) => all.some((f) => like.test(f.split(":")[0])) || said(row).some((t) => like.test(t))).map(([kind]) => kind);
        notes.push(`${address.split(",")[0]} (${kinds.join(", ") || "no useful details"})`);
        lines.push(...Array.from(new Set([...first, ...all])).slice(0, 40), ...said(row).map((s) => `    the ad says: ${s.slice(0, 220)}`));
      }
    }
    const strays = rows.filter((row) => !addresses.some((address) => pageAddress(where(row), address) === "same"));
    const trouble = (row: any) => [row.Name, row.error, row.errorMessage, row.message].find((t) => typeof t === "string" && /error|fail|not found|block|no result/i.test(t));
    if (strays.length) lines.push("\n  Rows that could not be matched to an address asked for:", ...strays.map((row) => `    ${where(row) || (trouble(row) ? `the scraper says: ${String(trouble(row)).slice(0, 200)}` : `no address read. Fields: ${Object.keys(row).join(", ").slice(0, 700)}`)}`));
    board.push(`  ${site.name}: found ${addresses.filter((a) => rows.some((row) => pageAddress(where(row), a) === "same")).length} of ${addresses.length}. ${notes.join("; ")}`);
  } catch (err: any) { board.push(`  ${site.name}: failed`); lines.push(`  Failed: ${err?.message}`); }
  return lines.join("\n");
}));
console.log(reports.join("\n"));
console.log(["\n===== SIDE BY SIDE (a detail counts only as mentioned; check above that the ad is current)", ...board].join("\n"));
process.exit(0);
