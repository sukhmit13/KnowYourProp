/** What was taken out of this report. Its owner can put it back; someone reading a shared link is told what is missing. */
export function RemovedSections({ sections, onRestore }: {
  sections: { id: string; title: string }[];
  onRestore?: (ids: string[]) => void;
}) {
  if (!sections.length) return null;
  if (!onRestore) return (
    <p className="kyp-removed note" data-testid="removed-sections">
      The person who shared this report left out: {sections.map((s) => s.title).join(", ")}.
    </p>
  );
  return (
    <div className="kyp-removed no-print" data-testid="removed-sections">
      <div className="hd"><b>Removed sections</b><span>Not on this page, in print or in shared links.</span>
        {sections.length > 1 && <button type="button" onClick={() => onRestore(sections.map((s) => s.id))} data-testid="restore-all">Add all back</button>}
      </div>
      <ul>{sections.map((s) => (
        <li key={s.id}>{s.title}<button type="button" aria-label={`Add back ${s.title}`} onClick={() => onRestore([s.id])} data-testid={`restore-${s.id}`}>Add back</button></li>
      ))}</ul>
    </div>
  );
}
