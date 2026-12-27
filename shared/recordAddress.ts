/** Matching for city records, which write addresses as "2418-28 N MILWAUKEE AVE" or "4201 W 31ST ST / 3101 S KEELER". */
export interface RecordAddress { lo: number; hi: number; dir: string; name: string; suffix: string }

const DIRS: Record<string, string> = { NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", N: "N", S: "S", E: "E", W: "W" };
const SUFFIXES: Record<string, string> = {
  AVENUE: "AVE", AVE: "AVE", AV: "AVE", STREET: "ST", ST: "ST", STR: "ST", BOULEVARD: "BLVD", BLVD: "BLVD", ROAD: "RD", RD: "RD", DRIVE: "DR", DR: "DR",
  PLACE: "PL", PL: "PL", COURT: "CT", CT: "CT", LANE: "LN", LN: "LN", PARKWAY: "PKWY", PKWY: "PKWY", TERRACE: "TER", TER: "TER", WAY: "WAY", HIGHWAY: "HWY", HWY: "HWY",
};
const ALIASES: Record<string, string> = {
  "DR MARTIN LUTHER KING": "KING", "MARTIN LUTHER KING": "KING", "DR MARTIN LUTHER KING JR": "KING", "MARTIN LUTHER KING JR": "KING", "DR MLK JR": "KING", MLK: "KING",
};

function parseOne(part: string): RecordAddress | null {
  const text = part.toUpperCase().replace(/[–—]/g, "-").replace(/\s*-\s*/g, "-").replace(/[.']/g, "").replace(/[^A-Z0-9 -]/g, " ").replace(/\s+/g, " ").trim();
  const m = text.match(/^(\d+)(?:-(\d+))?\s+(.+)$/);
  if (!m) return null;
  const lo = Number(m[1]);
  // "2418-28" means 2418 to 2428.
  let hi = m[2] ? Number(m[2].length < m[1].length ? m[1].slice(0, m[1].length - m[2].length) + m[2] : m[2]) : lo;
  if (hi < lo || hi - lo > 400) hi = lo;
  const words = m[3].split(" ");
  const dir = words.length > 1 && DIRS[words[0]] ? DIRS[words.shift()!] : "";
  const at = words.findIndex((w, i) => i > 0 && SUFFIXES[w]);
  const suffix = at > 0 ? SUFFIXES[words[at]] : "";
  const name = (at > 0 ? words.slice(0, at) : words).join(" ").replace(/\s+(UNIT|APT|SUITE|STE|FL|FLOOR)\b.*$/, "");
  return name ? { lo, hi, dir, name: ALIASES[name] ?? name, suffix } : null;
}

export function parseAddresses(text: string | null | undefined): RecordAddress[] {
  const found: RecordAddress[] = [];
  for (const part of String(text ?? "").replace(/,\s*(CHICAGO|IL)\b.*$/i, "").split(/\s*(?:\/|;|,|&|\band\b)\s*/i)) {
    const one = parseOne(part);
    if (one) found.push(one);
  }
  return found;
}

/** Same building: number inside the range on the same side of the street, and no part that disagrees. */
export function sameAddress(a: RecordAddress, b: RecordAddress): boolean {
  if (a.name !== b.name) return false;
  if (a.dir && b.dir && a.dir !== b.dir) return false;
  if (a.suffix && b.suffix && a.suffix !== b.suffix) return false;
  if (a.lo % 2 !== b.lo % 2) return false;
  return a.lo <= b.hi && b.lo <= a.hi;
}

/** Two written addresses, or lists of them, that name the same building. */
export const atSame = (a: string, b: string) => parseAddresses(a).some((x) => parseAddresses(b).some((y) => sameAddress(x, y)));

export function anyMatch(recorded: string | null | undefined, wanted: string): boolean {
  const target = parseAddresses(wanted)[0];
  return !!target && parseAddresses(recorded).some((r) => sameAddress(r, target));
}

export function pointInRings([x, y]: [number, number], rings: number[][][]): boolean {
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}
