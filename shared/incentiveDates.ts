/** Dates published by the program itself. Each line disappears the day after it stops being true. */
export interface DatedNote { until?: string; text: string }

export function currentNote(notes: readonly DatedNote[] | undefined, today = new Date()): string | undefined {
  const day = today.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  return notes?.find((n) => !n.until || n.until >= day)?.text;
}

const CCSA = (day: string, until: string) => ({ until, text: `Applications are taken all year and reviewed each quarter. Next review deadline: ${day} at 5 p.m.` });
export const CCSA_DATES: DatedNote[] = [
  CCSA("February 19, 2027", "2027-02-19"), CCSA("May 21, 2027", "2027-05-21"),
  CCSA("August 20, 2027", "2027-08-20"), CCSA("November 19, 2027", "2027-11-19"),
  { text: "Applications are taken all year and reviewed each quarter. Check the City's page for the next deadline." },
];
/** Lenders called CDEs win the credits in yearly federal rounds, then fund projects with them. */
export const NMTC_DATES: DatedNote[] = [
  { until: "2027-09-22", text: "Projects apply to a CDE, not to the government. The latest federal round for CDEs closed November 10, 2026, with awards expected in summer 2027." },
  { text: "Projects apply to a CDE, not to the government. CDEs compete for credits in federal rounds." },
];
export const NOF_DATES: DatedNote[] = [
  { until: "2027-02-16", text: "Next deadline: February 16, 2027 at 11:59 p.m." },
  { text: "Applications are reviewed in rounds. Check the City's page for the next deadline." },
];
export const CDG_DATES: DatedNote[] = [
  { until: "2027-02-16", text: "Next deadline for Small and Medium grants: February 16, 2027 at 11:59 p.m." },
  { text: "Applications are reviewed in rounds. Check the City's page for the next deadline." },
];
