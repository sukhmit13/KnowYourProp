import crypto from "crypto";
import type { Express, Request } from "express";
import { rollUp } from "../shared/professionalRollUp";
import { previewOf, type ProfessionalRecord } from "../shared/professionalRecord";
import { localApi } from "./reportInputs";
import { getShared, putShared, remember } from "./sharedCache";
import { fetchAppealHistory, fetchAssessorAppeals, fetchSaleHistory, findPin } from "./pinResolver";
import { getBuildingRecords } from "./startAhead";
import { getZoningHistory } from "./zoningHistory";

/** Free looks a visitor gets in a day. Looking at the same address again does not count. */
export const FREE_LOOKS = 10;
const DAYS = 14;

/**
 * Everyone on public record as having worked on a property, without making a report. The lookups are the
 * report's own, so the two never disagree. Lenders are left out: nobody hires them from this list.
 */
export async function searchProfessionals(address: string, lat: number, lon: number): Promise<ProfessionalRecord> {
  const { pin } = await findPin(address, lat, lon);
  return remember("professionals-v1", [pin ?? address.trim().toUpperCase(), lat, lon], DAYS, async () => {
    const orNull = <T>(what: string, work: Promise<T>) => work.catch((err: Error) => { console.error(`[professionals] ${what}:`, err.message); return null; });
    const [building, zoning, board, assessor, sales] = await Promise.all([
      orNull("permits", getBuildingRecords(address, pin ? [pin] : [])),
      orNull("zoning", getZoningHistory({ address, lat, lon })),
      pin ? fetchAppealHistory(pin) : null, pin ? fetchAssessorAppeals(pin) : null, pin ? fetchSaleHistory(pin) : null,
    ]);
    const record = rollUp({ permitData: building?.permits, zoningHistoryData: zoning as any, taxAppealData: board, assessorAppeals: assessor, sales });
    delete record.sourceCoverage.recorder;
    return record;
  }, (record) => Object.values(record.sourceCoverage).every((source) => source.status === "available"));
}

/** Counted by day in the shared database, under a scrambled key that cannot be turned back into who asked. */
async function mayLook(who: string, address: string): Promise<boolean> {
  const key = [who, new Date().toISOString().slice(0, 10)], place = crypto.createHash("sha256").update(address.toLowerCase()).digest("hex").slice(0, 12);
  const seen: string[] = (await getShared<string[]>("professional-looks", key, 1))?.body ?? [];
  if (seen.includes(place)) return true;
  if (seen.length >= FREE_LOOKS) return false;
  await putShared("professional-looks", key, [...seen, place]);
  return true;
}

export function registerProfessionalSearch(app: Express, userOf: (req: Request) => Promise<{ email: string; plan: string | null } | null>): void {
  app.post("/api/professionals/search", async (req, res) => {
    const address = String(req.body?.address ?? "").trim();
    if (!address || address.length > 200) return res.status(400).json({ message: "Enter a Chicago street address." });
    try {
      const user = await userOf(req), subscriber = user?.plan === "subscriber";
      if (!subscriber && !await mayLook(user?.email ?? req.ip ?? "", address)) {
        return res.status(429).json({ message: `That is ${FREE_LOOKS} free searches today. Please come back tomorrow.` });
      }
      const place = await localApi("/api/geocoding/lookup", { address });
      if (place?.lat == null || place?.lon == null) return res.status(404).json({ message: "We could not find that address in Chicago." });
      const record = await searchProfessionals(address, Number(place.lat), Number(place.lon));
      res.setHeader("Cache-Control", "no-store");
      // The names themselves never leave the server for anyone who is not a subscriber.
      res.json({ preview: previewOf(record), ...(subscriber ? { record } : {}) });
    } catch (err: any) {
      console.error("[professionals]", err?.message);
      res.status(503).json({ message: "The records could not be checked right now. Please try again." });
    }
  });
}
