import React, { useState } from "react";
import { listingSnapshotAuthHeaders } from "@/hooks/use-runs";

/** Opens the recorded deed itself. The first request for a deed can take a minute, because it is read from the Recorder. */
export function DeedCopyButton({ runId, docNumber }: { runId: number; docNumber: string }) {
  const [state, setState] = useState<"ready" | "working" | string>("ready");
  const open = async () => {
    setState("working");
    try {
      const res = await fetch(`/api/runs/${runId}/deeds/${encodeURIComponent(docNumber)}`, { credentials: "include", headers: listingSnapshotAuthHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "The deed could not be opened. Please try again.");
      const url = URL.createObjectURL(await res.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: `Deed ${docNumber}.pdf` });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("ready");
    } catch (e) { setState((e as Error).message); }
  };
  return (
    <span className="kyp-fht__flag screen-only" data-testid="deed-copy">
      <button type="button" className="underline" onClick={open} disabled={state === "working"}>{state === "working" ? "Getting the deed, up to a minute" : "Download the deed (PDF)"}</button>
      {state !== "ready" && state !== "working" && <span role="alert"> {state}</span>}
    </span>
  );
}
