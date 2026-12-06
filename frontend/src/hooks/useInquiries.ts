import { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { useRealtimeRevision } from '../lib/realtime'
import { fetchCached, getFromCache } from '../lib/dataCache'
import { mapInquiryRow } from './mappers'
import type { ListResult, ListMeta } from './useProspects'

export const useInquiries = (revision = 0, status: 'active' | 'all' = 'active', pic?: string): ListResult<any> => {
  // pic: admin-only scope ('all' or a PIC id); omitted = the caller's own PIC.
  const cacheKey = `leads:inquiries:${status}${pic ? `:pic=${pic}` : ''}`
  const liveRevision = useRealtimeRevision(['leads', 'deals'])
  const [data, setData] = useState<any[]>(() => {
    const cached = getFromCache<any[]>(cacheKey)
    return cached ? cached.map(mapInquiryRow) : []
  })
  const [meta, setMeta] = useState<ListMeta | undefined>(() => getFromCache<any>(cacheKey)?.meta)
  const [loading, setLoading] = useState<boolean>(() => !getFromCache(cacheKey))
  const isFirstMount = useRef(true)
  const prevRevision = useRef(revision)
  const prevLiveRevision = useRef(liveRevision)

  useEffect(() => {
    let cancelled = false
    const shouldBypass = !isFirstMount.current && (prevRevision.current !== revision || prevLiveRevision.current !== liveRevision)
    isFirstMount.current = false
    prevRevision.current = revision
    prevLiveRevision.current = liveRevision

    const cached = getFromCache<any[]>(cacheKey)
    if (cached && !shouldBypass) { setData(cached.map(mapInquiryRow)); setMeta((cached as any).meta) }
    if (!cached && !shouldBypass) setLoading(true)

    fetchCached(
      cacheKey,
      () => api.get('/leads/inquiries', { params: { limit: 500, status, pic_id: pic } }).then(res => Object.assign(res.data.data || [], { meta: res.data.meta })),
      60_000,
      shouldBypass
    )
      .then(raw => {
        if (!cancelled) {
          setData((raw || []).map(mapInquiryRow))
          setMeta((raw as any)?.meta)
          setLoading(false)
        }
      })
      .catch(err => {
        console.error("Failed to fetch inquiries", err)
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [revision, liveRevision, status, pic])

  return Object.assign([...data], { data, loading, meta })
}
