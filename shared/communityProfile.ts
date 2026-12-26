/** Languages spoken at home by people aged 5 and over. Census five-year figures ending in `dataYear`. */
export interface AreaLanguages {
  dataYear: number;
  population5Plus: number;
  nonEnglishPct: number;
  /** Largest first, "English only" included. */
  topLanguages: { language: string; count: number; pct: number }[];
  /** Speak English less than "very well". */
  limitedEnglish: { count: number; pct: number };
  /** 1 is the highest share speaking a language other than English. */
  rank: number;
  outOf: number;
}
export interface CommunityLanguages extends AreaLanguages { cityNonEnglishPct: number }

/** Vehicles available to each household. Census five-year figures ending in `dataYear`. */
export interface CommunityVehicles {
  dataYear: number;
  totalHouseholds: number;
  noVehicle: number; oneVehicle: number; twoVehicles: number; threePlusVehicles: number;
  pctNoVehicle: number; pctOneVehicle: number; pctTwoPlus: number;
  cityPctNoVehicle: number;
  /** 1 is the highest share with no vehicle. */
  rank: number;
  outOf: number;
}
