import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EnvironmentHistory } from "@shared/environmentHistory";

(globalThis as any).React = React;

const empty: EnvironmentHistory = { checkedAt: "2026-12-28T00:00:00Z", feet: 330, missed: [], tanks: [], letters: [], notices: [], uses: [], tickets: [] };
const show = async (data: EnvironmentHistory | null) => { const { EnvironmentHistoryPanel } = await import("./EnvironmentHistoryPanel"); return renderToStaticMarkup(<EnvironmentHistoryPanel data={data} isLoading={false} subsection={5} />); };
test("none found is never called clean", async () => {
  assert.match(await show(empty), /does not mean the ground is clean/);
  assert.match(await show({ ...empty, missed: ["underground tanks"] }), /Could not be checked: underground tanks/);
  assert.match(await show(null), /could not be checked/);
});
test("this property and next door are shown apart", async () => {
  const use = { kind: "dry" as const, address: "104 W Sample St", first: 2002, last: 2005 };
  const html = await show({ ...empty, uses: [{ ...use, feet: 0 }, { ...use, feet: 73 }] });
  assert.equal(html.match(/environment-here/g)?.length, 1);
  assert.match(html, /About 70 ft away/);
});
