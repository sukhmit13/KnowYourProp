/** What people near an address reported to the City through 311. server/serviceRequests.ts reads it. */
export type RequestTopic = "basement" | "street" | "sewer" | "rats" | "dumping";
/** The City's own request types, in the order the report shows them. */
export const REQUEST_TOPICS: { id: RequestTopic; label: string; types: string[] }[] = [
  { id: "basement", label: "Water in the basement", types: ["Water in Basement Complaint"] },
  { id: "street", label: "Water on the street", types: ["Water On Street Complaint"] },
  { id: "sewer", label: "Sewer cleaning or cave-in", types: ["Sewer Cleaning Inspection Request", "Sewer Cave-In Inspection Request"] },
  { id: "rats", label: "Rats", types: ["Rodent Baiting/Rat Complaint"] },
  { id: "dumping", label: "Illegal dumping", types: ["Fly Dumping Complaint"] },
];
/** How a count compares with the same count around a sample of Chicago homes. Shares are whole percents, rounded down. */
export interface AgainstHomes { fewerAt: number; moreAt: number }
export interface RequestCounts {
  id: RequestTopic;
  /** Different addresses, past 12 months. Null when the address could not be placed on a block. */
  block: number | null; near: number; compared: AgainstHomes | null;
  /** Different addresses in each year since 2019, in the order of `years`. */
  byYear: number[];
}
export interface NearbyRequests {
  checkedAt: string; from: string; to: string; blockName: string | null; years: number[]; topics: RequestCounts[];
  /** Requests under the property's own address since 2019, newest first. */
  here: { id: RequestTopic; date: string }[];
  /** Water in the basement since 2019. `surge`: addresses reported on days when these reports jumped citywide; null when that list could not be read. `peak`: the month most of them reported in, as 2022-09. */
  basement: { near: number; compared: AgainstHomes | null; surge: number | null; peak: string | null };
  /** Homes in the comparison. Null when the list could not be read. */
  sample: number | null;
}

const n = (value: number) => value.toLocaleString("en-US");
const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const list = (items: string[]) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
export const topicLabel = (id: RequestTopic) => REQUEST_TOPICS.find((t) => t.id === id)!.label;

/** "more than 82%", "fewer than 64%", or "about typical". */
export function comparedWithHomes(c: AgainstHomes | null): string | null {
  if (!c) return null;
  if (c.fewerAt >= 55) return `more than ${c.fewerAt}%`;
  if (c.moreAt >= 55) return `fewer than ${c.moreAt}%`;
  return "about typical";
}

/** What was reported at the property itself, one line per topic: how many days, and the latest. */
export function reportedHere(d: NearbyRequests): { id: RequestTopic; label: string; text: string }[] {
  return REQUEST_TOPICS.flatMap(({ id, label }) => {
    const dates = d.here.filter((r) => r.id === id).map((r) => r.date);
    return dates.length ? [{ id, label, text: dates.length <= 3 ? list(dates.map(day)) : `${dates.length} times, latest ${day(dates[0])}` }] : [];
  });
}

/** One line on how basement reports bunch up on a few days. Null when there is too little to say it. */
export function surgeLine(d: NearbyRequests): string | null {
  const { near, surge, peak } = d.basement;
  return near >= 5 && surge != null && surge > 0 ? `${n(surge)} of the ${n(near)} addresses reported it on days when these reports jumped citywide.${peak ? ` The most came in ${new Date(`${peak}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}.` : ""}` : null;
}

const ASK = "Buying or renting, ask whether the basement here has taken in water, and look for a sump pump and a backflow valve, which stops the City sewer from backing up into the building. Sellers of one- to four-unit homes answer a flooding question on the State's disclosure form. Landlords have to tell you in writing, before you sign, about flooding in the past 10 years when the unit is on the garden, basement or first floor.";
export interface RequestFinding { status: "yellow"; title: string; body: string; sources: string[] }
/**
 * A nudge to double-check, never a warning. Written only for a report at the property itself, or when more
 * neighbors reported water than around three in four Chicago homes. A home on a slab has no basement to ask about.
 */
export function basementWaterFinding(d: NearbyRequests, { basement, source }: { basement?: string | null; source: string }): RequestFinding | null {
  const own = d.here.filter((r) => r.id === "basement").map((r) => r.date);
  if (own.length) return {
    status: "yellow", title: "Ask About Past Water in the Basement",
    body: `Someone reported water in the basement at this address to the City on ${list(own.slice(0, 3).map(day))}${own.length > 3 ? `, and ${own.length - 3} earlier time${own.length === 4 ? "" : "s"} since 2019` : ""}. Ask what caused it and what was fixed. ${ASK}`, sources: [source],
  };
  const { near, compared } = d.basement;
  if (/slab/i.test(basement ?? "") || !compared || compared.fewerAt < 75 || near < 5) return null;
  return {
    status: "yellow", title: "Double-Check for Water in the Basement",
    body: `Since 2019, ${n(near)} different addresses within a quarter mile reported water in the basement to the City. That's more than around ${compared.fewerAt}% of Chicago homes. ${ASK}`, sources: [source],
  };
}

/** The same facts for the Insight Report's evidence. */
export function requestLines(d: NearbyRequests): string[] {
  const own = reportedHere(d).map((r) => `${r.label.toLowerCase()}: ${r.text}`);
  const surge = surgeLine(d);
  return [
    `\nCITY 311 REPORTS (different addresses with a report, ${day(d.from)} to ${day(d.to)}, within a quarter mile):`,
    ...d.topics.map((t) => `- ${topicLabel(t.id)}: ${n(t.near)}${t.compared ? ` (${comparedWithHomes(t.compared)}${t.compared.fewerAt >= 55 || t.compared.moreAt >= 55 ? " of Chicago homes have around them" : " for a Chicago home"})` : ""}${t.block != null ? `; on this block: ${n(t.block)}` : ""}`),
    `- Water in the basement since 2019: ${n(d.basement.near)} addresses${d.basement.compared ? `, more than around ${d.basement.compared.fewerAt}% of Chicago homes` : ""}.${surge ? ` ${surge}` : ""}`,
    `- At this address since 2019: ${own.length ? own.join("; ") : "none on file"}.`,
    "These are only what people reported. Few or no reports never means an area does not flood or has no rats, and a report is not a City finding. Never call the area clean, dirty, safe or unsafe from these counts.",
  ];
}
