/** What a rental ad for this address says, in the ad's own words. The landlord's side, never checked against the home. */
export const TOPICS = { parking: "Parking", laundry: "Laundry", pets: "Pets", utilities: "Utilities", heat: "Heat & Air", lease: "Lease", available: "Move-In", deposit: "Deposit", fees: "Fees" } as const;
export type Topic = keyof typeof TOPICS;

export interface RentalAd {
  url: string;
  /** "2F", or null when the ad does not give one. */
  unit: string | null;
  rent: number | null;
  /** The ad's own words that it is no longer available. */
  gone: string | null;
  /** The ad's own words for when it was posted or updated. */
  dated: string | null;
  facts: { topic: Topic; quote: string }[];
}
/** A page about this address that came up in the search and is linked, not read. */
export interface RentalLink { site: string; url: string; unit: string | null }
export interface RentalAds {
  status: "off" | "working" | "failed" | "ready";
  ads: RentalAd[];
  links: RentalLink[];
  checkedAt: string | null;
}

export const siteOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const unitKey = (unit: unknown) => String(unit ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const RECENT_DAYS = 120;

/** Whether the home still looks for rent. RentCast can keep an ad "Active" for years, so an old one does not count. */
export function adState(ad: RentalAd, items: any[] | null | undefined, now = Date.now()): string {
  if (ad.gone) return "The ad says it's no longer available.";
  // An ad with no unit number cannot be tied to a unit's record in a building with several.
  const units = new Set((items ?? []).map((item) => unitKey(item.unit)));
  const record = (items ?? []).find((item) => (unitKey(item.unit) === unitKey(ad.unit) || (!ad.unit && units.size === 1))
    && String(item.status).toLowerCase() === "active" && now - Date.parse(item.listedDate ?? "") <= RECENT_DAYS * 86_400_000);
  if (!record) return "Ask if it's still available.";
  const same = ad.rent == null || Number(record.price) === ad.rent;
  return `RentCast also shows it for rent${same ? "" : `, at $${Number(record.price).toLocaleString("en-US")}`}.`;
}

/** What the ads say about parking, for Street & Parking. Null when no ad was read. */
export function adParking(found: RentalAds | null | undefined): { text: string; note: string } | null {
  const ads = found?.ads ?? [];
  if (!ads.length) return null;
  const lines = ads.flatMap((ad) => {
    const said = ad.facts.filter((fact) => fact.topic === "parking").map((fact) => fact.quote);
    return said.length ? [`${ads.length > 1 && ad.unit ? `Unit ${ad.unit}: ` : ""}${said.join("; ")}`] : [];
  });
  const text = lines.filter((line, i) => lines.indexOf(line) === i).join(". ");
  const sites = ads.map((ad) => siteOf(ad.url)).filter((site, i, all) => all.indexOf(site) === i).join(" and ");
  return text ? { text, note: `From the rental ad on ${sites}. It's the landlord's claim, so get any parking in the lease.` }
    : { text: "Not mentioned", note: `From the rental ad on ${sites}. That doesn't mean there is none, so ask.` };
}
