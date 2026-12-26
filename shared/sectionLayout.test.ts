import assert from "node:assert/strict";
import { test } from "node:test";
import { currentOrder, readLayout, sectionLayoutSchema } from "./sectionLayout";

const standard = ["a", "b", "c", "d"];

test("a saved order survives retired and new sections", () => {
  assert.deepEqual(currentOrder(["d", "old", "a", "a", "b"], standard), ["d", "a", "b", "c"]);
  assert.deepEqual(currentOrder([], standard), standard);
});

test("only a usable layout is read, and unknown removed sections are dropped", () => {
  assert.equal(readLayout(null, standard), null);
  assert.equal(readLayout({ order: "a" }, standard), null);
  assert.deepEqual(readLayout({ order: ["b"], removed: ["c", "gone"] }, standard)?.removed, ["c"]);
  assert.equal(sectionLayoutSchema.safeParse({ order: ["<script>"], removed: [] }).success, false);
});

test("a section that became part of another stays removed where its owner took it out", () => {
  const saved = { order: ["b", "part", "a"], removed: ["part"] };
  assert.deepEqual(readLayout(saved, standard, ["part"]), { order: ["b", "c", "d", "a"], removed: ["part"] });
  assert.deepEqual(readLayout(saved, standard)?.removed, []);
});
