import React from "react";
import { agesText } from "@shared/childcareDesert";
import type { NearbyDayCaresData } from "@/hooks/use-runs";
import { PostedNote, PostedPrice, postedFor } from "@/components/PostedPrice";
import type { DaycarePosted } from "@shared/daycarePosted";
import { Long } from "@/components/report/Long";
import { titleCaseNearbyText } from "@/components/report/ProjectUseAnalysisSpine";

/** Licensed daycare centers within a mile, by name. Home daycares are people's homes, so they are only counted. */
export function NearbyCenters({ data, loading, failed, posted, postedFailed, onPostedRetry }: { data?: NearbyDayCaresData | null; loading?: boolean; failed?: boolean; posted?: DaycarePosted; postedFailed?: boolean; onPostedRetry?: () => void }) {
  if (failed) return <div className="kyp-status-empty" role="alert">Nearby daycare centers could not be checked.</div>;
  if (!data) return loading ? <div className="kyp-status-empty" role="status">Nearby daycare centers are loading.</div> : null;
  const centers = data.locations.filter((c) => c.distanceMiles <= 1);
  if (!centers.length) return <div className="kyp-status-empty" role="status">No licensed daycare centers within 1 mile.</div>;
  return (
    <div data-testid="nearby-centers">
      <div className="kyp-near"><b>Daycare centers within 1 mile</b></div>
      <Long items={centers} noun="daycare centers">{(c) => (
        <div key={c.name + c.address} className="srow step23-list-row">
          <a className="step23-name" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.name}, ${c.address}, Chicago, IL`)}`} target="_blank" rel="noopener noreferrer">{titleCaseNearbyText(c.name)}</a>
          <span className="step23-meta">{titleCaseNearbyText(c.address, true)} · Ages {agesText(c.ages)} · {c.slots.toLocaleString()} slots</span>
          <span className="step23-distance">{c.distanceMiles.toFixed(2)} mi</span>
          <PostedPrice center={postedFor(posted, c)} />
        </div>
      )}</Long>
      <PostedNote posted={posted} failed={postedFailed} onRetry={onPostedRetry} />
    </div>
  );
}
