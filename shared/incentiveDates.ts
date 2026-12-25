/** Dates published by the program itself. Each line disappears the day after it stops being true. */
export interface DatedNote { until?: string; text: string }

export function currentNote(notes: readonly DatedNote[] | undefined, today = new Date()): string | undefined {
  const day = today.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  return notes?.find((n) => !n.until || n.until >= day)?.text;
}

export const NOF_DATES: DatedNote[] = [
  { until: "2027-02-16", text: "Next deadline: February 16, 2027 at 11:59 p.m." },
  { text: "Applications are reviewed in rounds. Check the City's page for the next deadline." },
];
export const CDG_DATES: DatedNote[] = [
  { until: "2027-02-16", text: "Next deadline for Small and Medium grants: February 16, 2027 at 11:59 p.m." },
  { text: "Applications are reviewed in rounds. Check the City's page for the next deadline." },
];
