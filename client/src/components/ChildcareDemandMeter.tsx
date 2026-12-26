import React from "react";
import { DESERT_RATIO, DESERT_URL, ratioText, type ChildcareStatus } from "@shared/childcareDesert";

interface ChildcareData {
  status: ChildcareStatus;
  statusLabel: string;
  zipCode?: string;
  childrenUnder5: number;
  licensedSlots: number;
  childrenPerSlot: number | null;
  centerSlots: number;
  familyHomeSlots: number;
  schoolAgeSlots?: number;
  centers?: number;
  centersReportingAges?: number;
  sources: {
    childrenSource: string;
    childrenYear: string;
    childcareSource: string;
    childcareYear: string;
  };
}

export function ChildcareDemandMeter({
  data,
  locationLabel,
  supplyRank,
  showInterpretation = true,
}: {
  data: ChildcareData;
  locationLabel?: string;
  supplyRank?: string;
  showInterpretation?: boolean;
}) {
  const cps = data.childrenPerSlot;
  const desert = data.status === "desert";
  const sides = [
    { key: "desert", label: "Childcare desert", range: `more than ${DESERT_RATIO}`, tone: "no", on: desert },
    { key: "not_desert", label: "Not a childcare desert", range: `${DESERT_RATIO} or fewer`, tone: "ctx", on: data.status === "not_desert" },
  ];

  return (
    <div data-testid="childcare-demand-meter">
      <div className="kyp-blocks hero">
        <div className={`kyp-block ${showInterpretation && desert ? 'red' : 'slate'}`}>
          <div className="bv">{cps != null ? ratioText(cps) : data.licensedSlots === 0 ? 'No slots' : '—'}</div>
          <div className="bl">Children per licensed slot</div>
          {showInterpretation && <div className="bd">{data.statusLabel}</div>}
        </div>
        <div className="kyp-block slate">
          <div className="bv">{data.licensedSlots.toLocaleString()}</div>
          <div className="bl">Licensed slots</div>
          <div className="bd">{data.centerSlots.toLocaleString()} center · {data.familyHomeSlots.toLocaleString()} family-home</div>
        </div>
        <div className="kyp-block slate">
          <div className="bv">{data.childrenUnder5.toLocaleString()}</div>
          <div className="bl">Children under 5</div>
          {locationLabel && <div className="bd">{locationLabel}</div>}
          {supplyRank && <div className="chip rank">{supplyRank}</div>}
        </div>
      </div>

      {showInterpretation && data.status !== "unknown" && (
        <div className="kyp-bands b2">
          {sides.map((side) => (
            <div key={side.key} className={`kyp-band ${side.tone}${side.on ? " on" : ""}`}>
              <div className="bar" />
              <div className="bl">{side.label}</div>
              <div className="br">{side.range} children per slot</div>
            </div>
          ))}
        </div>
      )}
      <div className="kyp-src">
        Area: {locationLabel || "unavailable"}.
        {showInterpretation && <> The line at {DESERT_RATIO} is the <a href={DESERT_URL} target="_blank" rel="noopener noreferrer">Center for American Progress definition</a> — first applied to census tracts and, since 2026, to a 20-minute drive around each family. This is one whole {data.zipCode ? "ZIP" : "neighborhood"}, so nearby areas can change the picture.</>}
        {showInterpretation && supplyRank && <> Rank compares counts of children under 5.</>}
        {" "}Slots are in licensed full-time programs and are not openings; part-day programs are not counted.
        {!!data.schoolAgeSlots && <> Left out: {data.schoolAgeSlots.toLocaleString()} before- and after-school slots, as reported by {data.centersReportingAges} of {data.centers} centers.</>}
        {" "}Sources: slots, {data.sources.childcareSource}, {data.sources.childcareYear}; children, {data.sources.childrenSource}, {data.sources.childrenYear}.
      </div>
    </div>
  );
}
