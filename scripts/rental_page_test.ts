/**
 * Can Claude's page reader open these rental pages, and does a search limited to rental sites find an address? Prints both and the cost. Nothing is saved.
 *   npx tsx scripts/rental_page_test.ts "1234 N Sample Ave" https://site.com/page https://site.com/page
 */
import Anthropic from "@anthropic-ai/sdk";
import { dollarsFor } from "../server/newsReport";
import { usageCost } from "../server/newsSearch";
import { pagesOpened } from "../server/rentalAds";

const [address, ...urls] = process.argv.slice(2), model = process.env.RENTAL_AD_MODEL || "claude-haiku-5-5";
if (!address || !urls.length) { console.error("Give an address in quotes, then one or more page links."); process.exit(1); }
const client = new Anthropic();
let dollars = 0;
const ask = async (content: string, tool: object) => {
  const reply: any = await client.messages.stream({ model, max_tokens: 1_000, messages: [{ role: "user", content }], tools: [tool] as any }).finalMessage();
  dollars += dollarsFor(model, usageCost(reply.usage, 0));
  return reply;
};
const house = address.match(/^\d+/)?.[0] ?? address;

async function openPage(url: string) {
  try {
    const reply = await ask(`Open this page with web_fetch, then reply with the one word: done\n${url}`, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 1, max_content_tokens: 10_000 });
    const page = pagesOpened(reply)[0], result = reply.content.find((b: any) => b.type === "web_fetch_tool_result");
    if (!page) { console.log(`NOT OPENED ${url}\n  ${result?.content?.error_code ?? "the page reader was not used"}`); return; }
    const amounts = (page.text.match(/\$\d[\d,]*/g) ?? []).slice(0, 5).join(" ") || "none";
    console.log(`OPENED ${url}\n  ${page.text.length} characters, ${page.text.includes(house) ? "names" : "does not name"} house number ${house}, amounts: ${amounts}, says "no longer available": ${/no longer available/i.test(page.text) ? "yes" : "no"}`);
  } catch (err: any) { console.log(`NOT OPENED ${url}\n  ${err?.message}`); }
}

async function searchRentalSites() {
  try {
    const reply = await ask(`Run this web search, word for word, then reply with the one word: done\n${address} Chicago for rent`, { type: "web_search_20250305", name: "web_search", max_uses: 1, allowed_domains: ["domu.com", "renthop.com", "apartmentlist.com"] });
    const result = reply.content.find((b: any) => b.type === "web_search_tool_result");
    const lines = Array.isArray(result?.content) ? result.content.map((r: any) => `  ${r.url}`).join("\n") || "  nothing" : `  failed: ${result?.content?.error_code ?? "no search was made"}`;
    console.log(`SEARCH OF RENTAL SITES ONLY\n${lines}`);
  } catch (err: any) { console.log(`SEARCH OF RENTAL SITES ONLY\n  failed: ${err?.message}`); }
}

await Promise.all([...urls.map(openPage), searchRentalSites()]);
console.log(`\nAbout $${dollars.toFixed(3)}.`);
process.exit(0);
