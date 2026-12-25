import { hasVerifiedRecorderSearch } from "@shared/recorderEvidence";
import { type ReactNode } from "react";
import { type ScanSection } from "./CollapsibleSection";
import { SECTION_META, SECTION_ORDER } from "./sectionRegistry";
import type { CorridorLicenseComparison } from "@shared/corridorLicenseComparison";

/** Convert the AI takeaways' own **bold** markers into our serif-italic emphasis. */
function mdEmph(s?: string | null): ReactNode {
  if (!s) return undefined;
  // Header takeaways stay short: strip any leading dash (the row adds its own em-dash)
  // and trim to ~110 chars at a word boundary; keep **bold** pairs balanced.
  let t = s.replace(/^[\u2014\u2013-]\s*/, "").trim();
  // Hard one-line budget (~70 chars): the takeaway shares the row with the
  // title, badge and icons. Prefer cutting at a clause boundary (em-dash,
  // semicolon, comma or sentence end) between 30–70 chars; else word-trim.
  if (t.length > 70) {
    const head = t.slice(0, 71);
    let cut = -1;
    for (const re of [/[.!?](?=\s)/g, /\s\u2014\s/g, /;\s/g, /,\s/g]) {
      let m: RegExpExecArray | null; let last = -1;
      while ((m = re.exec(head)) !== null) if (m.index >= 30) last = m.index;
      if (last >= 0) { cut = last; break; }
    }
    if (cut >= 0) {
      t = t.slice(0, cut) + (/[.!?]/.test(t[cut]) ? t[cut] : ".");
    } else {
      t = t.slice(0, 70).replace(/\s+\S*$/, "") + "\u2026";
    }
    if ((t.match(/\*\*/g)?.length ?? 0) % 2 === 1) t = t.replace(/\*\*(?!.*\*\*)/, "");
  }
  const parts = t.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <em key={i}>{p}</em> : p))}</>;
}
const num = (n: unknown): number | undefined => (typeof n === "number" && isFinite(n) ? n : undefined);

/** All fields optional — pass whatever RunDetail has in scope; the rest falls back to summary.
 *  Field names/shapes verified against the live code. */
export interface ScanCtx {
  transitTakeaway?: { headline?: string | null; sourceVersion?: number } | null;
  transitData?: { coverageComplete?: boolean; ctaRail?: { distance?: number | string }[]; metra?: { distance?: number | string }[]; ctaBus?: { distance?: number | string }[] } | null;
  crimeTakeaway?: { headline?: string | null } | null;
  crimeTractData?: { violent?: { saferThanPercent?: number }; trend?: { yoyPercent?: number }; saferThanPercent?: number } | null;
  hmdaTakeaway?: { headline?: string | null } | null;
  compsData?: { comparables?: unknown[] } | null;
  effectiveCompatibility?: { permission?: "permitted" | "special_use" | string } | null;
  assemblage?: { common_control?: "exact" | "likely" | "unclear" } | null;
  incMeta?: { counts?: { likely?: number; confirm?: number; na?: number } } | null;
  newsTakeaway?: { section?: { title?: string; rows?: { tone?: string }[] } } | null;
  /** true when any site-specific (parcel/adjacent) coverage exists — gates the neighborhood fallback */
  hasSiteNews?: boolean;
  nnTakeaway?: { takeaway?: { title?: string }; kpis?: { momentumLabel?: string; momentumScore?: number } } | null;
  corridor?: {
    is_near_corridor?: boolean;
    kpis?: { permits?: number | null; licenses?: number | null; zoningAppeals?: number | null; dpdApplications?: number | null; articles?: number | null };
    sourceCoverage?: Record<string, { status?: string }>;
  } | null;
  /** Permits & Violations — computed in RunDetail from dobDerived + violationsData */
  dobScan?: { headline?: string | null; openViolations?: number | null; stoppedCount?: number | null } | null;
  /** Ownership & Title — shared distress resolution and recorder-search state. */
  lienDistress?: {
    hasForeclosureActive?: boolean;
    foreclosureDate?: string | null;
    lis?: { activeCount?: number };
    liens?: { activeCount?: number; verifyCount?: number };
  } | null;
  lienData?: {
    activeLienCount?: number;
    searchFailed?: boolean;
    searchVerified?: boolean;
    overallStatus?: string;
    documents?: { documentNumber?: string }[];
  } | null;
  isLoadingLiens?: boolean;
  businessLicenses?: { totalCount: number; priorPeriodCount: number; changePct: number | null; issuanceComparison?: CorridorLicenseComparison } | null;
  newConstruction?: { subject?: { totalPermits?: number }; activePermitCount?: number; trend?: { changePct?: number | null; suppressed?: boolean } } | null;
  development?: { pipeline?: { unitsUnderConstruction?: number | null; observedUnitsUnderConstruction?: number | null; permitUnitsUnknownAddressCount?: number; permitUnitsSource?: string; potentialUnits?: number | null } | null } | null;
  professionalCount?: number | null;
  professionGroups?: number | null;
}

type Dyn = Partial<Pick<ScanSection, "takeaway" | "verdict" | "hero">>;

export function buildScanSections(ctx: ScanCtx): ScanSection[] {
  const dyn: Record<string, Dyn> = {};

  // 2 · Zoning — deterministic permission verdict
  const perm = ctx.effectiveCompatibility?.permission;
  if (perm) dyn.zoning = perm === "permitted"
    ? { takeaway: <>Your project is <em>allowed by right</em> — no variance needed.</>, verdict: { tone: "good", label: "By-right" } }
    : perm === "special_use"
      ? { takeaway: <>Your project needs <em>Special Use approval</em>.</>, verdict: { tone: "attention", label: "Special use" } }
    : perm === "conditional"
      ? { takeaway: <>Your project <em>depends on conditions</em> in this district.</>, verdict: { tone: "attention", label: "Check conditions" } }
      : { takeaway: <>Your project likely needs a <em>rezoning</em>.</>, verdict: { tone: "attention", label: "Rezone" } };

  // 4 · Ownership & Title — the same priority used inside the section.
  // Foreclosure, lis pendens/litigation, or active liens (not cleared by a
  // subsequent genuine sale or release) show "Potential liens". Mortgages alone
  // show "No open liens found"; old filings without a release show "Older filings to verify". Unverified Recorder
  // searches show no status badge.
  const activeLisPendens = ctx.lienDistress?.lis?.activeCount ?? 0;
  const activeLiens = ctx.lienDistress?.liens?.activeCount ?? ctx.lienData?.activeLienCount ?? 0;
  const titleUnavailable = !hasVerifiedRecorderSearch(ctx.lienData);
  if (ctx.lienDistress?.hasForeclosureActive) {
    dyn.ownership = {
      takeaway: <>A foreclosure filing{ctx.lienDistress.foreclosureDate ? ` recorded ${ctx.lienDistress.foreclosureDate}` : ""} has <em>no release or dismissal on record</em>.</>,
      verdict: { tone: "attention", label: "Potential liens" },
    };
  } else if (activeLisPendens > 0) {
    dyn.ownership = {
      takeaway: <><em>Lis pendens is active</em> — confirm the case and release status.</>,
      verdict: { tone: "attention", label: "Potential liens" },
    };
  } else if (activeLiens > 0) {
    dyn.ownership = {
      takeaway: <><em>{activeLiens} active lien{activeLiens === 1 ? "" : "s"}</em> need payoff or release review.</>,
      verdict: { tone: "attention", label: "Potential liens" },
    };
  } else if (titleUnavailable && ctx.isLoadingLiens) {
    dyn.ownership = {
      takeaway: <>Checking Recorder records for this property.</>,
      verdict: { tone: "context", label: "Checking" },
    };
  } else if (titleUnavailable) {
    dyn.ownership = {
      takeaway: <>Recorder records could not be retrieved for this property.</>,
    };
  } else if ((ctx.lienDistress?.liens?.verifyCount ?? 0) > 0) {
    const n = ctx.lienDistress!.liens!.verifyCount!;
    dyn.ownership = {
      takeaway: <><em>{n} older filing{n === 1 ? "" : "s"}</em> {n === 1 ? "has" : "have"} no matching release — confirm at title.</>,
      verdict: { tone: "context", label: "Older filings to verify" },
    };
  } else {
    const cc = ctx.assemblage?.common_control;
    dyn.ownership = {
      takeaway: cc && cc !== "exact"
        ? <>No open liens, lawsuit notices or foreclosure filings found; <em>confirm companion-parcel control</em>.</>
        : <>No open liens, lawsuit notices or foreclosure filings were found.</>,
      verdict: { tone: "good", label: "No open liens found" },
    };
  }

  // 6 · Local Market — HMDA takeaway headline + comps count hero
  const comps = ctx.compsData?.comparables?.length;
  if (ctx.hmdaTakeaway?.headline || comps) dyn.market = {
    takeaway: mdEmph(ctx.hmdaTakeaway?.headline),
    hero: comps ? { value: String(comps), label: "comps" } : undefined,
  };

  // 7 · Transit — headline + access tier (mirrors the section's own rule exactly:
  //    Strong = rapid transit ≤ 0.5 mi AND 2+ bus routes ≤ 0.25 mi)
  const rail = ctx.transitData?.ctaRail;
  const metra = ctx.transitData?.metra;
  const bus = ctx.transitData?.ctaBus || [];
  let tier: "Strong" | "Moderate" | "Limited" | undefined;
  if (ctx.transitData?.coverageComplete === true) {
    const rapidWithin10 = [rail?.[0], metra?.[0]].some((s) => s && Number(s.distance) <= 0.5);
    const closeBusRoutes = bus.filter((s) => Number(s.distance) <= 0.25).length;
    tier = rapidWithin10 && closeBusRoutes >= 2 ? "Strong" : rapidWithin10 || closeBusRoutes >= 2 ? "Moderate" : "Limited";
  }
  if (tier) dyn.transit = {
    takeaway: ctx.transitTakeaway?.sourceVersion === 3 && ctx.transitTakeaway.headline
      ? mdEmph(ctx.transitTakeaway.headline)
      : <>{tier} access based on nearby CTA and Metra stops.</>,
    verdict: tier ? { tone: tier === "Strong" ? "good" : tier === "Limited" ? "attention" : "context", label: `${tier} access` } : undefined,
    hero: rail?.length ? { value: String(rail.length), label: "rail stops" } : undefined,
  };
  else dyn.transit = {
    takeaway: <>Transit source data is unavailable; nearby service has not been verified.</>,
    verdict: { tone: "context", label: "Status unknown" },
  };

  // 8 · Crime — headline + safer-than percentile
  const safer = num(ctx.crimeTractData?.violent?.saferThanPercent) ?? num(ctx.crimeTractData?.saferThanPercent);
  if (ctx.crimeTakeaway?.headline || safer != null) dyn.crime = {
    takeaway: ctx.crimeTakeaway?.headline ? <span data-testid="crime-takeaway">{mdEmph(ctx.crimeTakeaway.headline)}</span> : undefined,
    verdict: safer != null ? { tone: safer >= 50 ? "good" : "attention", label: safer >= 50 ? "Lower crime" : "Elevated crime" } : undefined,
    hero: safer != null ? { value: `${Math.round(safer)}th`, label: "pctile" } : undefined,
  };

  // 3 · Permits & Violations — computed headline + clean/open/not-closed badge
  if (ctx.dobScan?.headline != null) {
    // open === null means violations are unknown (loading/error) — never show "Clean record" then
    const open = num(ctx.dobScan.openViolations);
    const stopped = num(ctx.dobScan.stoppedCount) ?? 0;
    dyn.permits = {
      takeaway: <span data-testid="dob-takeaway">{mdEmph(ctx.dobScan.headline)}</span>,
      verdict: open != null && open > 0
        ? { tone: "attention", label: `${open} open` }
        : stopped > 0
          ? { tone: "attention", label: `${stopped} permit${stopped === 1 ? "" : "s"} stopped` }
          : open === 0
            ? { tone: "good", label: "No open violations" }
            : undefined,
    };
  }

  const licenseCount = ctx.businessLicenses?.totalCount;
  if (licenseCount != null) {
    const comparison = ctx.businessLicenses?.issuanceComparison;
    const unseen = comparison?.current.previouslyUnseenAddresses;
    const change = comparison?.unseenAddressChange;
    dyn.newBusinessLicenses = {
      takeaway: unseen == null
        ? <><em>{licenseCount} business{licenseCount === 1 ? "" : "es"} with new license{licenseCount === 1 ? "" : "s"}</em> within a mile in the past year.</>
        : <><em>{unseen} previously unseen licensed address{unseen === 1 ? "" : "es"}</em> within a mile.</>,
      verdict: change == null
        ? { tone: "context", label: "History unavailable" }
        : { tone: "context", label: change === 0 ? "Unseen sites unchanged" : `${change > 0 ? "+" : ""}${change} unseen sites vs prior year` },
      hero: { value: String(unseen ?? licenseCount), label: unseen == null ? "businesses with new licenses" : "previously unseen licensed addresses" },
    };
  }

  const fullConstructionUnits = num(ctx.development?.pipeline?.unitsUnderConstruction);
  const observedConstructionUnits = num(ctx.development?.pipeline?.observedUnitsUnderConstruction);
  const constructionUnits = fullConstructionUnits ?? (observedConstructionUnits != null && observedConstructionUnits > 0 ? observedConstructionUnits : null);
  if (constructionUnits != null) {
    const trend = ctx.newConstruction?.trend;
    const estimated = ctx.development?.pipeline?.permitUnitsSource === "description";
    dyn.development = {
      takeaway: <><em>{estimated ? "~" : ""}{constructionUnits} known units</em> permitted in the past 18 months.</>,
      verdict: trend?.suppressed || trend?.changePct == null ? { tone: "context", label: "Trend limited" } : { tone: "context", label: `${trend.changePct > 0 ? "+" : ""}${trend.changePct}% activity` },
      hero: { value: `${estimated ? "~" : ""}${constructionUnits}`, label: "units" },
    };
  }

  // Corridor counts are independent of neighborhood-news momentum.
  if (ctx.corridor && ctx.corridor.is_near_corridor !== false) {
    const counts = [
      ["permits", "permit", "permits"],
      ["licenses", "new license", "new licenses"],
      ["zoningAppeals", "zoning appeal", "zoning appeals"],
      ["dpdApplications", "DPD application", "DPD applications"],
      ["articles", "article", "articles"],
    ].flatMap(([key, singular, plural]) => {
      const count = num(ctx.corridor?.kpis?.[key as keyof NonNullable<NonNullable<ScanCtx["corridor"]>["kpis"]>]);
      const status = ctx.corridor?.sourceCoverage?.[key]?.status;
      if (count == null || !Number.isInteger(count) || count < 0 || status === "unavailable" || (count === 0 && status !== "available")) return [];
      const compact = new Intl.NumberFormat("en-US", { notation: count >= 1000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(count);
      return [{ count, label: `${compact} ${count === 1 ? singular : plural}` }];
    });
    const positive = counts.filter(({ count }) => count > 0);
    const label = (positive.length ? positive : counts).slice(0, 2).map(({ label }) => label).join(" · ");
    if (label) {
      dyn.corridor = {
        verdict: { tone: "context", label },
      };
    }
  }

  // 13 · Incentives — eligible counts
  const likely = num(ctx.incMeta?.counts?.likely);
  const incTotal = likely != null ? likely + (num(ctx.incMeta?.counts?.confirm) ?? 0) + (num(ctx.incMeta?.counts?.na) ?? 0) : 0;
  if (likely != null && incTotal > 0) {
    dyn.incentives = {
      takeaway: <><em>{likely}</em> of {incTotal} programs likely relevant.</>,
      verdict: likely > 0 ? { tone: "good", label: `${likely} Eligible` } : { tone: "context", label: "None in area" },
      hero: likely > 0 ? { value: String(likely), label: "eligible" } : undefined,
    };
  }

  // 14 · News — cached news takeaway title; flagged when any row carries a caution tone
  const flagged = ctx.newsTakeaway?.section?.rows?.some((r) => r?.tone === "caution" || r?.tone === "bad");
  if (ctx.newsTakeaway?.section?.title) dyn.news = {
    takeaway: mdEmph(ctx.newsTakeaway.section.title),
    verdict: flagged ? { tone: "attention", label: "Flagged" } : { tone: "good", label: "Clean" },
  };
  // no site-specific coverage at all → fall through to the neighborhood-news takeaway.
  // While site articles exist but their AI takeaway is pending/failed, keep the static summary —
  // a neighborhood-scoped headline would misstate the row's finding.
  else if (!ctx.hasSiteNews && ctx.nnTakeaway?.takeaway?.title) dyn.news = {
    takeaway: mdEmph(ctx.nnTakeaway.takeaway.title),
    verdict: /high/i.test(ctx.nnTakeaway?.kpis?.momentumLabel || "") ? { tone: "good", label: "High momentum" } : undefined,
  };

  if (ctx.professionalCount != null) {
    dyn.professionals = {
      takeaway: <><em>{ctx.professionalCount} name{ctx.professionalCount === 1 ? "" : "s"}</em> on the public record that {ctx.professionalCount === 1 ? "has" : "have"} worked on this address.</>,
      verdict: ctx.professionGroups != null
        ? { tone: "context", label: `${ctx.professionGroups} profession${ctx.professionGroups === 1 ? "" : "s"}` }
        : undefined,
      hero: { value: String(ctx.professionalCount), label: ctx.professionalCount === 1 ? "name" : "names" },
    };
  }

  // (valuation, proximity, development intentionally unwired — no concise
  //  generated one-liner in scope at the mount point, so they show their muted summary.)

  return SECTION_ORDER.map((id) => ({ ...SECTION_META[id], ...(dyn[id] || {}) }));
}
