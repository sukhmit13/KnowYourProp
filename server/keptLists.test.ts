import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { keepCurrent, listDate, onListChange, type KeptList, type ListStore } from "./keptLists";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const folder = (body?: object) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lists-"));
  if (body) fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify(body));
  return dir;
};
const read = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, "a.json"), "utf8"));
const memory = (saved?: object): ListStore & { saved: any } => {
  const store = {
    saved: saved ? { generatedAt: (saved as any).generatedAt, packed: gzipSync(JSON.stringify({ "a.json": saved })).toString("base64") } : null as any,
    get: async () => store.saved, put: async (_: string, body: any) => { store.saved = body; },
  };
  return store;
};
const list = (build: KeptList["build"]): KeptList => ({ key: "a", files: ["a.json"], days: 14, build });
const never = async () => { throw new Error("should not be asked"); };

test("an old list is collected again even when its file was written today, as after a publish", async () => {
  const dir = folder({ generatedAt: ago(300), v: "old" }), store = memory();
  assert.equal(await keepCurrent(list(async () => ({ "a.json": { generatedAt: ago(0), v: "new" } })), { store, dir }), "collected");
  assert.equal(read(dir).v, "new");
  assert.ok(store.saved);
});

test("a restarted server takes the saved copy instead of collecting again, and tells readers", async () => {
  const dir = folder({ generatedAt: ago(60), v: "shipped" });
  let told = 0;
  onListChange("a.json", () => { told++; });
  assert.equal(await keepCurrent(list(never), { store: memory({ generatedAt: ago(3), v: "saved" }), dir }), "restored");
  assert.equal(read(dir).v, "saved");
  assert.equal(told, 1);
  assert.equal(await keepCurrent(list(never), { store: memory(), dir }), "current");
});

test("a failed collection keeps the good list, and an undated list counts as old", async () => {
  const dir = folder({ v: "undated" });
  assert.equal(listDate(["a.json"], dir), null);
  assert.equal(await keepCurrent(list(never), { store: memory(), dir }), "failed");
  assert.equal(read(dir).v, "undated");
});
