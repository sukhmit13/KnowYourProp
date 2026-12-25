import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { ResilientPool } from "./resilientPool";

test("a connection timeout is retried once, for both query and connect", async () => {
  let attempts = 0;
  const sockets: net.Socket[] = [];
  // Accepts the TCP connection and never answers, like a database still waking.
  const server = net.createServer((socket) => { attempts++; sockets.push(socket); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  const pool = new ResilientPool({ host: "127.0.0.1", port, user: "u", database: "d", ssl: false, connectionTimeoutMillis: 200 });

  await assert.rejects(pool.query("SELECT 1"), /connection timeout/);
  assert.equal(attempts, 2);
  await assert.rejects(pool.connect(), /connection timeout/);
  assert.equal(attempts, 4);

  await pool.end();
  sockets.forEach((s) => s.destroy());
  server.close();
});

test("a working database answers through both forms", { skip: !process.env.DATABASE_URL }, async () => {
  const pool = new ResilientPool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  assert.equal((await pool.query("SELECT 1 AS n")).rows[0].n, 1);
  const client = await pool.connect();
  assert.equal((await client.query("SELECT 2 AS n")).rows[0].n, 2);
  client.release();
  await pool.end();
});
