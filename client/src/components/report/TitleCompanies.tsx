import React from "react";
import type { Closing } from "@shared/titleCompany";
import { MapLink } from "./MapLink";

const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Who handled each past closing, from the State's sale filings. The same companies are listed in Professional Record. */
export function TitleCompanies({ sales }: { sales?: Array<{ saleDate?: string | null; closing?: Closing | null; recordUrl?: string | null }> | null }) {
  if (!sales) return null;
  const filed = sales.filter((s) => s.saleDate && s.closing).sort((a, b) => b.saleDate!.localeCompare(a.saleDate!));
  const named = filed.filter((s) => s.closing!.company), newest = filed[0];
  return (
    <div className="kyp-titleco" data-testid="title-companies">
      <span className="tlab">Title company</span>
      <div>
        {named.map((s) => <p key={s.saleDate!}><MapLink at={[s.closing!.company]}><b>{s.closing!.company}</b></MapLink> handled the {day(s.saleDate!)} sale{s.closing!.escrow ? `, escrow number ${s.closing!.escrow}` : ""}.{s.closing!.byNumber && " Recognized by the format of its escrow number. The filing itself does not name the company."}</p>)}
        {newest && !newest.closing!.company && <p>The State's filing for the {day(newest.saleDate!)} sale does not name one.{newest.closing!.escrow && ` Its escrow number is ${newest.closing!.escrow}.`}</p>}
        {!filed.length && <p>None on record. The State's sale filings, which can name one, go back to 2014.</p>}
      </div>
    </div>
  );
}
