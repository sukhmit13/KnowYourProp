/** The Clerk's own page for its case search. It stays current if the search itself moves. */
export const COOK_COUNTY_CASE_SEARCH = "https://www.cookcountyclerkofcourt.org/online-case-information";

/** The county court's case search, only for a filing that names a Cook County Circuit
 * Court case. Federal, bankruptcy and other counties' cases are not in that search. */
export function courtCaseSearch(court: string | null | undefined, caseNumber: string | null | undefined): string | null {
  const number = (caseNumber || "").trim(), name = court || "";
  // Year, division letters, sequence: 2014-CH-01234, 14 CH 1234, 2025-L-000123, 2019-M1-123456.
  if (!/^(19|20)?\d{2}[\s-]*[A-Z]{1,4}\d?[\s-]*\d{2,7}$/i.test(number)) return null;
  if (/united states|u\.?\s?s\.?\s|federal|bankruptcy|northern district|appellate|supreme/i.test(name)) return null;
  // Federal numbers put "cv", "cr" or "bk" between the year and the sequence.
  if (/^(19|20)?\d{2}[\s-]*(cv|cr|bk|ap|c)[\s-]*\d/i.test(number)) return null;
  const county = /([A-Za-z]+)\s+County|County of\s+([A-Za-z]+)/i.exec(name);
  if (county && !/^cook$/i.test(county[1] || county[2])) return null;
  return COOK_COUNTY_CASE_SEARCH;
}
