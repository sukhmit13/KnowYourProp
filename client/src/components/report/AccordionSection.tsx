import React, { createContext, useContext, useEffect, useRef, type ReactNode, type HTMLAttributes } from "react";
import { X } from "lucide-react";
import { UPDATE_NOTES } from "@shared/updateNotes";

export type AccVerdict = "good" | "watch" | "stop" | "context";
const VCLASS: Record<AccVerdict, string> = { good: "g", watch: "o", stop: "r", context: "c" };

export const SectionNumberContext = createContext<number | null>(null);

export function buildSubsectionNumbers(headings: Array<[string, boolean]>): Record<string, number> {
  return headings.reduce<Record<string, number>>((numbers, [key, rendered]) => {
    if (rendered) numbers[key] = Object.keys(numbers).length + 1;
    return numbers;
  }, {});
}

interface KypSubheadProps extends HTMLAttributes<HTMLDivElement> {
  subsection?: number;
  children: ReactNode;
}

export function KypSubhead({ subsection, children, className, ...props }: KypSubheadProps) {
  const sectionNumber = useContext(SectionNumberContext);
  const number = sectionNumber != null && subsection != null
    ? `${String(sectionNumber).padStart(2, "0")}.${subsection}`
    : null;

  return (
    <div {...props} className={["kyp-subhead", subsection === 1 && "first", className].filter(Boolean).join(" ")}>
      {number && <span className="n">{number}</span>}
      {children}
    </div>
  );
}

export interface AccordionSectionProps {
  index: number;               // 1-based visual position (renders "01", "02", …)
  id: string;                  // stable row id (also DOM id `section-${id}`)
  order: number;               // CSS flex order — rows reorder without moving JSX
  eyebrow: string;
  takeaway: ReactNode;         // finding one-liner, or summary fallback
  verdict: AccVerdict;
  badge?: string;
  badgeTone?: "g" | "o" | "c" | "r" | "indigo";
  collapsible?: boolean;
  info?: string;
  open: boolean;
  onToggle: () => void;
  off?: boolean;               // user hid this section (dimmed, collapsed)
  onToggleOff?: () => void;
  dragHandlers?: HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
  dragging?: boolean;
  over?: boolean;
  children: ReactNode;
}

export function AccordionSection({
  index, id, order, eyebrow, takeaway, verdict, badge, badgeTone, info,
  open, onToggle, off, onToggleOff, dragHandlers, dragging, over, children,
  collapsible = true,
}: AccordionSectionProps) {
  const v = VCLASS[verdict];
  const cls = ["kyp-accrow", v, !collapsible && "static", off && "removed", dragging && "dragrow", over && "overrow"]
    .filter(Boolean).join(" ");
  const bodyOpen = collapsible && open && !off;
  // When the reader opens a section, start them at its heading. Only a click or
  // key press does this; Expand All, printing and deep links keep their own scroll.
  const rowRef = useRef<HTMLDivElement>(null);
  const openedByReader = useRef(false);
  const toggle = () => { openedByReader.current = !bodyOpen; onToggle(); };
  useEffect(() => {
    if (!bodyOpen || !openedByReader.current) return;
    openedByReader.current = false;
    // Wait a frame so the browser's own scroll adjustment happens first.
    const frame = requestAnimationFrame(() => rowRef.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [bodyOpen]);

  return (
    <div ref={rowRef} className={cls} id={`section-${id}`} data-testid={`accsec-${id}`} style={{ order }} {...dragHandlers}>
      <div
        className="kyp-acchd"
        data-print-keep
        data-testid={id === "listing" ? "trigger-listing-snapshot" : undefined}
        title={info}
        {...(collapsible ? {
          onClick: toggle,
          role: "button" as const,
          tabIndex: 0,
          onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggle();
            }
          },
          "aria-expanded": bodyOpen,
        } : {})}
      >
        <span className="drag" title="Drag to re-rank" onClick={(e) => e.stopPropagation()}>⠿</span>
        <span className="num">{String(index).padStart(2, "0")}</span>
        <div className="mid">
          <span className="eb">{eyebrow}</span>
          <span className="tk">{takeaway}</span>
        </div>
        <span className={`badge ${badge?.trim() ? badgeTone ?? v : "c"}`}>
          {badge?.trim() ? badge : "Not checked"}
        </span>
        {onToggleOff && (
          <span
            className="ico"
            title="Remove from my report"
            aria-label={`Remove ${eyebrow} from my report`}
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); onToggleOff(); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onToggleOff(); } }}
            data-testid={`acchide-${id}`}
          >
            <X />
          </span>
        )}
      </div>
      {collapsible && (
        <SectionNumberContext.Provider value={index}>
          <div className={`kyp-accbody${bodyOpen ? "" : " closed"}`}>{children}{UPDATE_NOTES[id] && <p className="kyp-updates" data-testid={`updates-${id}`}><b>How often this updates:</b> {UPDATE_NOTES[id]}</p>}</div>
        </SectionNumberContext.Provider>
      )}
    </div>
  );
}
