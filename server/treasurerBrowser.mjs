import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/** Reuse shipped Chromium when the installed Playwright version expects a newer download. */
function chromiumExecutable(chromium) {
  if (existsSync(chromium.executablePath())) return {};
  for (const root of ["playwright-browsers", ".cache/ms-playwright"]) {
    const absoluteRoot = path.resolve(root);
    if (!existsSync(absoluteRoot)) continue;
    for (const directory of readdirSync(absoluteRoot)) {
      if (!directory.startsWith("chromium-")) continue;
      for (const suffix of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const executablePath = path.join(absoluteRoot, directory, suffix);
        if (existsSync(executablePath)) return { executablePath };
      }
    }
  }
  const systemChromium = process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  if (systemChromium && existsSync(systemChromium)) return { executablePath: systemChromium };
  return {};
}

export function isTreasurerResultsUrl(url) {
  const pathname = new URL(String(url)).pathname;
  return /yourpropertytax|\/Error\.aspx/i.test(pathname);
}

export function treasurerProxyConfig(raw) {
  if (!raw) return undefined;
  raw = raw.trim().replace(/^["']|["']$/g, "");
  try {
    if (/^[a-z]+:\/\//i.test(raw) || raw.includes("@")) {
      try {
        const url = new URL(raw.includes("://") ? raw : `http://${raw}`);
        if (!["http:", "https:", "socks5:"].includes(url.protocol)) throw new Error();
        return { server: `${url.protocol}//${url.host}`, username: decodeURIComponent(url.username), password: decodeURIComponent(url.password) };
      } catch {
        // Some proxy providers prefix their host:port:user:password format with http://.
      }
    }
    const scheme = raw.match(/^([a-z]+):\/\//i)?.[1] || "http";
    if (!["http", "https", "socks5"].includes(scheme)) throw new Error();
    const [host, port, username, ...password] = raw.replace(/^[a-z]+:\/\//i, "").split(":");
    if (!host || !/^\d+$/.test(port) || !username || !password.length) throw new Error();
    return { server: `${scheme}://${host}:${port}`, username, password: password.join(":") };
  } catch {
    throw new Error("The configured browser proxy has an invalid format.");
  }
}

export async function loadTreasurerSearchForm(page, url) {
  // Waiting for all deferred third-party scripts can time out on a usable form.
  // Commit to the document, then wait only for the five inputs we actually need.
  const response = await page.goto(url, { waitUntil: "commit", timeout: 20000 });
  if (response?.status() === 407) throw new Error("The configured browser proxy rejected authentication (HTTP 407).");
  if (response?.status() >= 400) throw new Error(`Treasurer search is unavailable (HTTP ${response.status()}).`);
  for (let i = 1; i <= 5; i++) {
    await page.locator(`#ContentPlaceHolder1_ASPxPanel1_SearchByPIN1_txtPIN${i}`).waitFor({ state: "visible", timeout: 15000 });
  }
}

export async function openTreasurerSearchBrowser(chromium, rawProxy, url, log = () => {}) {
  // Preserve the direct path; a configured proxy is a fallback, not a mandatory dependency.
  for (let attempt = 0; attempt < (rawProxy ? 2 : 1); attempt++) {
    const browser = await chromium.launch({
      headless: true,
      ...chromiumExecutable(chromium),
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      ...(attempt ? { proxy: treasurerProxyConfig(rawProxy) } : {}),
    });
    try {
      const page = await browser.newPage();
      await page.setViewportSize({ width: 1280, height: 800 });
      await loadTreasurerSearchForm(page, url);
      return { browser, page };
    } catch (error) {
      await browser.close();
      if (!attempt && rawProxy) {
        log("Direct Treasurer connection failed; trying the configured browser proxy.");
      } else {
        throw error;
      }
    }
  }
}