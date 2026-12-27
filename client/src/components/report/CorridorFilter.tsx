import React, { useState } from "react";

/** null: everything. "any": anything on a major corridor. Otherwise one street. */
export type CorridorPick = null | "any" | string;
type OnStreet = { mainStreet?: string | null };
export const isOn = (item: OnStreet, pick: CorridorPick) => !pick || (pick === "any" ? !!item.mainStreet : item.mainStreet === pick);
export const corridorWords = (pick: CorridorPick) => !pick ? "" : pick === "any" ? " · major corridors only" : ` · ${pick} only`;

/** Streets with something on them, busiest first. */
export function streetCounts(items: OnStreet[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const { mainStreet } of items) if (mainStreet) counts.set(mainStreet, (counts.get(mainStreet) ?? 0) + 1);
  return Array.from(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export const CorridorTag = ({ street }: { street?: string | null }) => street ? <span className="kyp-corridor on" data-testid="corridor-tag">Major corridor · {street}</span> : null;

const FIRST = 6;
/** Narrows a list to what is on the major corridors nearby, or on one of them. Nothing shows when no item is on one. */
export function CorridorFilter({ items, pick, onPick }: { items: OnStreet[]; pick: CorridorPick; onPick: (pick: CorridorPick) => void }) {
  const [all, setAll] = useState(false);
  const streets = streetCounts(items), on = streets.reduce((sum, [, count]) => sum + count, 0);
  if (!on && !pick) return null;
  const shown = all ? streets : streets.filter(([name], i) => i < FIRST || name === pick);
  const button = (value: CorridorPick, label: string, count: number) => <button key={label} type="button" className={`kyp-biz-filter${pick === value ? " active" : ""}`} aria-pressed={pick === value} onClick={() => onPick(value)}><span>{label}</span><b>{count.toLocaleString("en-US")}</b></button>;
  return <div className="kyp-biz kyp-corridorpick no-print" data-testid="corridor-filter">
    <div className="kyp-biz-filter-row" role="group" aria-label="Filter by major corridor">
      {button(null, "Everywhere", items.length)}{button("any", "On a major corridor", on)}
    </div>
    {pick && <div className="kyp-biz-filter-row" role="group" aria-label="Choose a corridor">
      {shown.map(([name, count]) => button(name, name, count))}
      {shown.length < streets.length && <button type="button" className="kyp-biz-filter" onClick={() => setAll(true)}><span>{streets.length - shown.length} more</span></button>}
    </div>}
  </div>;
}
export const CORRIDOR_SOURCE = "A major corridor is a street the City's map classes as arterial or collector, or one of its named shopping streets.";
