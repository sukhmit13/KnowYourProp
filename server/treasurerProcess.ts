import { spawn } from "node:child_process";

export class TreasurerLookupError extends Error {
  constructor(public code: string, public stage = "unknown") {
    super(`Treasurer lookup failed (${code}; stage=${stage}).`);
  }
}

interface ScraperOutput {
  success?: boolean;
  bodyText?: string;
  error?: string;
  errorCode?: string;
  stage?: string;
}

/** No raw page text, solver tokens, proxy credentials or stderr enter app logs. */
export function runTreasurerProcess(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  timeoutMs = 240_000,
): Promise<ScraperOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let settled = false;
    const stop = () => {
      try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
    };
    const finish = (error?: Error, result?: ScraperOutput) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(result!);
    };
    const timer = setTimeout(() => {
      stop();
      finish(new TreasurerLookupError("deadline_exceeded", "process"));
    }, timeoutMs);
    child.stdout.on("data", chunk => {
      stdout += chunk.toString();
      if (stdout.length > 2_000_000) {
        stop();
        finish(new TreasurerLookupError("output_limit", "process"));
      }
    });
    // Drain stderr so a verbose subprocess cannot block on a full pipe.
    child.stderr.on("data", () => {});
    child.on("error", () => finish(new TreasurerLookupError("spawn_failed", "process")));
    child.on("close", (code, signal) => {
      if (settled) return;
      if (code !== 0 || signal) return finish(new TreasurerLookupError("process_failed", "process"));
      try {
        const result = JSON.parse(stdout) as ScraperOutput;
        if (!result || typeof result !== "object") throw new Error();
        if (result.error) {
          const code = /^[a-z_]{1,50}$/.test(result.errorCode || "") ? result.errorCode! : "scraper_failed";
          const stage = /^[a-z_]{1,50}$/.test(result.stage || "") ? result.stage! : "unknown";
          return finish(new TreasurerLookupError(code, stage));
        }
        if (result.success !== true || !result.bodyText?.trim()) {
          return finish(new TreasurerLookupError("empty_result", "result"));
        }
        finish(undefined, result);
      } catch {
        finish(new TreasurerLookupError("invalid_output", "process"));
      }
    });
  });
}

/** Retry transient failures once, with a hard total budget, never an endless poll loop. */
export async function retrieveTreasurerBill<T>(
  attempt: (remainingMs: number) => Promise<T>,
  usable: (value: T) => boolean,
  onFailure: (error: Error, attemptNumber: number) => void,
  budgetMs = 300_000,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  for (let number = 1; number <= 2; number++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new TreasurerLookupError("deadline_exceeded", "lookup");
    try {
      const value = await attempt(Math.min(240_000, remaining));
      if (!usable(value)) throw new TreasurerLookupError("bill_not_parsed", "parsing");
      return value;
    } catch (error) {
      const failure = error instanceof Error ? error : new TreasurerLookupError("unknown");
      onFailure(failure, number);
      if (number === 2) throw failure;
    }
  }
  throw new TreasurerLookupError("unknown");
}
