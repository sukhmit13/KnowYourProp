
/**
 * Decorative, blurred impression of the sidebar + report shown behind the
 * signed-in search bar so the page doesn't look empty. It is not real data and
 * is hidden from assistive technology.
 */
export default function HomeReportBackdrop() {
  return (
    <div
      className="absolute inset-0 flex overflow-hidden pointer-events-none select-none blur-[5px] opacity-70"
      aria-hidden="true"
      data-testid="home-report-backdrop"
    >
      <aside className="hidden md:flex w-64 shrink-0 flex-col gap-4 border-r border-[#e5e2db] bg-[#fafaf8] p-4">
        <div className="h-12 rounded-[10px] bg-[#2b3a9e]" />
        <div className="h-3 w-28 rounded bg-[#b9b7b0]" />
        <div className="h-9 rounded-lg border border-[#ddd9d0] bg-white" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 rounded-lg border border-[#e5e2db] bg-white p-3">
            <div className="h-3.5 w-4/5 rounded bg-[#55554f]" />
            <div className="h-3 w-2/5 rounded bg-[#c9c7c0]" />
          </div>
        ))}
      </aside>
      <div className="flex-1 min-w-0 bg-white">
        <div className="flex items-center justify-between gap-4 border-b border-[#e5e2db] px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full bg-[#2b3a9e]" />
            <div className="h-7 w-48 sm:w-96 rounded bg-[#2a2a28]" />
          </div>
          <div className="hidden lg:flex gap-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-10 w-32 rounded-lg border border-[#bdbab2]" />)}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 border-b border-[#e5e2db]">
          {["Neighborhood", "Tract", "TIF", "Zoning", "Opp zone"].map((label) => (
            <div key={label} className="border-r border-[#e5e2db] px-5 py-3">
              <div className="font-jbmono text-[10px] uppercase text-[#8b8a84]">{label}</div>
              <div className="mt-2 h-3.5 w-3/4 rounded bg-[#55554f]" />
            </div>
          ))}
        </div>
        <div className="space-y-5 p-6">
          <div className="relative h-72 overflow-hidden rounded-xl border border-[#e5e2db] bg-[#eeece4]">
            <div className="absolute inset-y-0 right-0 w-1/4 bg-[#a9d3ea]" />
            <div className="absolute left-[8%] top-[18%] h-32 w-40 rounded-lg bg-[#c7e3bd]" />
            <div className="absolute left-[34%] top-[28%] h-36 w-52 border-2 border-[#d13b26] bg-[#d13b26]/10" />
            <div className="absolute left-[46%] top-[40%] h-36 w-60 border-2 border-[#2b3a9e] bg-[#2b3a9e]/10" />
            {[20, 45, 70].map((top) => <div key={top} className="absolute inset-x-0 h-1.5 bg-white" style={{ top: `${top}%` }} />)}
            <div className="absolute left-[50%] top-[42%] h-6 w-6 rounded-full bg-[#2b3a9e]" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="h-28 rounded-xl bg-[#4453c4]" />
            <div className="h-28 rounded-xl bg-[#43794a]" />
            <div className="h-28 rounded-xl bg-[#16171b]" />
          </div>
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-11 rounded-lg border border-[#e5e2db] bg-[#fafaf8]" />)}
        </div>
      </div>
    </div>
  );
}
