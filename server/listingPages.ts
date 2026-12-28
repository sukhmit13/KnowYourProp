// Opening a listing page, not only reading its preview in the search results.

/** These refuse automated reads or do not allow copying. They are searched, never opened. */
const NOT_OPENED = ["redfin.com", "zillow.com", "trulia.com", "realtor.com", "homes.com", "loopnet.com", "crexi.com"];
export const openPages = (uses: number) => ({ type: "web_fetch_20250910", name: "web_fetch", max_uses: uses, max_content_tokens: 10_000, blocked_domains: NOT_OPENED });

export const OPEN_PAGES_RULE = `
- You can open pages with web_fetch. Open the brokerage or MLS-feed page about this property (Compass, @properties, Baird & Warner, Coldwell Banker, eXp, Century 21, MyStateMLS and others) and read its status, price, description, sizes and taxes there. ${NOT_OPENED.join(", ")} cannot be opened: use what their search results show. A page that cannot be opened is not proof that a home is off the market.`;

/** One question that may search, open pages and pause in between. Every turn's blocks come back together. */
export async function askWithPages(send: (messages: any[]) => Promise<any>, prompt: string): Promise<any> {
  const messages: any[] = [{ role: "user", content: prompt }], content: any[] = [];
  const usage = { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 0, web_fetch_requests: 0 } };
  let last: any;
  for (let turn = 0; turn < 3; turn++) {
    last = await send(messages);
    content.push(...last.content);
    usage.input_tokens += last.usage?.input_tokens ?? 0;
    usage.output_tokens += last.usage?.output_tokens ?? 0;
    usage.server_tool_use.web_search_requests += last.usage?.server_tool_use?.web_search_requests ?? 0;
    usage.server_tool_use.web_fetch_requests += last.usage?.server_tool_use?.web_fetch_requests ?? 0;
    if (last.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: last.content });
  }
  return { ...last, content, usage };
}
