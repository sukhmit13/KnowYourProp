/** Fixed-size worker pool in ONE browser session; never start one paid browser
 * per document. Stop scheduling work before the hosted session expires.
 */
export async function runRecorderDetailQueue(items, worker, { concurrency = 3, deadline = Infinity, now = Date.now } = {}) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async (_, slot) => {
    while (next < items.length && now() < deadline) {
      const item = items[next++];
      await worker(item, slot);
    }
  }));
}
