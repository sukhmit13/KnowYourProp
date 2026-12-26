import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import type { AreaElections } from "../shared/elections";
import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { CHICAGO_BLOCKS, communityShapes, finder } from "./areaIndex";
import { eachLine, fetchAgain } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { LODES_SOURCE, newestYear, readLodes } from "./lodes";

/**
 * Presidential results and statewide ballot questions by community area, counted from the State Board
 * of Elections' precinct file for Chicago. A precinct that crosses a community area line is divided by
 * where its working residents live. The State does not hold results for mayoral elections.
 */
const STATE = "https://www.elections.il.gov";
const FILE = "elections.json";
const PRESIDENTIAL_KEPT = 3, FIRST_QUESTION_YEAR = 2020;

/** The City's precinct map for each period. Precincts were redrawn with the wards. */
const PRECINCT_MAPS: { through: number; id: string }[] = [
  { through: 2021, id: "nvke-umup" }, { through: 2022, id: "ruvz-nczq" }, { through: 2024, id: "6piy-vbxa" }, { through: Infinity, id: "i8fv-xe4b" },
];

type Votes = Record<string, number>;
interface Precinct { registered: number; ballots: number; presidentBallots: number; president: Votes; questions: Record<string, Votes> }
interface Tally { registered: number; ballots: number; dem: number; rep: number; other: number }
export interface Election {
  president: { city: Tally; areas: Record<string, Tally> } | null;
  questions: { text: string; city: { yes: number; no: number }; areas: Record<string, { yes: number; no: number }> }[];
}
interface ElectionsFile extends ListFile { elections: Record<string, Election> }

const NOT_VOTES = /^(under|over) votes$|^no candidate$/i;
/** "Ward 01 Precinct 09" and the City map's ward 1, precinct "9.0" are the same place. */
export const precinctKey = (ward: unknown, precinct: unknown) => `${Number(ward)}-${Number(precinct)}`;

export function precinctCounter() {
  const precincts = new Map<string, Precinct>();
  let at: Record<string, number> | null = null;
  return {
    line(line: string) {
      const cells = line.replace(/^\uFEFF/, "").replace(/^"|"$/g, "").split('","');
      if (!at) {
        at = Object.fromEntries(cells.map((name, i) => [name, i]));
        for (const name of ["CandidateName", "ContestName", "PrecinctName", "Registration", "PartyName", "VoteCount"]) if (!(name in at)) throw new Error(`The State's precinct file has no ${name} column`);
        return;
      }
      // A few write-in totals are given for the whole city, with no precinct.
      if (cells[at.PrecinctName] === "") return;
      const place = cells[at.PrecinctName]?.match(/^Ward (\d+) Precinct (\d+)$/);
      if (!place) throw new Error(`Unreadable precinct: ${cells[at.PrecinctName]}`);
      const key = precinctKey(place[1], place[2]), votes = Number(cells[at.VoteCount]);
      const contest = cells[at.ContestName].replace(/""/g, "").trim(), who = cells[at.CandidateName].trim();
      if (!Number.isFinite(votes)) throw new Error(`Unreadable vote count in ${cells[at.PrecinctName]}`);
      if (!precincts.has(key)) precincts.set(key, { registered: Number(cells[at.Registration]) || 0, ballots: 0, presidentBallots: 0, president: {}, questions: {} });
      const p = precincts.get(key)!;
      const president = /^PRESIDENT AND VICE PRESIDENT/i.test(contest);
      // With blank and spoiled votes this adds up to every ballot. Used where ballots are not listed (2016).
      if (president) p.presidentBallots += votes;
      if (!contest && !who) p.ballots += votes;
      else if (NOT_VOTES.test(who)) return;
      else if (president) {
        const side = /^Democratic/i.test(cells[at.PartyName]) ? "dem" : /^Republican/i.test(cells[at.PartyName]) ? "rep" : "other";
        p.president[side] = (p.president[side] ?? 0) + votes;
      } else if (/^(yes|no)$/i.test(who)) {
        const q = p.questions[contest] ??= {};
        q[who.toLowerCase()] = (q[who.toLowerCase()] ?? 0) + votes;
      }
    },
    precincts,
  };
}

/** For each precinct, the share of its working residents in each community area. */
export function precinctShares(homes: { lat: number; lon: number; people: number }[], precinctAt: (lon: number, lat: number) => string | null, areaAt: (lon: number, lat: number) => string | null) {
  const counts = new Map<string, Map<string, number>>();
  for (const { lat, lon, people } of homes) {
    const precinct = precinctAt(lon, lat), area = precinct && areaAt(lon, lat);
    if (!precinct || !area) continue;
    if (!counts.has(precinct)) counts.set(precinct, new Map());
    // A sliver above zero, so a precinct with no working residents on record is still placed by its blocks.
    counts.get(precinct)!.set(area, (counts.get(precinct)!.get(area) ?? 0) + people + 0.001);
  }
  return new Map(Array.from(counts, ([precinct, areas]) => {
    const all = Array.from(areas.values()).reduce((a, b) => a + b, 0);
    return [precinct, Array.from(areas, ([area, n]) => [area, n / all] as [string, number])] as const;
  }));
}

export function byArea(precincts: Map<string, Precinct>, shares: Map<string, [string, number][]>): Election {
  const none = (): Tally => ({ registered: 0, ballots: 0, dem: 0, rep: 0, other: 0 });
  const city = none(), areas: Record<string, Tally> = {}, questions = new Map<string, Election["questions"][number]>();
  let lost = 0;
  for (const [key, p] of Array.from(precincts)) {
    const where = shares.get(key);
    const ballots = p.ballots || p.presidentBallots;
    if (!where) lost += ballots;
    const add = (to: Tally, part: number) => {
      to.registered += p.registered * part; to.ballots += ballots * part;
      to.dem += (p.president.dem ?? 0) * part; to.rep += (p.president.rep ?? 0) * part; to.other += (p.president.other ?? 0) * part;
    };
    add(city, 1);
    for (const [area, part] of where ?? []) add(areas[area] ??= none(), part);
    for (const [text, v] of Object.entries(p.questions)) {
      if (!questions.has(text)) questions.set(text, { text, city: { yes: 0, no: 0 }, areas: {} });
      const q = questions.get(text)!, count = (to: { yes: number; no: number }, part: number) => { to.yes += (v.yes ?? 0) * part; to.no += (v.no ?? 0) * part; };
      count(q.city, 1);
      for (const [area, part] of where ?? []) count(q.areas[area] ??= { yes: 0, no: 0 }, part);
    }
  }
  if (city.ballots < 100_000) throw new Error(`Only ${city.ballots} ballots in the State's precinct file`);
  if (lost > city.ballots * 0.005) throw new Error(`${lost} ballots are in precincts that are not on the City's map`);
  if (Object.keys(areas).length !== 77) throw new Error(`Only ${Object.keys(areas).length} community areas have votes`);
  return { president: city.dem + city.rep > 0 ? { city, areas } : null, questions: Array.from(questions.values()) };
}

/** The State's number for each November general election it lists. */
async function listed(): Promise<{ id: string; year: number }[]> {
  const res = await fetchAgain(`${STATE}/ElectionOperations/ElectionVoteTotals.aspx`);
  if (!res.ok) throw new Error(`State Board of Elections HTTP ${res.status}`);
  const found = Array.from((await res.text()).matchAll(/<option[^>]*value="(\d+)"[^>]*>\s*(\d{4}) GENERAL ELECTION\s*</g), (m) => ({ id: m[1], year: Number(m[2]) }));
  if (!found.some((e) => e.year === 2024)) throw new Error("The State's list of elections changed its layout");
  return found;
}
const precinctFile = ({ id, year }: { id: string; year: number }) => `${STATE}/Downloads/ElectionOperations/ElectionResults/${id}/${id}-105-CITY%20OF%20CHICAGO-COOK-${year}GE.csv`;

type Homes = Parameters<typeof precinctShares>[0];
async function readHomes(): Promise<Homes> {
  const people = new Map<string, number>(), homes: Homes = [];
  await readLodes(`${LODES_SOURCE}/rac/il_rac_S000_JT00_${await newestYear()}.csv.gz`, ["h_geocode", "C000"], ([block, n]) => { if (block.startsWith("17031")) people.set(block, Number(n)); });
  await readLodes(CHICAGO_BLOCKS.url, ["tabblk2020", ...CHICAGO_BLOCKS.columns], ([block, city, , , lat, lon]) => {
    if (city === CHICAGO_BLOCKS.city) homes.push({ lat: Number(lat), lon: Number(lon), people: people.get(block) ?? 0 });
  });
  return homes;
}

const areaAt = () => finder(communityShapes());
async function count(election: { id: string; year: number }, homes: Homes): Promise<Election> {
  const counter = precinctCounter();
  const map = PRECINCT_MAPS.find((m) => election.year <= m.through)!;
  const [shapes] = await Promise.all([
    fetchAgain(`https://data.cityofchicago.org/resource/${map.id}.geojson?$limit=5000`, {}, { ms: 120_000 }).then((r) => { if (!r.ok) throw new Error(`City precinct map HTTP ${r.status}`); return r.json(); }),
    eachLine(precinctFile(election), counter.line),
  ]);
  const precincts = shapes.features.filter((f: any) => f.geometry).map((shape: any) => ({ id: precinctKey(shape.properties.ward, shape.properties.precinct), shape: turf.feature(shape.geometry) }));
  return byArea(counter.precincts, precinctShares(homes, finder(precincts), areaAt()));
}

function saved(): ElectionsFile | null {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")); } catch { return null; }
}
export const ELECTIONS: KeptList = {
  key: "elections-v1", files: [FILE], days: 30,
  build: async () => {
    const all = await listed(), presidential = all.filter((e) => e.year % 4 === 0).sort((a, b) => b.year - a.year);
    // Certified results do not change, so an election is counted once. The files are about 70 MB each.
    const elections: Record<string, Election> = { ...saved()?.elections };
    let homes: Promise<Homes> | null = null;
    const wanted = all.filter((e) => e.year >= FIRST_QUESTION_YEAR || presidential.slice(0, PRESIDENTIAL_KEPT).includes(e)).filter((e) => !elections[e.year]);
    for (const election of wanted) {
      const there = await fetchAgain(precinctFile(election), { method: "HEAD" });
      if (there.status === 404) continue; // Listed before its precinct results are published.
      if (!there.ok) throw new Error(`State Board of Elections HTTP ${there.status}`);
      elections[election.year] = await count(election, await (homes ??= readHomes()));
    }
    if (Object.values(elections).filter((e) => e.president).length < PRESIDENTIAL_KEPT) throw new Error("Fewer than three presidential elections were counted");
    return { [FILE]: { generatedAt: new Date().toISOString(), elections } };
  },
};

/** The State cuts ballot text at 100 characters, so known questions carry a short name. */
const TITLES: [RegExp, string][] = [
  [/additional 3% tax on income/i, "Extra 3% state tax on income over $1 million (advisory)"],
  [/assisted reproductive treatments/i, "Insurance cover for assisted reproduction (advisory)"],
  [/candidate appearing on the Illinois ballot/i, "Penalties for candidates who interfere with election workers (advisory)"],
  [/Section 25 to Article I /i, "Workers' right to organize and bargain (constitutional amendment)"],
  [/Section 11 to Article IX/i, "Transportation taxes spent only on transportation (constitutional amendment)"],
  [/Section 3 of Article IX/i, "Graduated state income tax (constitutional amendment)"],
];
const round = (value: number) => Math.round(value * 10) / 10;
const pct = (part: number, whole: number) => (whole > 0 ? round((part / whole) * 100) : 0);

let kept: ElectionsFile | null = null;
onListChange(FILE, () => { kept = null; });
export const electionsReady = () => (kept ??= saved()) != null;
export function areaElections(name: string): AreaElections | null {
  kept ??= saved();
  const plain = (text: string) => text.toUpperCase().replace(/[^A-Z]/g, "");
  const number = Object.keys(COMMUNITY_AREA_NAMES).find((n) => plain(COMMUNITY_AREA_NAMES[n]) === plain(name));
  if (!kept || !number) return null;
  const years = Object.entries(kept.elections).map(([year, e]) => ({ year: Number(year), ...e })).sort((a, b) => b.year - a.year);
  const margin = (t: Tally) => { const all = t.dem + t.rep + t.other; return all ? round(((t.dem - t.rep) / all) * 100) : 0; };
  return {
    communityArea: COMMUNITY_AREA_NAMES[number], communityNumber: Number(number), generatedAt: kept.generatedAt,
    presidential: years.flatMap(({ year, president }) => {
      const t = president?.areas[number];
      if (!t) return [];
      const votes = t.dem + t.rep + t.other;
      return [{
        year, democraticPct: pct(t.dem, votes), republicanPct: pct(t.rep, votes), otherPct: pct(t.other, votes),
        margin: margin(t), cityMargin: margin(president!.city), votes: Math.round(votes), turnoutPct: pct(t.ballots, t.registered),
      }];
    }).slice(0, PRESIDENTIAL_KEPT),
    questions: years.flatMap(({ year, questions }) => questions.flatMap((q) => {
      const v = q.areas[number];
      return v ? [{ year, title: TITLES.find(([text]) => text.test(q.text))?.[1] ?? q.text, yesPct: pct(v.yes, v.yes + v.no), cityYesPct: pct(q.city.yes, q.city.yes + q.city.no) }] : [];
    })),
  };
}
