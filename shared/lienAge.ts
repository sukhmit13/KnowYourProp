import { parseFlexDate } from "./lienDistress";

/** How long a recorded lien can stand without a new filing.
 *  - Contractor liens: suit within 2 years after the work is finished (770 ILCS 60/9).
 *  - Judgments: a lien for 7 years unless revived (735 ILCS 5/12-101).
 *  - Federal tax liens: 10 years plus 30 days unless refiled (IRS Publication 1468).
 *  Every other kind (state tax, water, association, unidentified) never ages out here.
 *  Passing the limit is a reason to verify, never proof that the lien was paid. */
export function lienPastTimeLimit(
  kindText: string | null | undefined,
  recordedDate: string | null | undefined,
  nowMs = Date.now(),
): string | null {
  const recorded = parseFlexDate(recordedDate);
  if (recorded === null) return null;
  const text = kindText || "";
  const after = (years: number, days = 0) => {
    const d = new Date(recorded);
    return Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate() + days);
  };
  if (/tax/i.test(text)) return /fed(eral)?\b/i.test(text) && nowMs > after(10, 30)
    ? "Past the 10-year federal limit with no refiling matched — verify" : null;
  if (/mechanic|contractor|construction/i.test(text)) return nowMs > after(2)
    ? "Past the 2-year limit to sue on a contractor lien — check for a lawsuit" : null;
  if (/judg(?:e)?ment/i.test(text)) return nowMs > after(7)
    ? "Past the 7-year judgment limit — check for a revival" : null;
  return null;
}
