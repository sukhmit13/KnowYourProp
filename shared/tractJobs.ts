/** Jobs and working residents in one census tract, from the Census Bureau's yearly LODES counts. */

/** The Bureau's twenty kinds of work, in the order of its columns CNS01 to CNS20. Together they are every job. */
export const INDUSTRIES = [
  "Agriculture, forestry & fishing", "Mining, oil & gas", "Utilities", "Construction", "Manufacturing",
  "Wholesale trade", "Retail trade", "Transportation & warehousing", "Information & media", "Finance & insurance",
  "Real estate & rental", "Professional & technical services", "Company headquarters", "Administrative & waste services",
  "Education", "Healthcare & social assistance", "Arts, entertainment & recreation", "Hotels & food service",
  "Other services", "Government",
] as const;

export interface JobYear {
  year: number; workersInTract: number; residentsWhoWork: number;
  /** Jobs in each of INDUSTRIES, in that order. */
  industries: number[];
}
export interface TractJobs {
  workersInTract: number; residentsWhoWork: number; highEarners: number;
  retailJobs: number; healthcareJobs: number; artsEntertainmentJobs: number; foodServiceJobs: number;
  dataYear: number; years: JobYear[];
}

/** Industries with any job in the first or the newest year, the largest today first. */
export function industryRows(years: JobYear[]): { label: string; counts: number[] }[] {
  const last = years.length - 1;
  return INDUSTRIES.map((label, i) => ({ label: label as string, counts: years.map((y) => y.industries[i]) }))
    .filter(({ counts }) => counts[0] > 0 || counts[last] > 0)
    .sort((a, b) => b.counts[last] - a.counts[last] || b.counts[0] - a.counts[0]);
}

/** Below this many to start with, a few jobs move the percentage a long way, so only the count is shown. */
export const PERCENT_FROM = 100;

/** The change between two counts, as "+45 (+9%)", or "+4" when the starting count is small. */
export function changeText(from: number, to: number): string {
  const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "\u2212" : "");
  const by = to - from;
  if (by === 0) return "No change";
  const count = `${sign(by)}${Math.abs(by).toLocaleString("en-US")}`;
  if (from < PERCENT_FROM) return count;
  const pct = Math.round((by / from) * 100);
  return `${count} (${pct === 0 ? "under 1" : `${sign(pct)}${Math.abs(pct)}`}%)`;
}
