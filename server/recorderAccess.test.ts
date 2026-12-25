import test from "node:test";
import assert from "node:assert/strict";
import { openRecorderBrowser, fetchRecorderPdf } from "./recorderBrowser.mjs";
import { validateRecorderNamePage, validateRecorderSearchPage } from "./recorderSearchValidation.mjs";
import { createRecorderJobBudget } from "./recorderJobBudget";

function fixture() {
  const events: string[] = [];
  const page = { setViewportSize: async () => {} };
  const direct = { newContext: async () => ({ newPage: async () => page }), close: async () => { events.push("direct-close"); } };
  const remote = {
    contexts: () => [{ newPage: async () => page }],
    close: async () => { events.push("remote-close"); },
  };
  const chromium = {
    executablePath: () => "/bin/sh",
    launch: async () => direct,
    connectOverCDP: async () => remote,
  };
  const service = {
    proxy: async (_provider: string, url: string, options: { method: string }) => {
      events.push(`${options.method} ${url}`);
      return { ok: true, status: 200, json: async () => ({ success: true, id: "test-session", cdpUrl: "wss://example.test/session" }) };
    },
  };
  return { events, page, chromium, service };
}

test("working direct access never creates a billed session", async () => {
  const f = fixture();
  const s = await openRecorderBrowser(f.chromium, {}, {
    load: async () => ({ noResults: false }),
    connector: async () => { throw new Error("must not call provider"); },
  });
  assert.equal(s.remote, false);
  await s.close();
  assert.deepEqual(f.events, ["direct-close"]);
});

test("blocked direct access falls back, verifies the page, and deletes the billed session once", async () => {
  const f = fixture();
  let calls = 0;
  const s = await openRecorderBrowser(f.chromium, {}, {
    load: async () => { if (++calls === 1) throw new Error("HTTP 403"); return { noResults: false }; },
    connector: async () => f.service,
  });
  assert.equal(s.remote, true);
  assert.equal(calls, 2);
  await s.close();
  await s.close();
  assert.deepEqual(f.events, ["direct-close", "POST /interact", "remote-close", "DELETE /interact/test-session"]);
});

test("an unverified hosted page also fails and still deletes its session", async () => {
  const f = fixture();
  await assert.rejects(() => openRecorderBrowser(f.chromium, {}, {
    load: async () => { throw new Error("blocked"); },
    connector: async () => f.service,
  }), /blocked/);
  assert.ok(f.events.includes("DELETE /interact/test-session"));
});

test("CDP connection errors do not expose the session token and still clean up", async () => {
  const f = fixture();
  f.chromium.launch = async () => { throw new Error("direct unavailable"); };
  f.chromium.connectOverCDP = async () => { throw new Error("wss://example.test?token=secret"); };
  await assert.rejects(() => openRecorderBrowser(f.chromium, {}, {
    connector: async () => f.service,
  }), error => error instanceof Error && !error.message.includes("secret"));
  assert.ok(f.events.includes("DELETE /interact/test-session"));
});

test("both parcel and owner searches reject block pages and wrong identities", () => {
  const pin = { status: 200, url: "https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=13363060030000", pin: "13363060030000", headers: "Doc Number Doc Recorded", body: "Search Results" };
  assert.deepEqual(validateRecorderSearchPage(pin), { noResults: false });
  assert.throws(() => validateRecorderSearchPage({ ...pin, body: "Sorry, you have been blocked" }), /blocked/);
  const name = { ...pin, url: "https://crs.cookcountyclerkil.gov/Search/Result?id1=TEST", ownerName: "TEST" };
  assert.deepEqual(validateRecorderNamePage(name), { noResults: false });
  assert.throws(() => validateRecorderNamePage({ ...name, status: 403 }), /HTTP 403/);
  assert.throws(() => validateRecorderNamePage({ ...name, ownerName: "OTHER" }), /redirected/);
  assert.throws(() => validateRecorderNamePage({ ...name, headers: "", body: "" }), /not recognized/);
  assert.deepEqual(validateRecorderNamePage({ ...name, headers: "", body: "Search Results - Documents. No records found" }), { noResults: true });
});

test("PDF retrieval uses browser fetch, preserves bytes, and rejects HTML or off-source URLs", async () => {
  const originalFetch = globalThis.fetch;
  const page = { evaluate: async (fn: (url: string) => Promise<string>, url: string) => fn(url) };
  try {
    globalThis.fetch = async () => new Response("%PDF-test", { status: 200 });
    const pdf = await fetchRecorderPdf(page, "https://crs.cookcountyclerkil.gov/Document/DisplayPdf?dId=test");
    assert.equal(pdf.toString(), "%PDF-test");
    globalThis.fetch = async () => new Response("<html>blocked</html>", { status: 200 });
    await assert.rejects(() => fetchRecorderPdf(page, "https://crs.cookcountyclerkil.gov/Document/DisplayPdf"), /non-PDF/);
    await assert.rejects(() => fetchRecorderPdf(page, "https://example.com/Document/DisplayPdf"), /Unexpected/);
  } finally { globalThis.fetch = originalFetch; }
});

test("paid job budget coalesces duplicates, limits concurrency, and enforces cooldown", async () => {
  let time = 100;
  const budget = createRecorderJobBudget(1, 60, () => time);
  let release!: (value: number) => void;
  let calls = 0;
  const work = () => { calls++; return new Promise<number>(resolve => { release = resolve; }); };
  const first = budget.run("one", work);
  const duplicate = budget.run("one", work);
  assert.equal(await budget.run("two", async () => 2), null);
  await Promise.resolve();
  release(1);
  assert.deepEqual(await Promise.all([first, duplicate]), [1, 1]);
  assert.equal(calls, 1);
  assert.equal(await budget.run("one", async () => 3), null);
  time += 61;
  assert.equal(await budget.run("one", async () => 3), 3);
});
