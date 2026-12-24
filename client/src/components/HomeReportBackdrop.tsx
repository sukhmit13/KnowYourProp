import reportPage from "@/assets/report-backdrop.jpg";

/**
 * A blurred picture of a real report page (with its sidebar), shown behind the
 * signed-in search bar. Retake it if the report layout changes noticeably.
 */
export default function HomeReportBackdrop() {
  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none select-none"
      aria-hidden="true"
      data-testid="home-report-backdrop"
    >
      <img src={reportPage} alt="" className="h-full w-full object-cover object-left-top blur-[5px] scale-[1.02]" />
    </div>
  );
}
