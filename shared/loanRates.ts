export interface RateOnDate { date: string; rate: number }
export interface PaidRate { rate: number; loans: number }
/** The middle rate on loans closed in Cook County in one year. Null when there were too few. */
export interface LocalLoanRates { year: number; fixed30: PaidRate | null; arm5: PaidRate | null; arm7: PaidRate | null; arm10: PaidRate | null; rental30: PaidRate | null }
/** Today's averages for loans other than the 30-year fixed one, each with its own date. */
export interface OtherLoanRates {
  fifteen: RateOnDate | null; fha: RateOnDate | null;
  /** Freddie Mac's weekly averages for a rate fixed for five and seven years. */
  arm5: RateOnDate | null; arm7: RateOnDate | null;
  /** Bankrate's weekly survey of the ten largest banks, for the five-year loan. */
  bankArm5: RateOnDate | null;
}
