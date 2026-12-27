/** Prices a daycare center posts on its own website. */
export const PER = ["month", "week", "day", "hour", "year"] as const;
export interface PostedPrice { group: string; amount: number; per: typeof PER[number]; /** As the page puts it, such as "5 days a week". */ schedule: string | null }
export interface CenterPrices {
  name: string; address: string;
  /** "none" is a finished search that found no price it could confirm. "failed" is a search that did not finish. */
  status: "posted" | "none" | "checking" | "failed" | "unchecked";
  prices: PostedPrice[]; url: string | null; /** The year or date the page gives for its prices. */ asOf: string | null; checkedAt: string | null;
}
export interface DaycarePosted { status: "off" | "working" | "ready"; centers: CenterPrices[]; /** How far the lookup goes. */ miles: number; most: number }
export const centerKey = (c: { name: string; address: string }) => `${c.name}|${c.address}`.toLowerCase();

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
/** One line for each age group, by the month where the page gives that, else the next longest period it gives. */
export function pricesByGroup(prices: PostedPrice[]): { group: string; text: string }[] {
  const order = ["month", "week", "year", "day", "hour"];
  return Array.from(new Set(prices.map((p) => p.group))).map((group) => {
    const all = prices.filter((p) => p.group === group), per = order.find((o) => all.some((p) => p.per === o));
    return { group, text: all.filter((p) => p.per === per).sort((a, b) => b.amount - a.amount).map((p) => `${money(p.amount)}/${p.per}${p.schedule ? ` (${p.schedule})` : ""}`).join(" or ") };
  });
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** True when the first date a page gives for its prices is still ahead, such as "March 2027 - February 2028" in December 2026. */
export function notStarted(asOf: string | null, now = new Date()): boolean {
  const said = asOf?.toLowerCase() ?? "", first = said.match(/20\d\d/);
  if (!first || /\b(until|through|thru|ends?|ending|expires?)\b/.test(said.slice(0, first.index))) return false;
  const year = +first[0], before = said.slice(0, first.index), named = before.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/), number = before.match(/(\d{1,2})\/(?:\d{1,2}\/)?$/);
  const month = named ? MONTHS.indexOf(named[1]) : number ? +number[1] - 1 : 0;
  return year * 12 + month > now.getFullYear() * 12 + now.getMonth();
}
