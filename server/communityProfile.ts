import fs from "fs";
import path from "path";
import { readCmapCommunities, type CmapCommunities } from "./cmapCommunities";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { sourceNumber } from "./officialDemographics";
import type { CommunityLanguages, CommunityVehicles } from "../shared/communityProfile";

/** People, languages and vehicles for the 77 community areas: Census five-year figures, added up by CMAP. */
const FILE = "community_profile.json";
export const LANGUAGES: Record<string, string> = {
  ENGLISH: "English only", SPANISH: "Spanish", SLAVIC: "Slavic languages", CHINESE: "Chinese", TAGALOG: "Tagalog", ARABIC: "Arabic",
  KOREAN: "Korean", OTHER_ASIAN: "Other Asian languages", OTHER_EURO: "Other Indo-European languages", OTHER_UNSPEC: "Other languages",
};
const COUNTS = ["TOT_POP", "POP_OV5", "NOT_ENGLISH", "LING_ISO", ...Object.keys(LANGUAGES), "TOT_HH", "NO_VEH", "ONE_VEH", "TWO_VEH", "THREEOM_VEH"];

export interface CommunityProfile { communityArea: string; communityNumber: number; population: number; languages: CommunityLanguages; vehicles: CommunityVehicles }
export interface CommunityProfiles extends ListFile { dataYear: number; sourceUrl: string; areas: CommunityProfile[] }

export const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
/** 1 for the highest share. Areas with the same share get the same place. */
export const place = (value: number, all: number[]) => all.filter((v) => v > value).length + 1;

export function sortProfiles({ rows, dataYear, sourceUrl }: CmapCommunities, generatedAt: string): CommunityProfiles {
  const areas = rows.map((row) => {
    const n = Object.fromEntries(COUNTS.map((field) => {
      const value = sourceNumber(row[field]);
      if (value == null) throw new Error(`CMAP has no ${field} for ${row.GEOG}`);
      return [field, value];
    }));
    const spoken = Object.keys(LANGUAGES).reduce((sum, key) => sum + n[key], 0);
    const homes = n.NO_VEH + n.ONE_VEH + n.TWO_VEH + n.THREEOM_VEH;
    if (Math.abs(spoken - n.POP_OV5) > n.POP_OV5 * 0.01 || Math.abs(homes - n.TOT_HH) > n.TOT_HH * 0.01) throw new Error(`CMAP parts do not add up for ${row.GEOG}`);
    return { row, n };
  });
  if (areas.length !== 77 || new Set(areas.map(({ row }) => Number(row.GEOID))).size !== 77) throw new Error(`Only ${areas.length} community areas returned`);
  const total = (field: string) => areas.reduce((sum, { n }) => sum + n[field], 0);
  const otherThanEnglish = areas.map(({ n }) => share(n.NOT_ENGLISH, n.POP_OV5));
  const noVehicle = areas.map(({ n }) => share(n.NO_VEH, n.TOT_HH));
  return {
    generatedAt, dataYear, sourceUrl,
    areas: areas.map(({ row, n }, i) => ({
      communityArea: String(row.GEOG), communityNumber: Number(row.GEOID), population: Math.round(n.TOT_POP),
      languages: {
        dataYear, population5Plus: Math.round(n.POP_OV5), nonEnglishPct: otherThanEnglish[i],
        cityNonEnglishPct: share(total("NOT_ENGLISH"), total("POP_OV5")), rank: place(otherThanEnglish[i], otherThanEnglish), outOf: areas.length,
        topLanguages: Object.entries(LANGUAGES).map(([field, language]) => ({ language, count: Math.round(n[field]), pct: share(n[field], n.POP_OV5) }))
          .filter((l) => l.count > 0).sort((a, b) => b.count - a.count),
        limitedEnglish: { count: Math.round(n.LING_ISO), pct: share(n.LING_ISO, n.POP_OV5) },
      },
      vehicles: {
        dataYear, totalHouseholds: Math.round(n.TOT_HH), noVehicle: Math.round(n.NO_VEH), oneVehicle: Math.round(n.ONE_VEH),
        twoVehicles: Math.round(n.TWO_VEH), threePlusVehicles: Math.round(n.THREEOM_VEH),
        pctNoVehicle: noVehicle[i], pctOneVehicle: share(n.ONE_VEH, n.TOT_HH), pctTwoPlus: share(n.TWO_VEH + n.THREEOM_VEH, n.TOT_HH),
        cityPctNoVehicle: share(total("NO_VEH"), total("TOT_HH")), rank: place(noVehicle[i], noVehicle), outOf: areas.length,
      },
    })),
  };
}

export const COMMUNITY_PROFILE: KeptList = {
  key: "community-profile-v1", files: [FILE], days: 30,
  build: async () => ({ [FILE]: sortProfiles(await readCmapCommunities(["GEOG", "GEOID", ...COUNTS], COUNTS, "B01001|C16001|B25002|B25044"), new Date().toISOString()) }),
};

let kept: CommunityProfiles | null = null;
onListChange(FILE, () => { kept = null; });
export function communityProfiles(): CommunityProfiles | null {
  try { return kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); }
  catch (err: any) { console.error("[community profile]", err?.message); return null; }
}
const plain = (name: string) => name.toUpperCase().replace(/[^A-Z]/g, "");
export function communityProfile(name: string | null | undefined): CommunityProfile | null {
  return name ? communityProfiles()?.areas.find((a) => plain(a.communityArea) === plain(name)) ?? null : null;
}
