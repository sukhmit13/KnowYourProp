/**
 * The report assistant writes links from memory, so each one is opened before it is shown.
 * Only government pages are opened, and a link that does not answer is taken out. The source's name stays.
 */
const OFFICIAL = /^(?:[a-z0-9-]+\.)+gov$/;
export function officialLink(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.port && !url.username && OFFICIAL.test(url.hostname) ? url : null;
  } catch { return null; }
}
const opens = async (url: URL): Promise<boolean> => {
  const stop = AbortSignal.timeout(4_000);
  for (let at: URL | null = url, hops = 0; at && hops < 4; hops++) {
    const res: Response = await fetch(at, { redirect: "manual", signal: stop, headers: { "User-Agent": "property-report-site/1.0" } });
    await res.body?.cancel();
    if (res.status < 300 || res.status > 399) return res.ok;
    const next = res.headers.get("location");
    at = next ? officialLink(new URL(next, at).href) : null;
    // A missing page is often sent to the home page, which does not say what was cited.
    if (at && at.pathname === "/" && url.pathname !== "/") return false;
  }
  return false;
};

const MARKER = /^(:::outside\b.*?)\s+url="([^"]*)"/gm;
export async function keepWorkingLinks(text: string, works: (url: URL) => Promise<boolean> = opens): Promise<string> {
  const links = Array.from(new Set(Array.from(text.matchAll(MARKER)).map((m) => m[2]))).slice(0, 6);
  const good = new Set<string>();
  await Promise.all(links.map(async (link) => { const url = officialLink(link); if (url && await works(url).catch(() => false)) good.add(link); }));
  return text.replace(MARKER, (whole, marker, link) => good.has(link) ? whole : marker);
}
