import { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { useRealtimeRevision } from '../lib/realtime'
import { fetchCached, getFromCache } from '../lib/dataCache'

export type DashboardRange = 'month' | 'quarter' | 'year' | 'all'

/**
 * Dashboard figures plus their load state. `dataKey` names the range the
 * current `data` belongs to, so a screen can tell stale figures (still the old
 * range while the new one loads) from fresh ones.
 */
export const useAnalyticsState = (range: DashboardRange = 'month') => {
  const cacheKey = `analytics:dashboard:${range}`
  const liveRevision = useRealtimeRevision(['deals', 'leads', 'contracts', 'inventory'])
  const [data, setData] = useState<any>(() => getFromCache(cacheKey) ?? null)
  const [loading, setLoading] = useState<boolean>(() => !getFromCache(cacheKey))
  const [dataKey, setDataKey] = useState<string | null>(() => getFromCache(cacheKey) ? cacheKey : null)
  const isFirstMount = useRef(true)
  const prevLiveRevision = useRef(liveRevision)

  useEffect(() => {
    let cancelled = false
    const shouldBypass = !isFirstMount.current && prevLiveRevision.current !== liveRevision
    isFirstMount.current = false
    prevLiveRevision.current = liveRevision

    const cached = getFromCache(cacheKey)
    // Switching range swaps the cache key: show that range's cached figures at once
    // rather than the previous range's numbers under the new labels.
    if (cached) { setData(cached); setDataKey(cacheKey) }
    if (!cached && !shouldBypass) setLoading(true)

    fetchCached(
      cacheKey,
      () => api.get('/analytics/dashboard', { params: { range } }).then(res => res.data.data),
      45_000,
      shouldBypass
    )
      .then(fresh => {
        if (!cancelled) {
          setData(fresh)
          setDataKey(cacheKey)
          setLoading(false)
        }
      })
      .catch(err => {
        console.error("Failed to fetch analytics", err)
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [liveRevision, cacheKey])

  return { data, loading, dataKey, stale: dataKey !== null && dataKey !== cacheKey }
}

export const useAnalytics = (range: DashboardRange = 'month') => useAnalyticsState(range).data
