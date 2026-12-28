// Whether a page found in a listing search is about the property that was asked for.
import { addressUnit, STREET_SUFFIXES } from "../shared/addressUnit";
import { countyStreet, countyStreetNames } from "./countyStreet";
import type { SecondSource } from "../shared/marketStatus";

const plain = (text: string) => text.toUpperCase().replace(/%20/g, " ").replace(/#/g, " UNIT ").replace(/[^A-Z0-9]+/g, " ").trim();
const DIRECTION = "N|S|E|W|NORTH|SOUTH|EAST|WEST";

/**
 * "same" when the link or title names this house (or a range that holds it), "other" when it
 * names a different one, null when it names no address at all.
 */
export function pageAddress(text: string, address: string): "same" | "other" | null {
  const wanted = countyStreet(address);
  if (!wanted) return null;
  const page = plain(text), house = Number(wanted.houseNumber), unit = plain(addressUnit(address) ?? "").replace(/ /g, "");
  let other = new RegExp(`\\b\\d+ (?:${DIRECTION}) [A-Z0-9]{2,}`).test(page);
  for (const name of countyStreetNames(wanted.name)) {
    const street = new RegExp(`\\b(\\d+)(?: (\\d+))? (?:(${DIRECTION}) )?${plain(name)}\\b(?: ([A-Z]+)\\b)?(.*)`, "g");
    // Each match keeps the rest of the text, so step forward one address at a time.
    for (let match = street.exec(page); match; match = street.exec(page)) {
      street.lastIndex = match.index + match[1].length;
      const [, first, second, direction, suffix, rest] = match;
      const from = Number(first);
      // "2821 2823" is a range, and so is "2821 23". "60612 522" is a ZIP code and then the house.
      const to = second ? Number(second.length < first.length && first.length < 5 ? first.slice(0, first.length - second.length) + second : second) : from;
      const inRange = to > from && to - from <= 100 && house > from && house < to && (house - from) % 2 === 0;
      const ending = STREET_SUFFIXES[suffix];
      const pageUnit = `${suffix ?? ""} ${rest}`.slice(0, 40).match(/\b(?:UNIT|APT|APARTMENT|STE|SUITE) ([A-Z0-9]+)(?: ([A-Z0-9]+))?/);
      if ((house === from || house === to || inRange)
        && (!direction || !wanted.direction || direction[0] === wanted.direction)
        && (!ending || !wanted.suffix || ending === wanted.suffix)
        && (!unit || !pageUnit || pageUnit[1] === unit || `${pageUnit[1]}${pageUnit[2] ?? ""}` === unit)) return "same";
      other = true;
    }
  }
  return other ? "other" : null;
}

const pageKey = (url: unknown) => {
  try { const u = new URL(String(url)); return (u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/$/, "")).toLowerCase(); } catch { return null; }
};

export interface KnownListing { sourceUrl?: string | null; keyFacts?: string[]; remarksSummary?: string | null; listedDate?: string | null; onlySecondSource?: boolean; secondSource?: SecondSource }
const PAGE_ID = /redfin\.com\/.*\/home\/(\d+)|zillow\.com\/.*?(\d+)_zpid|(?:loopnet)\.com\/listing\/.*?(\d{5,})/i;
const homeId = (url: unknown) => { const m = String(url ?? "").match(PAGE_ID); return m ? `${String(url).match(/redfin|zillow|loopnet/i)![0].toLowerCase()} ${m[1] ?? m[2] ?? m[3]}` : null; };

/** The numbers a listing keeps when its agent hides the street address: the site's own number for the home, and the MLS number. */
export function listingNumbers(known: KnownListing | null | undefined, address: string): { home: string | null; mls: string | null } {
  const mls = [...(known?.keyFacts ?? []), known?.remarksSummary ?? ""].join(" ").match(/\bMLS\s*(?:#|no\.?|number|id)?\s*:?\s*#?\s*(\d{7,9})\b/i);
  // Only a link that named this address when it was read vouches for its number.
  return { home: pageAddress(known?.sourceUrl ?? "", address) === "same" ? homeId(known!.sourceUrl) : null, mls: mls?.[1] ?? null };
}

/** What stands behind an AI answer: "same" only when its page came from the actual search and names this property. */
export function citedPage(response: { content?: any[] }, sourceUrl: unknown, address: string, known?: KnownListing | null): "same" | "other" | null {
  const cited = pageKey(sourceUrl);
  if (!cited) return null;
  const titles = (response.content ?? []).filter((block) => block.type === "web_search_tool_result" && Array.isArray(block.content))
    .flatMap((block) => block.content).filter((result: any) => pageKey(result.url) === cited).map((result: any) => String(result.title ?? ""));
  // A page that was opened also says what it is about in its own title.
  for (const block of response.content ?? []) {
    const page = block.type === "web_fetch_tool_result" && block.content?.type === "web_fetch_result" ? block.content : null;
    if (page && pageKey(page.url) === cited) titles.push(String(page.content?.title ?? ""));
  }
  if (!titles.length) return null;
  const seen = [cited, ...titles].map((text) => pageAddress(text, address));
  if (seen.includes("same")) return "same";
  if (seen.includes("other")) return "other";
  // "Undisclosed address": the page names no house, but carries the number of the listing already read for this one.
  const { home, mls } = listingNumbers(known, address);
  return home && homeId(sourceUrl) === home || mls && titles.some((title) => new RegExp(`\\b${mls}\\b`).test(title)) ? "same" : null;
}
