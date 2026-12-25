import crypto from "crypto";

/**
 * Links to a report without signing in. Only this server can sign them, so
 * nobody can reach a report by counting through report numbers.
 *
 *  - buyer link   /report/123-<signature>            permanent; sent to whoever paid for the report
 *  - shared link  /report/123-<expiry>-<signature>   made by the Share button; stops working after SHARE_LINK_DAYS
 */
export const SHARE_LINK_DAYS = 30;

function secret(): string {
  const value = process.env.SHARE_LINK_SECRET || process.env.SESSION_SECRET || process.env.DATABASE_URL;
  if (!value) throw new Error("No server secret is configured for report links");
  return value;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(`report-link:v1:${payload}`).digest("hex");
}

export function buyerKeyFor(runId: number): string {
  return `${runId}-${sign(String(runId))}`;
}

export function sharedKeyFor(runId: number, now = Date.now()): { key: string; expiresAt: Date } {
  const expiry = Math.floor(now / 1000) + SHARE_LINK_DAYS * 24 * 60 * 60;
  return { key: `${runId}-${expiry}-${sign(`${runId}-${expiry}`)}`, expiresAt: new Date(expiry * 1000) };
}

export type ReportLink =
  | { kind: "buyer"; runId: number; expired: false }
  | { kind: "shared"; runId: number; expiresAt: Date; expired: boolean };

/** Returns null unless the key carries this server's signature. */
export function readReportKey(key: unknown, now = Date.now()): ReportLink | null {
  const match = typeof key === "string" ? key.match(/^([1-9]\d{0,9})(?:-(\d{10}))?-([0-9a-f]{64})$/) : null;
  if (!match) return null;
  const [, id, expiry, given] = match;
  const expected = sign(expiry ? `${id}-${expiry}` : id);
  if (!crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  if (!expiry) return { kind: "buyer", runId: Number(id), expired: false };
  const expiresAt = new Date(Number(expiry) * 1000);
  return { kind: "shared", runId: Number(id), expiresAt, expired: expiresAt.getTime() <= now };
}

/** What a person holding a share link may see: the report, not who bought it or their private notes. */
export function publicRunView<T extends Record<string, any>>(run: T) {
  const { userId, label, isFavorite, lastFreeformDescription, lastReferralNeeds, reportContext, ...rest } = run;
  let context = reportContext ?? null;
  if (context && typeof context === "object" && context.funnelAnswers) {
    const { freeformDescription, referralNeeds, ...answers } = context.funnelAnswers;
    context = { ...context, funnelAnswers: answers };
  }
  return { ...rest, reportContext: context };
}
