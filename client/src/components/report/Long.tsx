import React, { useState, type ReactNode } from "react";

const FIRST = 5;

/** The first five, then "Show all". Print always gets every one. */
export function Long<T>({ items, noun, children }: { items: T[]; noun: string; children: (item: T, i: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  return <>
    {items.slice(0, all ? undefined : FIRST).map(children)}
    {!all && items.length > FIRST && <div className="hidden print:block">{items.slice(FIRST).map((item, i) => children(item, i + FIRST))}</div>}
    {items.length > FIRST && <button type="button" className="kyp-morelink no-print" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? `Show first ${FIRST} ↑` : `Show all ${items.length} ${noun} →`}</button>}
  </>;
}
