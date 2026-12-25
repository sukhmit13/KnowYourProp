import { propertyStreetAddress, STREET_SUFFIXES } from "../shared/addressUnit";

/** A typed address, split the way the county spells its own. */
export interface CountyStreet { houseNumber: string; direction: string; name: string; suffix: string }

const DIRECTION = "(N|S|E|W|NORTH|SOUTH|EAST|WEST)";
// The county also abbreviates these.
const suffixOf = (word: string | undefined) => word ? STREET_SUFFIXES[word] ?? ({ PKY: "PKWY", TERR: "TER", BL: "BLVD", AV: "AVE" } as Record<string, string>)[word] ?? "" : "";
const words = (text: string) => text.toUpperCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();

export function countyStreet(address: string): CountyStreet | null {
  const street = words(propertyStreetAddress(address)).replace(/ CHICAGO(?= (?:IL|ILLINOIS|\d{5})\b).*$/, "");
  const start = street.match(/^(\d+)(?:-\d+)? (.+)$/);
  if (!start) return null;
  const parts = start[2].split(" ");
  // "100 North Ave" is North Avenue, not a street with only a direction.
  const direction = parts.length > 1 && new RegExp(`^${DIRECTION}$`).test(parts[0]) && !(parts.length === 2 && suffixOf(parts[1])) ? parts.shift()![0] : "";
  const suffix = parts.length > 1 ? suffixOf(parts[parts.length - 1]) : "";
  if (suffix) parts.pop();
  return { houseNumber: start[1], direction, name: parts.join(" "), suffix };
}

/** Every way the county writes one street: "St" or "Saint" Lawrence, "La Salle" or "LaSalle", King Drive. */
export function countyStreetNames(name: string): string[] {
  if (/^(?:(?:DR|DOCTOR) )?(?:MARTIN LUTHER )?KING(?: JR)?$|^MLK$/.test(name)) return ["KING", "MARTIN LUTHER KING", "MARTIN LUTHER KING JR", "DR MARTIN LUTHER KING", "DR MARTIN LUTHER KING JR"];
  if (/DUSABLE LAKE SHORE$/.test(name)) return ["LAKE SHORE", name];
  const names = [name];
  const saint = name.match(/^(?:ST|SAINT) (.+)$/);
  if (saint) names.push(`ST ${saint[1]}`, `SAINT ${saint[1]}`);
  const joined = name.match(/^(LA|LE|DE|MC|O) ?([A-Z]{3,}.*)$/);
  if (joined) names.push(`${joined[1]} ${joined[2]}`, `${joined[1]}${joined[2]}`);
  return Array.from(new Set(names));
}

/**
 * Whether a county address is this house on this street. "suffix" means only the ending differs,
 * such as 63rd Place for 63rd Street, which are two different streets.
 */
export function sameCountyStreet(recorded: string, wanted: CountyStreet): "same" | "suffix" | null {
  const text = words(recorded).replace(/ CHICAGO(?: IL.*)?$/, "");
  for (const name of countyStreetNames(wanted.name)) {
    const match = text.match(new RegExp(`^${wanted.houseNumber} ${wanted.direction ? `${wanted.direction} ` : `(?:${DIRECTION} )?`}${name.replace(/[^A-Z0-9 ]/g, ".")}(?: ([A-Z]+))?$`));
    if (!match) continue;
    const ending = match[match.length - 1];
    if (!ending) return "same";
    const suffix = suffixOf(ending);
    if (suffix) return !wanted.suffix || suffix === wanted.suffix ? "same" : "suffix";
  }
  return null;
}

/** The county filter that finds every spelling in one request; check each row with sameCountyStreet. */
export function countyStreetFilter(column: string, wanted: CountyStreet): string {
  const start = `${wanted.houseNumber} ${wanted.direction ? `${wanted.direction} ` : "%"}`;
  return `(${countyStreetNames(wanted.name).map(name => `${column} like '${start}${name.replace(/'/g, "''")}%'`).join(" OR ")})`;
}
