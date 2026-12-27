/** The age columns of the publisher's price tables, in its order. */
export const AGE_GROUPS = [
  "Infant (6 weeks to 14 months)", "Toddler (15 to 23 months)", "2 years", "3 to 4 years", "5 years to kindergarten",
  "School age, before & after school", "School age, summer",
] as const;

export interface ChildcarePrices {
  /** One of three parts of the city. Prices are not published for smaller areas. */
  region: string;
  asOf: string;
  source: string;
  url: string;
  /** Average weekly price for full-time care. */
  ages: Array<{ age: string; center: number; home: number }>;
}

/** A weekly price as a monthly one: 52 weeks over 12 months. */
export const perMonth = (weekly: number) => Math.round((weekly * 52) / 12);
