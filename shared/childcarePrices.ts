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

/** The publisher's own regions, from the appendix of its 2025 report (the 2026 report points back to it). */
export const REGIONS: Record<string, string[]> = {
  "North & Northwest Chicago": ["Albany Park", "Avondale", "Belmont Cragin", "Dunning", "Edgewater", "Edison Park", "Forest Glen", "Hermosa", "Irving Park",
    "Jefferson Park", "Lake View", "Lincoln Park", "Lincoln Square", "Logan Square", "Montclare", "North Center", "North Park", "Norwood Park", "O'Hare",
    "Portage Park", "Rogers Park", "Uptown", "West Ridge"],
  "Central & West Chicago": ["Austin", "East Garfield Park", "Humboldt Park", "Loop", "Lower West Side", "Near North Side", "Near South Side", "Near West Side",
    "North Lawndale", "South Lawndale", "West Garfield Park", "West Town"],
  "South & Southwest Chicago": ["Archer Heights", "Armour Square", "Ashburn", "Auburn Gresham", "Avalon Park", "Beverly", "Bridgeport", "Brighton Park", "Burnside",
    "Calumet Heights", "Chatham", "Chicago Lawn", "Clearing", "Douglas", "East Side", "Englewood", "Fuller Park", "Gage Park", "Garfield Ridge", "Grand Boulevard",
    "Greater Grand Crossing", "Hegewisch", "Hyde Park", "Kenwood", "McKinley Park", "Morgan Park", "Mount Greenwood", "New City", "Oakland", "Pullman", "Riverdale",
    "Roseland", "South Chicago", "South Deering", "South Shore", "Washington Heights", "Washington Park", "West Elsdon", "West Englewood", "West Lawn", "West Pullman", "Woodlawn"],
};
