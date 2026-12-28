// Listing Snapshot — on-demand AI web-search lookup of the active listing for an address.
// Reads what the listing (Zillow/Redfin/LoopNet/etc.) publicly claims: price, status,
// remarks, disclosures. This is THIRD-PARTY LISTING CONTENT, not verified data — the UI
// must label it as such. Fails loudly (throws) rather than guessing.

import { normalizeListingHoa, type ListingHoaDues } from "../shared/listingHoa";
import type { SecondSource } from "../shared/marketStatus";
import { askWithPages, OPEN_PAGES_RULE, openPages } from "./listingPages";
import { citedPage, listingNumbers, type KnownListing } from "./listingAddress";
import { readRentRoll, type ListedRent } from "../shared/listedRents";

const MODEL = process.env.REPORT_MODEL || "claude-sonnet-5";

export interface ListingSnapshot {
  status: 'active' | 'pending' | 'off_market' | 'not_found';
  /** Human label, e.g. "Active", "Under Contract", "Sold Mar 2026", "Delisted" */
  statusLabel: string;
  sourceName: string | null;
  sourceUrl: string | null;
  listPrice: number | null;
  /** Exact subject-unit listing attributes, never inferred from another unit or the building. */
  propertyType?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  squareFeet?: number | null;
  /** Explicit recurring association dues from this exact unit's current listing. */
  hoaDues?: ListingHoaDues | null;
  daysOnMarket: number | null;
  listedDate: string | null;
  soldDate: string | null;
  soldPrice: number | null;
  /** 2-4 sentence neutral summary of the listing remarks */
  remarksSummary: string | null;
  /** Agent-disclosed issues: as-is sale, known violations, tenant occupancy, estate sale, etc. */
  disclosures: string[];
  /** Extra notable facts from the listing (beds/baths/sqft claims, taxes quoted, HOA, etc.) */
  keyFacts: string[];
  /** Machine-checkable assertions extracted from the listing. Prose remains in keyFacts. */
  claims: Array<{
    field: 'unitCount' | 'yearBuilt' | 'lotSizeSf' | 'annualTaxes' | 'renovationYear' | 'grossAnnualIncome';
    value: number;
    raw: string;
  }>;
  /** For off_market/not_found: one sentence of currency EVIDENCE (why this reads as historical) — dated MLS record, no newer listing found, current occupant, etc. */
  whyHistorical: string | null;
  /** Number of units the LISTING states (not tax records) */
  unitCount: number | null;
  /** Per-unit rent roll if the listing publishes one */
  rentRoll: ListedRent[];
  /** The day the rents were read. Missing on listings read before rents by unit were asked for properly. */
  rentRollReadAt?: string;
  /** Gross annual income the listing itself states */
  grossAnnualIncome: number | null;
  /** NOI the listing itself states */
  statedNoi: number | null;
  /** Annual business revenue explicitly stated in the listing; never inferred. */
  revenue: number | null;
  /** Annual seller's discretionary earnings stated in the listing. */
  sde: number | null;
  /** Annual EBITDA stated in the listing. */
  ebitda: number | null;
  checkedAt: string;
  /** When the asking price was last seen, if a later check found the listing but not its price. */
  priceSeenAt?: string;
  /** What a second source said, asked whenever the search finds the property on the market. */
  secondSource?: SecondSource;
  /** The web search found no current listing, but the second source sees one for sale now. */
  onlySecondSource?: boolean;
  /** Set once a status-only check has run: when everything except status and price was read. */
  detailsCheckedAt?: string;
  /** An earlier check saw this property for sale, so a later sale is its own. */
  wasOnMarket?: boolean;
  /** A page came up that does not name this address, so nothing on it is repeated; only the link is. */
  unverifiedUrl?: string;
}

export function buildListingSnapshotPrompt(address: string, today = new Date().toISOString().slice(0, 10)): string {
  return `Today is ${today}. Search the web for the current real-estate listing for this exact address:

${address}

Look for the property on Zillow, Redfin, Realtor.com, LoopNet, Crexi, or brokerage sites.
For a condo, explicitly search the exact address/unit plus "HOA association fee"
and the newest MLS number. Retrieve the recurring dues amount and cadence when
published; do not stop at a ZIP-code search page that omits the unit's details.
Prefer the exact subject-property listing URL as sourceUrl, not a search/category
page. Extract this unit's property type, bedrooms, bathrooms, square footage,
association dues, and dated improvement claims from that same marketing period.
Do not attach another unit's attributes or a building-wide unit count to the subject.

IMPORTANT — commercial buildings are often listed under an ADDRESS RANGE, not the single street number. Also search range variants of this address (e.g. for "2821 N Milwaukee Ave" also try "2821-2823 N Milwaukee Ave" and nearby ranges that include the number). A listing whose range includes this street number IS a listing for this property. The same property can have MULTIPLE listing pages over time: an old delisted page does NOT mean the property is off-market — before reporting "off_market", search specifically for a NEWER listing (including range variants) and only conclude delisted if no currently-active listing exists anywhere.

REQUIRED SEARCH STRATEGY — run ALL of these searches before concluding ANY final status:
1. "<address> for sale"
2. "<address>" site:redfin.com
3. "<address>" site:zillow.com
4. "<address>" site:loopnet.com OR site:crexi.com (for commercial/mixed-use)
5. "<address>" pending OR "under contract" OR sold — a sale shows on listing sites well before county records
Compare the MLS numbers across every result you see. The same property gets a NEW MLS number each time it is re-listed — a search result whose title or snippet shows a newer MLS number than an older sold/delisted page means there is a NEWER listing, and the older page's sold/delisted status is obsolete. Brokerage archive pages (atproperties.com, compass.com, coldwellbankerhomes.com sold archives, etc.) showing an old sale price do NOT establish current status — they keep sold pages up forever.

Redfin, Zillow, and Realtor.com often BLOCK page fetches. If a search result from one of those listing sites shows in its title/snippet an EXPLICIT current status signal — an asking price presented as the current price, "For Sale", or "Active" — that IS sufficient evidence to report "active"; use the metadata from the search result (price, MLS#, URL) and note in keyFacts that the listing page itself could not be opened. A newer MLS number ALONE is NOT status evidence — it only proves a later marketing record exists (which may itself be pending, withdrawn, or sold); treat it as reason to discard all older records and keep searching for that newer listing's current status. Never let an unfetchable current listing lose to a fetchable stale archive page. If MULTIPLE current listing pages exist for the property (e.g. LoopNet + Redfin), report the one whose search metadata shows the most complete data (asking price, MLS#, status) as the primary source, and mention the other listing URLs in keyFacts.

CRITICAL — pick the NEWEST listing, not the most detailed stale one:
- MLS numbers increase over time. When different pages show different MLS numbers for this address, the HIGHEST MLS number is the current listing; every page tied to a lower MLS number (whatever site it is on) is a prior marketing period and must NOT be used for status, price, or listedDate.
- Never report "active" from a page whose own listed date is more than 18 months in the past unless that page currently confirms active status. Aggregators (realty.com, compass.com, atproperties.com, xome.com) republish old MLS records indefinitely and often mislabel them "for sale".
- It is BETTER to report "active" with listPrice null from a confirmed-current source than to attach a stale price and date from an obsolete MLS record. Do not mix fields across listings: price, listedDate, and remarks must all come from the SAME (newest) listing.

Then respond with ONLY a JSON object (no markdown fences, no commentary) matching exactly this shape:

{
  "status": "active" | "pending" | "off_market" | "not_found",
  "propertyType": "Condo" | "Apartment" | "Single Family" | "Townhouse" | "Multi-Family" | null,
  "bedrooms": number | null,
  "bathrooms": number | null,
  "squareFeet": number | null,
  "statusLabel": "short human label, e.g. 'Active', 'Under Contract', 'Sold Jan 2026', 'Delisted', 'No listing found'",
  "sourceName": "site the info came from, e.g. 'Zillow'" | null,
  "sourceUrl": "direct URL to the listing page, copied exactly from your search results" | null,
  "listPrice": number | null,
  "hoaDues": {"amount": number, "frequency": "monthly" | "quarterly" | "annually", "raw": "verbatim listing text giving the recurring amount and frequency"} | null,
  "daysOnMarket": number | null,
  "listedDate": "YYYY-MM-DD or approximate like '2026-05'" | null,
  "soldDate": string | null,
  "soldPrice": number | null,
  "remarksSummary": "2-5 sentence neutral summary of what the listing description claims" | null,
  "disclosures": ["each issue the listing itself discloses: as-is sale, known violations, tenant occupancy, estate/short sale, cash only, etc."],
  "keyFacts": ["EVERY concrete fact the listing states, one string each — see rules"],
   "claims": [{"field": "unitCount" | "yearBuilt" | "lotSizeSf" | "annualTaxes" | "renovationYear" | "grossAnnualIncome", "value": number, "raw": "the exact listing sentence containing this claim"}],
  "whyHistorical": "ONLY when status is off_market or not_found: 1-2 sentences of EVIDENCE for why no active listing exists — e.g. 'the MLS record is dated 2017; no newer active listing could be verified on Zillow, Redfin, LoopNet or Crexi; the address currently appears occupied by a business'. This is currency evidence, NOT a listing claim — do not repeat it in keyFacts." | null,
  "unitCount": number | null,
  "rentRoll": [{"unit": "unit label like '1F' or 'Unit 2'" | null, "beds": number | null, "baths": number | null, "monthlyRent": number | null, "basis": "current" | "projected" | "asking" | "vacant" | null, "rentAsListed": string | null, "leaseEnds": "as the listing states it" | null}],
  "grossAnnualIncome": number | null,
   "statedNoi": number | null,
   "revenue": number | null,
   "sde": number | null,
   "ebitda": number | null
}

Rules:
- hoaDues: extract recurring HOA/condo/association dues ONLY when the SAME newest listing for this exact property/unit explicitly states BOTH the amount and payment frequency. Preserve the published amount and cadence (do not annualize it); raw must quote the supporting listing text. Explicit zero dues is valid. Missing dues is null, never zero. Do not use another unit, historical listing, neighborhood estimate, special assessment, or an ambiguous amount/frequency. Keep the fact in keyFacts too.
- "active" = currently for sale; "pending" = under contract/contingent; "off_market" = you found a recent listing but it is sold or delisted (fill in what you found, including soldDate/soldPrice if shown); "not_found" = no listing for this address surfaced at all.
- Once you locate the listing, OPEN AND READ the actual listing page itself (and its facts/details table) — do not answer from search-result snippets alone. If a commercial listing exists on LoopNet or Crexi, prefer it and read its full "Property Facts" / financial section.
- keyFacts must be COMPREHENSIVE: include every concrete claim the listing makes, e.g. price per SF, cap rate, GRM, NOI or gross income, number of units and unit mix (beds/baths per unit), current rents, building sqft, lot size, year built / renovated, number of stories, stated zoning, parking, quoted taxes, HOA, occupancy/tenancy, utilities/mechanicals, and the listing brokerage/agent name. One short string per fact.
- claims is a separate machine-checkable list. For every listing fact about unit count, year built, lot size in square feet, annual taxes, renovation year, or gross annual income, ALSO include a claims entry. raw MUST quote the listing sentence verbatim. Never infer or manufacture a claim; leave claims empty when the listing is silent. Keep the same fact in keyFacts.
- unitCount / rentRoll / grossAnnualIncome / statedNoi: fill ONLY from what the LISTING states (not tax records or third-party estimates). rentRoll: for ANY property type (a rented house or condo, a two-flat, an apartment building, mixed use, a storefront), look for rent in the remarks, the MLS unit table and any income or lease section, and give one entry per rented space. unit names the space as the listing does ("1F", "Storefront", "Garden"); null for a whole house. rentAsListed is the listing's own words when rent is not one monthly dollar figure, such as "$25/SF/yr NNN" or "$1,800-$2,000"; leave monthlyRent null then and do not convert it. If the listing says how many units rent at one figure ("three 2BRs at $1,800"), repeat the entry that many times. basis is "current" for rent being paid now, "projected" for market, pro forma or potential rent, "asking" for what a space offered for lease now is advertised at, "vacant" for an empty unit with no rent given, and null when the listing does not say. Never call a rent current unless the listing does. Never divide a building total between units. If a unit shows both a current and a projected rent, use the current one and put the other in keyFacts. If the listing states annual gross income or NOI, put the numbers in grossAnnualIncome / statedNoi. Use null / [] when not published.
- revenue, sde, and ebitda are separate annual business-listing fields, not aliases for grossAnnualIncome or statedNoi. Populate only when the listing explicitly states that annual metric; do not derive one from another. revenue must be a finite nonnegative number. SDE and EBITDA may be negative only when the listing explicitly states a loss; preserve that signed value.
- Do NOT report "off_market"/delisted based on search-result snippets, cached previews, or aggregator pages — those are often stale. Only call a listing delisted/off-market if the CURRENT listing page itself (or the source site's own status banner on that page) confirms it. Never assume "active" either: if no page or search result shows an explicit current status for this exact address, answer "not_found" and say in whyHistorical what you did find.
- Report only what listings actually say. Do NOT infer, estimate, or fill gaps — use null / empty arrays when the information is not shown.
- Report "pending", or a sale (status "off_market" with soldDate), only when a page names this exact address and unit and states it. A neighbor's, another unit's or an estimated sale does not count. Pages about this address also show cards for nearby or similar homes with their own "SOLD", "Active" and price labels: check the address on the card. The status, asking price, photos, remarks and facts must all be about this address, and take a sale only from this property's own status or sale history. soldDate and soldPrice are the closed sale, never the date or price it went under contract. If one page says active and another says pending or sold, use the one with the newest date or highest MLS number.
- Always include sourceUrl when you found a listing.`;
}

export function normalizeAnnualListingValue(value: unknown, allowNegative = false): number | null {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    (allowNegative || value >= 0)
    ? value
    : null;
}

/** The JSON object in a finished reply. Anything cut off, refused or unreadable throws. */
export function readListingJson(response: { stop_reason?: string | null; content: any[] }): any {
  if (response.stop_reason !== 'end_turn') throw new Error(`Listing reply did not finish (${response.stop_reason})`);
  // Thinking and search blocks interleave with the text: join every text block.
  const raw = response.content.filter((b) => b.type === 'text').map((b) => b.text || '').join('').trim();
  if (!raw) throw new Error('Listing reply was empty');
  // Prose may contain braces before the object: try each '{' until one parses whole.
  const lastEnd = raw.lastIndexOf('}');
  for (let start = raw.indexOf('{'); start !== -1 && start < lastEnd; start = raw.indexOf('{', start + 1)) {
    try {
      const parsed = JSON.parse(raw.slice(start, lastEnd + 1));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* try next */ }
  }
  throw new Error('Listing reply contained no parseable JSON object');
}

/** Nothing the AI read is kept, because its page is not shown to be about this property. */
export function unverifiedListing(url: unknown): ListingSnapshot {
  return {
    status: 'not_found', statusLabel: 'No listing found', sourceName: null, sourceUrl: null, listPrice: null, daysOnMarket: null,
    listedDate: null, soldDate: null, soldPrice: null, remarksSummary: null, disclosures: [], keyFacts: [], claims: [], whyHistorical: null,
    unitCount: null, rentRoll: [], grossAnnualIncome: null, statedNoi: null, revenue: null, sde: null, ebitda: null,
    checkedAt: new Date().toISOString(),
    ...(typeof url === 'string' && /^https?:\/\//i.test(url) ? { unverifiedUrl: url } : {}),
  };
}

/**
 * What the second source knows about today's listing, so the search looks for that one. An address alone can lead
 * to an older listing: the vacant lot a new house was built on.
 */
export function currentListingHint(address: string, known?: KnownListing | null): string {
  const second = known?.onlySecondSource ? known.secondSource : null, home = second?.home;
  if (!second || !home) return '';
  const price = second.price ? `$${second.price.toLocaleString('en-US')}` : null;
  const newHome = !!home.yearBuilt && home.yearBuilt >= new Date(second.checkedAt).getFullYear() - 1;
  const facts = [home.propertyType, home.beds != null && `${home.beds} bedrooms`, home.squareFeet && `${home.squareFeet.toLocaleString('en-US')} sq ft`, home.yearBuilt && `built ${home.yearBuilt}`, price, second.listedDate && `listed ${second.listedDate.slice(0, 10)}`].filter(Boolean).join(', ');
  const query = [address, newHome && 'new construction', home.beds && `${home.beds} bedroom`, home.propertyType, price].filter(Boolean).join(' ');
  return `\n- A listing data service read today shows this property for sale now: ${facts}. Also search: "${query}". The page to read is the one about THIS home. A listing with a different kind of property, such as the vacant lot it was built on, or a much older one, is not it, however many pages repeat it.
- A page that matches this home may carry a number from another listing service, so do not rule it out by comparing MLS numbers. Report the price the page itself shows, even if it differs from the price above, and never copy the facts above into your answer: report only what the page says.`;
}

export async function fetchListingSnapshot(address: string, known?: KnownListing | null): Promise<ListingSnapshot> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const { mls } = listingNumbers(known, address);
  const prompt = buildListingSnapshotPrompt(address) + OPEN_PAGES_RULE + currentListingHint(address, known) + (mls ? `\n- An earlier check read this property's listing as MLS# ${mls}. Search that number too: agents sometimes hide the street address, and a page titled "Undisclosed address" with this MLS number is this property. Then read that listing in full: its description, square footage, lot size, year built, dues and the taxes it quotes.` : '');

  const response = await askWithPages((messages) => client.messages.stream({
    model: MODEL,
    max_tokens: 16000,
    messages,
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 10 }, openPages(4)] as any,
    ...({ thinking: { type: 'adaptive' }, output_config: { effort: 'medium' } } as Record<string, unknown>),
  }).finalMessage(), prompt);
  console.log(`[LISTING SNAPSHOT] "${address}" searches=${response.usage?.server_tool_use?.web_search_requests ?? 0} opened=${response.usage?.server_tool_use?.web_fetch_requests ?? 0} tokens in=${response.usage?.input_tokens} out=${response.usage?.output_tokens} stop=${response.stop_reason}`);

  const parsed = readListingJson(response);

  const statuses = ['active', 'pending', 'off_market', 'not_found'];
  const claimFields = ['unitCount', 'yearBuilt', 'lotSizeSf', 'annualTaxes', 'renovationYear', 'grossAnnualIncome'];
  if (!statuses.includes(parsed.status)) throw new Error(`Listing snapshot returned invalid status: ${parsed.status}`);
  const cited = parsed.status === 'not_found' ? null : citedPage(response, parsed.sourceUrl, address, known);
  if (parsed.status !== 'not_found' && cited !== 'same') {
    console.warn(`[LISTING SNAPSHOT] Not repeated: the page ${cited === 'other' ? 'names another address' : 'could not be tied to this address'}`);
    return unverifiedListing(cited === 'other' ? null : parsed.sourceUrl);
  }

  return {
    status: parsed.status,
    statusLabel: typeof parsed.statusLabel === 'string' && parsed.statusLabel ? parsed.statusLabel : parsed.status,
    sourceName: parsed.sourceName ?? null,
    sourceUrl: typeof parsed.sourceUrl === 'string' && /^https?:\/\//i.test(parsed.sourceUrl) ? parsed.sourceUrl : null,
    listPrice: typeof parsed.listPrice === 'number' ? parsed.listPrice : null,
    propertyType: typeof parsed.propertyType === "string" ? parsed.propertyType : null,
    bedrooms: typeof parsed.bedrooms === "number" && parsed.bedrooms >= 0 ? parsed.bedrooms : null,
    bathrooms: typeof parsed.bathrooms === "number" && parsed.bathrooms >= 0 ? parsed.bathrooms : null,
    squareFeet: typeof parsed.squareFeet === "number" && parsed.squareFeet > 0 ? parsed.squareFeet : null,
    hoaDues: normalizeListingHoa(parsed.hoaDues)?.dues ?? null,
    daysOnMarket: typeof parsed.daysOnMarket === 'number' ? parsed.daysOnMarket : null,
    listedDate: parsed.listedDate ?? null,
    soldDate: parsed.soldDate ?? null,
    soldPrice: typeof parsed.soldPrice === 'number' ? parsed.soldPrice : null,
    remarksSummary: parsed.remarksSummary ?? null,
    disclosures: Array.isArray(parsed.disclosures) ? parsed.disclosures.filter((d: unknown) => typeof d === 'string') : [],
    keyFacts: Array.isArray(parsed.keyFacts) ? parsed.keyFacts.filter((d: unknown) => typeof d === 'string') : [],
    claims: Array.isArray(parsed.claims)
      ? parsed.claims
          .filter((claim: any) => claim && claimFields.includes(claim.field) && Number.isFinite(claim.value))
          .map((claim: any) => ({
            field: claim.field,
            value: claim.value,
            raw: typeof claim.raw === 'string' && claim.raw.trim() ? claim.raw.trim() : '',
          }))
          .filter((claim: any) => claim.raw.length > 0)
      : [],
    whyHistorical: typeof parsed.whyHistorical === 'string' && parsed.whyHistorical.trim() ? parsed.whyHistorical.trim() : null,
    unitCount: Number.isFinite(parsed.unitCount) && parsed.unitCount > 0 && parsed.unitCount <= 1000 ? Math.round(parsed.unitCount) : null,
    rentRoll: readRentRoll(parsed.rentRoll),
    grossAnnualIncome: Number.isFinite(parsed.grossAnnualIncome) && parsed.grossAnnualIncome > 0 ? parsed.grossAnnualIncome : null,
    statedNoi: Number.isFinite(parsed.statedNoi) && parsed.statedNoi > 0 ? parsed.statedNoi : null,
    revenue: normalizeAnnualListingValue(parsed.revenue),
    sde: normalizeAnnualListingValue(parsed.sde, true),
    ebitda: normalizeAnnualListingValue(parsed.ebitda, true),
    checkedAt: new Date().toISOString(),
    rentRollReadAt: new Date().toISOString(),
  };
}
