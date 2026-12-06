/** Logic for the Companies and Contacts screens that needs no React. */

export const PAGE_SIZE = 50

export const contactName = (c: { first_name?: string | null; last_name?: string | null }) =>
  `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim() || '(no name)'

/**
 * The fields a form changed, trimmed, for a PUT that sends only what changed. A field
 * emptied in the form is sent as '' so the server clears it.
 */
export const changedFields = <K extends string>(
  original: Partial<Record<K, string | null | undefined>>,
  draft: Partial<Record<K, string>>,
): Partial<Record<K, string>> => {
  const out: Partial<Record<K, string>> = {}
  for (const key of Object.keys(draft) as K[]) {
    const next = (draft[key] ?? '').trim()
    const before = (original[key] ?? '').trim()
    if (next !== before) out[key] = next
  }
  return out
}

/** "1–50 of 312", or "No results". */
export const pageLabel = (offset: number, shown: number, total: number) =>
  total === 0 ? 'No results' : `${(offset + 1).toLocaleString()}–${(offset + shown).toLocaleString()} of ${total.toLocaleString()}`

export const place = (city?: string | null, state?: string | null, country?: string | null) =>
  [city, state, country].filter(Boolean).join(', ')
