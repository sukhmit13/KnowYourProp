/** Finds anything in an open report, in the browser. No AI and no outside call. */
export interface SearchEntry {
  kind: "section" | "part" | "content";
  sectionId: string;
  /** What the result says, and for a section also what else people call it. */
  text: string;
  section: string;
  words?: string;
  removed?: boolean;
  element?: HTMLElement;
}

/** Everyday words for a section, beside its own name. */
const SECTION_WORDS: Record<string, string> = {
  ownership: "owner who owns deed sale history sold liens mortgage debt foreclosure lis pendens lawsuit court judgment title loan llc",
  propertyTax: "taxes tax bill treasurer assessment assessed value exemption homeowner senior appeal reassessment unpaid",
  countyRecord: "building size square feet square footage sq ft lot size land year built age bedrooms bathrooms units basement garage pin assessor landmark demolition delay historic district register",
  zoning: "allowed uses permitted what can i open special use parking height far floor area setback rezoning upzoning downzoning variance variation zoning board zba ordinance alderman council",
  potential: "build add units density coach house adu addition far floor area new construction feasibility",
  incentives: "grants grant tax credit tif sbif opportunity zone funding money rebates free money solar loan program",
  transit: "train l bus metra subway commute walk station parking traffic ridership cta",
  crime: "safety safe crime theft robbery shooting police danger burglary",
  businessLicenses: "past businesses previous tenant license what was here",
  rentalMarket: "rent rents rental lease airbnb short term rental vacation rental section 8 hud tenant landlord income apartment",
  valuation: "cash flow cap rate noi worth value estimate comps comparable sales profit return investment dscr",
  listing: "for sale for lease asking price list price broker agent on the market redfin zillow",
  permits: "violations building code permit inspection complaint citation contractor renovation work done construction",
  analysis: "my project use analysis competition competitors similar businesses customers",
  newBusinessLicenses: "openings opened new restaurant new store competitors retail",
  market: "mortgage lender bank interest rate loan approval heloc refinance",
  businessLending: "sba loan 504 7a lender bank financing business startup equipment buy a building buy a business day care restaurant credit union",
  proximity: "grocery hospital pharmacy park library amenities walkable vacant buildings railroad expressway noise lake airport restaurants restaurant michelin james beard food mural art gallery landmarks nightlife",
  schools: "school elementary high school daycare day care childcare preschool cps kids children education",
  development: "new construction developers building permits nearby condos going up proposed projects",
  people: "demographics population income age race language households voting election politics residents who lives here jobs",
  news: "news articles stories press coverage headlines",
  professionals: "architect contractor attorney lawyer plumber electrician roofer who worked warranty expediter",
};
/** Everyday words for a part of a section, matched on the part's own heading. */
const PART_WORDS: Array<[RegExp, string]> = [
  [/historic status/i, "landmark demolition delay historic district register"], [/zoning history/i, "rezoning upzoning downzoning variance variation zoning board zba ordinance alderman council"], [/title claims|liens|court/i, "liens foreclosure lis pendens lawsuit judgment"], [/debt on title/i, "mortgage loan lien owed"],
  [/rents? nearby|rental history/i, "rent rental asking rent apartment"], [/short-term/i, "airbnb vrbo vacation rental rent"],
  [/commercial leases/i, "rent storefront office space loopnet"], [/exemption/i, "homeowner senior freeze"],
  [/market position|lenders|borrowing|funded/i, "mortgage bank lender interest rate"], [/childcare/i, "daycare day care preschool"],
  [/building violations|hearings/i, "code violation citation inspection"], [/daytime/i, "jobs workers employment"],
];

export const plain = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const SMALL = new Set(["the", "a", "an", "of", "in", "on", "at", "for", "to", "is", "are", "and", "my", "this"]);

/** The words asked for. Small words are dropped unless they are all there is. */
export function queryWords(query: string): string[] {
  const all = plain(query).split(" ").filter(Boolean);
  const kept = all.filter(word => !SMALL.has(word));
  return kept.length ? kept : all;
}
const stem = (word: string) => word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word;
/** Every word starts some word of the text: "rent" finds "rental", not "parent". */
const hasAll = (text: string, words: string[]) => { const padded = ` ${text}`; return words.every(word => padded.includes(` ${stem(word)}`)); };

const PER_SECTION = 3, MOST = 30;

export function searchReport(entries: SearchEntry[], query: string): { results: SearchEntry[]; more: number } {
  const words = queryWords(query);
  if (!words.length) return { results: entries.filter(entry => entry.kind === "section"), more: 0 };
  const scored: Array<{ entry: SearchEntry; score: number }> = [];
  for (const entry of entries) {
    const text = plain(entry.text);
    const own = hasAll(text, words);
    const alias = entry.kind === "section" ? `${SECTION_WORDS[entry.sectionId] ?? ""} ${plain(entry.words ?? "")}`
      : entry.kind === "part" ? PART_WORDS.filter(([name]) => name.test(entry.text)).map(([, more]) => more).join(" ") : "";
    if (own) scored.push({ entry, score: entry.kind === "section" ? 0 : entry.kind === "part" ? 1 : 4 });
    else if (alias && hasAll(alias, words)) scored.push({ entry, score: entry.kind === "part" ? 2 : 3 });
  }
  scored.sort((a, b) => a.score - b.score);
  const perSection = new Map<string, number>();
  const kept = scored.filter(({ entry }) => {
    if (entry.kind !== "content") return true;
    const n = (perSection.get(entry.sectionId) ?? 0) + 1;
    perSection.set(entry.sectionId, n);
    return n <= PER_SECTION;
  });
  return { results: kept.slice(0, MOST).map(({ entry }) => entry), more: scored.length - Math.min(kept.length, MOST) };
}

/** The part of a long line around the first match. */
export function snippet(text: string, query: string, length = 110): string {
  if (text.length <= length) return text;
  const at = Math.max(0, text.toLowerCase().search(new RegExp(`\\b${queryWords(query)[0] ?? ""}`)));
  const from = Math.max(0, Math.min(at - 30, text.length - length));
  return `${from ? "…" : ""}${text.slice(from, from + length).trim()}${from + length < text.length ? "…" : ""}`;
}

const BLOCK = "tr,li,p,summary,h2,h3,h4,h5,.row,div";
const SKIP = "script,style,svg,select,textarea,.kyp-subhead,.kyp-src,.kyp-biz-loading";
const clean = (element: Element) => {
  // Words in neighboring cells need a space between them.
  const parts: string[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (!walker.currentNode.parentElement?.closest("script,style,svg")) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
};
const LONGEST_LINE = 220;

export interface SearchSection { id: string; title: string; words?: string; removed?: boolean }

/** Reads the report page as it is now, closed sections included. */
export function readReport(sections: SearchSection[]): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const { id, title, words, removed } of sections) {
    entries.push({ kind: "section", sectionId: id, text: title, section: title, words, removed });
    const body = removed ? null : document.querySelector(`#section-${CSS.escape(id)} > .kyp-accbody`);
    if (!body) continue;
    body.querySelectorAll<HTMLElement>(".kyp-subhead .lbl").forEach(element =>
      entries.push({ kind: "part", sectionId: id, text: clean(element), section: title, element }));
    const found: SearchEntry[] = [];
    const seen = new Set<string>(), done = new Set<Element>();
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const from = walker.currentNode.parentElement;
      if (!walker.currentNode.nodeValue?.trim() || !from || from.closest(SKIP)) continue;
      let block = from.closest<HTMLElement>(BLOCK);
      if (!block || block === body || done.has(block)) continue;
      done.add(block);
      let text = clean(block);
      // A lone label says little, so take the row around it.
      while (text.length < 45 && block.parentElement && block.parentElement !== body) {
        const around = clean(block.parentElement);
        if (around.length > LONGEST_LINE) break;
        block = block.parentElement; text = around; done.add(block);
      }
      if (text.length < 3 || seen.has(text)) continue;
      seen.add(text);
      found.push({ kind: "content", sectionId: id, text, section: title, element: block });
    }
    // A line that already sits inside another short line would only repeat it.
    const lines = new Set(found.filter(entry => entry.text.length <= LONGEST_LINE).map(entry => entry.element));
    for (const entry of found) {
      let up = entry.element!.parentElement;
      while (up && up !== body && !lines.has(up)) up = up.parentElement;
      if (!up || up === body) entries.push(entry);
    }
  }
  return entries;
}

/** Sections that still have something loading. */
export const stillLoading = (sections: SearchSection[]) => sections.filter(({ id, removed }) =>
  !removed && !!document.querySelector(`#section-${CSS.escape(id)} > .kyp-accbody :is(.kyp-biz-loading,.animate-pulse)`)).map(({ title }) => title);

const onScreen = (element: Element | undefined | null) => !!element?.isConnected && element.getClientRects().length > 0;

/** Opens whatever hides one result, then goes to it. The section itself must already be opening. */
export function goToResult(entry: SearchEntry, tries = 14) {
  const row = document.getElementById(`section-${entry.sectionId}`);
  if (entry.kind === "section") {
    window.setTimeout(() => row?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    return;
  }
  const pressed = new Set<Element>();
  const attempt = (left: number) => {
    // Opening a list can redraw its rows, so find the same words again.
    const target = onScreen(entry.element) ? entry.element
      : Array.from(row?.querySelectorAll<HTMLElement>(entry.element?.tagName ?? "div") ?? []).find(item => onScreen(item) && clean(item) === entry.text);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("kyp-target-found");
      window.setTimeout(() => target.classList.remove("kyp-target-found"), 4000);
      return;
    }
    if (!left) return row?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (row && !row.querySelector(":scope > .kyp-accbody.closed")) {
      for (let up = entry.element?.parentElement; up && up !== row; up = up.parentElement) {
        if (up instanceof HTMLDetailsElement && !up.open) { up.open = true; continue; }
        const button = Array.from(up.querySelectorAll<HTMLElement>('button,[role="button"]')).find(item =>
          onScreen(item) && !pressed.has(item) && (/^show all/i.test(item.textContent?.trim() ?? "") || item.dataset.reveals !== undefined && item.getAttribute("aria-expanded") === "false"));
        if (button) { pressed.add(button); button.click(); break; }
      }
    }
    window.setTimeout(() => attempt(left - 1), 150);
  };
  window.setTimeout(() => attempt(tries), 80);
}
