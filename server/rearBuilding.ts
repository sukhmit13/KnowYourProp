import { askCounty } from "./askCounty";
import { countyStreet, countyStreetNames } from "./countyStreet";
import { MONTHLY_DAYS, remember } from "./sharedCache";

const CITY_BUILDINGS = "https://data.cityofchicago.org/resource/syp8-uezg.json";
type Ask = (url: string) => Promise<{ ok: boolean; json: () => Promise<any> }>;

/**
 * Whether the City's building map has a standing building it marks "REAR" at exactly this address.
 * Null means the City did not answer, which is not a "no".
 */
export async function lookupRearBuilding(address: string, ask: Ask = askCounty): Promise<boolean | null> {
  const street = countyStreet(address);
  if (!street?.direction) return null;
  const names = countyStreetNames(street.name).map(name => `'${name.replace(/'/g, "''")}'`).join(",");
  try {
    const response = await ask(`${CITY_BUILDINGS}?${new URLSearchParams({
      $select: "unit_name,st_type1,non_standa", $limit: "50",
      $where: `f_add1='${street.houseNumber}' AND pre_dir1='${street.direction}' AND st_name1 in(${names}) AND bldg_statu='ACTIVE'`,
    })}`);
    const rows = response.ok ? await response.json() : null;
    if (!Array.isArray(rows)) return null;
    return rows.some(row => /^REAR$/i.test(String(row.unit_name ?? "").trim()) && !/GARAGE/i.test(row.non_standa ?? "")
      && (!row.st_type1 || !street.suffix || countyStreet(`1 N X ${row.st_type1}`)?.suffix === street.suffix));
  } catch { return null; }
}

/** One answer per address, shared by every report. A failed look is not kept. */
export const rearBuilding = (address: string) => {
  const street = countyStreet(address);
  return remember("rear-building", street, MONTHLY_DAYS, async () => ({ rear: await lookupRearBuilding(address) }), value => value.rear !== null);
};
