import { useMemo, useSyncExternalStore } from 'react'

/**
 * Showing amounts in US dollars, Philippine pesos, or both.
 *
 * Every amount is stored in USD. Each user picks how they want to see them in
 * Account settings; the choice is saved in this browser (localStorage 'currency') so
 * the first paint is right, and on the account (user_metadata.currency) so it follows
 * them to other devices. Pesos use one current rate for every amount, old or new;
 * the backend refreshes it daily (European Central Bank reference rate) and sends
 * it with the app settings. Exports always stay in USD.
 *
 * If peso display is chosen but no rate has ever been fetched, amounts fall back to
 * USD and <RateNote> says so.
 */

export type CurrencyPref = 'usd' | 'php' | 'both'
export type ExchangeRate = { php_per_usd: number; as_of: string; fetched_at: string; source: string }

const KEY = 'currency'
const isPref = (v: unknown): v is CurrencyPref => v === 'usd' || v === 'php' || v === 'both'

let pref: CurrencyPref = (() => {
  try { const v = localStorage.getItem(KEY); return isPref(v) ? v : 'usd' } catch { return 'usd' }
})()
let rate: ExchangeRate | null = null

const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export const setCurrencyPref = (next: CurrencyPref) => {
  if (next === pref) return
  pref = next
  try { localStorage.setItem(KEY, next) } catch { /* private mode */ }
  emit()
}

/** Adopts the choice saved on the account, e.g. right after signing in on a new device. */
export const adoptAccountCurrency = (saved: unknown) => { if (isPref(saved)) setCurrencyPref(saved) }

/** Called with the app settings response (useAppSettings). */
export const setExchangeRate = (next: ExchangeRate | null | undefined) => {
  const valid = next && Number.isFinite(next.php_per_usd) && next.php_per_usd > 0 ? next : null
  if (valid?.php_per_usd === rate?.php_per_usd && valid?.as_of === rate?.as_of) return
  rate = valid
  emit()
}

export const useCurrencyPref = () => useSyncExternalStore(subscribe, () => pref)
export const useExchangeRate = () => useSyncExternalStore(subscribe, () => rate)

/**
 * round: whole units (headline figures, totals that were already rounded).
 * Without it, cents show only when the dollar amount has them, and the peso
 * figure follows the same rule so both read at the same precision.
 */
export type MoneyOpts = { round?: boolean }

const toNumber = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? v : 0 }

const format = (symbol: string, value: number, cents: boolean) => {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  const body = cents
    ? abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(abs).toLocaleString('en-US')
  return `${sign}${symbol}${body}`
}

export const formatUsd = (n: unknown, { round }: MoneyOpts = {}) => {
  const v = toNumber(n)
  return format('$', v, !round && v % 1 !== 0)
}

export const formatPhp = (usd: unknown, phpPerUsd: number, { round }: MoneyOpts = {}) => {
  const v = toNumber(usd)
  return format('₱', v * phpPerUsd, !round && v % 1 !== 0)
}

/** Short axis label: $12K, ₱740K, $1.2M. */
const compact = (symbol: string, value: number) => {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(0)}K`
  return `${sign}${symbol}${Math.round(abs)}`
}

export type Money = {
  /** What the user chose, before any fallback. */
  pref: CurrencyPref
  rate: ExchangeRate | null
  /** True when pesos are wanted but there is no rate yet (amounts show in USD). */
  rateMissing: boolean
  /** The amount in the main currency: pesos for 'php', dollars otherwise. */
  primary: (usd: unknown, opts?: MoneyOpts) => string
  /** The peso figure shown beside the dollars in 'both'; null otherwise. */
  secondary: (usd: unknown, opts?: MoneyOpts) => string | null
  /** One string: "$1,200", "₱76,866", or "$1,200 (₱76,866)". For text, tooltips and dialogs. */
  text: (usd: unknown, opts?: MoneyOpts) => string
  /** Chart axis tick in the main currency. */
  axis: (usd: unknown) => string
  /** "≈ ₱76,866" hint for USD price inputs, or null when only dollars are shown. */
  hint: (usd: unknown) => string | null
}

export const makeMoney = (p: CurrencyPref, r: ExchangeRate | null): Money => {
  const php = p !== 'usd' && r ? r.php_per_usd : null
  const primary = (n: unknown, o?: MoneyOpts) => (p === 'php' && php ? formatPhp(n, php, o) : formatUsd(n, o))
  const secondary = (n: unknown, o?: MoneyOpts) => (p === 'both' && php ? formatPhp(n, php, o) : null)
  return {
    pref: p,
    rate: r,
    rateMissing: p !== 'usd' && !r,
    primary,
    secondary,
    text: (n, o) => { const s = secondary(n, o); return s ? `${primary(n, o)} (${s})` : primary(n, o) },
    axis: n => (p === 'php' && php ? compact('₱', toNumber(n) * php) : compact('$', toNumber(n))),
    hint: n => (php && toNumber(n) ? `≈ ${formatPhp(n, php, { round: toNumber(n) % 1 === 0 })}` : null),
  }
}

export const useMoney = (): Money => {
  const p = useCurrencyPref()
  const r = useExchangeRate()
  return useMemo(() => makeMoney(p, r), [p, r])
}

/** "₱64.06 per $1" */
export const formatRate = (r: ExchangeRate) =>
  `₱${r.php_per_usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per $1`

/** "Dec 10, 2026" from the rate's YYYY-MM-DD date (read as a calendar date, not UTC midnight). */
export const formatRateDate = (r: ExchangeRate) => {
  const [y, m, d] = r.as_of.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
