/**
 * Environmental History: buried tanks, cleanup letters, street contamination agreements, past uses that call for a
 * closer look, and environmental tickets, from the City's records. A record is not proof that the ground is dirty,
 * and no record is never proof that it is clean.
 */
export interface TankSite {
  address: string; /** 0 on this property, otherwise feet away. */ feet: number;
  /** Tanks the records show put in, and tanks they show taken out or filled in place. The larger count of the City's two lists. */
  put: number; gone: number; filled: number;
  /** "gone": every tank is accounted for. "removal": a removal is on file without a count. "some": part of them. "open": nothing shows a tank being taken out or filled. */
  state: "gone" | "removal" | "some" | "open";
  /** The City last listed a tank here as in use and meeting the rules. */
  inUse: boolean;
  /** The latest year a tank went in, where the record gives one. It matters most where fuel is still sold. */
  newest: number | null;
  products: string[]; first: number | null; last: number | null;
  /** The newest removal or fill-in-place permit or inspection. */
  removalOnFile: number | null;
}
/** An Illinois EPA "No Further Remediation" letter after a leaking tank was cleaned up. */
export interface CleanupLetter { address: string; feet: number; date: string | null; homes: boolean | null; business: boolean | null; voided: boolean; incident: string | null }
export interface EnvironmentNotice { kind: "street" | "thorium"; address: string; feet: number; date: string | null }
export type PastUseKind = "gas" | "dry" | "auto" | "waste" | "leak" | "hazmat" | "dump";
export interface PastUse { kind: PastUseKind; address: string; feet: number; first: number | null; last: number | null }
/** `count`: tickets for the same thing on the same day. */
export interface EnvironmentTicket { count: number; date: string | null; what: string; code: string; outcome: string | null; fine: number | null; ground: boolean }
export interface EnvironmentHistory {
  checkedAt: string; feet: number;
  /** Parts the City's site did not answer for. Never shown as none found. */
  missed: string[];
  tanks: TankSite[]; letters: CleanupLetter[]; notices: EnvironmentNotice[]; uses: PastUse[]; tickets: EnvironmentTicket[];
}

export const USE_NAME: Record<PastUseKind, string> = {
  gas: "Gas station or fueling site", dry: "Dry cleaner", auto: "Auto repair or paint shop", waste: "Waste or recycling site",
  leak: "Leaking tank investigation", hazmat: "Hazardous materials inspection", dump: "Illegal dumping inspection",
};
/** Uses that handled fuel or solvents, so the ground is worth checking. */
const SOIL_USES: PastUseKind[] = ["gas", "dry", "auto", "waste", "leak"];

const list = (words: string[]) => words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
const some = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const years = (first: number | null, last: number | null) => first == null ? "" : first === last || last == null ? String(first) : `${first} to ${last}`;
export const away = (feet: number) => feet === 0 ? "On this property" : `About ${Math.max(10, Math.round(feet / 10) * 10)} ft away`;
export const isHere = (r: { feet: number }) => r.feet === 0;

/** What the City's tank records say, without guessing what is in the ground today. */
export function tankStatus(t: TankSite): string {
  const out = t.gone - t.filled, removal = t.removalOnFile ? ` A removal is on file from ${t.removalOnFile}, without a count.` : "";
  const how = [out && `${out} taken out`, t.filled && `${t.filled} filled in place, so still in the ground`].filter(Boolean).join(" and ");
  if (t.state === "gone") return `${some(t.put, "tank")} on record: ${how}.`;
  if (t.state === "removal") return `Tank removal on file${t.removalOnFile ? ` from ${t.removalOnFile}` : ""}.`;
  if (t.state === "some") return `${some(t.put, "tank")} on record${how ? `: ${how}` : ""}.${removal}`;
  return `${some(t.put, "tank")} on record, ${t.inUse ? `last listed as in use${t.newest ? `. Newest install date on record: ${t.newest}` : ". No install date on record"}` : `nothing showing ${t.put === 1 ? "it was" : "they were"} taken out`}.`;
}
export const letterStatus = (l: CleanupLetter) => l.voided ? "The State's cleanup letter was later voided."
  : l.homes ? "The State signed off on the cleanup, with homes allowed." : l.homes === false && l.business ? "The State signed off on the cleanup for business or industrial use, not homes."
  : "The State signed off on the cleanup. The City's record does not say for which uses.";
export const NOTICE_TEXT: Record<EnvironmentNotice["kind"], string> = {
  street: "An agreement with the City covers contamination left under the street next to this address.",
  thorium: "The City reviewed digging here for thorium, a radioactive material.",
};

export interface EnvironmentFinding { status: "yellow" | "red"; title: string; body: string; sources: string[] }
/**
 * The one environmental point worth a place on the Insight Report, or null. Only records on this property count.
 * Fixed rules, strongest first. `home`: a house or small apartment building, bought to live in or rent.
 */
export function environmentFinding(h: EnvironmentHistory, { home }: { home: boolean }): EnvironmentFinding | null {
  const source = ["Permits & Violations"];
  const next = home
    ? "Ask the seller for the removal paperwork. If there isn't any, have a tank sweep done before you close."
    : "Ask for a Phase I before you close. That's a study of the site's records and a walk-through, and it tells you whether soil testing is needed.";
  const letter = h.letters.find((l) => isHere(l) && !l.voided && l.homes === false && l.business);
  if (letter) return {
    status: home ? "red" : "yellow", title: "The Tank Cleanup Here Was Approved for Business Use, Not Homes",
    body: `A leaking tank was cleaned up here, and the State's letter${letter.date ? ` from ${letter.date.slice(0, 4)}` : ""} covers business or industrial use only. ${home ? "Ask the seller whether a later letter covers homes, and have an environmental attorney read it before you close." : "Adding homes could mean more cleanup and a new letter. Read the letter's conditions before you close, because they stay with the property."}`, sources: source,
  };
  const voided = h.letters.find((l) => isHere(l) && l.voided);
  if (voided) return { status: "red", title: "The State's Cleanup Letter Here Was Voided", body: `A leaking tank was reported here and the State's cleanup letter was later voided. Ask the seller what happened next and whether a new letter was issued. ${home ? "Have an environmental consultant look at it before you close." : next}`, sources: source };
  const tank = h.tanks.find((t) => isHere(t) && (t.state === "some" || t.state === "open"));
  if (tank) {
    const station = tank.inUse || h.uses.some((u) => u.kind === "gas" && isHere(u) && (u.last ?? 0) >= Number(h.checkedAt.slice(0, 4)) - 2);
    if (station) return { status: "yellow", title: "This Site Has Underground Fuel Tanks", body: `The City's records list ${tank.put === 1 ? "an underground tank" : `${tank.put} underground tanks over the years`} here, and the site was in use when last checked. ${tank.newest ? `The newest install date on record is ${tank.newest}. ` : "No install date is on record. "}Tanks have to pass leak tests, so ask the seller for the age of each tank, the latest results, any leak reports and any cleanup letters. ${home ? "Have an environmental consultant look at them before you close." : next}`, sources: source };
    const what = `${tank.products.length ? `${list(tank.products)} ` : ""}tank`;
    return {
      status: "yellow", title: tank.put === 1 ? "An Old Tank May Still Be Buried Here" : "Old Tanks May Still Be Buried Here",
      body: `City records show ${tank.put === 1 ? `an underground ${what}` : `${tank.put} underground ${what}s`} here${tank.first ? `, ${tank.first === tank.last ? `in ${tank.first}` : `from ${years(tank.first, tank.last)}`}` : ""}, and ${tank.state === "open" ? `nothing showing ${tank.put === 1 ? "it was" : "they were"} taken out` : "the records don't show that all of them were taken out"}. ${next}`, sources: source,
    };
  }
  const use = SOIL_USES.map((kind) => h.uses.find((u) => u.kind === kind && isHere(u))).find(Boolean);
  if (use) return {
    status: "yellow", title: use.kind === "leak" ? "The City Looked Into a Leaking Tank Here" : `There Is ${/^[aeiou]/i.test(USE_NAME[use.kind]) ? "an" : "a"} ${USE_NAME[use.kind].replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bOr\b/g, "or")} on Record Here`,
    body: `City inspectors visited ${use.first === use.last ? `in ${use.first}` : `between ${use.first} and ${use.last}`}. Fuel and solvents can soak into the ground, and the owner can end up paying for the cleanup. ${home ? "Ask the seller for any soil reports or cleanup letters before you close." : next}`, sources: source,
  };
  const ok = h.letters.find((l) => isHere(l) && l.homes);
  if (ok) return { status: "yellow", title: "An Old Tank Leak Here Was Cleaned Up & Signed Off", body: `The State's letter${ok.date ? ` from ${ok.date.slice(0, 4)}` : ""} allows homes here. Get a copy, because letters like this can carry conditions that stay with the property, such as keeping pavement in place.`, sources: source };
  return null;
}

/** The records in words, for the AI's evidence. */
export function environmentLines(h: EnvironmentHistory): string[] {
  const at = (r: { address: string; feet: number }) => isHere(r) ? "on this property" : `at ${r.address}, about ${Math.round(r.feet / 10) * 10} ft away`;
  const rows = [
    ...h.tanks.map((t) => `  Underground tanks ${at(t)}${t.products.length ? ` (${list(t.products)})` : ""}${t.first ? `, ${years(t.first, t.last)}` : ""}: ${tankStatus(t)}`),
    ...h.letters.map((l) => `  Leaking tank cleanup ${at(l)}${l.date ? `, letter dated ${l.date}` : ""}: ${letterStatus(l)}`),
    ...h.notices.map((n) => `  ${isHere(n) ? "This property" : `${n.address}, about ${Math.round(n.feet / 10) * 10} ft away`}: ${NOTICE_TEXT[n.kind]}`),
    ...h.uses.map((u) => `  City inspection record ${at(u)}: ${USE_NAME[u.kind].toLowerCase()}, ${years(u.first, u.last)}`),
    ...h.tickets.map((t) => `  Environmental ticket on this property${t.date ? `, ${t.date}` : ""}${t.count > 1 ? `, ${t.count} tickets` : ""}: ${t.what}${t.outcome ? `, ${t.outcome.toLowerCase()}` : ""}`),
  ];
  return ["\nENVIRONMENTAL HISTORY (City of Chicago records):", ...(rows.length ? rows : ["  Nothing found on this property or nearby in the lists that answered."]),
    ...(h.missed.length ? [`  Could not be checked: ${h.missed.join(", ")}.`] : []),
    "  Never say or imply the site is clean or free of contamination: no record only means no record was found. A record is not proof of contamination either. Do not estimate cleanup costs. The City stopped updating its underground tank list, so newer tanks and removals may be missing."];
}
