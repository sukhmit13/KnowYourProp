import type { AreaCheck } from "./officialAreas";

/** The City's two lists that stop new short-term rentals. "unknown" is never "no". */
export interface ShortTermRentalRules {
  /** The building's owner or association asked the City to bar short-term rentals. */
  building: AreaCheck;
  /** Voters in the precinct asked the City to bar new or additional short-term rentals. */
  precinct: AreaCheck;
}
