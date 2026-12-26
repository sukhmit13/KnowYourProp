/** How one community area voted, counted from precinct results. */
export interface AreaPresidentialVote {
  year: number;
  democraticPct: number; republicanPct: number; otherPct: number;
  /** Democratic share minus Republican share, in points. */
  margin: number; cityMargin: number;
  votes: number;
  /** Ballots cast as a share of registered voters. */
  turnoutPct: number;
}
export interface AreaBallotQuestion { year: number; title: string; yesPct: number; cityYesPct: number }
export interface AreaElections {
  communityArea: string; communityNumber: number;
  /** Newest first. */
  presidential: AreaPresidentialVote[];
  questions: AreaBallotQuestion[];
  generatedAt: string;
}
/** 72.4 is written "D+72.4", and -3 "R+3.0". */
export const marginLabel = (margin: number) => (margin === 0 ? "Even" : `${margin > 0 ? "D" : "R"}+${Math.abs(margin).toFixed(1)}`);

/** The average of the presidential margins shown, in words. Cut points are this site's own. */
export function areaLean(races: AreaPresidentialVote[]) {
  if (!races.length) return null;
  const average = Math.round((races.reduce((sum, r) => sum + r.margin, 0) / races.length) * 10) / 10;
  const party = average > 0 ? "Democratic" : "Republican", size = Math.abs(average);
  const newest = races[0], oldest = races[races.length - 1];
  const moved = Math.round((newest.margin - oldest.margin) * 10) / 10;
  return {
    average,
    label: size >= 40 ? `Strongly ${party}` : size >= 15 ? `Moderately ${party}` : "Swing Area",
    change: races.length < 2 || !moved ? null
      : `Margin moved ${Math.abs(moved).toFixed(1)} points toward ${moved > 0 ? "Democrats" : "Republicans"}, ${oldest.year} to ${newest.year}`,
  };
}
