import { useState, useEffect, useRef, useCallback } from 'react'
import { api } from '../lib/api'
import { useRealtimeRevision } from '../lib/realtime'
import { fetchCached, getFromCache } from '../lib/dataCache'
import { mapPipelineRow } from './mapPipelineRow'

/**
 * The Prospect / Warm Lead sheet's rows, a page at a time. Search, filters and the
 * stat counts run on the server across every record (17k+ prospects), so nothing is
 * capped at the newest few hundred; the grid asks for the next page as it scrolls.
 */

export const PIPELINE_PAGE_SIZE = 300

export type PipelineListMeta = {
  /** Records matching the search and filters. */
  total: number
  /** Records in the list before search and filters. */
  scope_total: number
  stats: { proceed: number; call: number; text: number; email: number; missing_contact: number }
  facets: { countries: string[]; industries: string[] }
  /** What the caller may do with these rows: 'view' when an admin gave read-only access. */
  access?: 'all' | 'own' | 'edit' | 'view'
}

export type PipelineFilters = {
  search: string
  /** One country's raw spellings, joined with '|'. */
  country: string
  industry: string
  category: string
  missingContact: boolean
}

type Page = any[] & { meta?: PipelineListMeta }

const firstPageUrl = (endpoint: string, params: Record<string, string>) =>
  `/leads/${endpoint}?${new URLSearchParams(params).toString()}`

export const usePipelineList = ({
  endpoint, status = 'active', pic = 'all', filters, revision = 0, enabled = true,
}: {
  endpoint: 'prospects' | 'warm-leads'
  status?: string
  pic?: string
  filters: PipelineFilters
  revision?: number
  enabled?: boolean
}) => {
  const params: Record<string, string> = { limit: String(PIPELINE_PAGE_SIZE), pic_id: pic }
  if (endpoint === 'prospects') params.status = status
  if (filters.search.trim()) params.search = filters.search.trim()
  if (filters.country) params.country = filters.country
  if (filters.industry) params.industry = filters.industry
  if (filters.category) params.category = filters.category
  if (filters.missingContact) params.missing_contact = 'true'
  const url = firstPageUrl(endpoint, params)
  const key = `sheet:${url}`
  const unfiltered = Object.keys(params).length === (endpoint === 'prospects' ? 3 : 2)

  const liveRevision = useRealtimeRevision(['leads', 'data'])
  const cachedFirst = getFromCache<Page>(key)
  const [rows, setRows] = useState<any[]>(() => (cachedFirst ? cachedFirst.map(mapPipelineRow) : []))
  const [meta, setMeta] = useState<PipelineListMeta | undefined>(() => cachedFirst?.meta)
  const [loading, setLoading] = useState(!cachedFirst)
  const [loadingMore, setLoadingMore] = useState(false)
  // A Refresh (revision bump) is on its way; the Refresh button shows it.
  const [refreshing, setRefreshing] = useState(false)
  // Last failed load, so the screen can say so instead of keeping old rows silently.
  const [error, setError] = useState<string | null>(null)
  // Which request the rows on screen belong to; while another one loads, `stale`
  // lets the grid show skeletons instead of the previous filter's rows.
  const [rowsKey, setRowsKey] = useState<string | null>(cachedFirst ? key : null)
  const currentKey = useRef(key)
  currentKey.current = key
  const prevRevision = useRef({ revision, liveRevision })
  // Whether this sheet has asked for its list yet (see `fresh` below).
  const openedRef = useRef(false)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const bypass = prevRevision.current.revision !== revision || prevRevision.current.liveRevision !== liveRevision
    const userRefresh = prevRevision.current.revision !== revision
    prevRevision.current = { revision, liveRevision }
    if (userRefresh) setRefreshing(true)

    const cached = getFromCache<Page>(key)
    if (cached && !bypass) {
      setRows(cached.map(mapPipelineRow)); setMeta(cached.meta); setRowsKey(key); setLoading(false)
    } else if (!cached) {
      setLoading(true)
    }

    // fresh=1 makes the server rebuild its index of the list. Needed after a change
    // (refresh, realtime) and for the plain list when the sheet opens; a search or
    // filter reuses the index the plain list just built, which is what keeps typing
    // fast. Switching PIC later must not force a rebuild: reading one PIC's 17k rows
    // takes ~10 s, and the server's own index is at most a minute old anyway.
    const fresh = bypass || (unfiltered && !openedRef.current)
    openedRef.current = true
    fetchCached<Page>(
      key,
      () => api.get(`${url}${fresh ? '&fresh=1' : ''}`).then(res => Object.assign(res.data.data || [], { meta: res.data.meta })),
      60_000,
      bypass,
    )
      .then(page => {
        if (cancelled) return
        setRows(page.map(mapPipelineRow)); setMeta(page.meta); setRowsKey(key); setLoading(false)
        setError(null); setRefreshing(false)
      })
      .catch(e => {
        console.error('Failed to load the list', e)
        if (!cancelled) {
          setLoading(false); setRowsKey(key); setRefreshing(false)
          setError(e?.response?.data?.error?.message ?? (e?.code === 'ECONNABORTED' ? 'The list took too long to load.' : 'The list could not be loaded.'))
        }
      })
    return () => { cancelled = true }
  }, [key, revision, liveRevision, enabled])

  const hasMore = !!meta && rowsKey === key && rows.length < meta.total
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return
    const forKey = key
    setLoadingMore(true)
    try {
      const res = await api.get(`${url}&offset=${rows.length}`)
      if (currentKey.current !== forKey) return
      const more = (res.data.data || []).map(mapPipelineRow)
      setRows(current => {
        const seen = new Set(current.map(r => r.id))
        return [...current, ...more.filter((r: any) => !seen.has(r.id))]
      })
      if (res.data.meta) setMeta(res.data.meta)
    } catch (e) {
      console.error('Failed to load more rows', e)
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, loadingMore, key, url, rows.length])

  return {
    rows,
    meta,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    refreshing,
    error,
    stale: loading && rowsKey !== null && rowsKey !== key,
  }
}
