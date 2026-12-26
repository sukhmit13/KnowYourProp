/** A request that is made again when the connection drops or the source is briefly down. Any other answer is returned as it is. */
export async function fetchAgain(url: string, init: RequestInit = {}, { tries = 3, ms = 60_000 } = {}): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
      if (res.status < 500 || attempt >= tries) return res;
    } catch (err) { if (attempt >= tries) throw err; }
    await new Promise((done) => setTimeout(done, attempt * 1_000));
  }
}

/**
 * Reads a large text file line by line, without holding all of it. A public file server that stops
 * midway is asked for the rest. Throws unless the whole file arrived.
 */
export async function eachLine(url: string, onLine: (line: string) => void, { tries = 25, quietMs = 60_000 } = {}): Promise<void> {
  const decoder = new TextDecoder();
  // A line that cannot be read is a changed file, not a dropped connection, so it ends the download.
  const pass = (line: string) => { try { onLine(line); } catch (err: any) { throw Object.assign(err, { final: true }); } };
  let read = 0, size: number | null = null, tail = "";
  for (let attempt = 1; ; attempt++) {
    const stop = new AbortController();
    let timer = setTimeout(() => stop.abort(), quietMs);
    try {
      const res = await fetch(url, { signal: stop.signal, headers: { "Accept-Encoding": "identity", ...(read ? { Range: `bytes=${read}-` } : {}) } });
      if (!res.ok || !res.body) throw Object.assign(new Error(`HTTP ${res.status} from ${new URL(url).host}`), { final: res.status < 500 });
      if (read && res.status !== 206) throw Object.assign(new Error(`${new URL(url).host} cannot resume a download`), { final: true });
      const length = Number(res.headers.get("content-length"));
      if (size == null && length) size = length;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        clearTimeout(timer);
        timer = setTimeout(() => stop.abort(), quietMs);
        read += chunk.length;
        const lines = (tail + decoder.decode(chunk, { stream: true })).split("\n");
        tail = lines.pop()!;
        for (const line of lines) if (line) pass(line.replace(/\r$/, ""));
      }
      if (size == null || read >= size) break;
      throw new Error(`${new URL(url).host} stopped after ${read} of ${size} bytes`);
    } catch (err: any) {
      if (err.final || attempt >= tries) throw err;
      await new Promise((done) => setTimeout(done, 1_000));
    } finally { clearTimeout(timer); }
  }
  if (tail) pass(tail.replace(/\r$/, ""));
}
