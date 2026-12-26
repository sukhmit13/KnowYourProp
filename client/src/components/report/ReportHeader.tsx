import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Link2, Printer, Search, Share, Star } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface HeaderFact {
  key: string;
  label: ReactNode;
  /** Undefined while it loads. */
  value: string | undefined;
  title?: string;
  onOpen?: () => void;
}

export interface HeaderActionProps {
  saved: boolean;
  /** Left out where there is no account to save to, such as a shared link. */
  onSave?: () => void;
  onCopyLink: () => void;
  onPrint: () => void;
  onSearch: () => void;
}

const hint = (text: string, child: ReactNode) => (
  <Tooltip><TooltipTrigger asChild>{child}</TooltipTrigger><TooltipContent side="bottom">{text}</TooltipContent></Tooltip>
);

/** The star and Share, as icons. Each says what it does when pointed at. */
function SaveShare({ saved, onSave, onCopyLink, onPrint, at }: HeaderActionProps & { at: "page" | "bar" }) {
  const id = at === "page" ? "" : "-mobile";
  return (
    <span className="kyp-hd-acts">
      {onSave && hint(saved ? "Remove from your favorites" : "Save to your favorites",
        <button type="button" className={cn("kyp-hd-act", saved && "on")} onClick={onSave} aria-pressed={saved}
          aria-label={saved ? "Saved. Remove from your favorites" : "Save to your favorites"} data-testid={`button-header-favorite${id}`}>
          <Star aria-hidden="true" />
        </button>)}
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button type="button" className="kyp-hd-act" aria-label="Share or print this report" data-testid={`button-share-report${id}`}>
                <Share aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Copy a link, print or save a PDF</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onCopyLink} className="gap-2 cursor-pointer" data-testid={`menu-copy-link${id}`}><Link2 className="w-4 h-4" />Copy Link</DropdownMenuItem>
          <DropdownMenuItem onClick={onPrint} className="gap-2 cursor-pointer" data-testid={`button-print-detail${id}`}><Printer className="w-4 h-4" />Print or Save PDF</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

const SearchButton = ({ onSearch, id }: { onSearch: () => void; id: string }) => hint("Search this report (Ctrl or ⌘ K)",
  <button type="button" className="kyp-hd-search" onClick={onSearch} aria-label="Search this report" data-testid={`button-section-search${id}`}><Search aria-hidden="true" /></button>);

/** The bar across the top of a phone, and of a shared report. */
export function ReportTopBar({ onMenu, note, ...actions }: HeaderActionProps & { onMenu?: () => void; note?: string }) {
  const name = <><Logo size={26} className="shrink-0" /><span>KnowYourProp</span></>;
  return (
    <div className={cn("kyp-topbar no-print", onMenu && "phone")}>
      {onMenu
        ? <button type="button" className="kyp-brand" onClick={onMenu} aria-label="Open the menu" data-testid="button-mobile-menu">{name}<ChevronDown className="chev" aria-hidden="true" /></button>
        : <a className="kyp-brand" href="/">{name}</a>}
      {note && <span className="note">{note}</span>}
      <span className="kyp-hd-bar"><SaveShare {...actions} at="bar" /><SearchButton onSearch={actions.onSearch} id="-mobile" /></span>
    </div>
  );
}

const LARGE = 30, SMALL = 22, LEAST = 12;

/** The whole address on one line, made smaller only when it would not fit. */
function OneLineAddress({ text, small }: { text: string; small: boolean }) {
  const line = useRef<HTMLHeadingElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(LARGE);
  const [wraps, setWraps] = useState(false);
  useLayoutEffect(() => {
    const room = line.current?.parentElement;
    if (!room) return;
    const fit = () => {
      const h = line.current, w = words.current;
      if (!h || !w || !w.offsetWidth) return;
      const others = Array.from(room.children).filter(child => child !== h).reduce((sum, child) => sum + (child as HTMLElement).offsetWidth + 12, 0);
      const free = room.clientWidth - others - (h.offsetWidth - w.offsetWidth);
      const most = small ? SMALL : LARGE;
      const now = parseFloat(getComputedStyle(w).fontSize);
      const fits = Math.floor((free / w.offsetWidth) * now * 10) / 10;
      setWraps(fits < LEAST);
      const next = Math.min(most, Math.max(LEAST, fits));
      if (Math.abs(next - now) > 0.2) setSize(next);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(room);
    document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [text, small, size]);
  return (
    <h1 ref={line} className={cn("kyp-hd-address", wraps && "wraps")} style={{ fontSize: size }} data-testid="text-report-address">
      <i aria-hidden="true" /><span ref={words}>{text}</span>
    </h1>
  );
}

export function ReportHeader({ address, facts, folded, ...actions }: HeaderActionProps & { address: string; facts: HeaderFact[]; folded: boolean }) {
  return (
    <div className={cn("kyp-hd", folded && "folded")}>
      <div className="kyp-hd-row">
        <div className="kyp-hd-left">
          <OneLineAddress text={address} small={folded} />
        </div>
        <span className="hidden md:inline-flex items-center gap-2 no-print">{folded && <SaveShare {...actions} at="page" />}<SearchButton onSearch={actions.onSearch} id="" /></span>
      </div>
      <div className="kyp-hd-fold" aria-hidden={folded || undefined}>
        <div className="kyp-hd-facts">
        <dl className="kyp-hd-grid" data-testid="grid-header-facts">
          {facts.map(({ key, label, value, title, onOpen }) => (
            <div key={key} data-testid={`header-fact-${key}`}>
              <dt>{label}</dt>
              <dd title={title}>{value === undefined ? <Skeleton className="h-5 w-24" />
                : onOpen ? <button type="button" onClick={onOpen} tabIndex={folded ? -1 : undefined}>{value}</button> : value}</dd>
            </div>
          ))}
        </dl>
        {!folded && <span className="kyp-hd-side hidden md:flex no-print"><SaveShare {...actions} at="page" /></span>}
        </div>
      </div>
    </div>
  );
}
