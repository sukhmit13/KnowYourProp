import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CompetitorHistoryInput, CompetitorHistoryReason, CompetitorHistoryResult } from "../../../../shared/competitorHistory";

const HISTORY_ENDPOINT = "/api/competitor-license-history";
const HISTORY_CAVEAT = "City license history can help identify an earlier operator, but it cannot prove an actual opening date or net capacity.";
const HISTORY_REASONS: CompetitorHistoryReason[] = ["none", "incomplete", "useUnsupported", "noUniqueMatch", "noStartDate", "ambiguousUnit", "undatedRecords", "overlappingDates"];

export interface CompetitorLicenseHistoryDisplayProps {
  result?: CompetitorHistoryResult;
  failed?: boolean;
  loading?: boolean;
}

function safeSourceUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatLicenseDate(value: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}$/.test(value)) return value;
  if (/^\d{4}-\d{2}$/.test(value)) {
    const month = new Date(`${value}-01T00:00:00Z`);
    if (!Number.isNaN(month.getTime())) return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", timeZone: "UTC" }).format(month);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(parsed);
}

const REASON_LABEL: Record<string, string> = {
  incomplete: "records incomplete",
  useUnsupported: "use not matched",
  noUniqueMatch: "no matching record",
  noStartDate: "no start date",
  ambiguousUnit: "unit not identified",
  undatedRecords: "undated records",
  overlappingDates: "overlapping dates",
};

function licenseYear(value: string | null): string | null {
  const match = /^(\d{4})/.exec(value ?? "");
  return match ? match[1] : null;
}

export function CompetitorLicenseHistoryDisplay({ result, failed = false, loading = false }: CompetitorLicenseHistoryDisplayProps) {
  if (loading) return <span className="kyp-lh-loading" role="status">Checking license history…</span>;

  const sourceUrl = safeSourceUrl(result?.sourceUrl);
  const source = sourceUrl
    ? <a className="f src" href={sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open City license-history source">Source</a>
    : null;

  if (failed || !result || result.classification === "unknown") {
    const label = REASON_LABEL[result?.reason ?? ""] ?? "not established";
    return (
      <span className="kyp-lh">
        <span className="kyp-pill un" title={result?.detail || HISTORY_CAVEAT}>Unclear</span>
        <span className="f">{label}</span>
        {source}
      </span>
    );
  }

  const year = licenseYear(result.firstLicenseDate);
  const full = formatLicenseDate(result.firstLicenseDate);
  const prior = result.previousBusinesses.join(", ");
  return (
    <span className="kyp-lh" aria-label="Competitor license history">
      <span className="kyp-pill ind" title={result.detail}>
        {result.classification === "additional" ? "New here" : "Replaced"}
      </span>
      {year && <span className="f" title={full ? `Earliest license ${full}` : undefined}>since {year}</span>}
      {result.classification === "replacement" && prior && <span className="f">after {prior}</span>}
      {source}
    </span>
  );
}

export interface CompetitorLicenseHistoryProps extends CompetitorHistoryInput {}

function CompetitorLicenseHistoryQuery({ input }: { input: CompetitorHistoryInput }) {
  const query = useQuery<CompetitorHistoryResult>({
    queryKey: ["competitor-license-history", input.name, input.address, input.projectUse, input.licenseNumber ?? ""],
    staleTime: (query) => query.state.data?.classification === "unknown" ? 60000 : 1000 * 60 * 60 * 6,
    retry: 1,
    queryFn: async () => {
      const token = localStorage.getItem("kyp_auth_token");
      const response = await fetch(HISTORY_ENDPOINT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error("License history request failed");
      const result = await response.json();
      if (!["additional", "replacement", "unknown"].includes(result?.classification)
        || !HISTORY_REASONS.includes(result?.reason)
        || !Array.isArray(result.previousBusinesses) || typeof result.detail !== "string") {
        throw new Error("Invalid license history response");
      }
      return result as CompetitorHistoryResult;
    },
  });

  return (
    <CompetitorLicenseHistoryDisplay
      result={query.data}
      failed={query.isError}
      loading={query.isPending || query.isFetching}
    />
  );
}

export default function CompetitorLicenseHistory(props: CompetitorLicenseHistoryProps) {
  const [visible, setVisible] = useState(false);
  const elementRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <span ref={elementRef}>
      {visible
        ? <CompetitorLicenseHistoryQuery input={{
            name: props.name,
            address: props.address,
            projectUse: props.projectUse,
            ...(props.licenseNumber ? { licenseNumber: props.licenseNumber } : {}),
          }} />
        : <CompetitorLicenseHistoryDisplay loading />}
    </span>
  );
}
