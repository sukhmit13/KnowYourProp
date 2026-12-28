// Status-only recheck of a listing that was already looked up in full. Between checks only
// the status and price move, so this asks for nothing else and leaves the details alone.
import { askWithPages, OPEN_PAGES_RULE, openPages } from "./listingPages";
import { citedPage, listingNumbers, type KnownListing } from "./listingAddress";
import { readListingJson, type ListingSnapshot } from "./listingSnapshot";

const MODEL = process.env.LISTING_STATUS_MODEL || "claude-haiku-5-5";
/** Confirms a change before it is shown. The same model as the full lookup. */
export const CONFIRM_MODEL = process.env.REPORT_MODEL || "claude-sonnet-5";
const MAX_SEARCHES = 3;
const DAY = 24 * 60 * 60 * 1000;
/** Remarks, dues and rents of a listing still on the market are read again after this long. */
const DETAILS_DAYS = 30;

export interface ListingStatusCheck {
  status: ListingSnapshot["status"];
  statusLabel: string;
  sourceName: string | null;
  sourceUrl: string | null;
  listPrice: number | null;
  soldDate: string | null;
  soldPrice: number | null;
  checkedAt: string;
}

export function buildListingStatusPrompt(address: string, previous: Pick<ListingSnapshot, "statusLabel" | "listPrice" | "checkedAt" | "sourceUrl"> & KnownListing, today = new Date().toISOString().slice(0, 10)): string {
  const { mls } = listingNumbers(previous, address);
  return `Today is ${today}. Check whether the real-estate listing status or asking price of this exact property has changed:

${address}

Last known (${previous.checkedAt.slice(0, 10)}): ${previous.statusLabel}${previous.listPrice ? `, asking $${previous.listPrice}` : ""}${previous.sourceUrl ? `, ${previous.sourceUrl}` : ""}

Search the web, at most ${MAX_SEARCHES} times. Start with the address plus "for sale OR pending OR under contract OR sold". Useful sites: Redfin, Zillow, Realtor.com, LoopNet, Crexi, brokerages.${mls ? `
The last known listing is MLS# ${mls}. Search that number too. Agents sometimes hide the street address, so a page titled "Undisclosed address" with this MLS number, or the same home number in its link, is this property.` : ""}

Rules:
- Pages about this address also show cards for nearby or similar homes with their own "SOLD", "Active" and price labels. Check the address on the card: those are other properties. A sale counts only from this property's own status or sale history.
- Use only a page about this exact address and unit. Ignore neighbors, other units, and estimates of value.
- When pages disagree, use the newest date or the highest MLS number.
- The last known status is not evidence. If no page shows the current status, answer "not_found".
- soldDate and soldPrice are the closed sale, never the date or price it went under contract.
- Do not guess. Use null for anything a page does not state.

Reply with ONLY this JSON:
{"status": "active" | "pending" | "off_market" | "not_found", "statusLabel": "e.g. Active, For Lease, Contingent, Under Contract, Sold Jan 2026, Delisted", "sourceName": string | null, "sourceUrl": "the page that shows the status, copied exactly from your search results" | null, "listPrice": number | null, "soldDate": "YYYY-MM-DD or YYYY-MM" | null, "soldPrice": number | null}

"active" = for sale or lease now. "pending" = under contract or contingent. "off_market" = sold or withdrawn.`;
}

/** Reads the reply. A status with no page about this address behind it, from the actual search results, counts as not found. */
export function readStatusCheck(response: any, address: string, now = new Date().toISOString(), known?: KnownListing): ListingStatusCheck {
  const parsed = readListingJson(response);
  if (!["active", "pending", "off_market", "not_found"].includes(parsed.status)) throw new Error(`Listing status check returned invalid status: ${parsed.status}`);
  const backed = parsed.status !== "not_found" && citedPage(response, parsed.sourceUrl, address, known) === "same";
  if (parsed.status !== "not_found" && !backed) console.warn("[LISTING STATUS] Ignored a status with no page behind it");
  const amount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  return {
    status: backed ? parsed.status : "not_found",
    statusLabel: backed ? String(parsed.statusLabel || parsed.status) : "No listing found",
    sourceName: backed ? parsed.sourceName ?? null : null,
    sourceUrl: backed ? parsed.sourceUrl : null,
    listPrice: backed ? amount(parsed.listPrice) : null,
    soldDate: backed && typeof parsed.soldDate === "string" ? parsed.soldDate : null,
    soldPrice: backed ? amount(parsed.soldPrice) : null,
    checkedAt: now,
  };
}

/** The low-cost model answers "nothing changed". A new status or a new price is shown only when a stronger model finds it too. */
export async function checkListingStatus(address: string, previous: ListingSnapshot, ask = fetchListingStatus): Promise<ListingStatusCheck> {
  const first = await ask(address, previous, MODEL);
  const priceMoved = first.listPrice != null && first.listPrice !== previous.listPrice;
  if (first.status === "not_found" || (first.status === previous.status && !priceMoved)) return first;
  const second = await ask(address, previous, CONFIRM_MODEL);
  // A price only one of them saw is left out, so the last confirmed price stays, with the day it was seen.
  const agreed = (price: number | null | undefined, ...others: (number | null | undefined)[]) => price != null && others.includes(price) ? price : null;
  if (second.status === "not_found") return first.status === previous.status ? { ...first, listPrice: null } : second;
  if (second.status !== first.status && second.status !== previous.status) {
    if (first.status === previous.status) return { ...first, listPrice: null };
    console.warn("[LISTING STATUS] The two checks disagree, so no change is shown");
    return { ...second, status: "not_found", statusLabel: "No listing found", listPrice: null, soldDate: null, soldPrice: null };
  }
  return { ...second, listPrice: agreed(second.listPrice, first.listPrice, previous.listPrice), soldPrice: agreed(second.soldPrice, first.soldPrice, previous.soldPrice) };
}

export async function fetchListingStatus(address: string, previous: ListingSnapshot, model: string): Promise<ListingStatusCheck> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const response = await askWithPages((messages) => client.messages.create({
    model,
    max_tokens: 4000,
    messages,
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: MAX_SEARCHES }, openPages(2)] as any,
    ...({ output_config: { effort: "low" } } as Record<string, unknown>),
  }, { timeout: 60_000, maxRetries: 1 }), buildListingStatusPrompt(address, previous) + OPEN_PAGES_RULE);
  console.log(`[LISTING STATUS] ${model} "${address}" searches=${response.usage?.server_tool_use?.web_search_requests ?? 0} tokens in=${response.usage?.input_tokens} out=${response.usage?.output_tokens} stop=${response.stop_reason}`);
  return readStatusCheck(response, address, undefined, previous);
}

const day = (text: string) => Date.parse(`${text.slice(0, 10)}T00:00:00Z`);

/** Counted from the listing date when the listing gives a full one; otherwise from the last count, by calendar day. */
function daysListed(previous: ListingSnapshot, checkedAt: string): number | null {
  const listed = /^\d{4}-\d{2}-\d{2}$/.test(previous.listedDate ?? "") ? day(previous.listedDate!) : NaN;
  if (listed <= day(checkedAt)) return Math.round((day(checkedAt) - listed) / DAY);
  if (previous.daysOnMarket == null) return null;
  return previous.daysOnMarket + Math.max(0, Math.round((day(checkedAt) - day(previous.checkedAt)) / DAY));
}

const mayHaveRents = (listing: ListingSnapshot) => /\b(tenants?|rent(?:s|ed|al)?|leased?|leases|storefront|mixed[- ]use)\b/i
  .test([listing.remarksSummary, listing.propertyType, ...(listing.disclosures ?? []), ...(listing.keyFacts ?? [])].join(" "));

/** Also true once for a listing with units or tenants saved before its rents were asked for properly. */
export const detailsAreOld = (listing: ListingSnapshot, now = Date.now()) =>
  (!listing.rentRollReadAt && ((listing.unitCount ?? 0) > 1 || mayHaveRents(listing))) ||
  now - Date.parse(listing.detailsCheckedAt ?? listing.checkedAt) >= DETAILS_DAYS * DAY;

/** The saved details with today's status and price. */
export function applyStatusCheck(previous: ListingSnapshot, check: ListingStatusCheck): ListingSnapshot {
  const { unconfirmedAt: _confirmedAgain, onlySecondSource: _searchedAgain, ...details } = previous as ListingSnapshot & { unconfirmedAt?: string };
  return {
    ...details,
    status: check.status,
    statusLabel: check.statusLabel,
    sourceName: check.sourceName ?? previous.sourceName,
    // The link that names the address stays: a hidden-address page is only recognized through it.
    sourceUrl: check.sourceUrl && !/undisclosed/i.test(check.sourceUrl) ? check.sourceUrl : previous.sourceUrl,
    listPrice: check.listPrice ?? previous.listPrice,
    priceSeenAt: check.listPrice != null ? check.checkedAt : previous.listPrice != null ? previous.priceSeenAt ?? previous.checkedAt : undefined,
    soldDate: check.soldDate,
    soldPrice: check.soldPrice,
    daysOnMarket: check.status === "active" && previous.status === "active" ? daysListed(previous, check.checkedAt) : previous.daysOnMarket,
    // Seen for sale before it was seen sold: the sale is this property's, not a neighbor's.
    ...(["active", "pending"].includes(previous.status) || previous.wasOnMarket ? { wasOnMarket: true } : {}),
    checkedAt: check.checkedAt,
    detailsCheckedAt: previous.detailsCheckedAt ?? previous.checkedAt,
  };
}
