import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

/**
 * Light / dark / follow-the-OS preference, shared by the top bar's quick toggle and
 * Account Settings. Saved in this browser (localStorage 'theme') so the first paint
 * is right, and on the account (user_metadata.theme) so it follows the user to other
 * devices.
 */
export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'theme'
const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined

const readStored = (): ThemePref => {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

let pref: ThemePref = readStored()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

const subscribe = (l: () => void) => {
  listeners.add(l)
  media?.addEventListener('change', l)
  return () => { listeners.delete(l); media?.removeEventListener('change', l) }
}

const resolveDark = (p: ThemePref) => p === 'dark' || (p === 'system' && !!media?.matches)

/** Crossfades the whole frame instead of an abrupt brightness jump (skipped under reduced motion). */
const withTransition = (apply: () => void) => {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    doc.startViewTransition(() => flushSync(apply))
  } else apply()
}

/** Changes the preference. `animate` crossfades when the visible theme actually changes. */
export const setThemePref = (next: ThemePref, { animate = true } = {}) => {
  if (next === pref) return
  const flips = resolveDark(next) !== resolveDark(pref)
  const apply = () => { pref = next; localStorage.setItem(KEY, next); emit() }
  if (animate && flips) withTransition(apply)
  else apply()
}

/** Adopts the preference saved on the account, e.g. right after signing in on a new device. */
export const adoptAccountTheme = (saved: unknown) => {
  if (saved === 'light' || saved === 'dark' || saved === 'system') setThemePref(saved, { animate: false })
}

export const useThemePref = () => useSyncExternalStore(subscribe, () => pref)
export const useIsDark = () => useSyncExternalStore(subscribe, () => resolveDark(pref))
