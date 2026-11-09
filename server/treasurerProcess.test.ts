import assert from "node:assert/strict";
import test from "node:test";
import { retrieveTreasurerBill, runTreasurerProcess, TreasurerLookupError } from "./treasurerProcess";

const child = (code: string, timeout = 3000) => {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  return runTreasurerProcess(process.execPath, ["-e", code], env, timeout);
};

test("verified child results are delivered, while empty/error/nonzero output fails explicitly", async () => {
  const valid = { success: true, bodyText: "verified county bill" };
  assert.deepEqual(await child(`console.log(${JSON.stringify(JSON.stringify(valid))})`), valid);
  await assert.rejects(child("console.log('{}')"), /empty_result/);
  await assert.rejects(child("console.log('not json')"), /invalid_output/);
  await assert.rejects(child("console.log(JSON.stringify({error:'private detail',errorCode:'stage_timeout',stage:'bill_section'}))"),
    error => error instanceof TreasurerLookupError && error.code === "stage_timeout" && !error.message.includes("private detail"));
  await assert.rejects(child("process.exit(1)"), /process_failed/);
});

test("a hung scraper is killed at the deadline rather than returning an empty success", async () => {
  const start = Date.now();
  await assert.rejects(child("setInterval(()=>{},1000)", 150), /deadline_exceeded/);
  assert.ok(Date.now() - start < 2000);
});

test("a transient failure or unparsed page gets one recovery attempt", async () => {
  for (const throws of [true, false]) {
    let calls = 0;
    const failures: number[] = [];
    const result = await retrieveTreasurerBill(async () => {
      calls++;
      if (calls === 1 && throws) throw new TreasurerLookupError("stage_timeout", "form_submission");
      return calls === 1 ? { years: [] } : { years: [2025] };
    }, value => value.years.length > 0, (_, number) => failures.push(number));
    assert.deepEqual(result.years, [2025]);
    assert.equal(calls, 2);
    assert.deepEqual(failures, [1]);
  }
});

test("permanent failure cannot become successful completion or trigger unbounded retries", async () => {
  let calls = 0;
  await assert.rejects(retrieveTreasurerBill(async () => {
    calls++;
    throw new TreasurerLookupError("county_response_failed", "form_submission");
  }, () => true, () => {}), /county_response_failed/);
  assert.equal(calls, 2);
});

test("successful retrieval does not pay for an unnecessary retry", async () => {
  let calls = 0;
  const result = await retrieveTreasurerBill(async () => { calls++; return 1; }, value => value > 0, () => {});
  assert.equal(result, 1);
  assert.equal(calls, 1);
});
