import { withBackup } from './sharedCache';

/**
 * The county's server sometimes stalls or drops a request. Answers normally take under a second,
 * so after 2.5 seconds, or an error, ask once more and take whichever good answer comes first.
 */
export function askCounty(url: string, patience = 2500): Promise<Response> {
  const ask = async () => {
    const response = await fetch(url, { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`County answered ${response.status}`);
    // Read it all here: a stalled download counts as no answer.
    return new Response(await response.text(), { headers: { 'Content-Type': 'application/json' } });
  };
  return withBackup(async () => {
    let answered = false;
    const first = ask().then(response => { answered = true; return response; });
    const second = new Promise<void>(resolve => { setTimeout(resolve, patience); first.catch(() => resolve()); })
      .then(() => answered ? first : ask());
    return Promise.any([first, second]).catch(() => Response.error());
  }, response => response.ok);
}
