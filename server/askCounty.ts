import { withBackup } from './sharedCache';

/**
 * The county's servers sometimes stall or drop a request. Answers normally take under a second, so
 * after 2.5 seconds, or an error, ask again, up to three times, and take the first good answer.
 */
export function askCounty(url: string, patience = 2500, headers: Record<string, string> = { 'Accept': 'application/json' }): Promise<Response> {
  const ask = async () => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`County answered ${response.status}`);
    // Read it all here: a stalled download counts as no answer.
    return new Response(await response.text(), { headers: { 'Content-Type': 'application/json' } });
  };
  return withBackup(async () => {
    let answered = false;
    let errors = 0;
    const attempt = () => ask().then(
      response => { answered = true; return response; },
      error => { errors++; throw error; });
    const tries = [attempt()];
    for (let i = 1; i < 3; i++) {
      const before = tries[i - 1];
      tries.push(new Promise<void>(resolve => { setTimeout(resolve, patience * i); before.catch(() => resolve()); })
        // Two errors are an answer of sorts: only a stall earns the third request.
        .then(() => answered || errors > 1 ? before : attempt()));
    }
    return Promise.any(tries).catch(() => Response.error());
  }, response => response.ok);
}
