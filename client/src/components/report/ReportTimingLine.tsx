import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { watchReport, type ReportTiming } from "@/lib/reportTiming";

const seconds = (ms: number) => ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;

/** For the site owner only: how long this report took to fill in on this visit. */
export function ReportTimingLine() {
  const client = useQueryClient();
  const [timing, setTiming] = useState<ReportTiming | null>(null);
  useEffect(() => watchReport(client, setTiming), [client]);
  if (!timing) return null;
  return (
    <div className="kyp-src print:hidden pb-20" data-testid="report-timing">
      <b>Report load time (only your account sees this):</b>{" "}
      {timing.finished ? `finished in ${seconds(timing.lastAt)}` : `still loading, latest answer at ${seconds(timing.lastAt)}`}
      {timing.waiting.length > 0 && ` · waiting on ${timing.waiting.slice(0, 4).join(", ")}`}
      {timing.slowest.length > 0 && ` · last to arrive: ${timing.slowest.map((one) => `${one.name} ${seconds(one.at)}`).join(", ")}`}
      {` · ${timing.lookups} lookups`}
    </div>
  );
}
