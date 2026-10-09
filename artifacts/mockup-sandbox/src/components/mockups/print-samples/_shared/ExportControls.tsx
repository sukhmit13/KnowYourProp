import { useEffect, useRef } from "react";
import { allIds, groups, SAMPLE_NOTICE } from "./sampleData";

function GroupCheck({ checked, mixed, label, onChange }: {
  checked: boolean; mixed: boolean; label: string; onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = mixed; }, [mixed]);
  return <label className="sample-group-label"><input ref={ref} type="checkbox"
    aria-label={`Include ${label}`} checked={checked} onChange={onChange} />{label}</label>;
}

export function ExportControls({ selected, setSelected, format }: {
  selected: string[]; setSelected: (ids: string[]) => void; format: string;
}) {
  const toggle = (id: string) => setSelected(selected.includes(id)
    ? selected.filter(x => x !== id) : [...selected, id]);
  const chapters = groups.filter(g => g.children.some(c => selected.includes(c.id))).length;
  return <aside className="sample-controls" aria-label="Sample export settings">
    <style>{`
      .sample-controls{font-family:Inter,Arial,sans-serif;background:#fff;border:1px solid #e7e5df;border-radius:12px;padding:24px;width:285px;flex-shrink:0;color:#141414}
      .sample-controls h2{font-size:18px;font-weight:650;margin:0 0 8px}
      .sample-controls p{font-size:12px;line-height:1.55;color:#6b6b65;margin:0 0 18px}
      .sample-controls input{accent-color:#2b3a9e;width:15px;height:15px;flex-shrink:0}
      .sample-controls button{cursor:pointer;font-family:inherit}
      .sample-controls .sample-tools{display:flex;gap:14px;margin-bottom:20px}
      .sample-tools button{border:0;background:none;color:#2b3a9e;font-size:12px;padding:0;text-decoration:underline;text-underline-offset:3px}
      .sample-group{border-top:1px solid #e7e5df;padding:14px 0}
      .sample-group-label{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:600;cursor:pointer}
      .sample-child{display:flex;align-items:center;gap:8px;font-size:12px;padding-left:23px;margin-top:11px;cursor:pointer;color:#565651}
      .sample-print-button{border:0;border-radius:7px;background:#2b3a9e;color:#fff;padding:12px;width:100%;font-size:13px;font-weight:600;margin-top:12px}
      .sample-print-button:disabled{opacity:.4;cursor:not-allowed}
      .sample-summary{font-size:11px;color:#565651;margin:14px 0}
      .sample-locked{font-size:11px;background:#f4f2ec;padding:10px;border-radius:5px;line-height:1.5;color:#565651}
      .sample-insight{font-size:11px;color:#8b8a84;padding:12px 0}
      @media(max-width:900px){.sample-controls{width:auto}}
      @media print{.sample-controls,.sample-screen-only{display:none!important}}
    `}</style>
    <h2>Build your export</h2>
    <p>{format}. Choose sections or individual subsections. This is an interactive design sample.</p>
    <div className="sample-tools"><button onClick={() => setSelected([...allIds])}>Select all</button>
      <button onClick={() => setSelected([])}>Clear all</button></div>
    {groups.map(group => {
      const ids = group.children.map(c => c.id);
      const count = ids.filter(id => selected.includes(id)).length;
      return <div className="sample-group" key={group.id}>
        <GroupCheck checked={count === ids.length} mixed={count > 0 && count < ids.length}
          label={group.label} onChange={() => setSelected(count === ids.length
            ? selected.filter(id => !ids.includes(id)) : [...new Set([...selected, ...ids])])} />
        {group.children.map(child => <label className="sample-child" key={child.id}>
          <input type="checkbox" aria-label={`Include ${child.label}`} checked={selected.includes(child.id)}
            onChange={() => toggle(child.id)} />{child.label}</label>)}
      </div>;
    })}
    <div className="sample-insight">Project Insight · excluded while its prompt is being revised.</div>
    <div className="sample-locked">Source notes, assumptions, and sample disclosures stay attached to included content.</div>
    <div className="sample-summary" aria-live="polite">{selected.length} of {allIds.length} subsections · {chapters + 1} {format === "Consultant report" ? "pages" : "slides"} including cover</div>
    <button className="sample-print-button" disabled={!selected.length} onClick={() => window.print()}>Print selected sample</button>
    <p style={{ marginTop: 12, marginBottom: 0 }}>{SAMPLE_NOTICE}</p>
  </aside>;
}
