/** A typical yearly cost, as recorded and at today's prices. */
export interface InsuranceFigure { recorded: number; year: number; now: number }
export interface HomeInsurance {
  zip: string;
  /** Houses and buildings of two to four units with the owner living there: the average policy in the ZIP, from insurers' records. */
  building: InsuranceFigure | null;
  /** What Chicago condo owners told the Census they pay: half pay less. */
  condo: InsuranceFigure | null;
  /** Month of the price index both were brought up to. */
  pricesAsOf: string;
}
