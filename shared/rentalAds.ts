/** Rental ads for this address, from Zillow and Realtor.com. The landlord's side, never checked against the home. */
export const TOPICS = { parking: "Parking", laundry: "Laundry", pets: "Pets", heatbill: "Heating Bill", utilities: "Utilities", heat: "Heat & Air", features: "Home Features", amenities: "Building Amenities", lease: "Lease", available: "Move-In Date", requirements: "Requirements", deposit: "Security Deposit", prepaid: "Prepaid Rent", fees: "Fees" } as const;
export type Topic = keyof typeof TOPICS;
/** What renters ask first. These rows always show, even when the ad is silent. */
export const ALWAYS: Topic[] = ["parking", "laundry", "pets", "heatbill", "utilities"];

export interface AdEvent { date: string; event: "listed" | "changed" | "removed"; price: number | null }
export interface RentalAd {
  site: "Zillow" | "Realtor.com";
  url: string;
  /** "2F", or null when the site does not give one. */
  unit: string | null;
  /** The last asking rent on this site. */
  rent: number | null;
  listed: string | null;
  /** The day the newest ad came down, or null while it is up. */
  removed: string | null;
  /** `field` marks a box the site filled in, not a sentence from the ad. */
  facts: { topic: Topic; quote: string; field?: boolean }[];
  /** Topics the ad brings up in words that are not shown, so the report never calls them unmentioned. */
  unclear: Topic[];
  /** Newest first. */
  history: AdEvent[];
}
export interface RentalAds { status: "off" | "working" | "failed" | "ready"; ads: RentalAd[]; checkedAt: string | null }

const DAY = 86_400_000;
const day = (value: unknown) => { const at = Date.parse(String(value ?? "").slice(0, 10)); return Number.isFinite(at) ? at : null; };
export const unitKey = (unit: unknown) => String(unit ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const GONE_DAYS = 30;
/** An ad up for less than this may have been pulled by the owner, so its removal says nothing. */
const UP_DAYS = 7;
const RECENT_DAYS = 120;

export type RentalState = "up" | "stale" | "again" | "recent" | "rented" | "off";
export const STATE_LABEL: Record<RentalState, string> = { up: "Listed for rent", stale: "Active", again: "Listed again", recent: "Recently removed", rented: "Likely rented", off: "Off market" };

/**
 * What happened to one RentCast listing. No public record says a home was rented. An ad that came down, stayed down for 30 days and was not
 * followed by another is the nearest sign. A sale around that time explains it another way, so then nothing is said.
 * `now` is the day RentCast was asked, not today: an old answer cannot show that an ad stayed down.
 */
export function rentalState(item: any, items: any[], { now = Date.now(), sales = [], ads = [] }: { now?: number; sales?: Array<string | null | undefined>; ads?: RentalAd[] } = {}): RentalState {
  const listed = day(item.listedDate), removed = day(item.removedDate);
  // RentCast can keep an ad active for years.
  if (String(item.status ?? "").toLowerCase() === "active") return listed != null && now - listed <= RECENT_DAYS * DAY ? "up" : "stale";
  if (removed == null || removed > now) return "off";
  const unit = unitKey(item.unit), others = items.filter((x) => x !== item);
  // An ad with no unit number, in a building with several, could be any of them.
  if (!unit && items.some((x) => unitKey(x.unit))) return "off";
  // Without the day it was listed, the removal date is only when RentCast lost track of it.
  if (listed == null) return "off";
  const until = removed + GONE_DAYS * DAY;
  const again = others.some((x) => {
    if (unitKey(x.unit) && unitKey(x.unit) !== unit) return false;
    const from = day(x.listedDate), to = String(x.status ?? "").toLowerCase() === "active" ? Infinity : day(x.removedDate) ?? from;
    return from != null && from <= until && to! > removed && from !== listed;
  }) || ads.filter((ad) => unitKey(ad.unit) === unit).some((ad) => ad.history.some((e) => e.event === "listed" && day(e.date)! > removed && day(e.date)! <= until));
  if (again) return "again";
  if (sales.some((sale) => { const at = day(sale); return at != null && at >= removed - 30 * DAY && at <= removed + 90 * DAY; })) return "off";
  if (now - removed < GONE_DAYS * DAY) return "recent";
  return removed - listed < UP_DAYS * DAY ? "off" : "rented";
}

export interface PriceCheck { same: string[]; differ: { site: string; prices: number[] }[] }
/** RentCast's rent beside what the other sites showed over the same weeks. Null when none covers them. */
export function priceCheck(item: any, ads: RentalAd[] | null | undefined, now = Date.now()): PriceCheck | null {
  const from = day(item.listedDate), to = day(item.removedDate) ?? now, out: PriceCheck = { same: [], differ: [] };
  if (from == null) return null;
  for (const ad of ads ?? []) {
    if (unitKey(ad.unit) !== unitKey(item.unit)) continue;
    const priced = ad.history.filter((e) => e.price != null);
    // The sites date the same ad a few days apart, so a match may sit just outside. A different price counts only from inside, or it could be the ad before or after.
    if (priced.some((e) => e.price === Math.round(Number(item.price)) && day(e.date)! >= from - 14 * DAY && day(e.date)! <= to + 14 * DAY)) { out.same.push(ad.site); continue; }
    const prices = priced.filter((e) => day(e.date)! >= from && day(e.date)! < to && !(e.event === "removed" && day(e.date) === from)).map((e) => e.price!).filter((p, i, all) => all.indexOf(p) === i);
    if (prices.length) out.differ.push({ site: ad.site, prices });
  }
  return out.same.length || out.differ.length ? out : null;
}
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
export const checkText = (check: PriceCheck) => [check.same.length ? `Same on ${check.same.join(" & ")}` : null, ...check.differ.map((d) => `${d.site}: ${d.prices.map(usd).join(", ")}`)].filter(Boolean).join(". ");

/** What the ads for one home say on one topic. The ad's own words win over the site's boxes, which contradicted them in live tests. */
export function said(ads: RentalAd[], topic: Topic): string | null {
  const all = ads.flatMap((ad) => ad.facts.filter((f) => f.topic === topic)), words = all.filter((f) => !f.field), use = words.length ? words : all;
  const quotes = use.map((f) => f.quote).filter((q, i, list) => list.findIndex((x) => x.toLowerCase() === q.toLowerCase()) === i);
  if (quotes.length) return quotes.slice(0, 3).map((q) => q.replace(/\.$/, "")).join("; ");
  return ads.some((ad) => ad.unclear.includes(topic)) ? "Mentioned, so read the ad" : null;
}
const quoted = (ads: RentalAd[], topics: Topic[]) => ads.flatMap((ad) => ad.facts.filter((f) => !f.field && topics.includes(f.topic)).map((f) => ({ topic: f.topic, text: f.quote })))
  .filter((f, i, all) => all.findIndex((x) => x.text === f.text) === i);
const amountsIn = (text: string) => (text.match(/\$\s?\d[\d,]*/g) ?? []).map((a) => Number(a.replace(/\D/g, "")));
const only = (amounts: number[]) => { const kinds = amounts.filter((n, i, all) => all.indexOf(n) === i); return kinds.length === 1 ? kinds[0] : null; };
const rentIn = (ads: RentalAd[]) => ads.find((ad) => ad.rent)?.rent ?? null;
const MONTHLY = /(?:\/|\bper |\ba |\beach )\s?(?:[a-z]+\s?(?:\/|per )\s?)?(?:month|mo)\b|\bmonthly\b/i;
const BILLS = ["heat", "gas", "electric", "water", "sewer", "trash", "garbage", "internet", "cable"];

/** The rent with the monthly charges the ad states beside it. Charges that depend on the renter, such as a pet, are never added in. */
export function monthlyCost(ads: RentalAd[]): string | null {
  const rent = rentIn(ads);
  if (!rent) return null;
  const extra = (["parking", "pets", "utilities", "fees"] as Topic[]).flatMap((topic) => {
    const amount = only(quoted(ads, [topic]).filter((f) => MONTHLY.test(f.text)).flatMap((f) => amountsIn(f.text)));
    const each = topic === "pets" ? " for each pet" : topic === "parking" ? " for parking" : topic === "utilities" ? " for utilities" : " in fees";
    return amount && amount < rent ? [`${usd(amount)} a month${each}`] : [];
  });
  const tenant = quoted(ads, ["utilities", "heatbill"]).filter((f) => !/\bnot\b|n['’]t\b/i.test(f.text)).flatMap((f) => {
    // Only the tenant's half of a sentence that also says what the owner pays.
    const part = f.text.match(/\b(?:tenants?|renters?|residents?)\b[^.;]*?\b(?:pays?|responsible|covers?)\b[^.;]*/i)?.[0].split(/\b(?:landlord|owner|management)\b/i)[0].toLowerCase() ?? "";
    return /\ball utilities\b/.test(part) ? ["all utilities"] : BILLS.filter((bill) => new RegExp(`\\b${bill}`).test(part));
  }).filter((bill, i, all) => all.indexOf(bill) === i);
  const covered = coveredBills(ads).filter((bill) => !tenant.includes(bill) && !tenant.includes("all utilities"));
  if (!extra.length && !tenant.length && !covered.length) return null;
  const bills = tenant.includes("all utilities") ? ["all utilities"] : tenant;
  return [`${usd(rent)} rent${extra.length ? `, plus ${extra.join(" and ")}` : ""}`, covered.length ? `The rent covers ${listed(covered)}` : null, bills.length ? `You also pay for ${listed(bills)}` : null].filter(Boolean).join(". ");
}

/** Bills the ad says the rent covers. A sentence that says "not included" is left alone. */
export function coveredBills(ads: RentalAd[]): string[] {
  return quoted(ads, ["utilities", "heatbill"]).filter((f) => !/\bnot\b|n['’]t\b|\bincluded\s*:?\s*no\b|\bexclud/i.test(f.text)).flatMap((f) => {
    const text = f.text.toLowerCase(), owner = text.match(/\b(?:landlord|owner)\b[^.;]*?\b(?:pays?|responsible|covers?)\b[^.;]*/)?.[0].split(/\b(?:tenants?|renters?|residents?)\b/)[0] ?? "";
    const part = `${owner} ${/\b(?:tenants?|renters?|residents?)\b/.test(text) ? "" : text.match(/[^.;]*\bincluded\b|\b(?:rent )?includes?\b[^.;]*/)?.[0] ?? ""}`;
    return BILLS.filter((bill) => new RegExp(`\\b${bill}`).test(part));
  }).filter((bill, i, all) => all.indexOf(bill) === i);
}
const listed = (words: string[]) => words.join(", ").replace(/, ([^,]*)$/, " and $1");

/** An ad for the same unit that went up after the newest one RentCast has. */
export function newerAd(items: any[], ads: RentalAd[] | null | undefined): RentalAd | null {
  const newest = (ads ?? []).filter((ad) => ad.listed && ad.rent).sort((a, b) => b.listed!.localeCompare(a.listed!))[0];
  if (!newest) return null;
  const known = items.filter((item) => unitKey(item.unit) === unitKey(newest.unit)).map((item) => day(item.listedDate) ?? day(item.removedDate) ?? 0);
  // The sources date the same ad a few days apart.
  return day(newest.listed)! > Math.max(0, ...known) + 14 * DAY ? newest : null;
}

/** What the ad says is due before moving in. Null when it names nothing past the first month. */
export function moveInCost(ads: RentalAd[]): string | null {
  const rent = rentIn(ads), parts: string[] = [], open: string[] = [];
  if (!rent) return null;
  let total = rent;
  if (quoted(ads, ["prepaid"]).some((f) => /\blast\b/i.test(f.text))) { parts.push(`last month ${usd(rent)}`); total += rent; }
  const deposit = quoted(ads, ["deposit"]).filter((f) => !/\bno (?:security )?deposit\b|\bin lieu of\b|\bwaived\b/i.test(f.text));
  const held = only(deposit.flatMap((f) => amountsIn(f.text)));
  if (held) { parts.push(`deposit ${usd(held)}`); total += held; } else if (deposit.length) open.push("a deposit, amount not clear");
  for (const [name, pattern] of [["move-in fee", /\bmove[- ]in fees?\b/i], ["application fee", /\bapplication fees?\b/i]] as const) {
    const said = quoted(ads, ["fees"]).filter((f) => pattern.test(f.text) && !/\bno (?:move|application)/i.test(f.text)), amount = only(said.flatMap((f) => amountsIn(f.text)));
    if (!said.length) continue;
    if (!amount) open.push(`${/^a/.test(name) ? "an" : "a"} ${name}, amount not clear`);
    else if (said.some((f) => /(?:\/|\bper |\beach )\s?(?:person|adult|applicant|occupant|tenant)/i.test(f.text))) open.push(`${usd(amount)} ${name} for each person`);
    else { parts.push(`${name} ${usd(amount)}`); total += amount; }
  }
  if (!parts.length && !open.length) return null;
  return `${parts.length ? `${usd(total)}: first month ${usd(rent)}, ${parts.join(", ")}` : `First month ${usd(rent)}`}${open.length ? `, plus ${open.join(" and ")}` : ""}`;
}

/** A security deposit beside the rent, since it is usually about one month's. Null unless the ad gives one plain amount. */
export function depositInMonths(ads: RentalAd[]): string | null {
  const quotes = ads.flatMap((ad) => ad.facts.filter((f) => f.topic === "deposit").map((f) => f.quote)), rent = ads.find((ad) => ad.rent)?.rent;
  const amounts = quotes.flatMap((q) => (q.match(/\$\s?\d[\d,]*/g) ?? []).map((a) => Number(a.replace(/\D/g, "")))).filter((n, i, all) => all.indexOf(n) === i);
  if (!rent || amounts.length !== 1 || amounts[0] < rent / 4) return null;
  const months = Math.round((amounts[0] / rent) * 10) / 10;
  return `About ${months} month${months === 1 ? "" : "s"} of rent. One month is usual.`;
}
export function byUnit(ads: RentalAd[]): RentalAd[][] {
  const keys = ads.map((ad) => unitKey(ad.unit));
  return keys.filter((k, i) => keys.indexOf(k) === i).map((k) => ads.filter((ad) => unitKey(ad.unit) === k));
}
const told = (ads: RentalAd[]) => ads.filter((ad) => ad.facts.length || ad.unclear.length);

/** What the ads say about parking, for Street & Parking. Null when no ad was read. */
export function adParking(found: RentalAds | null | undefined): { text: string; note: string } | null {
  const read = told(found?.ads ?? []);
  if (!read.length) return null;
  const units = byUnit(read), lines = units.flatMap((ads) => { const text = said(ads, "parking"); return text ? [`${units.length > 1 && ads[0].unit ? `Unit ${ads[0].unit}: ` : ""}${text}`] : []; });
  const sites = read.map((ad) => ad.site as string).filter((s, i, all) => all.indexOf(s) === i).join(" and ");
  const newest = read.map((ad) => ad.listed).filter(Boolean).sort().pop(), when = newest ? `, listed ${new Date(`${newest}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : "";
  return lines.length ? { text: lines.join(". "), note: `From the rental ad on ${sites}${when}. It's the landlord's claim, so get any parking in the lease.` }
    : { text: "Not mentioned", note: `From the rental ad on ${sites}${when}. That doesn't mean there is none, so ask.` };
}
