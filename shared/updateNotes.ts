/**
 * How often each section's sources change and how often the site checks them again, in one line for the end of the section.
 * Keep the intervals in step with the timers in server/ (sharedCache.ts, keptLists.ts and each source's own file).
 */
export const UPDATE_NOTES: Record<string, string> = {
  ownership: "The Recorder adds documents as they are filed. This site checks a property again after 30 days.",
  propertyTax: "Bills change twice a year and values at each assessment. This site checks County values and appeals again after 14 days, and the Treasurer's bill after 90.",
  countyRecord: "The Assessor updates building records each assessment year. This site checks again after 14 days.",
  permits: "The City adds permits and violations daily. This site checks an address again after 14 days.",
  listing: "Checked again after a day while a property is on the market, and less often once it is not.",
  zoning: "The City updates its zoning map as changes pass. This site checks a lot again after 14 days and looks for new City Council rules every day.",
  schools: "Daycare licenses and school records are checked every 14 days. A daycare's own posted price is kept for 60 days. CPS publishes enrollment once a year, and the State rates every school each fall.",
  crime: "The City adds reports daily and leaves out the latest seven days. This site checks an address again after 14 days.",
  transit: "The CTA publishes ridership monthly. This site checks routes, stations, ride times and ridership once a month, and Divvy, street and permit parking records every two weeks.",
  proximity: "The list of nearby places is rebuilt weekly. Train track maps are checked every 30 days. Restaurant guides, landmarks and vacant buildings are checked every 14 days.",
  market: "Mortgage records come out once a year and are checked monthly. Recorded sales are checked every 14 days.",
  professionals: "Checked again after 14 days, from the same City and County records as the other sections.",
  potential: "The zoning, lot and building maps are checked again after 14 to 30 days. The County's building outlines date from 2022.",
  rentalMarket: "Listings nearby are checked every 14 days, and ZIP code rents every 30. HUD publishes its rents once a year.",
  people: "The Census publishes these figures once a year. This site checks monthly.",
  incentives: "State homebuyer programs are checked weekly, and the City and State area lists every 14 to 30 days.",
  development: "The City adds permits daily and zoning cases as they are filed. This site checks an address again after 14 days.",
  news: "Searched again after 14 days.",
  newBusinessLicenses: "The City adds licenses daily. This site rebuilds its list weekly.",
  valuation: "National loan rates are published daily or weekly. This site picks up new rates within a day, local loan prices monthly, and loan limits every 14 days.",
  businessLicenses: "The City adds licenses daily. This site checks an address again after 14 days.",
  businessLending: "The SBA publishes its loan file every three months. This site checks weekly.",
};
