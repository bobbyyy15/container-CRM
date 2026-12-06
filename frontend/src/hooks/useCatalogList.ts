import { useState, useEffect } from 'react'
import { api } from '../lib/api'

export type CatalogEntry = { id: string; name: string; code?: string | null }

/** `revision` re-reads the list after a change made on this screen. */
export const useCatalogList = (path: string, revision = 0) => {
  const [data, setData] = useState<CatalogEntry[]>([])
  useEffect(() => {
    api.get(path).then(res => { if (res.data.success) setData(res.data.data || []) }).catch(console.error)
  }, [path, revision])
  return data
}
