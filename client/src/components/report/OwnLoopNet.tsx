import { daysListed, spanText, type OwnListing, type OwnListings } from "@shared/leaseMarket";

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const rate = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

function asking(l: OwnListing) {
  if (l.kind === "sale") return l.price ? `asking $${l.price.toLocaleString("en-US")}` : "price not listed";
  return l.rent ? `asking ${spanText(l.rent, rate)}/sf/yr` : "price not listed";
}

/** This property's own LoopNet listings, dated. Kept apart from the status above it: LoopNet is one site, and one more claim. */
export function OwnLoopNet({ own, failed }: { own?: OwnListings; failed?: boolean }) {
  if (!own) return <div className="kyp-lstat" data-testid="own-loopnet"><b>LoopNet</b><span>{failed ? "Could not be checked." : "Checking for this property."}</span></div>;
  const parts = [["sale", own.sale], ["lease", own.lease]] as const;
  const quiet = parts.filter(([kind, one]) => !own.listings.some((l) => l.kind === kind) && !(one.checkedAt && own.listings.length)).map(([kind, one]) =>
    one.checkedAt ? `Not listed for ${kind} there on ${day(one.checkedAt)}.` : one.pending ? `Checking for ${kind}.` : `Listings for ${kind} could not be checked.`);
  return <div data-testid="own-loopnet">
    {own.listings.map((l) => {
      const seen = own[l.kind].checkedAt, days = daysListed(l.onMarket, seen);
      return <div className="kyp-lstat" key={l.id}>
        <span className="kyp-pill ind">{l.condo ? `Condo in this building for ${l.kind}` : `For ${l.kind}`} on LoopNet</span>
        <span>{[asking(l), l.size && `${spanText(l.size, (n) => n.toLocaleString("en-US"))} sf`, days != null && `${days.toLocaleString("en-US")} day${days === 1 ? "" : "s"} on market, since ${day(l.onMarket!)}`].filter(Boolean).join(" · ")}</span>
        <span>{l.matchedBy === "pin" ? "matched by PIN" : `listed as ${l.address}`}{seen && ` · seen ${day(seen)}`}</span>
        {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer">LoopNet ↗</a>}
      </div>;
    })}
    {quiet.length > 0 && <div className="kyp-lstat"><b>LoopNet</b><span>{quiet.join(" ")} {quiet.some((q) => q.startsWith("Not")) && "It could still be listed elsewhere or offered privately."}</span></div>}
  </div>;
}
