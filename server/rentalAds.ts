import { type AdEvent, type RentalAd, type RentalAds, type Topic, unitKey } from "../shared/rentalAds";
import { addressUnit } from "../shared/addressUnit";
import { pageAddress } from "./listingAddress";
import { getShared, putShared } from "./sharedCache";

/**
 * The rental ads for one address, read from Zillow and Realtor.com through Apify. No AI is involved.
 * RentCast stays the source for rents and dates. This adds what the ad says about the home, and a second and third look at the price.
 * 1. A row counts only when it names this address, and this unit when one was typed. Both sites send a neighboring unit when they lack the right one.
 * 2. The ad's words are used only when the newest thing on the page is a rental, within a year. Otherwise they may describe a home for sale.
 * 3. Never read: photos, names, contact details, and the sites' own value estimates (Zillow puts one in its price field once an ad is down).
 * Compared with two other scrapers on eight addresses on December 29, 2026: `.agents/memory/listing-snapshot-lookup.md`.
 */
const ZILLOW = "delicious_zebu~zillow-property-details-scraper", REALTOR = "kawsar~Realtor-Property-Details-Cheap";
const SPEND_CAP = 0.05, WAIT_S = 120, DAY = 86_400_000;
const STORE = "rental-ads-6", FOUND_DAYS = 1, NONE_DAYS = 7, RETRY_MS = 30 * 60_000;

const TALKS: Record<Topic, RegExp> = {
  parking: /\bparking\b|\bgarage\b|\bcarport\b|\bdriveway\b/i,
  laundry: /\blaundry\b|\bwashers?\b|\bw\/d\b/i,
  pets: /\bpets?\b|\bcats?\b|\bdogs?\b/i,
  utilities: /\butilit(?:y|ies)\b|\b(?:water|electric(?:ity)?|gas|sewer|trash|garbage|internet|wifi)\b[^.]*\b(?:included|paid)\b|\b(?:pays?|includes?|included|responsible)\b[^.]*\b(?:water|electric(?:ity)?|gas|sewer|trash|garbage|internet|wifi)\b/i,
  heatbill: /\bheat(?:ing)?(?: bill| costs?)?\b[^.]*\b(?:included|paid|pays?|responsible)\b|\b(?:pays?|includes?|included|responsible)\b[^.]*\bheat(?:ing)?\b|\ball utilities\b/i,
  heat: /\bcentral (?:air|heat)|\bforced[- ]air\b|\bradiators?\b|\bair[- ]condition|\bheating\b|\bgas heat\b|\bA\/C\b/i,
  lease: /\b(?:year|month|yr|mo)\.? lease\b|\blease (?:term|length)|\bmonth[- ]to[- ]month\b|\bmin(?:imum)?\b[^.]*\blease\b/i,
  available: /\bavailable (?:now|immediately|from|on|starting|beginning|january|february|march|april|may|june|july|august|september|october|november|december|\d)|\bmove[- ]in date\b/i,
  requirements: /\bcredit (?:score|check|report)s?\b|\b(?:minimum|gross|monthly|household|verifiable|proof of) income\b|\bincome (?:requirement|verification|of|must)\b|\b\d(?:\.\d)?\s?x (?:the )?(?:monthly )?rent\b/i,
  features: /\b(?:first|second|third|fourth|top|ground|garden|\d+(?:st|nd|rd|th))[- ]floor\b|\bwalk-?up\b|\belevator\b|\bdishwasher\b|\bbalcony\b|(?<!\broof[- ])(?<!\brooftop )\bdeck\b|\bpatio\b|\b(?:back|front|shared|private)?\s?yard\b|(?<!\bbike )\bstorage\b|\b(?:un)?furnished\b/i,
  amenities: /\bgym\b|\bfitness (?:center|room|area)\b|\broof(?:top)?[- ]?(?:deck|top)\b|\brooftop\b|\bdoorman\b|\bdoor staff\b|\bconcierge\b|\bswimming pool\b|\b(?:indoor|outdoor|heated) pool\b|\bbike (?:room|storage)\b|\bpackage (?:room|lockers?)\b|\bdog run\b|\b(?:party|media|community|business) (?:room|center)\b|\bco-?working\b|\bsauna\b/i,
  deposit: /\bsecurity deposit\b|\bdeposit (?:required|of|is|due)\b|\brefundable deposit\b/i,
  prepaid: /\blast month[\u2019']?s? rent\b|\bfirst (?:and|&) last\b|\bfirst month[\u2019']?s? rent\b|\bprepaid rent\b/i,
  fees: /\b(?:move[- ]in|application|admin(?:istrative)?|amenity) fees?\b/i,
};
/** People, contact details, and anything about who may live there are left out. */
const LEFT_OUT = /@|\b\d{3}[-. )]+\d{3}[-. ]\d{4}\b|https?:|www\.|\b(?:listed|presented|marketed|managed|courtesy) (?:by|of)\b|\b(?:agent|broker|realtor|landlord name|call|text|e-?mail)\b|\b(?:section 8|voucher|famil(?:y|ies)|child(?:ren)?|kids|adults? only|christian|church|married|single (?:person|professional))\b/i;
const LONGEST = 180;
/** Ads wrap these in sales talk, so a long sentence is cut to the part about them. Who pays for what needs the whole sentence. */
const CUT_AT: Partial<Record<Topic, number>> = { parking: 90, laundry: 90, pets: 120 };
/** Named one by one instead of quoted: "dishwasher", not the sentence selling it. */
const NAMED: Topic[] = ["features", "amenities"];
const named = (line: string, topic: Topic) => Array.from(line.matchAll(new RegExp(`${TALKS[topic].source}(?:\\s*\\([^)]{1,30}\\))?`, "gi")))
  .filter((m) => !/\b(?:no|not|without|non)[\s-]+(?:\w+\s+)?$/i.test(line.slice(0, m.index))).map((m) => m[0].trim());

/** Short passages of the ad, by topic, word for word. */
export function adWords(text: unknown): Pick<RentalAd, "facts" | "unclear"> {
  const facts: RentalAd["facts"] = [], unclear: Topic[] = [];
  const lines = (typeof text === "string" ? text : "").split(/\r?\n+|(?<=[.!?])\s+|\s*[•▪;]\s*|\s+\*\s+/).map((s) => s.replace(/\s+/g, " ").replace(/^[-*\s]+/, "").trim()).filter(Boolean);
  for (const topic of Object.keys(TALKS) as Topic[]) {
    const about = lines.filter((line) => TALKS[topic].test(line));
    if (NAMED.includes(topic)) {
      const names = about.filter((line) => !LEFT_OUT.test(line)).flatMap((line) => named(line, topic)).filter((name, i, all) => all.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i);
      if (names.length) facts.push({ topic, quote: names.slice(0, 8).join(", ") });
      continue;
    }
    const quotes = about.flatMap((line) => {
      if (line.length <= (CUT_AT[topic] ?? LONGEST)) return [line];
      // A long sentence is cut to the parts about this topic, and says so.
      return line.split(/,\s+/).filter((part) => TALKS[topic].test(part) && part.length <= LONGEST).map((part) => `… ${part} …`);
    }).filter((quote) => !LEFT_OUT.test(quote)).filter((quote, i, all) => all.findIndex((q) => q.toLowerCase() === quote.toLowerCase()) === i);
    facts.push(...quotes.slice(0, 2).map((quote) => ({ topic, quote })));
    if (about.length && !quotes.length) unclear.push(topic);
  }
  return { facts, unclear };
}

const iso = (value: unknown) => { const at = Date.parse(String(value ?? "").slice(0, 10)); return Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : null; };
const rentOf = (value: unknown) => { const n = Math.round(Number(value)); return n >= 300 && n <= 50_000 ? n : null; };
interface Seen extends AdEvent { rental: boolean }
/** Newest first. A stable sort, so two things on one day keep the site's order. */
const newestFirst = (events: Seen[]) => events.sort((a, b) => b.date.localeCompare(a.date));

export function zillowEvents(row: any): Seen[] {
  return newestFirst((Array.isArray(row?.price_history) ? row.price_history : []).flatMap((e: any): Seen[] => {
    const date = iso(e?.date), name = String(e?.event ?? "");
    if (!date) return [];
    return [{ date, event: /removed/i.test(name) ? "removed" : /change/i.test(name) ? "changed" : "listed", price: rentOf(e.price), rental: e.postingIsRental === true }];
  }));
}
/** Realtor.com's "Listing removed" does not say of what, so it goes with whatever was listed before it. */
export function realtorEvents(row: any): Seen[] {
  const raw = Array.isArray(row?.propertyData?.property_history) ? row.propertyData.property_history : [];
  let rental = false;
  const out = newestFirst(raw.flatMap((e: any): any[] => { const date = iso(e?.date); return date ? [{ date, name: String(e.event_name ?? ""), price: rentOf(e.price) }] : []; }))
    .reverse().map((e: any): Seen => {
      const removed = /removed/i.test(e.name);
      if (!removed) rental = /\brent/i.test(e.name);
      return { date: e.date, event: removed ? "removed" : /chang/i.test(e.name) ? "changed" : "listed", price: e.price, rental };
    });
  return out.reverse();
}

/** The address a row is about, when it is this home. A typed unit must be named by the row. */
function sameHome(parts: unknown[], zip: unknown, address: string): { unit: string | null } | null {
  const text = parts.filter((p) => typeof p === "string" && p).join(", "), unit = addressUnit(text), asked = addressUnit(address);
  if (!text || pageAddress(text, address) !== "same") return null;
  if (asked && unitKey(unit) !== unitKey(asked)) return null;
  const wanted = address.match(/\b606\d\d\b/)?.[0];
  return wanted && zip && String(zip).slice(0, 5) !== wanted ? null : { unit };
}
function build(site: RentalAd["site"], url: unknown, host: string, unit: string | null, events: Seen[], more: () => Pick<RentalAd, "facts" | "unclear">, now: number): RentalAd | null {
  const history = events.filter((e) => e.rental).map(({ date, event, price }) => ({ date, event, price })).slice(0, 12);
  if (!history.length || typeof url !== "string" || !url.startsWith(`https://www.${host}/`)) return null;
  const current = events[0].rental && now - Date.parse(history[0].date) <= 365 * DAY;
  return {
    site, url, unit, rent: history.find((e) => e.price != null)?.price ?? null, listed: history.find((e) => e.event === "listed")?.date ?? null,
    removed: history[0].event === "removed" ? history[0].date : null, history, ...(current ? more() : { facts: [], unclear: [] }),
  };
}

const list = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string" && !!v.trim() && v.length <= 60).join(", ");
export function zillowAd(row: any, address: string, now = Date.now()): RentalAd | null {
  const home = sameHome([row?.address?.streetAddress, row?.address?.city, row?.address?.state], row?.address?.zipcode ?? row?.postal_code, address);
  if (!home || (row.page_type && row.page_type !== "property")) return null;
  return build("Zillow", row.original_url, "zillow.com", home.unit, zillowEvents(row), () => {
    const words = adWords(row.description), box = row.reso_facts ?? {}, silent = (topic: Topic) => !words.facts.some((f) => f.topic === topic) && !words.unclear.includes(topic);
    const parking = list(box.parkingFeatures), laundry = list(box.laundryFeatures);
    if (parking && silent("parking")) words.facts.push({ topic: "parking", quote: `Zillow lists: ${parking}`, field: true });
    if (laundry && silent("laundry")) words.facts.push({ topic: "laundry", quote: `Zillow lists: ${laundry}`, field: true });
    // Zillow's yes on pets sat beside "Pets: No" in one of the test ads.
    if (box.hasPetsAllowed === true && silent("pets")) words.facts.push({ topic: "pets", quote: "Zillow marks pets allowed, but the ad's words don't say", field: true });
    return words;
  }, now);
}
export function realtorAd(row: any, address: string, now = Date.now()): RentalAd | null {
  const home = sameHome([row?.address, row?.city, row?.state], row?.postalCode, address);
  if (!home) return null;
  return build("Realtor.com", row.href, "realtor.com", home.unit, realtorEvents(row), () => {
    // On a page it calls sold or for sale, the text is from the sale.
    if (!/rent|off_market/i.test(String(row.status))) return { facts: [], unclear: [] };
    const words = adWords(row.propertyData?.description?.text), pets = row.propertyData?.pet_policy;
    const kinds = [pets?.cats === true && "cats", pets?.dogs === true && "dogs"].filter(Boolean).join(" and ");
    if (kinds && !words.facts.some((f) => f.topic === "pets") && !words.unclear.includes("pets")) words.facts.push({ topic: "pets", quote: `Realtor.com marks ${kinds} allowed`, field: true });
    return words;
  }, now);
}

async function scrape(actor: string, input: object): Promise<any[]> {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) throw new Error("APIFY_API_TOKEN is not set");
  // The token goes in a header: an address with a token in it can end up in a log.
  const res = await fetch(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?maxTotalChargeUsd=${SPEND_CAP}&timeout=${WAIT_S}`, {
    method: "POST", body: JSON.stringify(input), signal: AbortSignal.timeout((WAIT_S + 20) * 1000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const rows: any = res.ok ? await res.json() : null;
  if (!Array.isArray(rows)) throw new Error(`Apify answered ${res.status}`);
  return rows;
}

type Saved = Pick<RentalAds, "ads" | "checkedAt">;
export async function findRentalAds(address: string, ask = scrape, tell: (line: string) => void = () => {}): Promise<Saved> {
  const started = Date.now();
  const [zillow, realtor] = await Promise.allSettled([ask(ZILLOW, { addresses: [address], include_zestimate_history: false }), ask(REALTOR, { searchQueries: [address], maxItems: 1 })]);
  for (const [site, got] of [["Zillow", zillow], ["Realtor.com", realtor]] as const) {
    if (got.status === "rejected") { console.warn(`[rental ads] ${site}: ${got.reason?.message}`); tell(`${site} failed: ${got.reason?.message}`); }
    else tell(`${site} sent ${got.value.length} row${got.value.length === 1 ? "" : "s"}: ${got.value.map((r) => [r.address?.streetAddress ?? r.address, r.home_status ?? r.status].filter((v) => typeof v === "string").join(", ") || "no address").join(" | ")}`);
  }
  // Zillow holds nearly all the details. Without it, a short answer would be kept and read as the whole ad.
  if (zillow.status === "rejected") throw new Error("Zillow could not be read");
  const ads = [...zillow.value.map((row) => zillowAd(row, address)), ...(realtor.status === "fulfilled" ? realtor.value.map((row) => realtorAd(row, address)) : [])].filter((ad): ad is RentalAd => !!ad);
  console.log(`[rental ads] ${ads.map((ad) => ad.site).join(" & ") || "none"} matched, ${Math.round((Date.now() - started) / 1000)}s`);
  return { ads, checkedAt: new Date().toISOString() };
}

const keyOf = (address: string) => address.trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
const running = new Set<string>(), failed = new Map<string, number>();
export interface Store { get(key: string): Promise<Saved | null>; put(key: string, saved: Saved): Promise<void>; find(address: string): Promise<Saved> }
export const liveStore: Store = {
  async get(key) {
    const saved = (await getShared<Saved>(STORE, key, NONE_DAYS))?.body ?? null;
    return saved && (!saved.ads.length || Date.now() - Date.parse(saved.checkedAt!) < FOUND_DAYS * DAY) ? saved : null;
  },
  put: (key, saved) => putShared(STORE, key, saved),
  find: (address) => findRentalAds(address),
};

/**
 * Without `start` it only reads what is saved, which costs nothing. One lookup serves every report on the address.
 * Only the owner's own account sees it (`allowed`) until a lawyer clears showing these sites' facts in a paid report. RENTAL_ADS=on opens it to everyone.
 */
export async function rentalAdsFor(address: string, { start, retry = false, allowed = false }: { start: boolean; retry?: boolean; allowed?: boolean }, store: Store = liveStore): Promise<RentalAds> {
  const key = keyOf(address), none = { ads: [], checkedAt: null };
  if (!allowed && process.env.RENTAL_ADS !== "on") return { ...none, status: "off" };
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
