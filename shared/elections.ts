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
