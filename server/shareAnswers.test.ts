import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { shareAnswers } from "./sharedCache";

async function ask(answers: Array<{ status?: number; body: unknown }>) {
  let calls = 0;
  const app = express();
  app.use(express.json(), shareAnswers());
  app.post("/api/geocoding/lookup", async (_req, res) => {
    const { status = 200, body } = answers[Math.min(calls++, answers.length - 1)];
    await new Promise((r) => setTimeout(r, 150));
    res.status(status).json(body);
  });
  const server = app.listen(0);
  try {
    const url = `http://127.0.0.1:${(server.address() as any).port}/api/geocoding/lookup`;
    const address = `test ${Math.random()}`;
    const one = () => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) })
      .then(async (r) => ({ status: r.status, body: await r.json() }));
    const first = one();
    await new Promise((r) => setTimeout(r, 60));
    return { replies: await Promise.all([first, one()]), calls };
  } finally { server.close(); }
}
const whole = { zoning: "B3-2", officialAreas: { lot: { status: "yes" } } };

test("a question already on its way is joined, not asked twice", async () => {
  const { replies, calls } = await ask([{ body: whole }]);
  assert.equal(calls, 1);
  assert.deepEqual(replies.map((r) => r.body), [whole, whole]);
});

test("an incomplete or failed early answer is never passed on", async () => {
  for (const bad of [{ body: { ...whole, zoning: "Zoning unavailable" } }, { status: 500, body: { message: "down" } }]) {
    const { replies, calls } = await ask([bad, { body: whole }]);
    assert.equal(calls, 2);
    assert.deepEqual(replies[1], { status: 200, body: whole });
  }
});
