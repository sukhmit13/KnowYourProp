import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cleanupDeploymentArtifacts } from "./deploymentCleanup";

const browsers = [
  { name: "chromium", revision: "1208" },
  { name: "chromium-headless-shell", revision: "1208" },
];
async function present(root: string, relative: string) {
  await mkdir(path.join(root, relative), { recursive: true });
  await writeFile(path.join(root, relative, "fixture"), "keep");
}
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "deployment-cleanup-"));
  for (const browser of browsers) {
    await present(root, `playwright-browsers/${browser.name.replaceAll("-", "_")}-${browser.revision}`);
  }
  return root;
}

test("removes only disposable stores, duplicate downloads and obsolete Chromium", async () => {
  const root = await fixture();
  try {
    const disposable = [
      "node_modules/.ignored", "node_modules/.pnpm", ".cache/pnpm",
      ".cache/.bun", ".local/share/pnpm/store", ".cache/ms-playwright",
      "playwright-browsers/chromium-1248", "playwright-browsers/chromium_headless_shell-1248",
    ];
    const retained = [
      ".git", ".local/state", "attached_assets", "research", "dist/data",
      "server/data", "node_modules/express", "artifacts/mockup-sandbox/node_modules/react",
      "playwright-browsers/chromium-1208", "playwright-browsers/chromium_headless_shell-1208",
    ];
    for (const directory of [...disposable, ...retained]) await present(root, directory);
    const removed = await cleanupDeploymentArtifacts(root, browsers);
    assert.deepEqual(new Set(removed), new Set(disposable));
    for (const directory of disposable) await assert.rejects(access(path.join(root, directory)));
    for (const directory of retained) await access(path.join(root, directory, "fixture"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("preserves package stores referenced by app and design-preview symlinks", async () => {
  const root = await fixture();
  try {
    await present(root, "node_modules/.pnpm/package");
    await present(root, ".local/share/pnpm/store/package");
    await mkdir(path.join(root, "artifacts/mockup-sandbox/node_modules"), { recursive: true });
    await symlink(path.join(root, "node_modules/.pnpm/package"), path.join(root, "node_modules/live"));
    await symlink(path.join(root, ".local/share/pnpm/store/package"),
      path.join(root, "artifacts/mockup-sandbox/node_modules/live"));
    const removed = await cleanupDeploymentArtifacts(root, browsers);
    assert.ok(!removed.includes("node_modules/.pnpm"));
    assert.ok(!removed.includes(".local/share/pnpm/store"));
    await access(path.join(root, "node_modules/live/fixture"));
    await access(path.join(root, "artifacts/mockup-sandbox/node_modules/live/fixture"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("fails without deleting fallback browsers when the current installation is missing", async () => {
  const root = await fixture();
  try {
    await present(root, "playwright-browsers/chromium-1248");
    await present(root, ".cache/ms-playwright");
    await rm(path.join(root, "playwright-browsers/chromium-1208"), { recursive: true });
    await assert.rejects(cleanupDeploymentArtifacts(root, browsers), /required browser.*missing/);
    await access(path.join(root, "playwright-browsers/chromium-1248/fixture"));
    await access(path.join(root, ".cache/ms-playwright/fixture"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
