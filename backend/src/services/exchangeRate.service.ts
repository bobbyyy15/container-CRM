import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase';

/**
 * The US dollar to Philippine peso rate used to show amounts in pesos.
 *
 * Amounts are stored in USD; the rate only changes how they are displayed. It comes
 * from Frankfurter (European Central Bank reference rates, published each working
 * day, no API key) and is kept in app_settings under 'exchange_rate'. That key is
 * not one of the System settings sections, so admins cannot overwrite it with PUT.
 *
 * The rate is refreshed lazily: when settings are read and the stored copy is older
 * than REFRESH_AFTER_MS. If a fetch fails the last good rate is kept, and failures
 * are not retried for RETRY_AFTER_MS so a down provider does not slow every request.
 */

export const RATE_KEY = 'exchange_rate';
export const RATE_SOURCE = 'European Central Bank';
export const RATE_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=PHP';
export const REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;
export const RETRY_AFTER_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 3000;

export const exchangeRateSchema = z.object({
  php_per_usd: z.number().positive().finite(),
  as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fetched_at: z.string().datetime(),
  source: z.string().max(80),
});
export type ExchangeRate = z.infer<typeof exchangeRateSchema>;

const frankfurterSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rates: z.object({ PHP: z.number().positive().finite() }),
});

export const isStale = (rate: ExchangeRate | null, now: number) =>
  !rate || now - Date.parse(rate.fetched_at) >= REFRESH_AFTER_MS;

/** Ask Frankfurter for today's rate. Throws on any network, status or shape problem. */
export const fetchLatestRate = async (
  fetcher: typeof fetch = fetch,
  now: number = Date.now(),
): Promise<ExchangeRate> => {
  const res = await fetcher(RATE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Rate provider answered ${res.status}`);
  const body = frankfurterSchema.parse(await res.json());
  return {
    php_per_usd: body.rates.PHP,
    as_of: body.date,
    fetched_at: new Date(now).toISOString(),
    source: RATE_SOURCE,
  };
};

export type RateStore = {
  read: () => Promise<ExchangeRate | null>;
  write: (rate: ExchangeRate) => Promise<void>;
};

const dbStore: RateStore = {
  async read() {
    const { data, error } = await supabaseAdmin.from('app_settings').select('value').eq('key', RATE_KEY).maybeSingle();
    if (error) throw error;
    const parsed = exchangeRateSchema.safeParse(data?.value);
    return parsed.success ? parsed.data : null;
  },
  async write(rate) {
    const { error } = await supabaseAdmin.from('app_settings').upsert({
      key: RATE_KEY,
      value: rate,
      updated_by: null,
      updated_at: rate.fetched_at,
    });
    if (error) throw error;
  },
};

/**
 * Builds the rate reader. Kept as a factory so tests can pass a fake store, fetch
 * and clock; the app uses the default instance below.
 */
export const createRateReader = (deps: { store?: RateStore; fetcher?: typeof fetch; clock?: () => number } = {}) => {
  const store = deps.store ?? dbStore;
  const fetcher = deps.fetcher ?? fetch;
  const clock = deps.clock ?? Date.now;
  let lastFailure = 0;
  let inFlight: Promise<ExchangeRate | null> | null = null;

  const refresh = async (current: ExchangeRate | null) => {
    try {
      const fresh = await fetchLatestRate(fetcher, clock());
      await store.write(fresh);
      return fresh;
    } catch (error) {
      lastFailure = clock();
      console.warn('[exchange-rate] refresh failed, keeping the last rate:', (error as Error).message);
      return current;
    }
  };

  /** The current rate, refreshed first if it is stale. Null only if no rate was ever fetched. */
  return async (): Promise<ExchangeRate | null> => {
    let current: ExchangeRate | null = null;
    try {
      current = await store.read();
    } catch (error) {
      console.warn('[exchange-rate] could not read the stored rate:', (error as Error).message);
    }
    if (!isStale(current, clock())) return current;
    if (clock() - lastFailure < RETRY_AFTER_MS) return current;
    inFlight ??= refresh(current).finally(() => { inFlight = null; });
    return inFlight;
  };
};

export const getExchangeRate = createRateReader();
