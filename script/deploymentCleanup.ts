import { lstat, readdir, realpath, rm } from "node:fs/promises";
import path from "node:path";

const stores = [
  "node_modules/.ignored",
  "node_modules/.pnpm",
  ".cache/pnpm",
  ".cache/.bun",
  ".local/share/pnpm/store",
];

function contains(parent: string, child: string) {
  return child === parent || child.startsWith(parent + path.sep);
}

async function exists(file: string) {
  try {
    await lstat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

// npm can leave pnpm's old stores and backup packages behind. Never remove a
// store while an installed app or design-preview dependency still links to it.
async function referencedStores(root: string, candidates: string[]) {
  const referenced = new Set<string>();
  async function visit(directory: string) {
    if (!await exists(directory)) return;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        let target: string;
        try {
          target = await realpath(file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
          throw error;
        }
        for (const candidate of candidates) {
          if (contains(candidate, target)) referenced.add(candidate);
        }
      } else if (entry.isDirectory() && !candidates.includes(file)) {
        await visit(file);
      }
    }
  }
  await visit(path.join(root, "node_modules"));
  const artifacts = path.join(root, "artifacts");
  if (await exists(artifacts)) {
    for (const entry of await readdir(artifacts, { withFileTypes: true })) {
      if (entry.isDirectory()) await visit(path.join(artifacts, entry.name, "node_modules"));
    }
  }
  return referenced;
}

export async function cleanupDeploymentArtifacts(
  root: string,
  browsers: { name: string; revision: string }[],
) {
  root = path.resolve(root);
  const browserRoot = path.join(root, "playwright-browsers");
  const chromium = browsers.filter(browser =>
    browser.name === "chromium" || browser.name === "chromium-headless-shell");
  if (chromium.length !== 2) throw new Error("Cannot clean deployment: Chromium manifest is incomplete.");
  const keep = new Set(chromium.map(browser => `${browser.name.replaceAll("-", "_")}-${browser.revision}`));
  // This runs AFTER Playwright installation. A missing current browser is a
  // build error, not permission to delete the only working browser fallback.
  for (const directory of keep) {
    if (!await exists(path.join(browserRoot, directory))) {
      throw new Error(`Cannot clean deployment: required browser ${directory} is missing.`);
    }
  }

  const candidates = stores.map(store => path.join(root, store));
  const referenced = await referencedStores(root, candidates);
  const removed: string[] = [];
  async function remove(relative: string) {
    const file = path.join(root, relative);
    if (!await exists(file)) return;
    await rm(file, { recursive: true, force: true });
    removed.push(relative);
  }
  for (let i = 0; i < stores.length; i++) {
    if (!referenced.has(candidates[i])) await remove(stores[i]);
  }
  // Runtime uses the explicitly installed project browsers, not this duplicate
  // download cache. Keep current Chromium and headless-shell under browserRoot.
  await remove(".cache/ms-playwright");
  for (const directory of await readdir(browserRoot)) {
    if (/^chromium(?:_headless_shell)?-\d+$/.test(directory) && !keep.has(directory)) {
      await remove(`playwright-browsers/${directory}`);
    }
  }
  return removed;
}
