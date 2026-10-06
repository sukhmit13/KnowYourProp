export interface VerifiedSeniorData {
  communityArea?: string;
  communityNumber?: number;
  zipCode?: string;
  totalPopulation: number | null;
  population65Plus: number | null;
  pct65Plus: number | null;
  age65to74: number | null;
  age75to84: number | null;
  age85Plus: number | null;
  seniorsLivingAlone: number | null;
  pctSeniorsLivingAlone: number | null;
  livingAloneDenominator?: number | null;
  seniorDemandLevel: "high" | "moderate" | "low" | null;
  comparedToCityAvg: string | null;
  citywideRank: number | null;
  rankDescription: string | null;
  dataYear?: number;
  source?: string;
  sourceUrl?: string;
  retrievedAt?: string;
  verified?: boolean;
  refreshWarning?: string;
  unavailableReason?: string;
}
