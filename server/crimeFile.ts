const CITY = "https://data.cityofchicago.org/resource";
/** Reports of the last year, block by block. The other file goes back to 2001 and carries the community area. */
export const LAST_YEAR = "x2n5-8w5q", HISTORY = "ijzp-q8t2";
export async function ask(file: string, query: Record<string, string>, ms = 30_000): Promise<any[]> {
  const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [`$${k}`, v]));
  const res = await fetch(`${CITY}/${file}.json?${params}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from the City's crime file`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("The City's crime file sent something unexpected");
  return rows;
}
