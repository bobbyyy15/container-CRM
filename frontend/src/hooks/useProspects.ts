import { useState, useEffect, useMemo, useRef } from 'react'
import { useRealtimeRevision } from '../lib/realtime'
import { fetchCached, getFromCache } from '../lib/dataCache'
import { fetchAllPages } from '../lib/fetchAllPages'
import { mapPipelineRow } from './mapPipelineRow'

export type ListMeta = { total: number; scope_total?: number; truncated?: boolean }

export type ListResult<T> = T[] & {
  data: T[]
  loading: boolean
  meta?: ListMeta
  /** True while a different filter loads and the rows on screen are the old filter's. */
  stale?: boolean
}

export const useProspects = (revision = 0, status: 'active' | 'converted' | 'removed' | 'all' = 'active', enabled = true, pic?: string): ListResult<any> => {
  // pic: admin-only scope ('all' or a PIC id); omitted = the caller's own PIC.
  const cacheKey = `leads:prospects:${status}${pic ? `:pic=${pic}` : ''}`
  const liveRevision = useRealtimeRevision(['leads', 'data'])
  const [prospects, setProspects] = useState<any[]>(() => {
    const cached = getFromCache<any[]>(cacheKey)
    return cached ? cached.map(mapPipelineRow) : []
  })
  const [meta, setMeta] = useState<ListMeta | undefined>(() => getFromCache<any>(cacheKey)?.meta)
  const [loading, setLoading] = useState<boolean>(() => !getFromCache(cacheKey))
  // Which filters the rows on screen belong to. While a different filter loads,
  // `stale` is true so the screen can show skeleton rows instead of old ones.
  const filterKey = cacheKey
  const [dataFilterKey, setDataFilterKey] = useState<string | null>(() => getFromCache(cacheKey) ? filterKey : null)
  const isFirstMount = useRef(true)
  const prevRevision = useRef(revision)
  const prevLiveRevision = useRef(liveRevision)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    // A bumped revision means the rows changed, so read past the cache instead of re-serving it.
    const shouldBypass = !isFirstMount.current && (prevRevision.current !== revision || prevLiveRevision.current !== liveRevision)
    isFirstMount.current = false
    prevRevision.current = revision
    prevLiveRevision.current = liveRevision

    const cached = getFromCache<any[]>(cacheKey)
    if (cached && !shouldBypass) { setProspects(cached.map(mapPipelineRow)); setMeta((cached as any).meta); setDataFilterKey(filterKey) }
    if (!cached && !shouldBypass) setLoading(true)

    // Every prospect, not the first page of them. On a first load rows appear as each page
    // lands; a refresh keeps the full list on screen until the new one is complete, rather
    // than shrinking it to the first page and growing it back.
    fetchCached(
      cacheKey,
      () => fetchAllPages('/leads/prospects', { status, pic_id: pic }, shouldBypass ? undefined : rows => {
        if (!cancelled) setProspects(rows.map(mapPipelineRow))
      }),
      60_000,
      shouldBypass,
    )
      .then(raw => {
        if (!cancelled) {
          setDataFilterKey(filterKey)
          setProspects((raw || []).map(mapPipelineRow))
          setMeta((raw as any)?.meta)
          setLoading(false)
        }
      })
      .catch(e => {
        console.error("Failed to fetch API data", e)
        if (!cancelled) { setLoading(false); setDataFilterKey(filterKey) }
      })
    return () => { cancelled = true }
  }, [revision, liveRevision, status, enabled, pic])

  // Memoised so a screen gets a new array when the rows change, not on every render --
  // these results sit in effect and memo dependency lists.
  const stale = loading && dataFilterKey !== null && dataFilterKey !== filterKey
  return useMemo(() => Object.assign([...prospects], { data: prospects, loading, meta, stale }), [prospects, loading, meta, stale])
}
