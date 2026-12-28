import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { ownerOnly } from "./auth";

test("Market Discovery data answers only the owner, by any address under it", async () => {
  process.env.OWNER_TOOLS_EMAILS = "owner@example.com";
  process.env.ADMIN_EMAILS = "";
  const app = express();
  app.use(["/api/discovery", "/api/contractors"], ownerOnly(async (req) => {
    const who = req.header("x-who") ?? null;
    if (who === "broken") throw new Error("database down");
    return who;
  }));
  app.use((_req, res) => { res.json({ ok: true }); });
  const server = app.listen(0);
  try {
    const ask = async (path: string, who?: string) =>
      (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: who ? { "x-who": who } : {} })).status;
    for (const path of ["/api/discovery/architects", "/api/discovery/west-town-tax-pilot/properties", "/api/contractors?limit=5", "/API/Contractors/"]) {
      assert.equal(await ask(path), 404, `${path} signed out`);
      assert.equal(await ask(path, "subscriber@example.com"), 404, `${path} subscriber`);
      assert.equal(await ask(path, "broken"), 404, `${path} when the sign-in check fails`);
      assert.equal(await ask(path, "Owner@Example.com"), 200, `${path} owner`);
    }
    assert.equal(await ask("/api/runs/1"), 200, "reports are untouched");
  } finally { server.close(); }
});
