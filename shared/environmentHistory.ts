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
/** One tank on the State Fire Marshal's list. "filled": left in the ground. "out": out of service, still in the ground. */
export interface StateTank {
  gallons: number | null; product: string | null; status: "use" | "out" | "filled" | "removed" | "unclear" | "never";
  gone: string | null; installed: string | null; walls: "single" | "double" | null; tested: string | null; failed: boolean;
}
export interface StateTankRecord { id: string; tagExpires: string | null; violations: boolean; tanks: StateTank[] }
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
  /** The State's list for this property. Absent on reports saved before it was read. */
  state?: StateTankRecord[];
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
/** The State's current list, tank by tank, in one line. */
export function stateStatus(r: StateTankRecord): string {
  const of = (s: StateTank["status"]) => r.tanks.filter((t) => t.status === s), gone = of("removed"), when = gone.map((t) => t.gone).filter(Boolean).sort() as string[];
  const parts = [of("use").length && `${of("use").length} in use`, of("out").length && `${of("out").length} out of service but still in the ground`, of("filled").length && `${of("filled").length} filled in place and still in the ground`,
    of("unclear").length && `${of("unclear").length} with no clear status`, gone.length && `${gone.length} removed${when.length ? ` (${years(Number(when[0].slice(0, 4)), Number(when[when.length - 1].slice(0, 4)))})` : ""}`].filter(Boolean) as string[];
  return parts.length ? `${some(r.tanks.length, "tank")} on record: ${list(parts)}.` : "Listed with the State, with no tanks on record.";
}
export const stillThere = (h: EnvironmentHistory) => (h.state ?? []).flatMap((r) => r.tanks).filter((t) => t.status !== "removed");
const oldest = (tanks: StateTank[]) => tanks.map((t) => t.installed).filter(Boolean).sort()[0]?.slice(0, 4);
/** "10,000 gal gasoline - regular, in 1977, single wall, last passed a test February 2026" */
export function tankWords(t: StateTank): string {
  const month = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return [t.gallons && `${t.gallons.toLocaleString("en-US")} gallons`, t.product, t.status === "out" ? "out of service" : t.status === "filled" ? "filled in place" : t.status === "use" ? "in use" : null,
    t.installed ? `installed ${t.installed.slice(0, 4)}` : "no install date", t.walls && `${t.walls} wall`, t.failed ? "latest test failed" : t.tested && `last passed a test in ${month(t.tested)}`].filter(Boolean).join(", ");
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
  const left = stillThere(h), live = left.filter((t) => t.status === "use"), signed = h.letters.some((l) => isHere(l) && !l.voided);
  if (live.length) {
    const age = oldest(live), single = live.filter((t) => t.walls === "single").length, bad = live.some((t) => t.failed) || h.state!.some((r) => r.violations);
    return { status: bad ? "red" : "yellow", title: live.some((t) => t.failed) ? "A Fuel Tank Here Failed Its Latest Test" : bad ? "The State Has an Open Violation on the Fuel Tanks Here" : age && Number(h.checkedAt.slice(0, 4)) - Number(age) >= 30 ? `The Oldest Fuel Tank Here Went In in ${age}` : `This Site Has ${live.length === 1 ? "a Working Fuel Tank" : `${live.length} Working Fuel Tanks`}`,
      body: `The State Fire Marshal lists ${some(live.length, "tank")} in use here${age ? `. The oldest went in in ${age}` : ", with no install date"}${single ? `, and ${single === live.length ? (single === 1 ? "it has" : "all of them have") : `${single} of them ${single === 1 ? "has" : "have"}`} a single wall, with no second layer to catch a leak` : ""}. ${bad ? `The State shows ${live.some((t) => t.failed) ? "a failed test" : "an open violation"}, so get it settled before you close. ` : ""}Ask the seller for the latest test results, any leak reports, and whether they've had quotes to replace the tanks. ${home ? "Have an environmental consultant look at them before you close." : next}`, sources: source };
  }
  if (left.length) {
    const filled = left.filter((t) => t.status === "filled").length, one = left.length === 1;
    return { status: "yellow", title: one ? "A Fuel Tank Is Still in the Ground Here" : `${left.length} Fuel Tanks Are Still in the Ground Here`,
      body: `The State Fire Marshal's records show ${filled === left.length ? `${one ? "it was" : "they were"} filled and left in place` : filled ? `${filled} filled and left in place, and ${left.length - filled} out of service or with no clear status` : `${one ? "it is" : "they are"} out of service or ${one ? "has" : "have"} no clear status`}, not taken out. ${signed ? "A leaking tank here was cleaned up and signed off by the State, so read that letter for what it covers. " : "No cleanup letter turned up in the City's records. "}Digging a basement or foundation would mean dealing with ${one ? "it" : "them"}. ${next}`, sources: source };
  }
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
  const removed = (h.state ?? []).flatMap((r) => r.tanks), stateGone = removed.length ? `The State shows ${removed.length === 1 ? "the tank here was" : `all ${removed.length} tanks here were`} taken out. ` : "";
  if (use) return {
    status: "yellow", title: use.kind === "leak" ? "The City Looked Into a Leaking Tank Here" : `There Is ${/^[aeiou]/i.test(USE_NAME[use.kind]) ? "an" : "a"} ${USE_NAME[use.kind].replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bOr\b/g, "or")} on Record Here`,
    body: `${stateGone}City inspectors visited ${use.first === use.last ? `in ${use.first}` : `between ${use.first} and ${use.last}`}. Fuel and solvents can soak into the ground, and the owner can end up paying for the cleanup. ${home ? "Ask the seller for any soil reports or cleanup letters before you close." : next}`, sources: source,
  };
  const ok = h.letters.find((l) => isHere(l) && l.homes);
  if (ok) return { status: "yellow", title: "An Old Tank Leak Here Was Cleaned Up & Signed Off", body: `The State's letter${ok.date ? ` from ${ok.date.slice(0, 4)}` : ""} allows homes here. Get a copy, because letters like this can carry conditions that stay with the property, such as keeping pavement in place.`, sources: source };
  return null;
}

/** The records in words, for the AI's evidence. */
export function environmentLines(h: EnvironmentHistory): string[] {
  const at = (r: { address: string; feet: number }) => isHere(r) ? "on this property" : `at ${r.address}, about ${Math.round(r.feet / 10) * 10} ft away`;
  const rows = [
    ...(h.state ?? []).flatMap((r) => [`  State Fire Marshal's current list, this property: ${stateStatus(r)}${r.violations ? " An open notice of violation is listed." : ""}`, ...r.tanks.filter((t) => t.status !== "removed").map((t) => `    ${tankWords(t)}`)]),
    ...h.tanks.map((t) => `  Underground tanks ${at(t)}${t.products.length ? ` (${list(t.products)})` : ""}${t.first ? `, ${years(t.first, t.last)}` : ""}: ${tankStatus(t)}`),
    ...h.letters.map((l) => `  Leaking tank cleanup ${at(l)}${l.date ? `, letter dated ${l.date}` : ""}: ${letterStatus(l)}`),
    ...h.notices.map((n) => `  ${isHere(n) ? "This property" : `${n.address}, about ${Math.round(n.feet / 10) * 10} ft away`}: ${NOTICE_TEXT[n.kind]}`),
    ...h.uses.map((u) => `  City inspection record ${at(u)}: ${USE_NAME[u.kind].toLowerCase()}, ${years(u.first, u.last)}`),
    ...h.tickets.map((t) => `  Environmental ticket on this property${t.date ? `, ${t.date}` : ""}${t.count > 1 ? `, ${t.count} tickets` : ""}: ${t.what}${t.outcome ? `, ${t.outcome.toLowerCase()}` : ""}`),
  ];
  return ["\nENVIRONMENTAL HISTORY (City of Chicago records, and the State Fire Marshal's tank list):", ...(rows.length ? rows : ["  Nothing found on this property or nearby in the lists that answered."]),
    ...(h.missed.length ? [`  Could not be checked: ${h.missed.join(", ")}.`] : []),
    "  Never say or imply the site is clean or free of contamination: no record only means no record was found. A record is not proof of contamination either. Do not estimate cleanup costs. The City stopped updating its underground tank list; where the State's list and the City's differ, the State's is current."];
}
