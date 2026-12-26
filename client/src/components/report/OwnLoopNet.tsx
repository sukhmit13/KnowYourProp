import { daysListed, spanText, type OwnListing, type OwnListings } from "@shared/leaseMarket";

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const rate = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

function asking(l: OwnListing) {
  if (l.kind === "sale") return l.price ? `asking $${l.price.toLocaleString("en-US")}` : "price not listed";
  return l.rent ? `asking ${spanText(l.rent, rate)}/sf/yr` : "price not listed";
}

const onMarket = (l: OwnListing, seen: string | null) => {
  const days = daysListed(l.onMarket, seen);
  return days == null ? null : `${days.toLocaleString("en-US")} day${days === 1 ? "" : "s"} on market, since ${day(l.onMarket!)}`;
};
/** The building's own sale listing. A condo in it is a different property. */
const saleOf = (own?: OwnListings) => own?.listings.find((l) => l.kind === "sale" && !l.condo);

/** The same sale on LoopNet, inside the status line the home listing sites already filled: one listing, two sources. */
export function AlsoOnLoopNet({ own }: { own?: OwnListings }) {
  const sale = saleOf(own), seen = own?.sale.checkedAt ?? null;
  if (!sale) return null;
  return <span data-testid="also-on-loopnet"><b>Also on LoopNet:</b> {[asking(sale), onMarket(sale, seen), seen && `seen ${day(seen)}`].filter(Boolean).join(" · ")}{sale.url && <> <a href={sale.url} target="_blank" rel="noopener noreferrer">LoopNet ↗</a></>}</span>;
}

/** This property's own LoopNet listings, dated. Kept apart from the status above it: LoopNet is one site, and one more claim. */
export function OwnLoopNet({ own, failed, saleShownBelow }: { own?: OwnListings; failed?: boolean; saleShownBelow?: boolean }) {
  if (!own) return <div className="kyp-lstat" data-testid="own-loopnet"><b>LoopNet</b><span>{failed ? "Could not be checked." : "Checking for this property."}</span></div>;
  const parts = [["sale", own.sale], ["lease", own.lease]] as const, merged = saleShownBelow ? saleOf(own) : undefined;
  const quiet = parts.flatMap(([kind, one]) => {
    if (!one || own.listings.some((l) => l.kind === kind) || (one.checkedAt && own.listings.length)) return [];
    return one.checkedAt ? `Not listed for ${kind} there on ${day(one.checkedAt)}.` : one.pending ? `Checking for ${kind}.` : `Listings for ${kind} could not be checked.`;
  });
  return <div data-testid="own-loopnet">
    {own.listings.filter((l) => l !== merged).map((l) => {
      const seen = own[l.kind]?.checkedAt ?? null;
      return <div className="kyp-lstat" key={l.id}>
        <span className="kyp-pill ind">{l.condo ? `Condo in this building for ${l.kind}` : `For ${l.kind}`} on LoopNet</span>
        <span>{[asking(l), l.size && `${spanText(l.size, (n) => n.toLocaleString("en-US"))} sf`, onMarket(l, seen)].filter(Boolean).join(" · ")}</span>
        <span>{l.matchedBy === "pin" ? "matched by PIN" : `listed as ${l.address}`}{seen && ` · seen ${day(seen)}`}</span>
        {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer">LoopNet ↗</a>}
      </div>;
    })}
    {quiet.length > 0 && <div className="kyp-lstat"><b>LoopNet</b><span>{quiet.join(" ")} {quiet.some((q) => q.startsWith("Not")) && "It could still be listed elsewhere or offered privately."}</span></div>}
  </div>;
}
