/**
 * While the owner has a report open, every data request carries the report's
 * number. The server then saves its own copy of each answer, and the Insight
 * Report, PDF and chatbot are made from that copy instead of fetching again.
 */
let reportId: number | null = null;
let installed = false;

export function setReportScope(id: number | null) {
  reportId = id;
  if (installed || typeof window === "undefined") return;
  installed = true;
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input !== "string" || !input.startsWith("/api/")) return send(input, init);
    // Market Discovery only answers the owner, so its requests say who is asking even where cookies are blocked.
    if (reportId == null && !/^\/api\/(discovery|contractors)\b/.test(input)) return send(input, init);
    const headers = new Headers(init?.headers);
    if (reportId != null) headers.set("X-Report-Id", String(reportId));
    if (!headers.has("Authorization")) {
      try {
        const token = localStorage.getItem("kyp_auth_token");
        if (token) headers.set("Authorization", `Bearer ${token}`);
      } catch { /* storage blocked: the session cookie still identifies the owner */ }
    }
    return send(input, { ...init, headers });
  };
}
