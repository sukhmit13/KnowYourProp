import test from "node:test";
import assert from "node:assert/strict";
import { scrapeListingUrl } from "./listingScraper";

const url = "https://www.redfin.com/IL/Chicago/1-Test-St/home/123";

async function withFetch<T>(reply: () => Response, run: (asked: string[]) => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (input: any) => { asked.push(String(input)); return reply(); }) as typeof fetch;
  try { return await run(asked); } finally { globalThis.fetch = original; }
}

test("a blocked Redfin page gives no data and never goes to a paid service", async () => {
  process.env.SCRAPINGBEE_API_KEY = "stand-in";
  try {
    await withFetch(() => new Response("", { status: 403 }), async (asked) => {
      assert.equal(await scrapeListingUrl(url), null);
      assert.ok(asked.length > 0 && asked.every((u) => new URL(u).hostname === "www.redfin.com"));
    });
  } finally { delete process.env.SCRAPINGBEE_API_KEY; }
});

test("published rents are read, and a floor the listing does not give stays blank", async () => {
  const body = `{}&&${JSON.stringify({ payload: [{ name: "Rent", value: "$1,500" }, { name: "Rent", value: "$1,700" }] })}`.slice(4);
  await withFetch(() => new Response(body), async () => {
    const data = await scrapeListingUrl(url);
    assert.equal(data?.totalAnnualRent, 38_400);
    assert.deepEqual(data?.unitTypes.map((u) => u.floorNumber), [null, null]);
  });
});
