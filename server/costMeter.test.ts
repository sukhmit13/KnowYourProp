import test from "node:test";
import assert from "node:assert/strict";
import { kindOf, metered, usageIn, type MeterLine } from "./costMeter";

test("paid requests are counted without the address or key, and answers pass through untouched", async () => {
  const lines: MeterLine[] = [];
  const answer = 'data: {"model":"m-1","usage":{"input_tokens":10,"output_tokens":1}}\ndata: {"usage":{"input_tokens":40,"output_tokens":9,"server_tool_use":{"web_search_requests":2}}}';
  const ask = metered((async () => new Response(answer)) as any, (line) => lines.push(line));
  assert.equal(await (await ask("https://api.anthropic.com/v1/messages")).text(), answer);
  await ask("https://api.rentcast.io/v1/listings/rental/long-term?address=12%20N%20Sample%20St&key=secret");
  await ask("https://data.cityofchicago.org/resource/x.json");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(lines.length, 2);
  assert.doesNotMatch(JSON.stringify(lines), /Sample|secret/);
  const ai = lines.find((l) => l.model)!;
  assert.deepEqual([ai.input, ai.output, ai.searches], [40, 9, 2]);
  assert.equal(kindOf("/geocoding/v5/12%20N%20Sample.json"), "/geocoding/v5/*");
  assert.equal(usageIn('{"cache_read_input_tokens":5}').input, 0);
});
