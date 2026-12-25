/** Limit paid fallbacks before spawning child processes, and coalesce duplicates. */
export function createRecorderJobBudget(limit = 2, cooldownMs = 60_000, now = Date.now) {
  const pending = new Map<string, Promise<unknown>>();
  const retryAt = new Map<string, number>();
  return {
    /** True when `run` would turn this job away because others are using every place. */
    isFull: (key: string) => !pending.has(key) && pending.size >= limit,
    run<T>(key: string, work: () => Promise<T>): Promise<T | null> {
      const existing = pending.get(key);
      if (existing) return existing as Promise<T>;
      const time = now();
      if (pending.size >= limit || (retryAt.get(key) || 0) > time) return Promise.resolve(null);
      retryAt.forEach((until, k) => { if (until <= time) retryAt.delete(k); });
      retryAt.set(key, time + cooldownMs);
      const job = Promise.resolve().then(work).finally(() => pending.delete(key));
      pending.set(key, job);
      return job;
    },
  };
}
