/** Poll only saved analysis, never restart the paid pipeline automatically.
 * A build can outlast its HTTP response; stop after ten minutes or a new save.
 */
export const debtTimelineAttemptKey = (pin: string, scrapedAt: string | null | undefined) =>
  `${pin.replace(/\D/g, "")}:${scrapedAt || "no-index"}`;

export function debtTimelinePollInterval(
  updatedAt: string | null | undefined,
  buildStartedAt: number,
  now = Date.now(),
): number | false {
  if (!buildStartedAt || now - buildStartedAt >= 10 * 60_000) return false;
  if (updatedAt && Date.parse(updatedAt) >= buildStartedAt) return false;
  return 10_000;
}
