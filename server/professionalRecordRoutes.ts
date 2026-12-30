import type { Express, Request, Response } from "express";
import { db } from "./db";
import { ardcVerifications } from "../shared/schema";
import { normalizeProName } from "../shared/normalizeProName";
import { cachedProfessionalDirectory } from "./architectRankings";
import { getCachedDebtSnapshot } from "./debtSnapshot";
import { rollUp, type RollUpInput } from "../shared/professionalRollUp";

/** No paid calls, persistence, Recorder scraping, or fresh Discovery ranking builds. */
export function registerProfessionalRecordRoutes(app: Express, authorize: (req: Request, res: Response, publicView: boolean) => Promise<{ address: string } | null>) {
  const handler = (publicView: boolean) => async (req: Request, res: Response) => {
    try {
      const run = await authorize(req, res, publicView);
      if (!run) return;
      const input: RollUpInput = req.body ?? {};
      const arrays = [input.permitData?.permits, input.permitData?.olderPermits, input.zoningHistoryData?.items, input.taxAppealData, input.assessorAppeals, input.sales, input.lienData?.documents, input.surveys?.drawings];
      if (arrays.some(a => a != null && (!Array.isArray(a) || a.length > 5000 || a.some((r: unknown) => !r || typeof r !== "object" || Array.isArray(r))))) {
        return res.status(400).json({ message: "Invalid professional record sources." });
      }
      // The zoning history already holds the signed Zoning Board decisions, matched to this property.
      let verifiedAttorneys: string[] = [];
      if (input.zoningHistoryData?.items?.some((item) => item.zoningAttorney)) {
        try {
          verifiedAttorneys = (await db.select().from(ardcVerifications)).flatMap(v => v.isAttorney === true && v.representativeNorm ? [v.representativeNorm] : []);
        } catch (error) { console.error("[professional-record] Attorney register list unavailable"); }
      }
      const pin = String(input.lienData?.pin ?? "").replace(/\D/g, "");
      let debtSnapshot = null;
      if (/^\d{14}$/.test(pin)) {
        try {
          const cached = await getCachedDebtSnapshot(pin);
          const sourceDate = input.lienData?.scrapedAt ? Date.parse(input.lienData.scrapedAt) : null;
          // A newly refreshed Recorder index invalidates an older classification.
          if (cached && (sourceDate == null || Number.isFinite(sourceDate) && Date.parse(cached.updatedAt) >= sourceDate)) debtSnapshot = cached.snap;
        }
        catch (error) { console.error("[professional-record] Resolved title snapshot unavailable"); }
      }
      return res.json(rollUp({
        permitData: input.permitData, zoningHistoryData: input.zoningHistoryData,
        taxAppealData: input.taxAppealData, assessorAppeals: input.assessorAppeals, sales: input.sales, surveys: input.surveys, lienData: input.lienData,
        verifiedAttorneys, debtSnapshot, directory: cachedProfessionalDirectory(),
      }));
    } catch (error) {
      console.error("[professional-record]", error);
      return res.status(500).json({ message: "Professional records could not be rolled up." });
    }
  };
  app.post("/api/runs/:id/professional-record", handler(false));
  app.post("/api/public/run/:id/professional-record", handler(true));
}