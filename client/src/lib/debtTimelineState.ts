import { isCurrentDebtSnapshot } from "@shared/debtSnapshotVersion";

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

/** True while the recorded documents that can still change the title status are being
 * read. A read that failed, or was refused, ends the wait: the index alone is shown. */
export function titleDocumentsPending({ pin, city, lienData, snapshot, snapshotFetched, snapshotReadFailed, build }: {
  pin: string | null | undefined;
  city?: string | null;
  lienData: { detailsPending?: boolean; ownerLiensPending?: boolean; ownerLienScrapedAt?: string | null; documents?: unknown[]; scrapedAt?: string | null } | null | undefined;
  snapshot: { snap?: any; updatedAt?: string | null } | null | undefined;
  snapshotFetched: boolean;
  snapshotReadFailed: boolean;
  build: "idle" | "pending" | "success" | "error";
}): boolean {
  if (lienData?.detailsPending) return true;
  // The owner's own liens are part of the section. Saved ones stay up while they are refreshed.
  if (lienData?.ownerLiensPending && !lienData.ownerLienScrapedAt) return true;
  if ((pin ?? "").replace(/\D/g, "").length !== 14 || city === "philadelphia" || !lienData?.documents?.length) return false;
  if (snapshotReadFailed) return false;
  if (!snapshotFetched) return true;
  const current = isCurrentDebtSnapshot(snapshot?.snap)
    && !(lienData.scrapedAt && snapshot?.updatedAt && Date.parse(lienData.scrapedAt) > Date.parse(snapshot.updatedAt));
  return !current && (build === "idle" || build === "pending");
}
