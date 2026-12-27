import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { lookupName, watchReport, type ReportTiming } from "./reportTiming";

test("lookups get readable names", () => {
  assert.equal(lookupName(["/api/debt-snapshot", "17061230450000"]), "debt snapshot");
  assert.equal(lookupName(["/api/runs", 568, "crime-takeaway"]), "crime takeaway");
  assert.equal(lookupName(["/api/runs", 568]), "saved report");
});

test("the time is the last new answer, not a repeat check, and it waits for lookups still running", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 0 });
  const client = new QueryClient();
  let seen!: ReportTiming;
  client.setQueryData(["/api/facts"], { a: 1 });
  const stop = watchReport(client, (timing) => { seen = timing; });
  t.mock.timers.tick(4_000);
  client.setQueryData(["/api/crime"], { n: 5 });
  t.mock.timers.tick(20_000);
  client.setQueryData(["/api/liens"], { n: 1 });
  t.mock.timers.tick(5_000);
  client.setQueryData(["/api/liens"], { n: 1 });
  client.setQueryData(["/api/auth/user"], { id: 1 });
  t.mock.timers.tick(30_000);
  assert.deepEqual([seen.lastAt, seen.finished, seen.slowest.map((s) => s.name)], [24_000, false, ["liens", "crime"]]);
  t.mock.timers.tick(30_000);
  assert.deepEqual([seen.lastAt, seen.finished], [24_000, true]);
  const failing = () => client.fetchQuery({ queryKey: ["/api/rent"], retry: false, queryFn: async () => { throw new Error("down"); } }).catch(() => null);
  await failing();
  t.mock.timers.tick(61_000);
  await failing();
  t.mock.timers.tick(1_000);
  assert.deepEqual([seen.lastAt, seen.finished], [89_000, true], "failing again is not a new answer");
  let done!: (v: unknown) => void;
  void client.fetchQuery({ queryKey: ["/api/slow"], queryFn: () => new Promise((resolve) => { done = resolve; }) });
  t.mock.timers.tick(1_000);
  assert.deepEqual([seen.finished, seen.waiting], [false, ["slow"]]);
  done({});
  stop(); client.clear();
});
