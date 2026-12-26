// Whether a page found in a listing search is about the property that was asked for.
import { addressUnit, STREET_SUFFIXES } from "../shared/addressUnit";
import { countyStreet, countyStreetNames } from "./countyStreet";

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

/** What stands behind an AI answer: "same" only when its page came from the actual search and names this property. */
export function citedPage(response: { content?: any[] }, sourceUrl: unknown, address: string): "same" | "other" | null {
  const cited = pageKey(sourceUrl);
  if (!cited) return null;
  const titles = (response.content ?? []).filter((block) => block.type === "web_search_tool_result" && Array.isArray(block.content))
    .flatMap((block) => block.content).filter((result: any) => pageKey(result.url) === cited).map((result: any) => String(result.title ?? ""));
  if (!titles.length) return null;
  const seen = [cited, ...titles].map((text) => pageAddress(text, address));
  return seen.includes("same") ? "same" : seen.includes("other") ? "other" : null;
}
