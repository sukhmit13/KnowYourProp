import { classifyChildcare, type ChildcareStatus } from "../shared/childcareDesert";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { childcareSupply, type SupplyRow } from "./childcareSupply";
import { normalizeCommunity } from "./iecamRefresh";

interface ChildcareRecord {
  childrenUnder5: number;
  /** Center and family-home slots, less the before- and after-school ones. */
  licensedSlots: number;
  centerSlots: number;
  familyHomeSlots: number;
  schoolAgeSlots: number;
  centers: number;
  centersReportingAges: number;
  /** Citywide average slots in one center, for the "centers needed" estimates. */
  averageCenterSlots: number;
  childrenPerSlot: number | null;
  status: ChildcareStatus;
  statusLabel: string;
  sources: { childrenSource: string; childrenYear: string; childcareSource: string; childcareYear: string };
}
export type ZipChildcare = ChildcareRecord & { zipCode: string };
export type CommunityChildcare = ChildcareRecord & { communityArea: string };

function record(row: SupplyRow): ChildcareRecord {
  const { slotsDate, childrenYear, averageCenterSlots } = childcareSupply();
  const licensedSlots = row.centerSlots + row.homeSlots;
  return {
    childrenUnder5: row.childrenUnder5, licensedSlots, centerSlots: row.centerSlots, familyHomeSlots: row.homeSlots,
    schoolAgeSlots: row.schoolAgeSlots, centers: row.centers, centersReportingAges: row.centersReportingAges, averageCenterSlots,
    ...classifyChildcare(row.childrenUnder5, licensedSlots),
    sources: {
      childrenSource: "U.S. Census Bureau, American Community Survey", childrenYear: `${childrenYear - 4}–${childrenYear}`,
      childcareSource: "Illinois Action for Children (centers) and Illinois DCFS (family homes)", childcareYear: slotsDate,
    },
  };
}

export async function getChildcareAccess(zipCode: string): Promise<ZipChildcare | null> {
  const row = childcareSupply().byZip[zipCode];
  return row ? { zipCode, ...record(row) } : null;
}
export async function getCommunityAreaChildcareAccess(communityArea: string): Promise<CommunityChildcare | null> {
  const name = normalizeCommunity(communityArea), row = childcareSupply().byCommunity[name];
  return row ? { communityArea: name, ...record(row) } : null;
}

/** Places with more children under 5 than licensed slots, fewest slots per child first. */
export function rankChildcareShortages<T extends ChildcareRecord>(records: Array<T | null>): T[] {
  const ratio = (r: T) => (r.licensedSlots > 0 ? r.childrenUnder5 / r.licensedSlots : Infinity);
  const name = (r: T) => String((r as any).communityArea ?? (r as any).zipCode);
  return records.filter((r): r is T => r !== null && r.status !== "unknown" && ratio(r) > 1)
    .sort((a, b) => (ratio(a) === ratio(b) ? name(a).localeCompare(name(b)) : ratio(b) - ratio(a)));
}
export async function getCommunityChildcareShortages() {
  const records = await Promise.all(Object.keys(childcareSupply().byCommunity).map(getCommunityAreaChildcareAccess));
  return rankChildcareShortages(records).map((r) => ({ ...r, name: r.communityArea, id: r.communityArea, status: r.statusLabel }));
}
export async function getZipChildcareShortages() {
  return rankChildcareShortages(await Promise.all(CHICAGO_ZIPS.map((zip) => getChildcareAccess(zip)))).map((r) => ({ ...r, status: r.statusLabel }));
}
