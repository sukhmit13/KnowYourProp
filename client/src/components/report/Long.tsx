import React, { useEffect, useRef, useState, type ReactNode } from "react";

const FIRST = 5;

/** The first five, then "Show all". Print always gets every one. */
export function Long<T>({ items, noun, children }: { items: T[]; noun: string; children: (item: T, i: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const rest = useRef<HTMLDivElement>(null);
  // A link to a record past the first five shows them all.
  useEffect(() => {
    const show = (event: Event) => {
      const ids = [(event as CustomEvent<string | string[]>).detail].flat();
      if (ids.some(id => rest.current?.querySelector(`#${CSS.escape(id)}`))) setAll(true);
    };
    window.addEventListener("kyp-reveal-anchor", show);
    return () => window.removeEventListener("kyp-reveal-anchor", show);
  }, []);
  return <>
    {items.slice(0, all ? undefined : FIRST).map(children)}
    {!all && items.length > FIRST && <div ref={rest} className="hidden print:block">{items.slice(FIRST).map((item, i) => children(item, i + FIRST))}</div>}
    {items.length > FIRST && <button type="button" className="kyp-morelink no-print" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? `Show first ${FIRST} ↑` : `Show all ${items.length} ${noun} →`}</button>}
  </>;
}
