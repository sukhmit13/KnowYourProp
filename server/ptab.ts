import { PTAB_SEARCH, type PtabCase } from "../shared/ptabAppeals";
import { DEFAULT_DAYS, remember } from "./sharedCache";

export type Page = (path: string) => Promise<{ status: number; location: string; html: string }>;
const page: Page = async (path) => {
  const response = await fetch(PTAB_SEARCH + path, { redirect: "manual", headers: { "User-Agent": "property-report-site/1.0" }, signal: AbortSignal.timeout(15_000) });
  return { status: response.status, location: response.headers.get("location") ?? "", html: response.status === 200 ? await response.text() : "" };
};
const words = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "|").replace(/&nbsp;/g, " ").replace(/[\s|]*\|[\s|]*/g, "|");
const dashed = (pin: string) => pin.replace(/^(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3-$4-$5");

/** Every case on file for one PIN, newest first. The pages also name the owner and attorney, which are never read. */
export async function findPtabCases(pin: string, get: Page = page): Promise<PtabCase[]> {
  const dash = dashed(pin), list = await get(`PropertyPIN.asp?PropPin=${dash}`);
  // PTAB answers a PIN without a case by sending the reader to its "no appeal on file" page.
  if (list.status === 302 && /Error\.asp\?PropPIN=/i.test(list.location)) return [];
  if (list.status !== 200 || !list.html.includes(`Filings For Property ${dash}`)) throw new Error(`PTAB search answered ${list.status}`);
  const dockets = Array.from(new Set(words(list.html).match(/\b(?:19|20)\d\d-\d{3,}(?=\|)/g) ?? []));
  if (!dockets.length) throw new Error("PTAB case list could not be read");
  const cases: PtabCase[] = [];
  for (let i = 0; i < dockets.length; i += 3) cases.push(...await Promise.all(dockets.slice(i, i + 3).map(async (docket) => {
    const detail = await get(`PropertyDetails.asp?proppin=${dash}&docketno=${docket}`), text = words(detail.html);
    if (detail.status !== 200 || !text.includes(`PIN No:|${dash}|`)) throw new Error(`PTAB case answered ${detail.status}`);
    const total = (label: string) => { const m = text.match(new RegExp(`${label} Total:\\|([\\d,]+)\\|`)); return m ? Number(m[1].replace(/,/g, "")) : null; };
    const day = text.match(/Close Date:\|(\d{1,2})\/(\d{1,2})\/(\d{4})\|/);
    return {
      taxYear: Number(docket.slice(0, 4)), docket, boardTotal: total("BOR"), stateTotal: total("PTAB"),
      closed: day ? `${day[3]}-${day[1].padStart(2, "0")}-${day[2].padStart(2, "0")}` : null,
      reason: text.match(/Reason Closed:\|([^|:]+)\|/)?.[1].trim() || null,
    };
  })));
  return cases.sort((a, b) => b.taxYear - a.taxYear || b.docket.localeCompare(a.docket));
}

/** Saved for everyone for two weeks. Null when PTAB could not be read, which is never kept. */
export const getPtabCases = (pin: string): Promise<PtabCase[] | null> =>
  remember("ptab-1", pin, DEFAULT_DAYS, () => findPtabCases(pin)).catch((error) => { console.warn("[ptab]", error.message); return null; });
