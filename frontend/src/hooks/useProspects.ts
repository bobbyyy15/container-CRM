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

    if (!getFromCache(cacheKey) && !shouldBypass) setLoading(true)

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
          setProspects((raw || []).map(mapPipelineRow))
          setMeta((raw as any)?.meta)
          setLoading(false)
        }
      })
      .catch(e => {
        console.error('Failed to fetch API data', e)
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [revision, liveRevision, status, enabled, pic])

  // Memoised so a screen gets a new array when the rows change, not on every render --
  // these results sit in effect and memo dependency lists.
  return useMemo(() => Object.assign([...prospects], { data: prospects, loading, meta }), [prospects, loading, meta])
}
