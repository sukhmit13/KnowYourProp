import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames } from "./countyStreet";
import { remember } from "./sharedCache";

export interface LocatedAddress {
  /** The community area the point stands in, "Unknown Community Area" for a point outside all 77. */
  communityArea: string | null | undefined;
  address: string | null | undefined;
  lat: number;
  lon: number;
}

export class TownCheckError extends Error {
  constructor() { super("We couldn't confirm this address is in Chicago because the county didn't answer. Please try again."); }
}

/** The city an address names, or null when it names none. */
function cityNamed(address: string): string | null {
  const parts = address.toUpperCase().split(",").slice(1).map(part => part.replace(/\b(IL|ILLINOIS|USA|UNITED STATES)\b|\d{5}(-\d{4})?/g, "").trim());
  return parts.find(part => /[A-Z]{3}/.test(part) && !/^(APT|UNIT|STE|SUITE|FL|FLOOR)\b/.test(part)) ?? null;
}

const FEET_PER_DEGREE = 364_000;

/**
 * The town the County's address file puts an address in: its own row, otherwise the nearest address on
 * the same side of the same street. Null when neither is on file: the city limits often run down the
 * middle of a street, so a neighbor across it proves nothing.
 */
export function townOf(rows: any[], at: LocatedAddress): string | null {
  const street = countyStreet(at.address ?? "");
  const names = street ? countyStreetNames(street.name) : [];
  const house = Number(street?.houseNumber);
  const across = Math.cos(at.lat * Math.PI / 180);
  const near = rows.filter(row => row.inc_muni).flatMap(row => {
    const sameStreet = names.includes(String(row.st_name ?? "").toUpperCase()) && (!street!.direction || !row.lst_predir || row.lst_predir === street!.direction);
    const number = Number(row.add_number);
    if (!sameStreet || number % 2 !== house % 2) return [];
    return [{
      town: String(row.inc_muni),
      rank: number === house ? 0 : 1,
      feet: FEET_PER_DEGREE * Math.hypot(Number(row.lat) - at.lat, (Number(row.long) - at.lon) * across),
    }];
  });
  near.sort((a, b) => a.rank - b.rank || a.feet - b.feet);
  return near[0]?.town ?? null;
}

async function countyTown(at: LocatedAddress): Promise<string | null> {
  const response = await askCounty(`https://datacatalog.cookcountyil.gov/resource/78yw-iddh.json?${new URLSearchParams({
    $select: "add_number,lst_predir,st_name,inc_muni,lat,long", $where: `within_circle(the_geom,${at.lat},${at.lon},200)`, $limit: "5000",
  })}`);
  if (!response.ok) throw new TownCheckError();
  return townOf(await response.json(), at);
}

/**
 * True when an address is not in the City of Chicago. The city in an address is only the post office's
 * name: parts of Burnham, Norridge and Harwood Heights are mailed as "Chicago". So the City's map of
 * community areas decides, and where the map and the name disagree, as on a street along the city
 * limits, the County's record of each address's town does. Throws when the county does not answer.
 */
export async function isOutsideChicago(at: LocatedAddress, town: (at: LocatedAddress) => Promise<string | null> = countyTown): Promise<boolean> {
  const onMap = !!at.communityArea && at.communityArea !== "Unknown Community Area" && at.communityArea !== "Data not configured";
  const city = cityNamed(at.address ?? "");
  if (onMap && (!city || city === "CHICAGO")) return false;
  if (!onMap && city && city !== "CHICAGO") return true;
  const found = await remember("address-town-v2", [at.address, at.lat, at.lon], 30, () => town(at));
  // Nothing on file nearby: the map has the last word.
  return found ? found.toUpperCase() !== "CHICAGO" : !onMap;
}
