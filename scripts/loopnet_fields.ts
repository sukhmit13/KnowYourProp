/**
 * Shows how LoopNet's answer is laid out, from the lookup already paid for. Starts nothing new and changes nothing.
 * Needs APIFY_API_TOKEN.  npx tsx scripts/loopnet_fields.ts
 */
const PERSONAL = /broker|agent|contact|phone|email|photo|image|logo|description|highlight|video|media/i;
const SHOP = { lat: 41.9033, lon: -87.6764 };
const short = (v: unknown) => { const t = JSON.stringify(v) ?? "nothing"; return t.length > 110 ? `${t.slice(0, 110)}…` : t; };
const kind = (v: unknown) => v === null || v === "" ? "empty" : Array.isArray(v) ? "list" : typeof v;

/** Every field with its path. Lists show their first entry, since the rest are laid out the same way. */
function* fields(value: any, path = "", depth = 0): Generator<[string, unknown]> {
  for (const [name, v] of Object.entries(value ?? {})) {
    if (PERSONAL.test(name)) continue;
    const at = path ? `${path}.${name}` : name;
    if (Array.isArray(v) && v[0] && typeof v[0] === "object" && depth < 3) { yield [`${at} (how many)`, v.length]; yield* fields(v[0], `${at}[0]`, depth + 1); }
    else if (v && typeof v === "object" && !Array.isArray(v) && depth < 3) yield* fields(v, at, depth + 1);
    else yield [at, v];
  }
}

function miles(lat: number, lon: number) {
  const rad = Math.PI / 180, a = Math.sin((lat - SHOP.lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(SHOP.lat * rad) * Math.sin((lon - SHOP.lon) * rad / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a));
}

async function main() {
  if (!process.env.APIFY_API_TOKEN) throw new Error("Missing APIFY_API_TOKEN");
  const res = await fetch("https://api.apify.com/v2/acts/memo23~apify-loopnet-search-cheerio/runs/last/dataset/items?status=SUCCEEDED&limit=1000", {
    headers: { Authorization: `Bearer ${process.env.APIFY_API_TOKEN}` }, signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Apify answered ${res.status}`);
  const items = await res.json() as any[];
  const seen = new Map<string, { kinds: Record<string, number>; samples: string[] }>();
  for (const item of items) for (const [name, v] of Array.from(fields(item))) {
    const f = seen.get(name) ?? { kinds: {}, samples: [] }, k = kind(v), s = short(v);
    f.kinds[k] = (f.kinds[k] ?? 0) + 1;
    if (k !== "empty" && f.samples.length < 3 && !f.samples.includes(s)) f.samples.push(s);
    seen.set(name, f);
  }
  console.log(`${items.length} listings\n\nFIELDS`);
  Array.from(seen).slice(0, 170).forEach(([name, f]) => console.log(`${name} | ${Object.entries(f.kinds).map(([k, n]) => `${k} ${n}`).join(", ")} | ${f.samples.join(" ; ")}`));
  const away = items.map((i) => ({ i, d: typeof (i.lat ?? i.latitude) === "number" ? miles(i.lat ?? i.latitude, i.lon ?? i.longitude) : null }));
  console.log(`\nHOW CLOSE TO 1941 W DIVISION\nwithin 0.5 mi ${away.filter((x) => x.d != null && x.d <= 0.5).length}, within 0.75 mi ${away.filter((x) => x.d != null && x.d <= 0.75).length}, no map point ${away.filter((x) => x.d == null).length}`);
  console.log("\nADDRESS | MILES | PRICE | NUMBER | SIZE");
  for (const { i, d } of away) console.log(`${short(i.address)} | ${d?.toFixed(2) ?? "-"} | ${short(i.price)} | ${short(i.priceNumeric)} | ${short(i.squareFootage ?? i.buildingSize)}`);
}
main().then(() => process.exit(0), (error) => { console.error((error as Error).message); process.exit(1); });
