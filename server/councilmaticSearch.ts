/** Street-wide archive retrieval; house/range matching remains in zoningHistory. */
interface CouncilmaticRow {
  MatterId: null;
  MatterGuid: string;
  MatterFile: string;
  MatterTitle: string;
  MatterStatusName: string;
  MatterBodyName: string;
  MatterIntroDate: string;
  MatterPassedDate: string;
  MatterEnactmentNumber: string;
}

interface SearchResult {
  rows: CouncilmaticRow[];
  complete: boolean;
  partialReason?: string;
}

const CONCURRENCY = 4;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX_STREETS = 64;
const MAX_PAGES = 500;

function parsePage(html: string, page: number) {
  const totalMatch = html.match(/([\d,]+)\s+legislation results/i);
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : null;
  const rows: CouncilmaticRow[] = [];
  for (const block of html.split('<p class="h4">').slice(1)) {
    const link = block.match(/<a href="\/legislation\/([^/"]+)\/">\s*(?:Ordinance|Order|Resolution|Claim|Appointment|Report|Communication)?\s*([^<]+)</i);
    if (!link) continue;
    const title = block.match(/<p class="search-result">\s*([\s\S]*?)\s*<\/p>/)?.[1]
      ?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || '';
    if (!title) continue;
    const status = block.match(/<span class='label[^']*'>([^<]+)<\/span>/)?.[1]?.trim() || '';
    const dateRaw = block.match(/fa-calendar"><\/i>\s*(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1];
    let isoDate = '';
    if (dateRaw) {
      const [mo, d, y] = dateRaw.split('/').map(Number);
      if (y && mo && d) isoDate = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    rows.push({
      MatterId: null, MatterGuid: '', MatterFile: link[2].trim(),
      MatterTitle: title, MatterStatusName: status, MatterBodyName: '',
      MatterIntroDate: isoDate, MatterPassedDate: status.toLowerCase() === 'passed' ? isoDate : '',
      MatterEnactmentNumber: '',
    });
  }
  // Do not treat a login/error/template-change page as a successful empty search.
  if (!rows.length && total !== 0) throw new Error('Councilmatic returned an unreadable results page.');
  const next = new RegExp(`(?:[?&]|&amp;)page=${page + 1}(?=[&"'\\s<>]|$)`).test(html);
  return { rows, total, next };
}

/** Factory provides isolated caches and injectable IO for deterministic tests. */
export function createCouncilmaticSearch(fetcher: typeof fetch = fetch, now = Date.now) {
  const cache = new Map<string, { expires: number; result: SearchResult }>();
  const inFlight = new Map<string, Promise<SearchResult>>();

  async function retrieve(street: string, deadline: number): Promise<SearchResult> {
    const rows: CouncilmaticRow[] = [];
    async function readPage(page: number) {
      const remaining = deadline - now();
      if (remaining < 2000) throw new Error('Councilmatic reached its time limit before every matching page could be read.');
      // The downstream matcher accepts addresses in MatterTitle only. Searching
      // document bodies adds thousands of irrelevant hits without adding matches.
      const q = encodeURIComponent(`title:"${street}"`);
      const response = await fetcher(
        `https://chicago.councilmatic.org/search/?q=${q}&sort_by=date&order_by=desc${page > 1 ? `&page=${page}` : ''}`,
        { signal: AbortSignal.timeout(Math.min(10000, remaining)), headers: { 'User-Agent': 'Mozilla/5.0' } },
      );
      if (!response.ok) throw new Error(`Councilmatic returned HTTP ${response.status} while reading page ${page}.`);
      return parsePage(await response.text(), page);
    }

    try {
      const first = await readPage(1);
      rows.push(...first.rows);
      if (!first.next) {
        if (first.total !== null && first.total !== rows.length) throw new Error('Councilmatic result counts changed or some records could not be read.');
        return { rows, complete: true };
      }
      if (first.total === null) {
        // Unknown page count: follow real next links rather than guessing URLs.
        for (let page = 2; page <= MAX_PAGES; page++) {
          const result = await readPage(page);
          rows.push(...result.rows);
          if (!result.next) return { rows, complete: true };
        }
        throw new Error('Councilmatic exceeded the bounded archive search size.');
      }
      const pageCount = Math.ceil(first.total / first.rows.length);
      // Councilmatic advertises that only the first 10,000 hits are accessible.
      if (pageCount > MAX_PAGES || first.total > 10000) throw new Error('Councilmatic has more results than its accessible search window.');
      // A worker starts the next page as soon as it finishes; a slow page must
      // not hold up an entire batch. Still cap simultaneous source requests.
      const pageRows = new Map<number, CouncilmaticRow[]>();
      let nextPage = 2;
      let failure: string | undefined;
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pageCount - 1) }, async () => {
        while (!failure && nextPage <= pageCount) {
          const page = nextPage++;
          try {
            const result = await readPage(page);
            pageRows.set(page, result.rows);
            if (result.total !== first.total || result.next !== (page < pageCount)) {
              failure = 'Councilmatic result counts or pagination changed during the search.';
            }
          } catch (error) {
            failure = error instanceof Error ? error.message : 'Councilmatic page could not be read.';
          }
        }
      }));
      for (let page = 2; page <= pageCount; page++) rows.push(...(pageRows.get(page) || []));
      if (failure) throw new Error(failure);
      if (rows.length !== first.total) throw new Error('Some Councilmatic records could not be read.');
      return { rows, complete: true };
    } catch (error) {
      const partialReason = error instanceof Error ? error.message : 'Councilmatic archive search failed.';
      console.warn(`[zoningHistory] Councilmatic search for "${street}" incomplete: ${partialReason}`);
      return { rows, complete: false, partialReason };
    }
  }

  return function search(street: string, deadline: number): Promise<SearchResult> {
    const key = street.trim().replace(/\s+/g, ' ').toUpperCase();
    const hit = cache.get(key);
    if (hit && hit.expires > now()) {
      cache.delete(key);
      cache.set(key, hit);
      return Promise.resolve(hit.result);
    }
    cache.delete(key);
    const pending = inFlight.get(key);
    if (pending) return pending;
    const promise = retrieve(street, deadline).then(result => {
      // Never cache a failed/partial search as a completed archive.
      if (result.complete) {
        cache.set(key, { expires: now() + CACHE_TTL_MS, result });
        while (cache.size > CACHE_MAX_STREETS) cache.delete(cache.keys().next().value!);
      }
      return result;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };
}

export const fetchCouncilmaticSearch = createCouncilmaticSearch();
