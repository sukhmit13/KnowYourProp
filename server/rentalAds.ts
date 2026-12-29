import { siteOf, TOPICS, type RentalAd, type RentalAds, type RentalLink, type Topic } from "../shared/rentalAds";
import { addressUnit } from "../shared/addressUnit";
import { askWithPages } from "./listingPages";
import { pageAddress } from "./listingAddress";
import { readListingJson } from "./listingSnapshot";
import { dollarsFor } from "./newsReport";
import { pageKey, usageCost } from "./newsSearch";
import { getShared, putShared } from "./sharedCache";

/**
 * The rental ad for one address. An AI only finds the page and points to its words. An ad is shown when all of these hold:
 * 1. Its page was opened in this lookup, and its link or title names this address (and this unit, when one was typed).
 * 2. Every fact is a passage found word for word on that page, above any list of other homes for rent.
 * 3. The rent is a dollar amount inside such a passage.
 * Sites that refuse automated reads are searched and linked, never opened. No photos, and no agent's or landlord's contact details.
 */
const NOT_OPENED = ["zillow.com", "hotpads.com", "trulia.com", "redfin.com", "rent.com", "apartmentguide.com", "realtor.com", "homes.com", "loopnet.com", "crexi.com",
  "apartments.com", "apartmentfinder.com", "forrent.com", "forrentuniversity.com", "facebook.com", "craigslist.org"];
/** Of those and others, the ones whose pages are about renting. Zillow and Redfin mix sales and rentals at one link. */
const RENTAL_SITES = /(^|\.)(apartments|apartmentfinder|forrent|hotpads|rent|apartmentguide|domu|renthop|apartmentlist|zumper|rentcafe|padmapper)\.com$/;
const MODEL = () => process.env.RENTAL_AD_MODEL || "claude-haiku-5-5";
const STORE = "rental-ads-1", FOUND_DAYS = 1, NONE_DAYS = 7, RETRY_MS = 30 * 60_000, MOST = 4;

const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[‐-―−]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[*_#|\\>`]/g, " ").replace(/\s+/g, " ").trim();
/** People, contact details, other homes, and anything about who may live there are left out. */
const LEFT_OUT = /@|\b\d{3}[-. )]+\d{3}[-. ]\d{4}\b|\b(?:listed|presented|marketed|managed|courtesy) (?:by|of)\b|\b(?:agent|broker|realtor|landlord name|call|text|e-?mail)\b|\b(?:section 8|voucher|famil(?:y|ies)|child(?:ren)?|kids|adults? only|christian|church|married|single (?:person|professional))\b/i;
const OTHERS = /\b(?:similar|nearby|other|more|recommended|comparable) (?:\w+ ){0,2}(?:listings?|apartments?|homes?|houses?|rentals?|properties|units?)\b/g;

/** The part of the page about this home, before it moves on to others. */
export function ownPart(text: string, address: string): string {
  const page = plain(text), house = address.match(/^\s*(\d+)/)?.[1];
  const start = house ? Math.max(0, page.indexOf(`${house} `)) : 0;
  OTHERS.lastIndex = start + 300;
  const next = OTHERS.exec(page);
  return next ? page.slice(0, next.index) : page;
}

interface Page { url: string; title: string; text: string }
const unitIn = (text: string) => decodeURIComponent(text.replace(/%(?![0-9a-f]{2})/gi, " ")).match(/(?:\b(?:unit|apt)[-_ #]*|#)([0-9]{1,4}[a-z]{0,2}|[a-z]{1,2}[0-9]{0,4})\b/i)?.[1].toUpperCase() ?? null;

/** Keeps what the opened page really says, and nothing else. */
export function checkedAd(raw: any, pages: Page[], address: string, now = Date.now()): RentalAd | null {
  const page = pages.find((p) => p.text && pageKey(p.url) === pageKey(String(raw?.url ?? "")));
  if (!page) return null;
  const names = [page.url, page.title].map((text) => pageAddress(text, address));
  if (!names.includes("same") || names.includes("other")) return null;
  const own = ownPart(page.text, address);
  const says = (value: unknown, longest = 160) => {
    const quote = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
    return quote.length >= 2 && quote.length <= longest && own.includes(plain(quote)) ? quote : null;
  };
  const rentQuote = says(raw.rent?.quote), amount = Number(raw.rent?.amount);
  const amounts = Array.from((rentQuote ?? "").matchAll(/\$\s?([\d,]+)/g)).map((m) => Number(m[1].replace(/,/g, "")));
  const rent = amount >= 300 && amount <= 50_000 && amounts.includes(amount) && !/deposit|fee|was \$|sq/i.test(rentQuote!) ? amount : null;
  const goneQuote = says(raw.gone), gone = goneQuote && /no longer|not available|unavailable|off[- ]market|rented|leased|expired|inactive/i.test(goneQuote) ? goneQuote : null;
  const dated = says(raw.dated, 80), posted = Date.parse((dated ?? "").match(/[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2}/)?.[0] ?? "");
  // The same age limit as the rent tables.
  if (now - posted > 365 * 86_400_000) return null;
  const facts = (Array.isArray(raw.facts) ? raw.facts : []).flatMap((fact: any): RentalAd["facts"] => {
    const quote = says(fact?.quote);
    return quote && Object.prototype.hasOwnProperty.call(TOPICS, fact.topic) && !LEFT_OUT.test(quote) ? [{ topic: fact.topic as Topic, quote }] : [];
  }).filter((fact: any, i: number, all: any[]) => all.findIndex((f) => f.topic === fact.topic && plain(f.quote) === plain(fact.quote)) === i);
  if (rent == null && !facts.length) return null;
  return { url: page.url, unit: unitIn(page.title) ?? unitIn(page.url), rent, gone, dated: dated && !LEFT_OUT.test(dated) ? dated : null, facts };
}

const blocks = (response: any, type: string) => (response.content ?? []).filter((b: any) => b.type === type);
export function pagesOpened(response: any): Page[] {
  return blocks(response, "web_fetch_tool_result").filter((b: any) => b.content?.type === "web_fetch_result" && b.content.content?.source?.type === "text")
    .map((b: any) => ({ url: b.content.url, title: String(b.content.content.title ?? b.content.title ?? ""), text: String(b.content.content.source.data ?? "") }));
}
/** One link for each rental site whose page names this address. */
export function rentalLinks(response: any, address: string): RentalLink[] {
  const out: RentalLink[] = [];
  for (const b of blocks(response, "web_search_tool_result")) for (const r of Array.isArray(b.content) ? b.content : []) {
    const site = siteOf(String(r.url ?? "")), names = [String(r.url), String(r.title ?? "")].map((text) => pageAddress(text, address));
    if (!RENTAL_SITES.test(site) || !names.includes("same") || names.includes("other")) continue;
    const unit = unitIn(String(r.title ?? "")) ?? unitIn(String(r.url));
    if (!out.some((l) => l.site === site && l.unit === unit)) out.push({ site, url: r.url, unit });
  }
  return out.slice(0, 6);
}

export function rentalPrompt(address: string, known: any[], today = new Date().toISOString().slice(0, 10)): string {
  const seen = known.slice(0, 3).map((i) => `$${i.price} a month${i.unit ? `, unit ${i.unit}` : ""}${i.listedDate ? `, listed ${String(i.listedDate).slice(0, 10)}` : ""}`).join("; ");
  return `Today is ${today}. Find the current or most recent ad to RENT this exact address as a home: ${address}

- Search "${address} for rent". Search again with apartments or the unit number only if no page about this address came up.${seen ? `\n- A listing service has shown: ${seen}. Use this only to pick the right page. Never copy it into your answer.` : ""}
- Then open pages about this address on a site that can be opened: Domu, RentHop, Apartment List, Zumper, RentCafe, a brokerage or the landlord's own site. ${NOT_OPENED.slice(0, 12).join(", ")} cannot be opened.
- Only this house number and street${addressUnit(address) ? " and unit" : ""}. An ad for a neighbor, a home for sale or an ad more than a year old is not it.
- Every quote must be copied character for character from a page you opened, short, and about this home, not from a list of similar homes. No names, phone numbers or emails.

Reply with one JSON object and nothing else. Leave out what a page does not say:
{"ads":[{"url":"the page you opened","rent":{"amount":2500,"quote":"$2,500 / month"},"gone":"the words saying it is no longer available, or null","dated":"the words saying when it was posted or updated, or null","facts":[{"topic":"${Object.keys(TOPICS).join("|")}","quote":"..."}]}]}
At most ${MOST} ads, one for each unit. If no page about this address could be opened: {"ads":[]}`;
}

type Saved = Pick<RentalAds, "ads" | "links" | "checkedAt">;
export const spent = { dollars: 0 };
export async function findRentalAds(address: string, known: any[], send?: (messages: any[]) => Promise<any>): Promise<Saved> {
  if (!send) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
    const client = new (await import("@anthropic-ai/sdk")).default({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 });
    send = (messages) => client.messages.stream({
      model: MODEL(), max_tokens: 6_000, messages,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 4, max_content_tokens: 10_000, blocked_domains: NOT_OPENED }] as any,
      ...({ output_config: { effort: "low" } } as object),
    }).finalMessage();
  }
  const started = Date.now(), response = await askWithPages(send, rentalPrompt(address, known));
  const cost = usageCost(response.usage, 0), dollars = dollarsFor(MODEL(), cost);
  spent.dollars += dollars;
  // A search that failed is not "no ad".
  if (!blocks(response, "web_search_tool_result").some((b: any) => Array.isArray(b.content))) throw new Error("no web search was completed");
  const parsed = readListingJson(response), pages = pagesOpened(response);
  const ads = (Array.isArray(parsed.ads) ? parsed.ads : []).map((raw: any) => checkedAd(raw, pages, address)).filter(Boolean) as RentalAd[];
  // One ad for each unit. The first that is still up wins.
  const best = ads.sort((a, b) => Number(!!a.gone) - Number(!!b.gone)).filter((ad, i, all) => all.findIndex((x) => x.unit === ad.unit) === i).slice(0, MOST);
  console.log(`[rental ads] ${best.length} of ${parsed.ads?.length ?? 0} ads confirmed, ${pages.length} pages opened, ${Math.round((Date.now() - started) / 1000)}s, about $${dollars.toFixed(3)}`);
  return { ads: best, links: rentalLinks(response, address), checkedAt: new Date().toISOString() };
}

const keyOf = (address: string) => address.trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
const running = new Set<string>(), failed = new Map<string, number>();
export interface Store { get(key: string): Promise<Saved | null>; put(key: string, saved: Saved): Promise<void>; find(address: string): Promise<Saved> }
export const liveStore = (known: () => Promise<any[]>): Store => ({
  async get(key) {
    const saved = (await getShared<Saved>(STORE, key, NONE_DAYS))?.body ?? null;
    return saved && (!saved.ads.length || Date.now() - Date.parse(saved.checkedAt!) < FOUND_DAYS * 86_400_000) ? saved : null;
  },
  put: (key, saved) => putShared(STORE, key, saved),
  find: async (address) => findRentalAds(address, await known().catch(() => [])),
});

/** Without `start` it only reads what is saved, which costs nothing. One lookup serves every report on the address. */
export async function rentalAdsFor(address: string, { start, retry = false }: { start: boolean; retry?: boolean }, store: Store): Promise<RentalAds> {
  const key = keyOf(address), none = { ads: [], links: [], checkedAt: null };
  if (running.has(key)) return { ...none, status: "working" };
  const saved = await store.get(key);
  if (saved) return { ...saved, status: "ready" };
  if (!retry && Date.now() - (failed.get(key) ?? 0) < RETRY_MS) return { ...none, status: "failed" };
  if (!start) return { ...none, status: "off" };
  if (!running.has(key)) {
    running.add(key); failed.delete(key);
    void store.find(address).then((found) => store.put(key, found))
      .catch((err) => { console.warn("[rental ads]", err?.message); failed.set(key, Date.now()); if (failed.size > 2_000) failed.delete(failed.keys().next().value!); })
      .finally(() => running.delete(key));
  }
  return { ...none, status: "working" };
}
