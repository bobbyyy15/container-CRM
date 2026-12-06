import { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { useRealtimeRevision } from '../lib/realtime'
import { fetchCached, getFromCache } from '../lib/dataCache'
import { mapPipelineRow } from './mapPipelineRow'
import type { ListResult, ListMeta } from './useProspects'

export const useWarmLeads = (revision = 0, enabled = true, pic?: string): ListResult<any> => {
  // pic: admin-only scope ('all' or a PIC id); omitted = the caller's own PIC.
  const cacheKey = `leads:warm-leads:active${pic ? `:pic=${pic}` : ''}`
  const liveRevision = useRealtimeRevision(['leads', 'data'])
  const [data, setData] = useState<any[]>(() => {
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
    const shouldBypass = !isFirstMount.current && (prevRevision.current !== revision || prevLiveRevision.current !== liveRevision)
    isFirstMount.current = false
    prevRevision.current = revision
    prevLiveRevision.current = liveRevision

    const cached = getFromCache<any[]>(cacheKey)
    if (cached && !shouldBypass) { setData(cached.map(mapPipelineRow)); setMeta((cached as any).meta); setDataFilterKey(filterKey) }
    if (!cached && !shouldBypass) setLoading(true)

    fetchCached(
      cacheKey,
      () => api.get('/leads/warm-leads', { params: { limit: 500, pic_id: pic } }).then(res => Object.assign(res.data.data || [], { meta: res.data.meta })),
      60_000,
      shouldBypass
    )
      .then(raw => {
        if (!cancelled) {
          setDataFilterKey(filterKey)
          setData((raw || []).map(mapPipelineRow))
          setMeta((raw as any)?.meta)
          setLoading(false)
        }
      })
      .catch(err => {
        console.error("Failed to fetch warm leads", err)
        if (!cancelled) { setLoading(false); setDataFilterKey(filterKey) }
      })
    return () => { cancelled = true }
  }, [revision, liveRevision, enabled, pic])

  return Object.assign([...data], { data, loading, meta, stale: loading && dataFilterKey !== null && dataFilterKey !== filterKey })
}
