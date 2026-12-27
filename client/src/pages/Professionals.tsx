import { useQuery } from "@tanstack/react-query";
import { useSearch } from "wouter";
import type { ProfessionalPreview, ProfessionalRecord } from "@shared/professionalRecord";
import { CloserSearchBar } from "@/components/CloserSearchBar";
import { LandingHeader } from "@/components/LandingHeader";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { ProfessionalRecordSection } from "@/components/report/ProfessionalRecordSection";
import { useAuth } from "@/contexts/AuthContext";

interface Answer { preview: ProfessionalPreview; record?: ProfessionalRecord }

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const listed = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** Trades, kinds of work and years. The server does not send the names. */
export function PreviewList({ preview }: { preview: ProfessionalPreview }) {
  const { found, groups, firstYear, lastYear, unchecked } = preview;
  if (!found) {
    return (
      <div className="kyp-body" data-testid="professionals-none">
        {unchecked.length > 0
          ? <><b>Not everything could be checked.</b> We found no professionals so far, but {listed(unchecked)} could not be checked for this address.</>
          : <><b>No professionals on record.</b> Every source answered, and none names anyone who worked on this property.</>}
      </div>
    );
  }
  return (
    <div className="kyp-professional-record kyp-records" data-testid="professionals-preview">
      <div className="kyp-blocks">
        <div className="kyp-block ind"><div className="bv">{found}</div><div className="bl">Professional{found === 1 ? "" : "s"} found</div><div className="bd">names are not shown here</div></div>
        <div className="kyp-block slate"><div className="bv">{groups.length}</div><div className="bl">Profession{groups.length === 1 ? "" : "s"}</div><div className="bd">{groups.map((group) => group.label).join(", ")}</div></div>
        <div className="kyp-block slate"><div className="bv txt">{firstYear === lastYear ? firstYear ?? "—" : `${firstYear}–${lastYear}`}</div><div className="bl">Years Covered</div><div className="bd">earliest and latest record</div></div>
      </div>
      {groups.map((group, index) => (
        <section key={group.label} aria-label={group.label}>
          <KypSubhead subsection={index + 1}><span className="lbl">{group.label}</span><span className="ct">{many(group.rows.length, "name")}</span></KypSubhead>
          <div className="kyp-biz-list pro">
            <Long items={group.rows} noun={group.label.toLowerCase()}>
              {(row, i) => (
                <div className="kyp-biz-card pro" key={i}>
                  <div className="kyp-professional-identity"><b>{row.role}</b><span className="addr">{[...row.work, many(row.records, "record")].join(" · ")}</span></div>
                  <span className="kyp-biz-distance">{row.year || "—"}</span>
                </div>
              )}
            </Long>
          </div>
        </section>
      ))}
      <div className="kyp-src"><p>
        {unchecked.length > 0 && <>{listed(unchecked).replace(/^./, (c) => c.toUpperCase())} could not be fully checked, so more names may be on record. </>}
        A name on a permit shows who was listed for the work, not who finished it. This is a list from public records, not a recommendation. Lenders are not included. Sources: City of Chicago building permits, Cook County Assessor, Cook County Board of Review, Chicago City Clerk and Zoning Board of Appeals.
      </p></div>
    </div>
  );
}

export default function Professionals() {
  const address = new URLSearchParams(useSearch()).get("address") ?? "";
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery<Answer, Error>({
    queryKey: ["/api/professionals/search", address, user?.plan ?? null],
    enabled: !!address, retry: false, staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => {
      const token = localStorage.getItem("kyp_auth_token");
      const res = await fetch("/api/professionals/search", {
        method: "POST", credentials: "include", signal,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ address }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? "The records could not be checked right now. Please try again.");
      return body;
    },
  });
  return (
    <div className="min-h-screen bg-[#faf9f6]">
      <LandingHeader />
      <div className="max-w-[860px] mx-auto px-5 pt-12 pb-24">
        <h1 className="font-serif font-normal text-[clamp(32px,5vw,52px)] leading-[1.04] text-[#141414] text-center m-0">Who Worked on This Property?</h1>
        <p className="font-body text-[16px] text-[#565651] text-center max-w-[56ch] mx-auto mt-3 mb-6">
          Contractors, architects, engineers, permit expediters and attorneys named in the public record of a Chicago property. See what is on record first.
        </p>
        <div className="relative z-10"><CloserSearchBar variant="light" page="professionals" to="/professionals" action="Check the record" key={address} /></div>
        {address && <div className="mt-10 bg-white border border-[#e7e5df] rounded-[14px] p-5 sm:p-7">
          <h2 className="font-serif font-normal text-[24px] text-[#141414] m-0 mb-4">{address}</h2>
          {isLoading && <div className="kyp-body" role="status">Checking permits, zoning and tax appeal records. This can take a few seconds.</div>}
          {error && <div className="kyp-body" role="alert">{error.message}</div>}
          {data && (data.record && data.preview.found > 0 ? <ProfessionalRecordSection data={data.record} /> : <PreviewList preview={data.preview} />)}
        </div>}
      </div>
    </div>
  );
}
