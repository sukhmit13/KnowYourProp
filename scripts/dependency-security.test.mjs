import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import AdmZip from "adm-zip";
import ExcelJS from "exceljs";
import axios from "axios";
import { createServer } from "node:http";
import { once } from "node:events";

const require = createRequire(import.meta.url);
const tailwindRequire = createRequire(require.resolve("tailwindcss/package.json"));
const micromatchPath = tailwindRequire.resolve("micromatch");
const micromatch = tailwindRequire("micromatch");
const braces = createRequire(micromatchPath)("braces");

test("proxy trust cannot turn a short mapped-IPv6 subnet into trust for every IPv4 client", () => {
  const proxyaddr = createRequire(require.resolve("express"))("proxy-addr");
  assert.equal(proxyaddr.compile("::ffff:10.0.0.0/8")("203.0.113.10"), false);
  assert.equal(proxyaddr.compile("10.0.0.0/8")("10.2.3.4"), true);
  assert.equal(proxyaddr.compile("10.0.0.0/8")("203.0.113.10"), false);
});

test("Drizzle escapes identifier delimiters and keeps values parameterized", () => {
  const identifier = 'name"; DROP TABLE users; --';
  const query = new PgDialect().sqlToQuery(sql`SELECT ${sql.identifier(identifier)} WHERE ${"safe value"} = ${"safe value"}`);
  assert.equal(query.sql, 'SELECT "name""; DROP TABLE users; --" WHERE $1 = $2');
  assert.deepEqual(query.params, ["safe value", "safe value"]);
});

test("brace replacement preserves normal glob compilation and expansion", () => {
  assert.deepEqual(braces.expand("src/{client,server}/file{1..2}.ts"), [
    "src/client/file1.ts", "src/client/file2.ts",
    "src/server/file1.ts", "src/server/file2.ts",
  ]);
  assert.deepEqual(micromatch(
    ["client/test.ts", "server/test.ts", "server/test.js"],
    "{client,server}/**/*.ts",
  ), ["client/test.ts", "server/test.ts"]);
});

test("brace parser rejects deep brace and parenthesis nesting before recursive walking", () => {
  for (const [open, close] of [["{", "}"], ["(", ")"]]) {
    const pattern = open.repeat(500) + "x" + close.repeat(500);
    for (const operation of [braces.parse, braces.compile, braces.expand, braces.stringify]) {
      assert.throws(() => operation(pattern), /exceeds max depth/);
      assert.throws(() => operation(pattern, { maxDepth: Infinity }), /exceeds max depth/);
      assert.throws(() => operation(pattern, { maxDepth: 100000 }), /exceeds max depth/);
    }
  }
});

test("brace walkers also reject manually supplied over-deep ASTs", () => {
  let node = { type: "text", value: "x" };
  for (let i = 0; i < 500; i++) node = { type: "brace", nodes: [node] };
  const ast = { type: "root", nodes: [node] };
  for (const operation of [braces.compile, braces.expand, braces.stringify]) {
    assert.throws(() => operation(ast), /exceeds max depth/);
  }
});

test("ZIP entries still support the GTFS and KML extraction APIs", () => {
  const zip = new AdmZip();
  zip.addFile("stops.txt", Buffer.from("stop_id,stop_name\n1,Test stop\n"));
  zip.addFile("map.kml", Buffer.from("<kml><Document/></kml>"));
  const parsed = new AdmZip(zip.toBuffer());
  assert.equal(parsed.getEntry("stops.txt").getData().toString(), "stop_id,stop_name\n1,Test stop\n");
  assert.equal(parsed.getEntries().find(e => e.entryName.endsWith(".kml")).getData().toString(),
    "<kml><Document/></kml>");
});

test("ZIP decompression rejects output larger than the declared entry size", () => {
  const zip = new AdmZip();
  zip.addFile("payload.txt", Buffer.from("safe test payload ".repeat(500)));
  const entry = new AdmZip(zip.toBuffer()).getEntry("payload.txt");
  entry.header.size = 1;
  assert.throws(() => entry.getData());
});

test("ExcelJS still writes and reads spreadsheets with the upgraded UUID dependency", async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Capacity").addRows([["ZIP", "Slots"], ["60612", 120]]);
  const data = await workbook.xlsx.writeBuffer();
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(data);
  assert.equal(loaded.getWorksheet("Capacity").getCell("A2").value, "60612");
  assert.equal(loaded.getWorksheet("Capacity").getCell("B2").value, 120);
});

test("Axios still follows ordinary local HTTP redirects", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "/data" }).end();
    } else {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await axios.get(`http://127.0.0.1:${server.address().port}/redirect`, { proxy: false });
    assert.deepEqual(response.data, { ok: true });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("the lockfile excludes unused SheetJS and uses the depth-guard brace replacement", () => {
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(Object.keys(lock.packages).some(path => /(?:^|\/)node_modules\/xlsx$/.test(path)), false);
  const entries = Object.entries(lock.packages).filter(([path]) => /(?:^|\/)node_modules\/braces$/.test(path));
  assert.ok(entries.length > 0);
  for (const [, pkg] of entries) assert.equal(pkg.name, "@dieub/braces-depth-guard");
});
