import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCouncilmaticSearch } from './councilmaticSearch';

function html(page: number, total: number, size = 2) {
  const count = Math.max(0, Math.min(size, total - (page - 1) * size));
  return `${total} legislation results` + Array.from({ length: count }, (_, i) => `
    <p class="h4"><a href="/legislation/record-${page}-${i}/">Ordinance O${page}-${i}</a></p>
    <span class='label'>Passed</span><i class="fa-calendar"></i> 1/2/2020
    <p class="search-result">Zoning amendment for 1250-58 N Milwaukee Ave</p>`).join('')
    + (page * size < total ? `<a href="?page=${page + 1}">Next</a>` : '');
}

test('reads all pages with bounded concurrency, stable order, and range titles intact', async () => {
  let active = 0, peak = 0, calls = 0;
  const search = createCouncilmaticSearch(async url => {
    active++; calls++; peak = Math.max(peak, active);
    assert.equal(new URL(String(url)).searchParams.get('q'), 'title:"N Milwaukee"');
    const page = Number(new URL(String(url)).searchParams.get('page') || 1);
    await new Promise(resolve => setTimeout(resolve, page % 2 ? 2 : 8));
    active--;
    return new Response(html(page, 22));
  });
  const result = await search('N Milwaukee', Date.now() + 45000);
  assert.equal(result.complete, true);
  assert.equal(result.rows.length, 22);
  assert.equal(calls, 11);
  assert.equal(peak, 4);
  assert.equal(result.rows[2].MatterFile, 'O2-0');
  assert.equal(result.rows[21].MatterFile, 'O11-1');
  assert.match(result.rows[21].MatterTitle, /1250-58/);
  assert.equal(result.rows[0].MatterPassedDate, '2020-01-02');
  await search(' n   milwaukee ', Date.now() + 45000);
  assert.equal(calls, 11, 'complete street search reused across addresses/casing');
});

test('coalesces simultaneous searches and expires complete cache entries', async () => {
  let time = 0, calls = 0;
  const search = createCouncilmaticSearch(async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 2));
    return new Response(html(1, 2));
  }, () => time);
  const [a, b] = await Promise.all([search('N Milwaukee', 45000), search('N Milwaukee', 45000)]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  time = 6 * 60 * 60 * 1000 + 1;
  await search('N Milwaukee', time + 45000);
  assert.equal(calls, 2);
});

test('retains successful rows but never caches partial failures', async () => {
  let fail = true, calls = 0;
  const search = createCouncilmaticSearch(async url => {
    calls++;
    const page = Number(new URL(String(url)).searchParams.get('page') || 1);
    return fail && page === 2 ? new Response('', { status: 503 }) : new Response(html(page, 6));
  });
  const partial = await search('N Milwaukee', Date.now() + 45000);
  assert.equal(partial.complete, false);
  assert.equal(partial.rows.length, 4);
  fail = false;
  const complete = await search('N Milwaukee', Date.now() + 45000);
  assert.equal(complete.complete, true);
  assert.equal(complete.rows.length, 6);
  assert.equal(calls, 6);
});

test('explicit zero results completes; unexpected markup does not', async () => {
  const empty = createCouncilmaticSearch(async () => new Response('0 legislation results'));
  assert.equal((await empty('N Nothing', Date.now() + 45000)).complete, true);
  const broken = createCouncilmaticSearch(async () => new Response('<h1>Unavailable</h1>'));
  assert.equal((await broken('N Milwaukee', Date.now() + 45000)).complete, false);
});

test('deadline and advertised search-window limits stay incomplete', async () => {
  let calls = 0;
  const search = createCouncilmaticSearch(async () => {
    calls++;
    return new Response(html(1, 10001));
  });
  assert.equal((await search('N Milwaukee', Date.now() + 100)).complete, false);
  assert.equal(calls, 0);
  assert.equal((await search('N Milwaukee', Date.now() + 45000)).complete, false);
  assert.equal(calls, 1);
});

test('missing advertised records or changed pagination cannot become complete', async () => {
  const search = createCouncilmaticSearch(async url => {
    const page = Number(new URL(String(url)).searchParams.get('page') || 1);
    return new Response(page === 1 ? html(1, 6) : html(page, 4));
  });
  assert.equal((await search('N Milwaukee', Date.now() + 45000)).complete, false);
});
