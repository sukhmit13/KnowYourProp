import type { KeptList, ListFile } from "./keptLists";

/** Time on the Council and roll-call attendance for each sitting alderperson, from the City Clerk's own records. */
const CLERK = "https://api.chicityclerkelms.chicago.gov";
const QUORUM = 26;
const DAY = 86_400_000;

interface Vote { voterName: string; vote: string; personId: string }
export interface CouncilMeeting { date: string; status: string | null; attendance: { votes: Vote[] }[] | null }
export interface AlderRecord { name: string; yearsInOffice: string; present: number; meetings: number; attendance: string }

/** Council terms start on the third Monday of May after the election: 2011, 2015, 2019, 2023... */
export function termStart(now: Date): string {
  const start = (year: number) => { const may = new Date(Date.UTC(year, 4, 1)); return new Date(Date.UTC(year, 4, 15 + ((8 - may.getUTCDay()) % 7))).toISOString().slice(0, 10); };
  let year = 2011 + 4 * Math.floor((now.getUTCFullYear() - 2011) / 4);
  if (start(year) > now.toISOString().slice(0, 10)) year -= 4;
  return start(year);
}

/** The meeting's roll call. A cancelled meeting, or a sitting opened only to recess, is not one anybody missed. */
const rollCall = (m: CouncilMeeting) => m.status === "Cancelled" ? undefined
  : m.attendance?.find((a) => a.votes.filter((v) => v.vote !== "Absent").length >= QUORUM)?.votes;

export function sortAlderRecords(people: any[], meetings: CouncilMeeting[], now: Date): Record<string, ListFile> {
  const since = termStart(now);
  const held = meetings.filter((m) => Date.parse(m.date) < now.getTime()).sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((m) => { const votes = rollCall(m); return votes ? [{ date: m.date.slice(0, 10), votes: new Map(votes.map((v) => [String(v.personId).toUpperCase(), v.vote])) }] : []; });
  if (held.length < 100) throw new Error(`the Clerk returned only ${held.length} Council roll calls`);
  const wards: Record<string, AlderRecord> = {};
  for (const p of people) {
    const ward = String(Number(p.ward));
    if (!p.isActive || !(Number(ward) >= 1 && Number(ward) <= 50)) continue;
    const id = String(p.personId).toUpperCase();
    const first = held.find((m) => m.votes.has(id))?.date;
    const term = held.filter((m) => m.date >= since && m.votes.has(id));
    if (!first || !term.length) continue;
    // New members' names reach the roll a few meetings after they are sworn in.
    const sworn = termStart(new Date(first));
    const start = Date.parse(first) - Date.parse(sworn) < 60 * DAY ? sworn : first;
    const years = Math.floor((now.getTime() - Date.parse(start)) / (365.25 * DAY));
    const present = term.filter((m) => m.votes.get(id) !== "Absent").length;
    wards[ward] = {
      name: p.displayName.trim(), present, meetings: term.length, attendance: `${Math.round((present / term.length) * 100)}%`,
      // The Clerk's roll calls begin in 2011, so anyone on the first one has served at least that long.
      yearsInOffice: first === held[0].date ? `${years}+` : years < 1 ? "< 1" : String(years),
    };
  }
  if (Object.keys(wards).length < 40) throw new Error(`the Clerk's records matched only ${Object.keys(wards).length} wards`);
  return { "alderperson_record.json": { generatedAt: now.toISOString(), since, wards } };
}

async function get(path: string): Promise<any> {
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetch(`${CLERK}${path}`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`City Clerk HTTP ${res.status}`);
      return await res.json();
    } catch (err) { if (tries === 3) throw err; }
  }
}
async function all(path: string): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data } = await get(`${path}top=100&skip=${rows.length}`);
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

export const ALDER_RECORD: KeptList = {
  key: "alder-record-v1", files: ["alderperson_record.json"], days: 14,
  build: async () => {
    const now = new Date();
    const [people, meetings] = await Promise.all([all("/person?"), all(`/meeting?sort=date%20desc&filter=${encodeURIComponent("body eq 'City Council'")}&`)]);
    const past = meetings.filter((m) => Date.parse(m.date) < now.getTime());
    const full: CouncilMeeting[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (next < past.length) full.push(await get(`/meeting/${past[next++].meetingId}`)); }));
    return sortAlderRecords(people, full, now);
  },
};
