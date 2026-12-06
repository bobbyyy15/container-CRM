import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { PAGE_SIZE } from './directory'

/** One page of /companies or /contacts, searched on the server, refetched on `revision`. */
export const useDirectoryList = <T,>(endpoint: '/companies' | '/contacts', search: string, offset: number, revision: number) => {
  const [rows, setRows] = useState<T[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    // Wait for typing to pause before asking the server.
    const timer = setTimeout(() => {
      api.get(endpoint, { params: { search, limit: PAGE_SIZE, offset } })
        .then(res => {
          if (cancelled) return
          setRows(res.data.data?.rows ?? [])
          setTotal(res.data.data?.total ?? 0)
          setError('')
        })
        .catch(err => { if (!cancelled) setError(err.response?.data?.error?.message ?? 'Could not load the list.') })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, search ? 300 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [endpoint, search, offset, revision])

  return { rows, total, loading, error }
}
