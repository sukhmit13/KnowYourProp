import { useEffect } from "react";

/** Browsers name a saved PDF after the page's title, so the title carries the address. */
export function reportTitle(address: string | null | undefined, kind: "Report" | "Insight Report" = "Report"): string | null {
  const parts = (address ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  // A unit can sit after the first comma. The city, state and ZIP are left out.
  const unit = parts[1] && /^(unit|apt|apartment|suite|ste|#)/i.test(parts[1]) ? ` ${parts[1]}` : "";
  const place = `${parts[0]}${unit}`.replace(/\./g, "").replace(/\s+/g, " ").split(" ")
    .map((word) => /^([NSEW]|NE|NW|SE|SW)$/i.test(word) || /^\d+[a-z]$/i.test(word) ? word.toUpperCase()
      : word.toLowerCase().replace(/(^|[-#'’])([a-z])/g, (_, before, letter) => before + letter.toUpperCase()));
  return `KnowYourProp ${kind} - ${place.join(" ")}`;
}

export function useReportTitle(address: string | null | undefined, kind?: "Report" | "Insight Report") {
  const title = reportTitle(address, kind);
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = title;
    return () => { document.title = before; };
  }, [title]);
}
