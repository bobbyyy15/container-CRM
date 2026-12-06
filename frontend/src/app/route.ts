import type { Screen } from './types'
import { SCREEN_LABELS } from './navigation'

/**
 * Each screen has its own address -- /prospects, /sales-tracker -- so a link opens the
 * screen it names and the browser's Back and Forward buttons move between screens. The
 * dashboard is the root. Vercel serves index.html for every path (see vercel.json), so a
 * reload on any of these lands back in the app.
 */
const SCREENS = new Set(Object.keys(SCREEN_LABELS) as Screen[])

export const pathFor = (screen: Screen) => (screen === 'dashboard' ? '/' : `/${screen}`)

/** The screen an address names, or null when it names none (the root included). */
export const screenFromPath = (pathname: string): Screen | null => {
  const slug = pathname.replace(/^\/+|\/+$/g, '').split('/')[0]
  if (!slug) return null
  return SCREENS.has(slug as Screen) ? (slug as Screen) : null
}

/** The tab title for a screen, so history entries and bookmarks read sensibly. */
export const titleFor = (screen: Screen) => `${SCREEN_LABELS[screen] ?? 'Overview'} · Container CRM`
