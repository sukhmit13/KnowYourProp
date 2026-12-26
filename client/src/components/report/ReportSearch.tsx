import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { goToResult, readReport, searchReport, snippet, stillLoading, type SearchEntry, type SearchSection } from "@/lib/reportSearch";
import { cn } from "@/lib/utils";

/** Reads the page while it is open, so results fill in as sections finish loading. */
export function ReportSearch({ sections, loading, onOpenSection, onClose }: {
  sections: SearchSection[];
  loading: string[];
  onOpenSection: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const latest = useRef(sections);
  latest.current = sections;
  const [page, setPage] = useState<{ entries: SearchEntry[]; loading: string[] }>({ entries: [], loading: [] });
  useEffect(() => {
    const read = () => setPage({ entries: readReport(latest.current), loading: stillLoading(latest.current) });
    read();
    const timer = window.setInterval(read, 3000);
    return () => window.clearInterval(timer);
  }, []);
  const { results, more } = useMemo(() => searchReport(page.entries, query), [page.entries, query]);
  const waiting = Array.from(new Set([...loading, ...page.loading]));
  const picked = Math.min(at, Math.max(0, results.length - 1));
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [picked]);
  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    onClose();
    onOpenSection(entry.sectionId);
    goToResult(entry);
  };
  return (
    <div className="kyp-find no-print" data-testid="section-search-overlay">
      <div className="shade" onClick={onClose} />
      <div className="box" role="dialog" aria-modal="true" aria-label="Search this report">
        <div className="ask">
          <Search aria-hidden="true" />
          <input autoFocus value={query} placeholder="Search anything, like rent, foreclosure or a business name"
            role="combobox" aria-expanded="true" aria-controls="kyp-find-list" aria-activedescendant={results.length ? `kyp-find-${picked}` : undefined}
            onChange={(e) => { setQuery(e.target.value); setAt(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "Enter") { e.preventDefault(); go(results[picked]); }
              else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, Math.min(results.length - 1, picked + (e.key === "ArrowDown" ? 1 : -1)))); }
            }}
            data-testid="input-section-search" />
          <button type="button" onClick={onClose} aria-label="Close search"><X aria-hidden="true" /></button>
        </div>
        <div className="found" id="kyp-find-list" role="listbox" ref={list}>
          {results.map((entry, i) => (
            <button type="button" key={i} id={`kyp-find-${i}`} role="option" aria-selected={i === picked} className={cn(i === picked && "on")}
              onClick={() => go(entry)} data-testid={`item-section-search-${i}`}>
              <b>{entry.kind === "content" ? snippet(entry.text, query) : entry.text}</b>
              <small>{entry.removed ? "Removed from your report. Select to put it back" : entry.kind === "section" ? "Section" : `in ${entry.section}`}</small>
            </button>
          ))}
          {!results.length && <p data-testid="text-search-none">{waiting.length ? "Nothing found yet. Some sections are still loading." : "Nothing in this report matches."}</p>}
        </div>
        {(waiting.length > 0 || more > 0) && <div className="foot" role="status">
          {more > 0 && <span>{more} more {more === 1 ? "match" : "matches"}. Add a word to narrow it down.</span>}
          {waiting.length > 0 && <span data-testid="text-search-loading">Still loading: {waiting.slice(0, 3).join(", ")}{waiting.length > 3 ? ` and ${waiting.length - 3} more` : ""}. Results fill in as they finish.</span>}
        </div>}
      </div>
    </div>
  );
}
