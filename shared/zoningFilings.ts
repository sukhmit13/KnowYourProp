export interface Filer {
  name: string; firm: string | null; cases: number;
  granted: number; denied: number; withdrawn: number; continued: number; passed: number;
  /** A date, or a year when only the case year is known. */
  last: string;
}
export interface WardFilings {
  ward: number;
  /** First year of the rolling five-year window. */
  since: number;
  updatedAt: string;
  zba: {
    total: number; granted: number; denied: number; withdrawn: number; continued: number; named: number; self: number;
    special: { total: number; granted: number }; people: Filer[];
  };
  rezonings: { total: number; passed: number; named: number; self: number; alderman: number; unread: number; people: Filer[] };
  /** Citywide lists, added when the ward has too few cases to be useful. */
  city?: { zba?: Filer[]; rezonings?: Filer[] };
}
/** Business, commercial and downtown districts close to a lot. */
export interface CommercialZoningNearby { feet: number; districts: string[]; mainStreet?: string | null }
export interface SimilarCases {
  total: number; granted: number; since: number;
  nearest: { record: string; address: string; description: string; outcome: string; year: number; miles: number }[];
}
