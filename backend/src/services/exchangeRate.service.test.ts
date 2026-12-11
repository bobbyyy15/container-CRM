import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRateReader,
  fetchLatestRate,
  REFRESH_AFTER_MS,
  RETRY_AFTER_MS,
  type ExchangeRate,
  type RateStore,
} from './exchangeRate.service';

const HOUR = 60 * 60 * 1000;
const T0 = Date.parse('2026-12-11T00:00:00Z');

const okFetch = (php: number, date = '2026-12-10') => {
  const calls: string[] = [];
  const fetcher = (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ amount: 1, base: 'USD', date, rates: { PHP: php } }), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
};

const failingFetch = () => {
  const calls: string[] = [];
  const fetcher = (async (url: string) => {
    calls.push(url);
    throw new Error('network down');
  }) as unknown as typeof fetch;
  return { fetcher, calls };
};

const memoryStore = (initial: ExchangeRate | null = null) => {
  let value = initial;
  const writes: ExchangeRate[] = [];
  const store: RateStore = {
    read: async () => value,
    write: async rate => { value = rate; writes.push(rate); },
  };
  return { store, writes };
};

const rateAt = (fetchedAt: number, php = 58): ExchangeRate => ({
  php_per_usd: php,
  as_of: '2026-12-09',
  fetched_at: new Date(fetchedAt).toISOString(),
  source: 'European Central Bank',
});

test('reads the provider answer into a stored rate', async () => {
  const rate = await fetchLatestRate(okFetch(64.055).fetcher, T0);
  assert.deepEqual(rate, {
    php_per_usd: 64.055,
    as_of: '2026-12-10',
    fetched_at: '2026-12-11T00:00:00.000Z',
    source: 'European Central Bank',
  });
});

test('refuses a provider answer without a usable peso rate', async () => {
  const bad = (async () => new Response(JSON.stringify({ date: '2026-12-10', rates: {} }), { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(fetchLatestRate(bad, T0));
  const down = (async () => new Response('oops', { status: 503 })) as unknown as typeof fetch;
  await assert.rejects(fetchLatestRate(down, T0), /503/);
});

test('fetches and stores a rate when none was ever saved', async () => {
  const { store, writes } = memoryStore();
  const { fetcher, calls } = okFetch(64.055);
  const read = createRateReader({ store, fetcher, clock: () => T0 });
  const rate = await read();
  assert.equal(rate?.php_per_usd, 64.055);
  assert.equal(calls.length, 1);
  assert.equal(writes.length, 1);
});

test('a fresh rate is used as stored, with no fetch', async () => {
  const stored = rateAt(T0 - 2 * HOUR);
  const { store } = memoryStore(stored);
  const { fetcher, calls } = okFetch(99);
  const rate = await createRateReader({ store, fetcher, clock: () => T0 })();
  assert.deepEqual(rate, stored);
  assert.equal(calls.length, 0);
});

test('a stale rate is replaced', async () => {
  const { store, writes } = memoryStore(rateAt(T0 - REFRESH_AFTER_MS));
  const { fetcher } = okFetch(64.055);
  const rate = await createRateReader({ store, fetcher, clock: () => T0 })();
  assert.equal(rate?.php_per_usd, 64.055);
  assert.equal(writes.length, 1);
});

test('a failed refresh keeps the last good rate and waits before trying again', async () => {
  const stored = rateAt(T0 - 2 * REFRESH_AFTER_MS);
  const { store, writes } = memoryStore(stored);
  const { fetcher, calls } = failingFetch();
  let now = T0;
  const read = createRateReader({ store, fetcher, clock: () => now });

  assert.deepEqual(await read(), stored);
  assert.deepEqual(await read(), stored);
  assert.equal(calls.length, 1, 'no retry inside the cool-down');
  assert.equal(writes.length, 0);

  now = T0 + RETRY_AFTER_MS;
  await read();
  assert.equal(calls.length, 2, 'retries after the cool-down');
});

test('with no rate ever saved and the provider down, the answer is null', async () => {
  const { store } = memoryStore();
  const rate = await createRateReader({ store, fetcher: failingFetch().fetcher, clock: () => T0 })();
  assert.equal(rate, null);
});

test('requests at the same moment share one fetch', async () => {
  const { store } = memoryStore();
  const { fetcher, calls } = okFetch(64.055);
  const read = createRateReader({ store, fetcher, clock: () => T0 });
  const [a, b] = await Promise.all([read(), read()]);
  assert.equal(a?.php_per_usd, 64.055);
  assert.equal(b?.php_per_usd, 64.055);
  assert.equal(calls.length, 1);
});

test('a store that cannot be read still gets a fresh rate', async () => {
  const store: RateStore = { read: async () => { throw new Error('db down'); }, write: async () => {} };
  const rate = await createRateReader({ store, fetcher: okFetch(64.055).fetcher, clock: () => T0 })();
  assert.equal(rate?.php_per_usd, 64.055);
});
