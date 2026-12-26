/** Seniors by community area, for the evidence used outside the report page. */
import { cachedSeniorCommunity } from './seniorCommunityRefresh';
import type { VerifiedSeniorData } from '../shared/seniorData';

export type SeniorsEntry = VerifiedSeniorData;

export function getSeniorsData(communityArea: string | null | undefined): SeniorsEntry | null {
  return cachedSeniorCommunity(communityArea);
}
